import { Injectable, Inject, OnModuleInit } from '@nestjs/common'
import PgBoss from 'pg-boss'
import { readFile } from 'node:fs/promises'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../database/prisma.service'
import {
  ExtractedFields,
  ExtractedItem,
  VALIDATION_PROCESS_QUEUE,
  ValidationReason,
  ValidationReasonCode,
  ValidationVerdict,
  ValidationProcessPayload,
} from './validation-job'
import { parseNfeXml } from './nfe/nfeXml'
import { validateNfeAccessKey } from './nfe/accessKey'
import { decodeAccessKey } from './nfe/accessKeyDecoder'
import { PG_BOSS } from '../jobs/boss.token'
import { parseQrUrl, processNfce } from './engines/nfce.engine'
import { readQrFromImage } from './engines/qr-reader'
import { normalizeImage } from './engines/image-normalizer'
import { RycosService } from '../rycos/rycos.service'

function normalizeCpfCnpj(value: string): string {
  return value.replaceAll(/\D/g, '')
}

@Injectable()
export class ValidationWorker implements OnModuleInit {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly rycosService: RycosService,
    @Inject(PG_BOSS) private readonly boss: PgBoss,
  ) {}

  public async onModuleInit(): Promise<void> {
    console.log('ValidationWorker onModuleInit - WORKER_MODE:', process.env.WORKER_MODE)
    if (process.env.WORKER_MODE !== 'true') {
      console.log('ValidationWorker NOT starting: WORKER_MODE is not true')
      return
    }

    const batchSize = Number(process.env.JOBS_CONCURRENCY ?? 5)
    console.log(`ValidationWorker starting to work on queue: ${VALIDATION_PROCESS_QUEUE} with batchSize: ${batchSize}`)
    
    try {
      await this.boss.work<ValidationProcessPayload>(VALIDATION_PROCESS_QUEUE, { batchSize }, async (jobs) => {
        console.log(`ValidationWorker received ${jobs.length} jobs at ${new Date().toISOString()}`)
        for (const job of jobs) {
          console.log(`Processing validation job for ID: ${job.data.validationId} (Job ID: ${job.id})`)
          try {
            await this.processValidation(job.data)
            console.log(`Finished processing job ${job.id}`)
          } catch (err) {
            console.error(`Error processing job ${job.id}:`, err)
            throw err // Re-throw to let pg-boss handle failure
          }
        }
      })
      console.log(`ValidationWorker.work() registered for queue ${VALIDATION_PROCESS_QUEUE}`)
    } catch (err) {
      console.error('Error registering ValidationWorker.work:', err)
    }
  }

  private async processValidation(payload: ValidationProcessPayload): Promise<void> {
    const validation = await this.prisma.validation.findUnique({
      where: { id: payload.validationId },
      include: { file: true, user: true },
    })

    if (!validation) {
      return
    }

    await this.prisma.validation.update({
      where: { id: validation.id },
      data: { status: 'PROCESSING' },
    })

    try {
      if (validation.inputType === 'NFE_XML') {
        await this.processNfeXml(
          validation.id,
          validation.file.storageUri,
          validation.user.cpfCnpj ?? '',
          validation.file.contentBytes,
        )
        return
      }

      if (validation.inputType === 'SCAN') {
        if (payload.qrContent) {
          const result = await processNfce(payload.qrContent)
          await this.finish(validation.id, result)
          return
        }
        await this.processScan(
          validation.id,
          validation.file.storageUri,
          validation.file.mimeType,
          validation.file.contentBytes,
        )
        return
      }

      await this.prisma.validation.update({
        where: { id: validation.id },
        data: {
          status: 'DONE',
          verdict: 'INCONCLUSIVE',
          reasonsJson: [{ code: 'OCR_LOW_CONFIDENCE', message: 'OCR/scan processing not enabled in MVP' } satisfies ValidationReason],
        },
      })
    } catch (maybeError) {
      const message = maybeError instanceof Error ? maybeError.message : 'unknown error'
      await this.handleFailure(validation.id, 'XML_PARSE_FAILED', message)
    }
  }

  private async processNfeXml(
    validationId: string,
    storageUri: string,
    userCpfCnpj: string,
    contentBytes?: Uint8Array | null,
  ): Promise<void> {
    const xml = await this.readStorageText(storageUri, contentBytes)
    const reasons: ValidationReason[] = []

    let extracted: ExtractedFields
    let hasSignatureElement = false
    try {
      const parsed = parseNfeXml(xml)
      extracted = parsed.extracted
      hasSignatureElement = parsed.hasSignatureElement
    } catch (maybeError) {
      const message = maybeError instanceof Error ? maybeError.message : 'XML parse failed'
      reasons.push({ code: 'XML_PARSE_FAILED', message })
      await this.finish(validationId, { verdict: 'NOT_VALID', extracted: {}, reasons })
      return
    }

    if (!extracted.recipientCnpjCpf) {
      reasons.push({ code: 'MISSING_RECIPIENT', message: 'Recipient CPF/CNPJ not found in XML' })
    }

    if (extracted.accessKey) {
      const keyValidation = validateNfeAccessKey(extracted.accessKey)
      if (!keyValidation.ok) {
        reasons.push({ code: 'ACCESS_KEY_INVALID', message: 'NFe access key check digit is invalid' })
      }
    }

    const normalizedUserCpfCnpj = normalizeCpfCnpj(userCpfCnpj)
    if (extracted.recipientCnpjCpf && normalizeCpfCnpj(extracted.recipientCnpjCpf) !== normalizedUserCpfCnpj) {
      reasons.push({ code: 'USER_MISMATCH', message: 'Recipient CPF/CNPJ does not match user profile' })
    }

    if (!hasSignatureElement) {
      reasons.push({ code: 'XML_SIGNATURE_UNCHECKED', message: 'XML signature element not found or not verified' })
    }

    const verdict: ValidationVerdict = reasons.length === 0 ? 'VALID' : 'NOT_VALID'
    await this.finish(validationId, { verdict, extracted, reasons })
  }

  private async processScan(
    validationId: string,
    storageUri: string,
    mimeType: string,
    contentBytes?: Uint8Array | null,
  ): Promise<void> {
    let buffer = await this.readStorageBuffer(storageUri, contentBytes)

    console.log(`[Worker] processScan ${validationId}: mimeType=${mimeType}, bufferSize=${buffer.length}`)

    if (mimeType.startsWith('image/')) {
      // Normalize image (converts HEIC/HEIF to lossless PNG, preserving full resolution)
      const normalized = await normalizeImage(buffer, mimeType)
      buffer = normalized.buffer
      mimeType = normalized.mimeType

      console.log(`[Worker] Attempting QR detection for ${validationId}`)
      const qrContent = await readQrFromImage(buffer)
      if (qrContent) {
        const qrUrl = parseQrUrl(qrContent)
        if (qrUrl) {
          console.log(`[Worker] QR code detected for ${validationId}, using NFC-e engine`)
          const result = await processNfce(qrContent)
          await this.finish(validationId, result)
          return
        }
        console.log(`[Worker] QR found but not NFC-e format for ${validationId}: ${qrContent.slice(0, 80)}`)
        await this.handleFailure(
          validationId,
          'QRCODE_INVALID_FORMAT',
          'QR lido, mas fora do formato esperado de NFC-e. Sem fallback por OCR no Rycos.',
        )
        return
      } else {
        console.log(`[Worker] No QR detected in image for ${validationId}, failing without OCR fallback`)
        await this.handleFailure(
          validationId,
          'QRCODE_INVALID_FORMAT',
          'Nao foi possivel ler um QR valido da NFC-e. Sem fallback por OCR no Rycos.',
        )
        return
      }
    }

    await this.handleFailure(
      validationId,
      'QRCODE_INVALID_FORMAT',
      'Formato de arquivo sem QR NFC-e legivel. O Rycos nao usa OCR/LLM para extracao da compra.',
    )
  }

  private enrichWithDecodedKey(extracted: ExtractedFields, reasons: ValidationReason[]): ExtractedFields {
    if (!extracted.accessKey) return extracted

    const decoded = decodeAccessKey(extracted.accessKey)
    if (!decoded.ok) {
      if (decoded.error.reason === 'UNKNOWN_STATE_CODE') {
        reasons.push({ code: 'UNKNOWN_STATE_CODE', message: `Código UF desconhecido: ${decoded.error.stateCode}` })
      }
      return extracted
    }

    const { state, stateCode, year, month, issuerCnpj, documentModel, documentModelCode, invoiceSeries, invoiceNumber } = decoded.value

    return {
      ...extracted,
      state: extracted.state ?? state,
      decodedKey: { state, stateCode, year, month, issuerCnpj, documentModel, documentModelCode, invoiceSeries, invoiceNumber },
    }
  }

  private async finish(
    validationId: string,
    result: {
      verdict: ValidationVerdict
      extracted: ExtractedFields
      reasons: ValidationReason[]
    },
  ): Promise<void> {
    const enrichedExtracted = this.enrichWithDecodedKey(result.extracted, result.reasons)

    await this.prisma.validation.update({
      where: { id: validationId },
      data: {
        status: 'DONE',
        verdict: result.verdict,
        extractedJson: enrichedExtracted as unknown as Prisma.InputJsonValue,
        reasonsJson: result.reasons as unknown as Prisma.InputJsonValue,
      },
    })

    await this.rycosService.syncDraftFromValidation(validationId, {
      status: 'REVIEW_READY',
      extracted: {
        ...(enrichedExtracted.accessKey ? { accessKey: enrichedExtracted.accessKey } : {}),
        ...(enrichedExtracted.issuerCnpjCpf ? { issuerCnpjCpf: enrichedExtracted.issuerCnpjCpf } : {}),
        ...(enrichedExtracted.merchantName ? { merchantName: enrichedExtracted.merchantName } : {}),
        ...(enrichedExtracted.totalValue ? { totalValue: enrichedExtracted.totalValue } : {}),
        ...(enrichedExtracted.issueDate ? { issueDate: enrichedExtracted.issueDate } : {}),
        ...(enrichedExtracted.items ? {
          items: enrichedExtracted.items.map((item: ExtractedItem) => ({
            description: item.description,
            ...(item.quantity ? { quantity: item.quantity } : {}),
            ...(item.unit ? { unit: item.unit } : {}),
            ...(item.unitPrice ? { unitPrice: item.unitPrice } : {}),
            ...(item.totalPrice ? { totalPrice: item.totalPrice } : {}),
            ...(item.categorySuggested ? { categorySuggested: item.categorySuggested } : {}),
          })),
        } : {}),
      },
      confidenceScore: result.verdict === 'VALID' ? 0.96 : result.verdict === 'INCONCLUSIVE' ? 0.62 : 0.75,
      extractedJson: enrichedExtracted as unknown as Prisma.InputJsonValue,
    })
  }

  private async handleFailure(validationId: string, errorCode: ValidationReasonCode, errorMessage: string): Promise<void> {
    await this.prisma.validation.update({
      where: { id: validationId },
      data: {
        status: 'FAILED',
        verdict: 'INCONCLUSIVE',
        reasonsJson: [{ code: errorCode, message: errorMessage } satisfies ValidationReason],
      },
    })

    await this.rycosService.syncDraftFromValidation(validationId, {
      status: 'FAILED',
      errorCode,
      errorMessage,
      extracted: {},
    })
  }

  private async readStorageBuffer(storageUri: string, contentBytes?: Uint8Array | null): Promise<Buffer> {
    if (contentBytes && contentBytes.length > 0) {
      return Buffer.from(contentBytes)
    }
    return await readFile(storageUri)
  }

  private async readStorageText(storageUri: string, contentBytes?: Uint8Array | null): Promise<string> {
    if (contentBytes && contentBytes.length > 0) {
      return Buffer.from(contentBytes).toString('utf8')
    }
    return await readFile(storageUri, 'utf8')
  }
}

import { Injectable } from '@nestjs/common'
import { Inject } from '@nestjs/common'
import PgBoss from 'pg-boss'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { v4 as uuidv4 } from 'uuid'
import { PrismaService } from '../database/prisma.service'
import { UsersService } from '../users/users.service'
import { VALIDATION_PROCESS_QUEUE, ValidationInputType, ValidationStatus } from './validation-job'
import { PG_BOSS } from '../jobs/boss.token'
import { correctMimeType, isLikelyHeic } from './engines/image-normalizer'

export interface CreateValidationRequest {
  userId: string
  inputType?: ValidationInputType
  qrContent?: string
  file: {
    originalName: string
    mimeType: string
    buffer: Buffer
  }
}

function inferInputType(mimeType: string, originalName: string): ValidationInputType {
  if (mimeType === 'text/xml' || mimeType === 'application/xml' || originalName.toLowerCase().endsWith('.xml')) {
    return 'NFE_XML'
  }

  return 'SCAN'
}

/**
 * Ensures HEIC files from iPhones are recognized as images even when
 * the upload client sends a wrong MIME type (e.g., application/octet-stream).
 */
function normalizeUploadMimeType(mimeType: string, originalName: string): string {
  const corrected = correctMimeType(mimeType, originalName)
  if (corrected !== mimeType) {
    console.log(`[Upload] Corrected MIME type: ${mimeType} -> ${corrected} (file: ${originalName})`)
  }
  // Also handle .heic/.heif files that come with generic image/* MIME
  if (isLikelyHeic(corrected, originalName) && !corrected.startsWith('image/')) {
    console.log(`[Upload] Forced image MIME for HEIC file: ${corrected} -> image/heic (file: ${originalName})`)
    return 'image/heic'
  }
  return corrected
}

function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

@Injectable()
export class ValidationsService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    @Inject(PG_BOSS) private readonly boss: PgBoss,
  ) {}

  public async createValidation(request: CreateValidationRequest): Promise<{ id: string; fileId: string; status: ValidationStatus } | { error: 'USER_NOT_FOUND' }>{
    const user = await this.usersService.getUserById(request.userId)
    if (!user) {
      return { error: 'USER_NOT_FOUND' }
    }

    const mimeType = normalizeUploadMimeType(request.file.mimeType, request.file.originalName)
    const inputType = request.inputType ?? inferInputType(mimeType, request.file.originalName)
    const sha256 = sha256Hex(request.file.buffer)

    const fileId = uuidv4()
    const fileName = `${fileId}-${request.file.originalName}`
    const uploadDir = process.env.UPLOAD_DIR ?? './data/uploads'

    await mkdir(uploadDir, { recursive: true })
    const storageUri = join(uploadDir, fileName)
    await writeFile(storageUri, request.file.buffer)

    const validation = await this.prisma.validation.create({
      data: {
        user: { connect: { id: user.id } },
        file: {
          create: {
            id: fileId,
            storageUri,
            originalName: request.file.originalName,
            mimeType,
            sizeBytes: request.file.buffer.length,
            contentBytes: request.file.buffer,
            sha256,
          },
        },
        inputType,
        status: 'QUEUED',
      },
      select: { id: true, status: true, fileId: true },
    })

    console.log(`Sending job to queue ${VALIDATION_PROCESS_QUEUE} for validation ${validation.id}`)
    const jobId = await this.boss.send(
      VALIDATION_PROCESS_QUEUE,
      {
        validationId: validation.id,
        ...(request.qrContent ? { qrContent: request.qrContent } : {}),
      },
      { singletonKey: validation.id },
    )
    console.log(`Job sent successfully. Job ID: ${jobId}`)

    return { id: validation.id, fileId: validation.fileId, status: validation.status }
  }

  public async getValidation(id: string): Promise<unknown | { error: 'NOT_FOUND' }>{
    const validation = await this.prisma.validation.findUnique({
      where: { id },
      include: { file: true, user: true },
    })

    if (!validation) {
      return { error: 'NOT_FOUND' }
    }

    return {
      id: validation.id,
      userId: validation.userId,
      inputType: validation.inputType,
      status: validation.status,
      verdict: validation.verdict ?? undefined,
      extracted: validation.extractedJson ?? undefined,
      reasons: validation.reasonsJson ?? undefined,
      file: {
        id: validation.file.id,
        sha256: validation.file.sha256,
        mimeType: validation.file.mimeType,
        storageUri: validation.file.storageUri,
      },
      createdAt: validation.createdAt.toISOString(),
      updatedAt: validation.updatedAt.toISOString(),
    }
  }
}

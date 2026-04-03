import { Injectable, InternalServerErrorException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Env } from '../config/env'
import { LlmProvider, LlmExtractionResult, PurchaseClassificationInput, PurchaseClassificationResult } from './llm.provider'
import { DeepSeekProvider } from './providers/deepseek.provider'
import { OcrService } from './ocr.service'

@Injectable()
export class LlmService {
  private readonly provider: LlmProvider

  public constructor(
    private readonly configService: ConfigService<Env, true>,
    private readonly ocrService: OcrService,
  ) {
    const providerType = this.configService.get('LLM_PROVIDER', { infer: true })
    
    if (providerType === 'deepseek') {
      const apiKey = this.configService.get('DEEPSEEK_API_KEY', { infer: true })
      this.provider = new DeepSeekProvider(apiKey)
    } else {
      // Por enquanto, apenas DeepSeek está implementado
      throw new InternalServerErrorException(`LLM Provider ${providerType} not implemented yet.`)
    }
  }

  public async extractDocumentData(fileBuffer: Buffer, mimeType: string): Promise<LlmExtractionResult> {
    // OCR como pré-processamento para modelos que não suportam visão ou como fallback
    const ocrText = await this.ocrService.extractText(fileBuffer, mimeType)
    
    return await this.provider.extractDocumentData(fileBuffer, mimeType, ocrText)
  }

  public async classifyPurchase(input: PurchaseClassificationInput): Promise<PurchaseClassificationResult> {
    if (!this.provider.classifyPurchase) {
      return { items: [] }
    }

    return await this.provider.classifyPurchase(input)
  }
}

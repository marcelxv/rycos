import { Module, Global } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { LlmService } from './llm.service'
import { OcrService } from './ocr.service'

@Global()
@Module({
  imports: [ConfigModule],
  providers: [LlmService, OcrService],
  exports: [LlmService],
})
export class LlmModule {}

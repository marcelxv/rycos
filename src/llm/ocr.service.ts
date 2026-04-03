import { Injectable } from '@nestjs/common'
import * as Tesseract from 'tesseract.js'
import sharp from 'sharp'

@Injectable()
export class OcrService {
  /**
   * Extrai texto de um buffer (Imagem ou PDF)
   */
  public async extractText(buffer: Buffer, mimeType: string): Promise<string> {
    if (mimeType === 'application/pdf') {
      return await this.extractFromPdf(buffer)
    }
    
    return await this.extractFromImage(buffer)
  }

  private async preprocessImage(buffer: Buffer): Promise<Buffer> {
    return await sharp(buffer)
      .rotate()
      .grayscale()
      .normalise()
      .sharpen({ sigma: 1.5 })
      .resize(1600, null, { fit: 'inside' })
      .toBuffer()
  }

  private async extractFromPdf(buffer: Buffer): Promise<string> {
    try {
      // @ts-ignore
      const pdf = require('pdf-parse')
      
      let text = ''

      // v2 API (Class based, as in version ^2.4.5)
      if (typeof pdf.PDFParse === 'function') {
        try {
          const parser = new pdf.PDFParse({ data: buffer })
          const result = await parser.getText()
           text = result?.text ?? ''
           console.log(`PDF extraction successful: ${text.length} characters`)
          // Liberar recursos (opcional mas recomendado)
          if (typeof parser.destroy === 'function') {
            await parser.destroy()
          }
        } catch (v2Error) {
          console.error('pdf-parse v2 extraction failed, trying v1 fallback:', v2Error)
        }
      }

      // v1 API Fallback (Function based, classic)
      if (!text && typeof pdf === 'function') {
        const data = await pdf(buffer)
        text = data?.text ?? ''
      }

      // Se o texto for muito curto, pode ser um PDF de imagem.
      // Vamos tentar usar getScreenshot + Tesseract como fallback.
      if (text.trim().length < 50 && typeof pdf.PDFParse === 'function') {
        try {
          console.log('PDF text is too short, attempting OCR fallback...')
          const parser = new pdf.PDFParse({ data: buffer })
          const screenshotResult = await parser.getScreenshot({ scale: 2.0 })
          
          let ocrText = ''
          for (const page of screenshotResult.pages || []) {
            if (page.data) {
              const { data: { text: pageText } } = await Tesseract.recognize(page.data, 'por')
              ocrText += pageText + '\n'
            }
          }
          
          if (ocrText.trim().length > text.trim().length) {
            console.log(`OCR fallback successful: ${ocrText.length} characters extracted via Tesseract`)
            text = ocrText
          }
          
          if (typeof parser.destroy === 'function') {
            await parser.destroy()
          }
        } catch (ocrError) {
          console.error('OCR fallback for PDF failed:', ocrError)
        }
      }

      return text
    } catch (error) {
      console.error('PDF extraction failed:', error)
      return ''
    }
  }

  private async extractFromImage(buffer: Buffer): Promise<string> {
    try {
      const processed = await this.preprocessImage(buffer)
      const { data: { text, confidence } } = await Tesseract.recognize(processed, 'por')
      console.log(`Tesseract OCR: ${text.length} chars, confidence ${confidence}%`)
      return text
    } catch (error) {
      console.error('Tesseract extraction failed:', error)
      return ''
    }
  }
}

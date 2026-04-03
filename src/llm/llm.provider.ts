import { ValidationInputType } from '../validations/validation-job'

export interface LlmExtractionResult {
  documentType: ValidationInputType | 'UNKNOWN'
  state: string | null // UF
  accessKey: string | null
  issuerCnpj: string | null
  recipientCnpj: string | null
  merchantName?: string | null
  totalValue: number | null
  issueDate: string | null
  items?: Array<{
    description: string
    quantity?: number | string | null
    unit?: string | null
    unitPrice?: number | string | null
    totalPrice?: number | string | null
  }>
}

export interface PurchaseClassificationInput {
  merchantName: string
  issuerDocument?: string | null
  totalAmount?: string | null
  items: Array<{
    description: string
    quantity?: string | null
    unit?: string | null
    unitPrice?: string | null
    totalPrice?: string | null
  }>
  availableCategories: Array<{
    slug: string
    name: string
  }>
}

export interface PurchaseClassificationResult {
  merchantLabel?: string | null
  items: Array<{
    description: string
    canonicalName?: string | null
    categorySlug?: string | null
    confidence?: number | null
    notes?: string | null
  }>
}

export interface LlmProvider {
  extractDocumentData(fileBuffer: Buffer, mimeType: string, ocrText?: string): Promise<LlmExtractionResult>
  classifyPurchase?(input: PurchaseClassificationInput): Promise<PurchaseClassificationResult>
}

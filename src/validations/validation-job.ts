export const VALIDATION_PROCESS_QUEUE = 'validation-process'

export type ValidationInputType = 'NFE_XML' | 'SCAN'

export type ValidationStatus = 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED'

export type ValidationVerdict = 'VALID' | 'NOT_VALID' | 'INCONCLUSIVE'

export type ValidationReasonCode =
  | 'XML_PARSE_FAILED'
  | 'ACCESS_KEY_INVALID'
  | 'UNKNOWN_STATE_CODE'
  | 'USER_MISMATCH'
  | 'MISSING_RECIPIENT'
  | 'XML_SIGNATURE_UNCHECKED'
  | 'OCR_LOW_CONFIDENCE'
  | 'QRCODE_INVALID_FORMAT'
  | 'NFCE_SEFAZ_UNAVAILABLE'
  | 'NFCE_CANCELLED'
  | 'NFCE_DENIED'
  | 'NFCE_NOT_FOUND'

export interface ValidationReason {
  code: ValidationReasonCode
  message: string
}

export interface DecodedKeyFields {
  state?: string
  stateCode?: string
  year?: number
  month?: number
  issuerCnpj?: string
  documentModel?: string
  documentModelCode?: string
  invoiceSeries?: string
  invoiceNumber?: string
}

export interface ExtractedFields {
  accessKey?: string
  issuerCnpjCpf?: string
  recipientCnpjCpf?: string
  merchantName?: string
  totalValue?: string
  issueDate?: string
  documentType?: 'NFE' | 'NFCE' | 'NFSE' | 'CTE' | 'UNKNOWN'
  state?: string
  decodedKey?: DecodedKeyFields
  items?: ExtractedItem[]
}

export interface ExtractedItem {
  description: string
  quantity?: string
  unit?: string
  unitPrice?: string
  totalPrice?: string
  categorySuggested?: string
}

export interface ValidationProcessPayload {
  validationId: string
  qrContent?: string | null
}

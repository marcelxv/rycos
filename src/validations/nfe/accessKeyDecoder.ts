import { err, ok, Result } from '../../shared/result'
import { validateNfeAccessKey } from './accessKey'

const UF_CODES: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA',
  '16': 'AP', '17': 'TO', '21': 'MA', '22': 'PI', '23': 'CE',
  '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL', '28': 'SE',
  '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP',
  '41': 'PR', '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT',
  '52': 'GO', '53': 'DF',
}

const DOCUMENT_MODELS: Record<string, string> = {
  '55': 'NFE',
  '65': 'NFCE',
}

export interface DecodedAccessKey {
  accessKey: string
  state: string
  stateCode: string
  year: number
  month: number
  issuerCnpj: string
  documentModel: string
  documentModelCode: string
  invoiceSeries: string
  invoiceNumber: string
  emissionType: string
  randomCode: string
}

export type DecodeError =
  | { reason: 'ACCESS_KEY_INVALID' }
  | { reason: 'UNKNOWN_STATE_CODE'; stateCode: string }

export function decodeAccessKey(rawKey: string): Result<DecodedAccessKey, DecodeError> {
  const validation = validateNfeAccessKey(rawKey)
  if (!validation.ok) {
    return err({ reason: 'ACCESS_KEY_INVALID' })
  }

  const key = validation.value.accessKey

  const stateCode = key.slice(0, 2)
  const state = UF_CODES[stateCode]
  if (!state) {
    return err({ reason: 'UNKNOWN_STATE_CODE', stateCode })
  }

  const yearDigits = key.slice(2, 4)
  const monthDigits = key.slice(4, 6)
  const issuerCnpj = key.slice(6, 20)
  const documentModelCode = key.slice(20, 22)
  const invoiceSeries = key.slice(22, 25)
  const invoiceNumber = key.slice(25, 34)
  const emissionType = key.slice(34, 35)
  const randomCode = key.slice(35, 43)

  return ok({
    accessKey: key,
    state,
    stateCode,
    year: 2000 + Number(yearDigits),
    month: Number(monthDigits),
    issuerCnpj,
    documentModel: DOCUMENT_MODELS[documentModelCode] ?? 'UNKNOWN',
    documentModelCode,
    invoiceSeries,
    invoiceNumber,
    emissionType,
    randomCode,
  })
}

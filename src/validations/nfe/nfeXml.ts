import { XMLParser } from 'fast-xml-parser'
import { isDefined } from '../../shared/isDefined'
import { ExtractedFields, ExtractedItem } from '../validation-job'

function normalizeCpfCnpj(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const digits = value.replaceAll(/\D/g, '')
  if (digits.length === 11 || digits.length === 14) {
    return digits
  }

  return undefined
}

function tryGet(obj: unknown, path: string[]): unknown {
  let current: unknown = obj
  for (const key of path) {
    if (!current || typeof current !== 'object') {
      return undefined
    }

    const record = current as Record<string, unknown>
    current = record[key]
  }

  return current
}

function getFirstDefined(...values: Array<unknown>): unknown {
  for (const value of values) {
    if (isDefined(value)) {
      return value
    }
  }

  return undefined
}

function buildExtractedItem(args: {
  description: string
  quantity?: string
  unit?: string
  unitPrice?: string
  totalPrice?: string
}): ExtractedItem {
  return {
    description: args.description,
    ...(args.quantity ? { quantity: args.quantity } : {}),
    ...(args.unit ? { unit: args.unit } : {}),
    ...(args.unitPrice ? { unitPrice: args.unitPrice } : {}),
    ...(args.totalPrice ? { totalPrice: args.totalPrice } : {}),
  }
}

export interface ParseNfeXmlResult {
  extracted: ExtractedFields
  hasSignatureElement: boolean
}

export function parseNfeXml(xml: string): ParseNfeXmlResult {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    parseTagValue: false,
    trimValues: true,
  })

  const root = parser.parse(xml) as Record<string, unknown>

  const infNFeId = tryGet(root, ['nfeProc', 'NFe', 'infNFe', '@_Id'])
  const chNFeFromId = typeof infNFeId === 'string' && infNFeId.startsWith('NFe') ? infNFeId.slice(3) : undefined
  const chNFeFromProt = tryGet(root, ['nfeProc', 'protNFe', 'infProt', 'chNFe'])
  const chNFe = getFirstDefined(chNFeFromProt, chNFeFromId)

  const recipientCnpj = tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'dest', 'CNPJ'])
  const recipientCpf = tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'dest', 'CPF'])
  const issuerCnpj = tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'emit', 'CNPJ'])
  const issuerCpf = tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'emit', 'CPF'])
  const merchantName = tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'emit', 'xNome'])

  const issueDate = getFirstDefined(
    tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'ide', 'dhEmi']),
    tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'ide', 'dEmi']),
  )

  const totalValue = getFirstDefined(
    tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'total', 'ICMSTot', 'vNF']),
    tryGet(root, ['NFe', 'infNFe', 'total', 'ICMSTot', 'vNF']),
  )

  const signature = tryGet(root, ['nfeProc', 'NFe', 'Signature'])
  const det = tryGet(root, ['nfeProc', 'NFe', 'infNFe', 'det'])

  const extracted: ExtractedFields = {}

  if (typeof chNFe === 'string') {
    extracted.accessKey = chNFe
  }

  const issuerCnpjCpf = normalizeCpfCnpj(getFirstDefined(issuerCnpj, issuerCpf))
  if (issuerCnpjCpf) {
    extracted.issuerCnpjCpf = issuerCnpjCpf
  }

  const recipientCnpjCpf = normalizeCpfCnpj(getFirstDefined(recipientCnpj, recipientCpf))
  if (recipientCnpjCpf) {
    extracted.recipientCnpjCpf = recipientCnpjCpf
  }

  if (typeof totalValue === 'string') {
    extracted.totalValue = totalValue
  }

  if (typeof issueDate === 'string') {
    extracted.issueDate = issueDate
  }

  if (typeof merchantName === 'string') {
    extracted.merchantName = merchantName
  }

  if (Array.isArray(det)) {
    extracted.items = det.flatMap((item) => {
      if (!item || typeof item !== 'object') {
        return []
      }

      const product = (item as Record<string, unknown>).prod
      if (!product || typeof product !== 'object') {
        return []
      }

      const prodRecord = product as Record<string, unknown>
      const description = prodRecord.xProd
      if (typeof description !== 'string' || description.length === 0) {
        return []
      }

      const quantity = typeof prodRecord.qCom === 'string' || typeof prodRecord.qCom === 'number'
        ? String(prodRecord.qCom)
        : undefined
      const unit = typeof prodRecord.uCom === 'string' ? prodRecord.uCom : undefined
      const unitPrice = typeof prodRecord.vUnCom === 'string' || typeof prodRecord.vUnCom === 'number'
        ? String(prodRecord.vUnCom)
        : undefined
      const totalPrice = typeof prodRecord.vProd === 'string' || typeof prodRecord.vProd === 'number'
        ? String(prodRecord.vProd)
        : undefined

      return [buildExtractedItem({
        description,
        ...(quantity ? { quantity } : {}),
        ...(unit ? { unit } : {}),
        ...(unitPrice ? { unitPrice } : {}),
        ...(totalPrice ? { totalPrice } : {}),
      })]
    })
  } else if (det && typeof det === 'object') {
    const prod = (det as Record<string, unknown>).prod
    if (prod && typeof prod === 'object') {
      const prodRecord = prod as Record<string, unknown>
      const description = typeof prodRecord.xProd === 'string' ? prodRecord.xProd : undefined
      if (description) {
        extracted.items = [buildExtractedItem({
          description,
          ...(typeof prodRecord.qCom === 'string' || typeof prodRecord.qCom === 'number' ? { quantity: String(prodRecord.qCom) } : {}),
          ...(typeof prodRecord.uCom === 'string' ? { unit: prodRecord.uCom } : {}),
          ...(typeof prodRecord.vUnCom === 'string' || typeof prodRecord.vUnCom === 'number' ? { unitPrice: String(prodRecord.vUnCom) } : {}),
          ...(typeof prodRecord.vProd === 'string' || typeof prodRecord.vProd === 'number' ? { totalPrice: String(prodRecord.vProd) } : {}),
        })]
      }
    }
  }

  return {
    extracted,
    hasSignatureElement: isDefined(signature),
  }
}

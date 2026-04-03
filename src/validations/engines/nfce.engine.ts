import axios from 'axios'
import { XMLParser } from 'fast-xml-parser'
import { ExtractedFields, ExtractedItem, ValidationReason, ValidationVerdict } from '../validation-job'

type NfceResult = {
  verdict: ValidationVerdict
  reasons: ValidationReason[]
  extracted: ExtractedFields
}

export function parseQrUrl(qrContent: string): { fullUrl: string; accessKey: string } | null {
  const pMatch = qrContent.match(/[?&]p=([^#]+)/i)
  if (!pMatch) return null

  const paramP = decodeURIComponent(pMatch[1] ?? '')
  if (!paramP) return null
  const accessKey = paramP.split('|')[0]
  if (!accessKey || accessKey.length !== 44) return null

  return { fullUrl: qrContent, accessKey }
}

const parser = new XMLParser({ ignoreAttributes: false })

const CSTAT_TO_VERDICT: Record<string, ValidationVerdict> = {
  '100': 'VALID',
  '101': 'NOT_VALID',
  '110': 'NOT_VALID',
  '151': 'NOT_VALID',
  '217': 'NOT_VALID',
}

const CSTAT_TO_REASON: Record<string, ValidationReason['code']> = {
  '101': 'NFCE_CANCELLED',
  '110': 'NFCE_DENIED',
  '151': 'NFCE_CANCELLED',
  '217': 'NFCE_NOT_FOUND',
}

function pickString(doc: unknown, paths: string[]): string | undefined {
  for (const path of paths) {
    const parts = path.split('.')
    let current: any = doc
    for (const part of parts) {
      if (!current || typeof current !== 'object') {
        current = undefined
        break
      }
      current = current[part]
    }
    if (typeof current === 'string' || typeof current === 'number') return String(current)
  }
  return undefined
}

function isHtml(data: string): boolean {
  return /<!DOCTYPE\s+html/i.test(data) || /<html[\s>]/i.test(data)
}

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#34;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&ccedil;', 'c')
    .replaceAll('&Ccedil;', 'C')
    .replaceAll('&atilde;', 'a')
    .replaceAll('&Atilde;', 'A')
    .replaceAll('&otilde;', 'o')
    .replaceAll('&Otilde;', 'O')
    .replaceAll('&aacute;', 'a')
    .replaceAll('&Aacute;', 'A')
    .replaceAll('&eacute;', 'e')
    .replaceAll('&Eacute;', 'E')
    .replaceAll('&iacute;', 'i')
    .replaceAll('&Iacute;', 'I')
    .replaceAll('&oacute;', 'o')
    .replaceAll('&Oacute;', 'O')
    .replaceAll('&uacute;', 'u')
    .replaceAll('&Uacute;', 'U')
}

function stripTags(value: string): string {
  return decodeHtmlEntities(value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim()
}

function parseDecimalString(value: string | undefined): string | undefined {
  if (!value) return undefined
  const cleaned = value.replace(/[^\d,.-]/g, '').trim()
  if (!cleaned) return undefined
  const normalized = cleaned.includes(',') ? cleaned.replaceAll('.', '').replace(',', '.') : cleaned
  const numeric = Number(normalized)
  if (!Number.isFinite(numeric)) return undefined
  return numeric.toFixed(normalized.includes('.') ? Math.min((normalized.split('.')[1] ?? '').length, 4) : 2).replace(/\.?0+$/, (match) => match.startsWith('.') ? '' : match)
}

function buildItem(args: {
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

function extractMerchantNameFromHtml(html: string): string | undefined {
  const patterns = [
    /<span[^>]*class=["'][^"']*txtTopo[^"']*["'][^>]*>([\s\S]*?)<\/span>/i,
    /<div[^>]*id=["']u20["'][^>]*>([\s\S]*?)<\/div>/i,
    /Raz[aã]o\s+Social[:\s]*<\/strong>\s*([^<]+)/i,
    /Nome\s+Fantasia[:\s]*<\/strong>\s*([^<]+)/i,
  ]

  for (const pattern of patterns) {
    const match = html.match(pattern)
    const value = match?.[1] ? stripTags(match[1]) : undefined
    if (value && !/documento auxiliar|nota fiscal/i.test(value)) {
      return value
    }
  }

  return undefined
}

function extractItemsFromHtml(html: string): ExtractedItem[] | undefined {
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []
  const items: ExtractedItem[] = []

  for (const row of rows) {
    if (!/txtTit|Rqtd|RvlUnit|valor|Item \+/i.test(row)) {
      continue
    }

    const descriptionMatch =
      row.match(/<span[^>]*class=["'][^"']*txtTit[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ??
      row.match(/<span[^>]*class=["'][^"']*txtTit2[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ??
      row.match(/<td[^>]*class=["'][^"']*txtTit2[^"']*["'][^>]*>([\s\S]*?)<\/td>/i)

    const description = descriptionMatch?.[1] ? stripTags(descriptionMatch[1]) : undefined
    if (!description) {
      continue
    }

    const quantity = parseDecimalString(
      (row.match(/<span[^>]*class=["'][^"']*Rqtd[^"']*["'][^>]*>[\s\S]*?<strong>\s*Qtde\.:\s*<\/strong>\s*([\d.,]+)/i) ??
        row.match(/Q(?:td|tde)\.?\s*[:]\s*([\d.,]+)/i) ??
        row.match(/Qtde[^0-9]*([\d.,]+)/i))?.[1],
    )
    const unit = (
      row.match(/<span[^>]*class=["'][^"']*RUN[^"']*["'][^>]*>[\s\S]*?<strong>\s*UN:\s*<\/strong>\s*([A-Z]{1,6})/i) ??
      row.match(/UN[:\s]*([A-Z]{1,6})/i) ??
      row.match(/uCom[^A-Z0-9]*([A-Z]{1,6})/i)
    )?.[1]?.toUpperCase()
    const unitPrice = parseDecimalString(
      (row.match(/<span[^>]*class=["'][^"']*RvlUnit[^"']*["'][^>]*>[\s\S]*?<strong>\s*Vl\.\s*Unit\.\s*:\s*<\/strong>[\s\S]*?([\d.,]+)/i) ??
        row.match(/Vl\.?\s*Unit\.?\s*[:]\s*([\d.,]+)/i) ??
        row.match(/vUn[^0-9]*([\d.,]+)/i))?.[1],
    )
    const totalPrice = parseDecimalString(
      (row.match(/<span[^>]*class=["'][^"']*valor[^"']*["'][^>]*>([\d.,]+)<\/span>/i) ??
        row.match(/Vl\.?\s*Total\.?\s*[:]\s*([\d.,]+)/i) ??
        row.match(/valor[^0-9]*([\d.,]+)/i))?.[1],
    )

    items.push(buildItem({
      description,
      ...(quantity ? { quantity } : {}),
      ...(unit ? { unit } : {}),
      ...(unitPrice ? { unitPrice } : {}),
      ...(totalPrice ? { totalPrice } : {}),
    }))
  }

  if (items.length > 0) {
    return items
  }

  const blockMatches = [
    ...html.matchAll(/<span[^>]*class=["'][^"']*txtTit[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi),
    ...html.matchAll(/<span[^>]*class=["'][^"']*txtTit2[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi),
  ]
  if (blockMatches.length === 0) {
    return undefined
  }

  return blockMatches
    .map((match) => stripTags(match[1] ?? ''))
    .filter((description) => description.length > 0)
    .map((description) => buildItem({ description }))
}

function parseHtmlResponse(html: string): {
  verdict: ValidationVerdict
  reasons: ValidationReason[]
  extracted: Partial<ExtractedFields>
} {
  const hasProtocol = /Protocolo\s+de\s+Autoriza[çc][ãa]o/i.test(html)
  const isCancelled = /<[^>]+id=["']hdfNotaCancelada["'][^>]*>/i.test(html)
  const isDenied = /<[^>]+id=["']hdfNotaDenegada["'][^>]*>/i.test(html)

  const extracted: Partial<ExtractedFields> = { documentType: 'NFCE' }
  const merchantName = extractMerchantNameFromHtml(html)
  const items = extractItemsFromHtml(html)

  const cnpjMatch = html.match(/CNPJ:\s*([\d.\/\-]+)/)
  if (cnpjMatch?.[1]) extracted.issuerCnpjCpf = cnpjMatch[1].replaceAll(/\D/g, '')

  const totalMatch = html.match(/Valor\s+a\s+pagar\s+R\$:[\s\S]*?class="totalNumb[^"]*">([\d.,]+)</)
  if (totalMatch?.[1]) extracted.totalValue = totalMatch[1].replace(',', '.')

  const dateMatch = html.match(/Emiss[ãa]o:\s*<\/strong>\s*([\d\/]+\s+[\d:]+)/)
  if (dateMatch?.[1]) extracted.issueDate = dateMatch[1]

  if (merchantName) extracted.merchantName = merchantName
  if (items && items.length > 0) extracted.items = items

  if (hasProtocol && !isCancelled && !isDenied) {
    return { verdict: 'VALID', reasons: [], extracted }
  }

  if (isCancelled) {
    return {
      verdict: 'NOT_VALID',
      reasons: [{ code: 'NFCE_CANCELLED', message: 'NFC-e cancelada conforme consulta SEFAZ.' }],
      extracted,
    }
  }

  if (isDenied) {
    return {
      verdict: 'NOT_VALID',
      reasons: [{ code: 'NFCE_DENIED', message: 'NFC-e denegada conforme consulta SEFAZ.' }],
      extracted,
    }
  }

  const errorMsg = html.match(/class="msgErro"[^>]*>([^<]+)</)
  if (errorMsg) {
    const msg = (errorMsg[1] ?? '').trim()
    const notFound = /n[ãa]o\s*(foi\s*)?encontrad/i.test(msg)
    return {
      verdict: 'NOT_VALID',
      reasons: [{ code: notFound ? 'NFCE_NOT_FOUND' : 'NFCE_DENIED', message: msg }],
      extracted,
    }
  }

  return {
    verdict: 'INCONCLUSIVE',
    reasons: [{ code: 'NFCE_SEFAZ_UNAVAILABLE', message: 'Página HTML da SEFAZ sem informações reconhecíveis.' }],
    extracted,
  }
}

function parseXmlResponse(data: string): {
  verdict: ValidationVerdict
  reasons: ValidationReason[]
  extracted: Partial<ExtractedFields>
} | null {
  try {
    const doc = parser.parse(data)

    const cStat =
      pickString(doc, [
        'retConsSitNFe.cStat',
        'retConsSitNFe.protNFe.infProt.cStat',
        'nfeProc.protNFe.infProt.cStat',
        'protNFe.infProt.cStat',
      ]) ??
      ''

    if (!cStat) return null

    const xMotivo =
      pickString(doc, [
        'retConsSitNFe.xMotivo',
        'retConsSitNFe.protNFe.infProt.xMotivo',
        'nfeProc.protNFe.infProt.xMotivo',
        'protNFe.infProt.xMotivo',
      ]) ??
      ''

    const issuerCnpjCpf = pickString(doc, [
      'nfeProc.NFe.infNFe.emit.CNPJ',
      'NFe.infNFe.emit.CNPJ',
    ])
    const merchantName = pickString(doc, [
      'nfeProc.NFe.infNFe.emit.xNome',
      'NFe.infNFe.emit.xNome',
    ])
    const totalValue = pickString(doc, [
      'nfeProc.NFe.infNFe.total.ICMSTot.vNF',
      'NFe.infNFe.total.ICMSTot.vNF',
    ])
    const issueDate = pickString(doc, [
      'nfeProc.NFe.infNFe.ide.dhEmi',
      'nfeProc.NFe.infNFe.ide.dEmi',
      'NFe.infNFe.ide.dhEmi',
      'NFe.infNFe.ide.dEmi',
    ])
    const det = pickString(doc, [
      'nfeProc.NFe.infNFe.det',
      'NFe.infNFe.det',
    ])

    const verdict: ValidationVerdict = CSTAT_TO_VERDICT[cStat] ?? 'INCONCLUSIVE'
    const reasons: ValidationReason[] = []

    const code = CSTAT_TO_REASON[cStat]
    if (code) {
      reasons.push({ code, message: xMotivo || 'Situação NFC-e inválida' })
    } else if (verdict === 'INCONCLUSIVE') {
      reasons.push({ code: 'NFCE_SEFAZ_UNAVAILABLE', message: xMotivo || 'Formato de resposta não reconhecido' })
    }

    const extracted: Partial<ExtractedFields> = { documentType: 'NFCE' }
    if (issuerCnpjCpf) extracted.issuerCnpjCpf = issuerCnpjCpf
    if (merchantName) extracted.merchantName = merchantName
    if (totalValue) extracted.totalValue = totalValue
    if (issueDate) extracted.issueDate = issueDate

    if (Array.isArray(det)) {
      const items = det.flatMap((item) => {
        if (!item || typeof item !== 'object') {
          return []
        }

        const prod = (item as Record<string, unknown>).prod
        if (!prod || typeof prod !== 'object') {
          return []
        }

        const record = prod as Record<string, unknown>
        const description = typeof record.xProd === 'string' ? record.xProd : undefined
        if (!description) {
          return []
        }

        return [buildItem({
          description,
          ...(typeof record.qCom === 'string' || typeof record.qCom === 'number' ? { quantity: String(record.qCom) } : {}),
          ...(typeof record.uCom === 'string' ? { unit: record.uCom } : {}),
          ...(typeof record.vUnCom === 'string' || typeof record.vUnCom === 'number' ? { unitPrice: String(record.vUnCom) } : {}),
          ...(typeof record.vProd === 'string' || typeof record.vProd === 'number' ? { totalPrice: String(record.vProd) } : {}),
        })]
      })

      if (items.length > 0) {
        extracted.items = items
      }
    } else if (det && typeof det === 'object') {
      const prod = (det as Record<string, unknown>).prod
      if (prod && typeof prod === 'object') {
        const record = prod as Record<string, unknown>
        const description = typeof record.xProd === 'string' ? record.xProd : undefined
        if (description) {
          extracted.items = [buildItem({
            description,
            ...(typeof record.qCom === 'string' || typeof record.qCom === 'number' ? { quantity: String(record.qCom) } : {}),
            ...(typeof record.uCom === 'string' ? { unit: record.uCom } : {}),
            ...(typeof record.vUnCom === 'string' || typeof record.vUnCom === 'number' ? { unitPrice: String(record.vUnCom) } : {}),
            ...(typeof record.vProd === 'string' || typeof record.vProd === 'number' ? { totalPrice: String(record.vProd) } : {}),
          })]
        }
      }
    }

    return { verdict, reasons, extracted }
  } catch {
    return null
  }
}

function parseResponse(data: string): {
  verdict: ValidationVerdict
  reasons: ValidationReason[]
  extracted: Partial<ExtractedFields>
} {
  const malformed = /mal\s+formatad/i.test(data)
  if (malformed) {
    return {
      verdict: 'INCONCLUSIVE',
      reasons: [{ code: 'QRCODE_INVALID_FORMAT', message: 'URL do QR Code mal formatada.' }],
      extracted: {},
    }
  }

  if (isHtml(data)) {
    return parseHtmlResponse(data)
  }

  const trimmed = data.trimStart()
  if (trimmed.startsWith('<')) {
    const xmlResult = parseXmlResponse(data)
    if (xmlResult) return xmlResult
  }

  const notFound = /n[ãa]o\s*(foi\s*)?encontrad/i.test(data)
  const cancelled = /cancelad/i.test(data)
  if (notFound) {
    return {
      verdict: 'NOT_VALID',
      reasons: [{ code: 'NFCE_NOT_FOUND', message: 'NFC-e não encontrada' }],
      extracted: {},
    }
  }

  if (cancelled) {
    return {
      verdict: 'NOT_VALID',
      reasons: [{ code: 'NFCE_CANCELLED', message: 'NFC-e cancelada' }],
      extracted: {},
    }
  }

  return {
    verdict: 'INCONCLUSIVE',
    reasons: [{ code: 'NFCE_SEFAZ_UNAVAILABLE', message: 'Formato de resposta não reconhecido' }],
    extracted: {},
  }
}

export async function processNfce(qrContent: string): Promise<NfceResult> {
  const qr = parseQrUrl(qrContent)
  if (!qr) {
    return {
      verdict: 'INCONCLUSIVE',
      reasons: [{ code: 'QRCODE_INVALID_FORMAT', message: 'QR Code não está no formato NFC-e esperado.' }],
      extracted: { documentType: 'NFCE' },
    }
  }

  let sefazData: string
  try {
    const resp = await axios.get(qr.fullUrl, {
      timeout: 10_000,
      maxRedirects: 5,
      headers: { Accept: 'application/xml, text/xml, */*' },
      responseType: 'text',
      transformResponse: (r) => r,
    })
    sefazData = String(resp.data)
  } catch (err: any) {
    const isTimeout = err?.code === 'ECONNABORTED'
    return {
      verdict: 'INCONCLUSIVE',
      reasons: [
        {
          code: 'NFCE_SEFAZ_UNAVAILABLE',
          message: isTimeout ? 'Timeout na consulta à SEFAZ.' : `Erro de rede: ${err?.message ?? 'unknown'}`,
        },
      ],
      extracted: { accessKey: qr.accessKey, documentType: 'NFCE' },
    }
  }

  const parsed = parseResponse(sefazData)
  return {
    verdict: parsed.verdict,
    reasons: parsed.reasons,
    extracted: {
      ...parsed.extracted,
      accessKey: qr.accessKey,
      documentType: 'NFCE',
    },
  }
}

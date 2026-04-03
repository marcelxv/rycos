import axios from 'axios'
import {
  LlmExtractionResult,
  LlmProvider,
  PurchaseClassificationInput,
  PurchaseClassificationResult,
} from '../llm.provider'

export class DeepSeekProvider implements LlmProvider {
  private readonly apiKey: string
  private readonly apiUrl = 'https://api.deepseek.com/v1/chat/completions'

  public constructor(apiKey: string) {
    this.apiKey = apiKey
  }

  public async extractDocumentData(fileBuffer: Buffer, _mimeType: string, ocrText?: string): Promise<LlmExtractionResult> {
    if (!ocrText?.trim()) {
      console.warn('DeepSeek: no OCR text provided, skipping extraction')
      return this.emptyResult()
    }

    const prompt = `Você é um especialista em documentos fiscais brasileiros.
Analise o texto abaixo, extraído via OCR de uma foto de documento fiscal, e extraia as informações.
O OCR pode conter erros — use seu conhecimento para corrigir valores prováveis (ex: chave de acesso deve ter 44 dígitos, CNPJ deve ter 14).

Retorne APENAS um JSON:
{
  "documentType": "SCAN",
  "state": "UF de 2 letras ou null",
  "accessKey": "chave de acesso com exatamente 44 dígitos numéricos, ou null",
  "issuerCnpj": "CNPJ do emitente com 14 dígitos, ou null",
  "merchantName": "nome do estabelecimento emitente, ou null",
  "recipientCnpj": "CPF/CNPJ do destinatário/consumidor, ou null se 'não identificado' / 'consumidor final'",
  "totalValue": 123.45,
  "issueDate": "data de emissão em ISO 8601, ou null",
  "items": [
    {
      "description": "descrição do produto",
      "quantity": 1,
      "unit": "UN",
      "unitPrice": 12.34,
      "totalPrice": 12.34
    }
  ]
}

Dicas:
- A chave de acesso geralmente aparece como 11 grupos de 4 dígitos (44 dígitos total). Remova espaços e corrija OCR óbvio.
- O CNPJ do emitente aparece perto de "CNPJ:" no cabeçalho.
- merchantName normalmente aparece como nome fantasia ou razão social no cabeçalho.
- "Consumidor não identificado" ou "NÃO IDENTIFICADO" significa recipientCnpj = null.
- state pode ser inferido do endereço ou dos 2 primeiros dígitos da chave de acesso (35=SP, 33=RJ, 31=MG, etc).
- NFC-e/Cupom Fiscal: "Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica" → documentType = "SCAN".
- totalValue: use "VALOR A PAGAR" ou "VALOR TOTAL" (formato numérico, ex: 104.90).
- issueDate: procure "Emissão:" ou "Data de Autorização".
- items: extraia os produtos listados no cupom. Se não conseguir, retorne array vazio.

Texto OCR:
${ocrText}`

    try {
      const response = await axios.post(
        this.apiUrl,
        {
          model: 'deepseek-chat',
          messages: [
            {
              role: 'system',
              content: 'Você é um assistente especializado em processamento de documentos fiscais brasileiros. Responda apenas com JSON válido.',
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          response_format: { type: 'json_object' },
        },
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 30_000,
        },
      )

      const result = (response.data as any).choices?.[0]?.message?.content
      const parsed = typeof result === 'string' ? JSON.parse(result) : result

      console.log('DeepSeek extracted:', JSON.stringify(parsed))

      return {
        documentType: parsed.documentType || 'UNKNOWN',
        state: parsed.state || null,
        accessKey: parsed.accessKey || null,
        issuerCnpj: parsed.issuerCnpj || null,
        merchantName: parsed.merchantName || null,
        recipientCnpj: parsed.recipientCnpj || null,
        totalValue: parsed.totalValue ?? null,
        issueDate: parsed.issueDate || null,
        items: Array.isArray(parsed.items)
          ? parsed.items
              .filter((item: any) => item && typeof item.description === 'string' && item.description.trim().length > 0)
              .map((item: any) => ({
                description: item.description.trim(),
                ...(item.quantity !== undefined && item.quantity !== null ? { quantity: item.quantity } : {}),
                ...(item.unit ? { unit: item.unit } : {}),
                ...(item.unitPrice !== undefined && item.unitPrice !== null ? { unitPrice: item.unitPrice } : {}),
                ...(item.totalPrice !== undefined && item.totalPrice !== null ? { totalPrice: item.totalPrice } : {}),
              }))
          : [],
      }
    } catch (error) {
      console.error('DeepSeek Extraction Error:', error)
      return this.emptyResult()
    }
  }

  public async classifyPurchase(input: PurchaseClassificationInput): Promise<PurchaseClassificationResult> {
    const prompt = `Você é um classificador de compras de supermercado e varejo alimentar.
Receba uma compra já extraída de uma NFC-e e classifique os itens usando apenas as categorias disponíveis.

Retorne APENAS um JSON:
{
  "merchantLabel": "nome curto opcional do estabelecimento ou null",
  "items": [
    {
      "description": "descrição original do item",
      "canonicalName": "nome canônico curto do produto ou null",
      "categorySlug": "uma das categorias permitidas ou null",
      "confidence": 0.0,
      "notes": "nota curta opcional"
    }
  ]
}

Regras:
- categorySlug deve ser exatamente uma das opções disponíveis.
- Use null se não tiver confiança suficiente.
- canonicalName deve ser curto e reutilizável, ex: "Tomate grape", "Sprite zero 2L", "Salmão filé com pele".
- Não invente categorias fora da lista.
- Responda para todos os itens.

Categorias disponíveis:
${JSON.stringify(input.availableCategories)}

Compra:
${JSON.stringify(input)}`

    try {
      const response = await axios.post(
        this.apiUrl,
        {
          model: 'deepseek-chat',
          messages: [
            {
              role: 'system',
              content: 'Você classifica itens de compras brasileiras. Responda apenas com JSON válido.',
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          response_format: { type: 'json_object' },
        },
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 30_000,
        },
      )

      const result = (response.data as any).choices?.[0]?.message?.content
      const parsed = typeof result === 'string' ? JSON.parse(result) : result

      return {
        merchantLabel: parsed.merchantLabel || null,
        items: Array.isArray(parsed.items)
          ? parsed.items
              .filter((item: any) => item && typeof item.description === 'string')
              .map((item: any) => ({
                description: item.description,
                canonicalName: item.canonicalName || null,
                categorySlug: item.categorySlug || null,
                confidence: typeof item.confidence === 'number' ? item.confidence : null,
                notes: item.notes || null,
              }))
          : [],
      }
    } catch (error) {
      console.error('DeepSeek Purchase Classification Error:', error)
      return { items: [] }
    }
  }

  private emptyResult(): LlmExtractionResult {
    return {
      documentType: 'UNKNOWN',
      state: null,
      accessKey: null,
      issuerCnpj: null,
      merchantName: null,
      recipientCnpj: null,
      totalValue: null,
      issueDate: null,
      items: [],
    }
  }
}

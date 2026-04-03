import { decodeAccessKey } from './accessKeyDecoder'

function buildValidKey(parts: {
  stateCode?: string
  year?: string
  month?: string
  cnpj?: string
  model?: string
  series?: string
  number?: string
  emissionType?: string
  randomCode?: string
}): string {
  const base =
    (parts.stateCode ?? '35') +
    (parts.year ?? '26') +
    (parts.month ?? '12') +
    (parts.cnpj ?? '01415416000133') +
    (parts.model ?? '65') +
    (parts.series ?? '001') +
    (parts.number ?? '000012345') +
    (parts.emissionType ?? '1') +
    (parts.randomCode ?? '23456789')

  let multiplier = 2
  let sum = 0
  for (let i = base.length - 1; i >= 0; i--) {
    sum += Number(base[i]) * multiplier
    multiplier = multiplier === 9 ? 2 : multiplier + 1
  }
  const remainder = sum % 11
  const check = 11 - remainder
  const digit = check >= 10 ? 0 : check

  return base + String(digit)
}

describe('decodeAccessKey', () => {
  it('should decode a valid NFC-e key from SP', () => {
    const key = buildValidKey({
      stateCode: '35',
      year: '26',
      month: '12',
      cnpj: '01415416000133',
      model: '65',
      series: '001',
      number: '000012345',
    })

    const result = decodeAccessKey(key)

    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.value.state).toBe('SP')
    expect(result.value.stateCode).toBe('35')
    expect(result.value.year).toBe(2026)
    expect(result.value.month).toBe(12)
    expect(result.value.issuerCnpj).toBe('01415416000133')
    expect(result.value.documentModel).toBe('NFCE')
    expect(result.value.documentModelCode).toBe('65')
    expect(result.value.invoiceSeries).toBe('001')
    expect(result.value.invoiceNumber).toBe('000012345')
  })

  it('should decode a valid NF-e key (model 55)', () => {
    const key = buildValidKey({ model: '55', stateCode: '33' })

    const result = decodeAccessKey(key)

    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.value.documentModel).toBe('NFE')
    expect(result.value.state).toBe('RJ')
  })

  it('should decode keys from different states', () => {
    const states: Array<[string, string]> = [
      ['41', 'PR'],
      ['43', 'RS'],
      ['31', 'MG'],
      ['29', 'BA'],
      ['23', 'CE'],
      ['53', 'DF'],
    ]

    for (const [code, uf] of states) {
      const key = buildValidKey({ stateCode: code })
      const result = decodeAccessKey(key)

      expect(result.ok).toBe(true)
      if (!result.ok) continue
      expect(result.value.state).toBe(uf)
      expect(result.value.stateCode).toBe(code)
    }
  })

  it('should reject an invalid check digit', () => {
    const validKey = buildValidKey({})
    const tamperedKey = validKey.slice(0, 43) + ((Number(validKey[43]) + 1) % 10)

    const result = decodeAccessKey(tamperedKey)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.reason).toBe('ACCESS_KEY_INVALID')
  })

  it('should reject a key with wrong length', () => {
    const result = decodeAccessKey('1234567890')

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.reason).toBe('ACCESS_KEY_INVALID')
  })

  it('should reject a key with non-numeric characters', () => {
    const result = decodeAccessKey('ABCD' + '0'.repeat(40))

    expect(result.ok).toBe(false)
  })

  it('should reject a key with unknown state code', () => {
    const key = buildValidKey({ stateCode: '99' })
    const result = decodeAccessKey(key)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.reason).toBe('UNKNOWN_STATE_CODE')
  })

  it('should correctly parse month boundaries', () => {
    const janKey = buildValidKey({ month: '01' })
    const decKey = buildValidKey({ month: '12' })

    const janResult = decodeAccessKey(janKey)
    const decResult = decodeAccessKey(decKey)

    expect(janResult.ok).toBe(true)
    expect(decResult.ok).toBe(true)
    if (!janResult.ok || !decResult.ok) return

    expect(janResult.value.month).toBe(1)
    expect(decResult.value.month).toBe(12)
  })

  it('should handle unknown document model gracefully', () => {
    const key = buildValidKey({ model: '99' })
    const result = decodeAccessKey(key)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.documentModel).toBe('UNKNOWN')
    expect(result.value.documentModelCode).toBe('99')
  })

  it('should strip non-digit characters before decoding', () => {
    const cleanKey = buildValidKey({})
    const dirtyKey = cleanKey.slice(0, 4) + '.' + cleanKey.slice(4, 8) + '-' + cleanKey.slice(8)

    const result = decodeAccessKey(dirtyKey)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.accessKey).toBe(cleanKey)
  })
})

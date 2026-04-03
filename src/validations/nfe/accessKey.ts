import { err, ok, Result } from '../../shared/result'

function cleanDigits(value: string): string {
  return value.replaceAll(/\D/g, '')
}

function calculateMod11CheckDigit(base43Digits: string): number {
  const digits = base43Digits.split('').map((d) => Number(d))

  let multiplier = 2
  let sum = 0
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const digit = digits[index] ?? 0
    sum += digit * multiplier
    multiplier = multiplier === 9 ? 2 : multiplier + 1
  }

  const remainder = sum % 11
  const check = 11 - remainder
  if (check === 10 || check === 11) {
    return 0
  }

  return check
}

export function validateNfeAccessKey(rawAccessKey: string): Result<{ accessKey: string }, { reason: 'ACCESS_KEY_INVALID' }>{
  const accessKey = cleanDigits(rawAccessKey)
  if (!/^\d{44}$/.test(accessKey)) {
    return err({ reason: 'ACCESS_KEY_INVALID' })
  }

  const base = accessKey.slice(0, 43)
  const providedDigit = Number(accessKey[43])
  const expectedDigit = calculateMod11CheckDigit(base)
  if (providedDigit !== expectedDigit) {
    return err({ reason: 'ACCESS_KEY_INVALID' })
  }

  return ok({ accessKey })
}

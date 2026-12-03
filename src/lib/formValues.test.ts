import { describe, expect, it } from 'vitest'
import { toFormValues } from './formValues'
import { optionalEmail, optionalMobile, optionalPattern, optionalText } from './validators'

describe('toFormValues', () => {
  it('turns null text fields into empty strings', () => {
    const out = toFormValues<{ name: string; email: string }>({ name: 'A', email: null }, ['email'])
    expect(out).toEqual({ name: 'A', email: '' })
  })
  it('turns null non-text fields into undefined and fills missing text keys with empty strings', () => {
    const out = toFormValues<{ doctorId?: string; website: string }>({ doctorId: null, website: undefined }, ['website'])
    expect(out).toEqual({ doctorId: undefined, website: '' })
  })
  it('keeps real values unchanged', () => {
    expect(toFormValues<{ a: number; b: string }>({ a: 1, b: 'x' }, ['b'])).toEqual({ a: 1, b: 'x' })
  })
})

describe('optional validators accept null and blank', () => {
  it('optionalText maps null to empty and keeps a missing key missing', () => {
    expect(optionalText.parse(null)).toBe('')
    expect(optionalText.parse('  Pune ')).toBe('Pune')
    expect(optionalText.parse(undefined)).toBeUndefined()
  })
  it('optionalEmail accepts blank and rejects a bad address with a human message', () => {
    expect(optionalEmail.parse(null)).toBe('')
    expect(optionalEmail.parse('')).toBe('')
    const bad = optionalEmail.safeParse('not-an-email')
    expect(bad.success).toBe(false)
    expect(bad.error?.issues[0]?.message).toBe('Enter a valid email or leave it blank')
  })
  it('optionalMobile and optionalPattern accept blank and null', () => {
    expect(optionalMobile.parse(null)).toBe('')
    expect(optionalMobile.parse('9876543210')).toBe('9876543210')
    expect(optionalPattern(/^\d{6}$/, 'Enter a 6-digit PIN code').parse(null)).toBe('')
    expect(optionalPattern(/^\d{6}$/, 'Enter a 6-digit PIN code').safeParse('12').success).toBe(false)
  })
})

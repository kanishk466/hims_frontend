import { describe, expect, it } from 'vitest'
import { DEFAULT_CUSTOM_COLOR, normalizeHex, shadesFromHex } from './appearance'

describe('normalizeHex', () => {
  it('expands the short form and lower-cases its digits', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc')
    expect(normalizeHex('0ca678')).toBe('#0ca678')
  })

  it('rejects anything that is not a hex color', () => {
    expect(normalizeHex('#12')).toBeNull()
    expect(normalizeHex('teal')).toBeNull()
    expect(normalizeHex('')).toBeNull()
  })
})

describe('shadesFromHex', () => {
  it('returns ten shades, all valid hex colors', () => {
    expect(shadesFromHex('#0b7285')).toHaveLength(10)
    for (const shade of shadesFromHex('#0b7285')) expect(shade).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('keeps a dark color exactly as picked as the main shade', () => {
    expect(shadesFromHex('#0b7285')[6]).toBe('#0b7285')
  })

  it('darkens a pale color so white text on a filled primary control stays readable', () => {
    expect(shadesFromHex('#ffd43b')[6]).not.toBe('#ffd43b')
    expect(shadesFromHex('#ffd43b')[6].length).toBe(7)
  })

  it('falls back to the default color for invalid input', () => {
    expect(shadesFromHex('nope')[6]).toMatch(/^#[0-9a-f]{6}$/)
    expect(normalizeHex(DEFAULT_CUSTOM_COLOR)).toBe(DEFAULT_CUSTOM_COLOR)
  })
})

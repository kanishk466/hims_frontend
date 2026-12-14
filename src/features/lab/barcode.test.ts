import { describe, expect, it } from 'vitest'
import { code128Svg, code128Widths } from './barcode'

describe('Code 128 B', () => {
  it('every symbol is 11 modules wide; the stop is 13', () => {
    const w = code128Widths('L26000001')
    // start + 9 characters + check = 11 symbols of 6 bars, then the 7-bar stop.
    expect(w).toHaveLength(11 * 6 + 7)
    for (let i = 0; i < 11; i++) expect(w.slice(i * 6, i * 6 + 6).reduce((a, b) => a + b, 0)).toBe(11)
    expect(w.slice(66).reduce((a, b) => a + b, 0)).toBe(13)
  })
  it('starts with Start B and checks the sum (A → check 34)', () => {
    expect(code128Widths('A').slice(0, 6).join('')).toBe('211214')
    // check symbol of "A": (104 + 33) % 103 = 34 → 131123
    expect(code128Widths('A').slice(12, 18).join('')).toBe('131123')
    expect(code128Svg('L1')).toContain('aria-label="Barcode L1"')
  })
})

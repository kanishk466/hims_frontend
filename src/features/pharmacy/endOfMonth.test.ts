import { describe, expect, it } from 'vitest'
import { endOfMonth } from './StockEntryPage'

describe('endOfMonth (expiry month picker)', () => {
  it('saves a picked month as its last day', () => {
    expect(endOfMonth('2028-12-01')).toBe('2028-12-31')
    expect(endOfMonth('2028-02-01')).toBe('2028-02-29')
    expect(endOfMonth('2027-02-15')).toBe('2027-02-28')
    expect(endOfMonth('2027-04-01')).toBe('2027-04-30')
  })
})

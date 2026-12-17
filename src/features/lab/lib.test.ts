import { describe, expect, it } from 'vitest'
import { amendmentCounts, lastValues, trendPoints } from './lib'

const h = (value: string, date: string) => ({ value, date, flag: null })

describe('lab result history (17-Dec)', () => {
  it('shows the last three earlier values, newest first', () => {
    const p = { previous: h('9', '2026-12-10'), history: [h('9', '2026-12-10'), h('8', '2026-11-10'), h('7', '2026-10-10'), h('6', '2026-09-10')] }
    expect(lastValues(p).map((x) => x.value)).toEqual(['9', '8', '7'])
    // An older server sends only the single previous value.
    expect(lastValues({ previous: h('5', '2026-01-01') }).map((x) => x.value)).toEqual(['5'])
    expect(lastValues({ previous: null })).toEqual([])
  })

  it("draws the trend oldest first, skips text values and adds today's value", () => {
    const p = { previous: null, history: [h('11', '2026-12-10'), h('Reactive', '2026-11-10'), h('9.5', '2026-10-10')] }
    const pts = trendPoints(p, '10.5')
    expect(pts.map((x) => x.value)).toEqual([9.5, 11, 10.5])
    expect(pts.at(-1)!.day).toBe('Now')
    expect(trendPoints(p, '').map((x) => x.value)).toEqual([9.5, 11])
  })

  it('groups amendments by parameter', () => {
    const a = (parameterId: string, to: string) => ({ parameterId, name: parameterId, from: '1', to, at: '2026-12-17T10:00:00Z', byName: 'x' })
    const m = amendmentCounts([a('hb', '2'), a('tlc', '3'), a('hb', '4')])
    expect(m.get('hb')!.map((x) => x.to)).toEqual(['2', '4'])
    expect(m.get('plt')).toBeUndefined()
    expect(amendmentCounts(undefined).size).toBe(0)
  })
})

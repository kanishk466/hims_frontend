import { formatDay, todayIST } from '@/lib/dates'
import type { LabAmendment, LabFlag, LabHistoryPoint, LabParamDef, LabRange } from '@/types/lab'

/**
 * Laboratory (14-Dec): flags and formulas while typing. A copy of the backend's
 * src/lab/lab.lib.ts — the server works the saved values out again.
 */
const num = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v)

export function flagOf(value: string | null | undefined, r: LabRange | null, resultType: 'numeric' | 'text'): LabFlag {
  if (value === null || value === undefined || value.trim() === '' || !r) return null
  if (resultType === 'text' || r.normalText) {
    if (!r.normalText) return null
    return value.trim().toLowerCase() === r.normalText.trim().toLowerCase() ? null : 'A'
  }
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  if (num(r.criticalLow) && n < r.criticalLow) return 'LL'
  if (num(r.criticalHigh) && n > r.criticalHigh) return 'HH'
  if (num(r.low) && n < r.low) return 'L'
  if (num(r.high) && n > r.high) return 'H'
  return null
}

export function evaluateFormula(formula: string, values: Record<string, number | null | undefined>): number | null {
  let missing = false
  const expr = formula.replace(/\{([A-Za-z0-9_]+)\}/g, (_, code: string) => {
    const v = values[code.toUpperCase()]
    if (!num(v)) {
      missing = true
      return '0'
    }
    return `(${v})`
  })
  if (missing) return null
  const tokens = expr.match(/\d+(?:\.\d+)?|[-+*/()]|\S/g) ?? []
  let i = 0
  const peek = () => tokens[i]
  const next = () => tokens[i++]
  const primary = (): number => {
    const t = next()
    if (t === '(') {
      const v = sum()
      if (next() !== ')') throw new Error('bracket')
      return v
    }
    if (t === '-') return -primary()
    if (t === '+') return primary()
    if (t !== undefined && /^\d/.test(t)) return Number(t)
    throw new Error('token')
  }
  const product = (): number => {
    let v = primary()
    while (peek() === '*' || peek() === '/') {
      const op = next()
      const r = primary()
      v = op === '*' ? v * r : v / r
    }
    return v
  }
  const sum = (): number => {
    let v = product()
    while (peek() === '+' || peek() === '-') {
      const op = next()
      const r = product()
      v = op === '+' ? v + r : v - r
    }
    return v
  }
  try {
    const v = sum()
    return i === tokens.length && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

/** Typed values plus the calculated ones (twice, so a formula may use another formula). */
export function withCalculated(params: LabParamDef[], typed: Record<string, string>): Record<string, string> {
  const out = { ...typed }
  for (let pass = 0; pass < 2; pass++) {
    const byCode: Record<string, number | null> = {}
    for (const p of params) {
      const n = out[p.id] !== undefined && out[p.id] !== '' ? Number(out[p.id]) : NaN
      byCode[p.code.toUpperCase()] = Number.isFinite(n) ? n : null
    }
    for (const p of params) {
      if (!p.formula) continue
      const v = evaluateFormula(p.formula, byCode)
      out[p.id] = v === null ? '' : v.toFixed(Math.max(0, Math.min(4, p.decimals)))
    }
  }
  return out
}

export const FLAG_LABEL: Record<NonNullable<LabFlag>, string> = { L: 'Low', H: 'High', LL: 'Critical low', HH: 'Critical high', A: 'Abnormal' }
export const flagColor = (f: LabFlag) => (f === 'LL' || f === 'HH' ? 'red' : f ? 'orange' : 'gray')

/** Mantine colour of a container (value list "labContainer", meta colour). */
export const vialColor = (c: string | null | undefined) => `var(--mantine-color-${c || 'gray'}-6)`

/** Age band in days, entered in years / months / days. "From" is inclusive; "to" means below that age. */
export const UNIT_DAYS = { Y: 365, M: 30, D: 1 } as const
type AgeUnit = keyof typeof UNIT_DAYS
export function fromAge(days: number): { n: number; unit: AgeUnit } {
  if (days % 365 === 0) return { n: days / 365, unit: 'Y' }
  if (days % 30 === 0) return { n: days / 30, unit: 'M' }
  return { n: days, unit: 'D' }
}
export function toAge(days: number): { n: number; unit: AgeUnit } {
  if (days % 365 === 0) return { n: days / 365, unit: 'Y' }
  return fromAge(days + 1)
}
export const ageFromDays = (n: number, unit: AgeUnit) => n * UNIT_DAYS[unit]
export const ageToDays = (n: number, unit: AgeUnit) => Math.max(0, n * UNIT_DAYS[unit] - 1)

export function rangeSummary(r: LabRange): string {
  const g = r.gender === 'B' ? '' : `${r.gender} `
  const from = fromAge(r.ageFromDays)
  const to = toAge(r.ageToDays)
  const age = r.ageFromDays === 0 && r.ageToDays >= 120 * 365 - 1 ? '' : `${from.n}${from.unit.toLowerCase()}–<${to.n}${to.unit.toLowerCase()} `
  const val = r.normalText ?? (r.low != null && r.high != null ? `${r.low}–${r.high}` : r.high != null ? `<${r.high}` : r.low != null ? `>${r.low}` : '')
  return `${g}${age}${val}`.trim()
}

/** Barcode labels for samples, coming back to the current screen. */
export const labelsUrl = (ids: string[]) => `/print/lab-labels?ids=${ids.join(',')}&back=${encodeURIComponent(window.location.pathname)}`

/** Lab report filters from the URL. */
export const labQueryFromParams = (p: URLSearchParams) => ({ from: p.get('from') ?? todayIST(), to: p.get('to') ?? todayIST(), ...(p.get('section') ? { section: p.get('section')! } : {}) })

/** 17-Dec: the last few earlier values of a parameter, newest first (older servers send only one). */
export function lastValues(p: Pick<LabParamDef, 'previous' | 'history'>, n = 3): LabHistoryPoint[] {
  const all = p.history?.length ? p.history : p.previous ? [p.previous] : []
  return all.slice(0, n)
}

/** 17-Dec: points for the trend chart, oldest first, with today's typed value last. */
export function trendPoints(p: Pick<LabParamDef, 'previous' | 'history'>, current: string | null | undefined): { day: string; value: number }[] {
  const all = p.history?.length ? p.history : p.previous ? [p.previous] : []
  const pts = [...all].reverse().flatMap((h) => (Number.isFinite(Number(h.value)) && h.value.trim() !== '' ? [{ day: formatDay(h.date), value: Number(h.value) }] : []))
  if (current?.trim() && Number.isFinite(Number(current))) pts.push({ day: 'Now', value: Number(current) })
  return pts
}

/** 17-Dec: how many times each parameter's value was changed after it was first entered. */
export function amendmentCounts(list: LabAmendment[] | undefined): Map<string, LabAmendment[]> {
  const out = new Map<string, LabAmendment[]>()
  for (const a of list ?? []) out.set(a.parameterId, [...(out.get(a.parameterId) ?? []), a])
  return out
}

import { formatAge } from '@/lib/dates'
import type { PatientBrief } from '@/types/opd'

/** "34 Y / M", "8 M (approx.) / F" */
export const patientAgeSex = (p: Pick<PatientBrief, 'dob' | 'dobApprox' | 'gender'>) => `${formatAge(p.dob)}${p.dobApprox ? ' (approx.)' : ''} / ${p.gender}`

/** Date of birth from an age in years (approximate: same day and month, N years ago). */
export function dobFromAge(years: number, today: string): string {
  const y = Number(today.slice(0, 4)) - years
  return `${y}${today.slice(4)}`
}

/** Whole years between a YYYY-MM-DD date of birth and today. */
export function yearsSince(dob: string, today: string): number {
  let years = Number(today.slice(0, 4)) - Number(dob.slice(0, 4))
  if (today.slice(5) < dob.slice(5)) years--
  return Math.max(0, years)
}

/** Age in years, months and days on `today` (App modifications, 11-Dec: the age moves on daily). */
export function ageParts(dob: string, today: string): { years: number; months: number; days: number } {
  const [by, bm, bd] = dob.split('-').map(Number) as [number, number, number]
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number]
  if (!by || `${dob}` > today) return { years: 0, months: 0, days: 0 }
  let years = ty - by
  let months = tm - bm
  let days = td - bd
  if (days < 0) {
    months -= 1
    // Days in the month before `today`'s month.
    days += new Date(Date.UTC(ty, tm - 1, 0)).getUTCDate()
  }
  if (months < 0) {
    years -= 1
    months += 12
  }
  return { years: Math.max(0, years), months: Math.max(0, months), days: Math.max(0, days) }
}

/** Date of birth from an age in years, months and days (counted back from today). */
export function dobFromParts(years: number, months: number, days: number, today: string): string {
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number]
  // Go back whole months first (clamping to the month's last day), then the days.
  const totalMonths = ty * 12 + (tm - 1) - (years * 12 + months)
  const y = Math.floor(totalMonths / 12)
  const m = totalMonths % 12
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const d = new Date(Date.UTC(y, m, Math.min(td, lastDay) - days))
  return d.toISOString().slice(0, 10)
}

/** "35 y 2 m 4 d" (zero parts left out, but at least days for a newborn). */
export function formatAgeParts(p: { years: number; months: number; days: number }): string {
  const parts = [p.years ? `${p.years} y` : '', p.months ? `${p.months} m` : '', p.days || (!p.years && !p.months) ? `${p.days} d` : ''].filter(Boolean)
  return parts.join(' ')
}

/** Title → gender (App modifications, 11-Dec): Mr → male; Mrs / Ms → female; any other title, the user chooses. */
export function genderForTitle(title: string | null | undefined): 'M' | 'F' | null {
  const t = (title ?? '').trim().toLowerCase().replace(/\.$/, '')
  if (t === 'mr') return 'M'
  if (t === 'mrs' || t === 'ms') return 'F'
  return null
}

/** "2 h 05 m", "3 d 4 h": admission to now (or to discharge). */
export function formatTat(minutes: number): string {
  if (minutes < 60) return `${minutes} m`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h < 24) return `${h} h ${String(m).padStart(2, '0')} m`
  return `${Math.floor(h / 24)} d ${h % 24} h`
}

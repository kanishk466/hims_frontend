import type { AdviceStatus, GlassRx } from '@/types/eye'

/** Eye (20-Dec): helpers for spectacle prescriptions. */
const EMPTY_DIST = { sph: '', cyl: '', axis: '', prism: '', va: '' }
const EMPTY_NEAR = { sph: '', cyl: '', axis: '', nv: '' }

/** Normalises a partial Rx (from the server or the optometrist) into a full one. */
export function fullRx(rx: Partial<GlassRx> | null | undefined): GlassRx {
  return {
    distance: { od: { ...EMPTY_DIST, ...rx?.distance?.od }, os: { ...EMPTY_DIST, ...rx?.distance?.os } },
    add: { od: rx?.add?.od ?? '', os: rx?.add?.os ?? '' },
    near: { od: { ...EMPTY_NEAR, ...rx?.near?.od }, os: { ...EMPTY_NEAR, ...rx?.near?.os } },
    pd: { distance: rx?.pd?.distance ?? '', near: rx?.pd?.near ?? '' },
    lensType: rx?.lensType ?? '',
    use: rx?.use ?? '',
    frame: rx?.frame ?? '',
    remarks: rx?.remarks ?? '',
  }
}

/** True when nothing of the prescription is filled in. */
export function rxIsEmpty(rx: Partial<GlassRx> | null | undefined): boolean {
  const r = fullRx(rx)
  return ![...Object.values(r.distance.od), ...Object.values(r.distance.os), r.add.od, r.add.os, ...Object.values(r.near.od), ...Object.values(r.near.os)].some((v) => v.trim())
}

/** A compact read-only line for an Rx, e.g. in history: "OD −1.50/−0.75×90 · OS −2.00 · Add +2.00". */
export function rxSummary(rx: Partial<GlassRx> | null | undefined): string {
  if (!rx || rxIsEmpty(rx)) return ''
  const r = fullRx(rx)
  const eye = (d: GlassRx['distance']['od']) => [d.sph || 'Plano', d.cyl && `/${d.cyl}`, d.axis && `×${d.axis}`].filter(Boolean).join('')
  return [`OD ${eye(r.distance.od)}`, `OS ${eye(r.distance.os)}`, (r.add.od || r.add.os) && `Add ${r.add.od || r.add.os}`].filter(Boolean).join(' · ')
}

export const SURGERY_STATUS: Record<AdviceStatus, { label: string; color: string }> = {
  advised: { label: 'Surgery advised', color: 'blue' },
  counselled: { label: 'Counselled', color: 'teal' },
  estimated: { label: 'Estimate given', color: 'green' },
  declined: { label: 'Declined', color: 'gray' },
  cancelled: { label: 'Cancelled', color: 'gray' },
}

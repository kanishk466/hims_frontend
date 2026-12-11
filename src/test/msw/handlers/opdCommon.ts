/**
 * HTTP-shaped twin of src/api/_opd.ts — shared OPD helpers reused by the patients,
 * appointments, emergency (Stage 6c-i), and visits/vitals/workbench (Stage 6c-ii) MSW
 * handlers, exactly mirroring the real backend's own shared opd.lib.ts helpers.
 */
import dayjs from 'dayjs'
import { toIST, todayIST } from '@/lib/dates'
import { lookupPrice } from '@/lib/pricing'
import { sessionEnded, sessionsOn } from '@/lib/opd/slots'
import type { DbShape } from '@/mock/db'
import { consultationServiceId } from '@/mock/seed/masters'
import type { Bill, Patient, PatientBrief, Visit, VisitRow } from '@/types/opd'
import { DEFAULT_OPD_SETTINGS } from '@/types/opd'
import { nowIso, requireClinic, type RequestContext } from '@/api/_server'

export const nowHHMM = (now = new Date()) => toIST(now).format('HH:mm')

export function brief(db: DbShape, p: Patient): PatientBrief {
  const last = db.visits.filter((v) => v.patientId === p.id && v.status !== 'cancelled').sort((a, b) => b.date.localeCompare(a.date))[0]
  return {
    id: p.id,
    uhid: p.uhid,
    name: p.name,
    gender: p.gender,
    dob: p.dob,
    dobApprox: p.dobApprox,
    mobile: p.mobile,
    category: p.category,
    allergies: p.allergies,
    lastVisitDate: last?.date,
    temporary: p.temporary,
    salutation: p.salutation ?? null,
    panelId: p.panelId ?? null,
    panelCardNo: p.panelCardNo ?? null,
    panelName: p.panelId ? (db.panels.find((x) => x.id === p.panelId)?.name ?? null) : null,
    photoDocId: p.photoDocId ?? null,
    registeredAt: p.createdAt,
  }
}

export const label = (db: DbShape, clinicId: string, type: string, code: string) =>
  type === 'visitType' && code === 'direct' ? 'Direct billing' : (db.valueListItems.find((v) => v.clinicId === clinicId && v.type === type && v.code === code)?.label ?? code)

export function payerName(db: DbShape, payerId: string) {
  return payerId === 'cash' ? 'Cash' : (db.panels.find((p) => p.id === payerId)?.name ?? payerId)
}

export function settingsOf(db: DbShape, clinicId: string) {
  return { ...DEFAULT_OPD_SETTINGS, ...db.clinics.find((c) => c.id === clinicId)?.opdSettings }
}

/** Side effects of a bill becoming fully cleared, wherever that happens — takePayment,
 *  pay-later, and now settle (P1 §5.1-§5.3): send its ordered lines to the lab/pharmacy
 *  (`order.status = 'billed'`), mark the visit's consultation paid, and move a still-
 *  `checkedIn` visit on to `billed`. Shared so every money flow that can clear a bill gives
 *  it the same consequences — HTTP-shaped twin of the real backend's clearance.lib.ts. */
export function applyClearance(ctx: RequestContext, bill: Bill) {
  const v = ctx.db.visits.find((x) => x.id === bill.visitId)!
  for (const l of bill.lines) {
    if (l.orderId) {
      const o = ctx.db.orders.find((x) => x.id === l.orderId)
      if (o) {
        o.status = 'billed'
        o.billId = bill.id
      }
    }
  }
  if (bill.lines.some((l) => l.serviceId === consultServiceOf(v.clinicId))) v.consultPaid = true
  if (v.status === 'checkedIn') {
    v.status = 'billed'
    v.history.push({ at: nowIso(), by: ctx.user.name, action: `Billed ${bill.billNo}` })
  }
}

/** A patient's advance balance (P1 §2, §3.2, T10): deposits and refunds (both captured in a
 *  receipt's `advancePaise` — a deposit's is positive, a refund's negative) minus what's been
 *  taken from it onto a bill (`bill_allocations` rows with `source: 'advance'`; a negative
 *  such row — money returned to advance off a bill, from a cancel-to-advance or, from step 5,
 *  a credit note's overpaid excess — is handled by the same subtraction, since subtracting a
 *  negative adds it back). Always derived, never stored (P1 §1) — shared by billing's
 *  `useAdvancePaise` and the patient ledger's deposit/refund/account, so they all agree on
 *  what "the advance" means. HTTP-shaped twin of the real backend's advance.lib.ts. */
export function advanceBalanceOf(db: DbShape, clinicId: string, patientId: string): number {
  const depositsAndRefunds = db.receipts.filter((r) => r.clinicId === clinicId && r.patientId === patientId).reduce((s, r) => s + (r.advancePaise ?? 0), 0)
  const usedFromAdvance = db.billAllocations.filter((a) => a.clinicId === clinicId && a.patientId === patientId && a.source === 'advance').reduce((s, a) => s + a.amountPaise, 0)
  return depositsAndRefunds - usedFromAdvance
}

export function toRow(db: DbShape, v: Visit, now = new Date()): VisitRow {
  const patient = db.patients.find((p) => p.id === v.patientId)!
  const doctor = db.doctors.find((d) => d.id === v.doctorId)
  const dept = db.departments.find((d) => d.id === v.departmentId)
  const room = sessionsOn(db.schedules, v.doctorId, v.date)[0]?.room
  const until = v.calledAt ?? v.completedAt ?? now.toISOString()
  return {
    ...v,
    patient: brief(db, patient),
    doctorName: doctor?.name ?? '?',
    departmentName: dept?.name ?? '?',
    room,
    visitTypeLabel: label(db, v.clinicId, 'visitType', v.visitType),
    payerName: payerName(db, v.payerId),
    hasVitals: db.vitals.some((x) => x.visitId === v.id),
    triage: db.vitals.find((x) => x.visitId === v.id)?.extra?.triage ?? null,
    pendingCharges: db.orders.filter((o) => o.visitId === v.id && o.status === 'ordered').length,
    waitingMinutes: Math.max(0, dayjs(until).diff(dayjs(v.checkedInAt), 'minute')),
  }
}

/**
 * Lazy day-end jobs (real system: scheduled jobs).
 * - OPD-03: booked appointments whose session has ended become no-shows.
 * - Spec "Visit auto-close": open visits of earlier days close (in consultation → completed, else no-show).
 */
export function housekeeping(ctx: RequestContext, now = new Date()) {
  const clinicId = requireClinic(ctx)
  const today = todayIST(now)
  const hhmm = nowHHMM(now)
  const at = now.toISOString()
  for (const a of ctx.db.appointments) {
    if (a.clinicId !== clinicId || a.status !== 'booked') continue
    const session = sessionsOn(ctx.db.schedules, a.doctorId, a.date).find((s) => a.slot >= s.start && a.slot < s.end)
    const end = session?.end ?? '23:59'
    if (sessionEnded(a.date, end, today, hhmm)) {
      a.status = 'noShow'
      a.history.push({ at, by: 'system', action: 'Marked no-show: did not arrive by the end of the session' })
    }
  }
  for (const v of ctx.db.visits) {
    if (v.clinicId !== clinicId || v.date >= today || ['completed', 'cancelled', 'noShow'].includes(v.status)) continue
    // Casualty runs round the clock: an emergency visit stays open until the doctor completes it.
    if (v.emergency) continue
    const next = v.status === 'inConsultation' ? 'completed' : 'noShow'
    v.status = next
    v.history.push({ at, by: 'system', action: `Closed at day end as ${next === 'completed' ? 'completed' : 'no-show'}` })
  }
}

/** Price of a service for a visit (tariff engine) and the explanation. */
export function priceFor(db: DbShape, v: Pick<Visit, 'clinicId' | 'doctorId' | 'visitType' | 'payerId' | 'category' | 'date'>, serviceId: string) {
  const service = db.services.find((s) => s.id === serviceId)!
  const panel = v.payerId !== 'cash' ? db.panels.find((p) => p.id === v.payerId) : null
  return lookupPrice(
    { serviceId, doctorId: v.doctorId, visitType: v.visitType, payerId: v.payerId, patientCategory: v.category, date: v.date },
    service,
    db.tariffs.filter((t) => t.clinicId === v.clinicId),
    panel,
  )
}

export const consultServiceOf = (clinicId: string) => consultationServiceId(clinicId)

/** Age in whole years (for vitals ranges and display). */
export function ageYears(dob: string, today = todayIST()): number {
  return Math.max(0, dayjs(today).diff(dayjs(dob), 'year'))
}

/** The doctor linked to the user (for "my queue"). In preview, the previewed user's. */
export function myDoctorId(ctx: RequestContext): string | undefined {
  return (ctx.previewOf ?? ctx.user).doctorId
}

export function actorName(ctx: RequestContext) {
  return ctx.user.name
}

/** Active day-end close for a clinic/date, if any (Stage 6d: shared by billing + day-end). */
export function activeDayClose(db: DbShape, clinicId: string, date: string) {
  return db.dayCloses.find((d) => d.clinicId === clinicId && d.date === date && d.active) ?? null
}

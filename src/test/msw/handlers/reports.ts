/** HTTP-shaped twin of src/api/reports.ts's old mock logic (Stage 6e). */
import { http, type HttpHandler } from 'msw'
import dayjs from 'dayjs'
import { addDays, todayIST } from '@/lib/dates'
import type { Permission } from '@/auth/permissions'
import type { Bill, Visit } from '@/types/opd'
import { REPORTS, type MdDashboard, type ReportKey, type ReportQuery, type ReportResult, type ReportRow } from '@/types/reports'
import { ApiError } from '@/api/client'
import { requireClinic, requirePermission, type RequestContext } from '@/api/_server'
import { consultServiceOf, label, payerName } from './opdCommon.js'
import { authenticateFromRequest, respond, url } from './common.js'

const dateOf = (iso: string) => todayIST(new Date(iso))
const inRange = (d: string, q: ReportQuery) => d >= q.from && d <= q.to
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const mins = (a: string, b: string) => Math.max(0, dayjs(b).diff(dayjs(a), 'minute'))
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2)
}
const percentile = (xs: number[], p: number) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!
}
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0)
const days = (q: ReportQuery) => {
  const out: string[] = []
  for (let d = q.from; d <= q.to && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}
const short = (d: string) => dayjs(d).format('DD MMM')
const CLOSED = ['cancelled', 'noShow']
// Fixed categorical order (validated: CVD-safe adjacent pairs); a fifth mode folds into the table.
const COLORS = ['teal.6', 'blue.6', 'orange.6', 'grape.6']

function validateQuery(q: ReportQuery) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(q.from) || !/^\d{4}-\d{2}-\d{2}$/.test(q.to) || q.from > q.to) throw new ApiError(400, 'invalid', 'Choose a valid date range.')
  if (dayjs(q.to).diff(dayjs(q.from), 'day') > 366) throw new ApiError(400, 'invalid', 'Choose a range of one year or less.')
}

function scope(ctx: RequestContext, q: ReportQuery) {
  const clinicId = requireClinic(ctx)
  const doctors = ctx.db.doctors.filter((d) => d.clinicId === clinicId)
  const depts = ctx.db.departments.filter((d) => d.clinicId === clinicId)
  const visitOk = (v: Visit) => v.clinicId === clinicId && (!q.doctorId || v.doctorId === q.doctorId) && (!q.departmentId || v.departmentId === q.departmentId)
  const visits = ctx.db.visits.filter((v) => visitOk(v) && inRange(v.date, q))
  const visitById = new Map(ctx.db.visits.filter((v) => v.clinicId === clinicId).map((v) => [v.id, v]))
  const billOk = (b: Bill) => {
    const v = visitById.get(b.visitId)
    return !!v && visitOk(v)
  }
  const doctorName = (id: string) => doctors.find((d) => d.id === id)?.name ?? '?'
  const deptName = (id: string) => depts.find((d) => d.id === id)?.name ?? '?'
  return { clinicId, doctors, depts, visits, visitById, billOk, doctorName, deptName }
}

function result(ctx: RequestContext, key: ReportKey, q: ReportQuery, r: Omit<ReportResult, 'key' | 'title' | 'query' | 'generatedAt' | 'clinicName'>): ReportResult {
  return { key, title: REPORTS.find((x) => x.key === key)!.title, query: q, generatedAt: new Date().toISOString(), clinicName: ctx.db.clinics.find((c) => c.id === requireClinic(ctx))!.name, ...r }
}

/* ---------- 1. Footfall ---------- */
function footfall(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const seen = s.visits.filter((v) => !CLOSED.includes(v.status))
  const kind = (v: Visit) => (v.emergency ? 'emergency' : v.visitType === 'new' ? 'new' : v.visitType === 'freeFollowUp' ? 'freeFollowUp' : 'followUp')
  const byDoc = new Map<string, ReportRow>()
  for (const v of seen) {
    const row = byDoc.get(v.doctorId) ?? { doctor: s.doctorName(v.doctorId), department: s.deptName(v.departmentId), new: 0, followUp: 0, freeFollowUp: 0, emergency: 0, total: 0, share: 0 }
    row[kind(v)] = (row[kind(v)] as number) + 1
    row.total = (row.total as number) + 1
    byDoc.set(v.doctorId, row)
  }
  const rows = [...byDoc.values()].sort((a, b) => (b.total as number) - (a.total as number))
  for (const r of rows) r.share = pct(r.total as number, seen.length)
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const dayList = days(q)
  return result(ctx, 'footfall', q, {
    tiles: [
      { label: 'Patients', value: seen.length, format: 'int' },
      { label: 'New', value: sum('new'), format: 'int', hint: `${pct(sum('new'), seen.length)}%` },
      { label: 'Follow-up (paid + free)', value: sum('followUp') + sum('freeFollowUp'), format: 'int' },
      { label: 'Average per day', value: Math.round(seen.length / Math.max(1, dayList.length)), format: 'int' },
    ],
    chartTitle: 'Patients per day',
    chart: {
      kind: 'stacked',
      dataKey: 'day',
      format: 'int',
      series: [
        { name: 'new', label: 'New', color: 'teal.6' },
        { name: 'followUp', label: 'Follow-up', color: 'blue.6' },
        { name: 'emergency', label: 'Emergency', color: 'orange.6' },
      ],
      data: dayList.map((d) => {
        const vs = seen.filter((v) => v.date === d)
        return { day: short(d), new: vs.filter((v) => kind(v) === 'new').length, followUp: vs.filter((v) => kind(v).startsWith('f')).length, emergency: vs.filter((v) => v.emergency).length }
      }),
    },
    columns: [
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'department', label: 'Department', format: 'text' },
      { key: 'new', label: 'New', format: 'int' },
      { key: 'followUp', label: 'Follow-up', format: 'int' },
      { key: 'freeFollowUp', label: 'Free follow-up', format: 'int' },
      { key: 'emergency', label: 'Emergency', format: 'int' },
      { key: 'total', label: 'Total', format: 'int' },
      { key: 'share', label: 'Share', format: 'pct' },
    ],
    rows,
    totals: { doctor: 'Total', department: '', new: sum('new'), followUp: sum('followUp'), freeFollowUp: sum('freeFollowUp'), emergency: sum('emergency'), total: seen.length, share: seen.length ? 100 : 0 },
    note: 'Cancelled visits and no-shows are not counted.',
  })
}

/* ---------- 2. Collection ---------- */
function collection(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const bills = new Map(ctx.db.bills.filter((b) => b.clinicId === s.clinicId).map((b) => [b.id, b]))
  // A receipt with no billId (an advance deposit/refund — P1) has no bill to scope by; those
  // don't exist yet in this mock seed, but guard rather than assume every receipt has one.
  const receipts = ctx.db.receipts.filter((r) => r.clinicId === s.clinicId && inRange(dateOf(r.at), q) && r.billId !== null && s.billOk(bills.get(r.billId)!))
  const modes = [...new Set(receipts.flatMap((r) => r.lines.map((l) => l.mode)))].sort((a, b) => (a === 'cash' ? -1 : b === 'cash' ? 1 : a.localeCompare(b)))
  const modeLabel = (m: string) => label(ctx.db, s.clinicId, 'paymentMode', m)
  const byCashier = new Map<string, ReportRow>()
  for (const r of receipts) {
    const row = byCashier.get(r.receivedBy) ?? { cashier: r.receivedByName, receipts: 0, ...Object.fromEntries(modes.map((m) => [m, 0])), refunds: 0, net: 0 }
    if (r.kind === 'refund') row.refunds = (row.refunds as number) + -r.totalPaise
    else row.receipts = (row.receipts as number) + 1
    for (const l of r.lines) if (l.amountPaise > 0) row[l.mode] = (row[l.mode] as number) + l.amountPaise
    row.net = (row.net as number) + r.totalPaise
    byCashier.set(r.receivedBy, row)
  }
  const rows = [...byCashier.values()].sort((a, b) => (b.net as number) - (a.net as number))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const dayList = days(q)
  return result(ctx, 'collection', q, {
    tiles: [
      { label: 'Net collected', value: sum('net'), format: 'inr' },
      ...modes.slice(0, 3).map((m) => ({ label: modeLabel(m), value: sum(m), format: 'inr' as const, hint: `${pct(sum(m), sum('net') + sum('refunds'))}%` })),
      { label: 'Refunds', value: sum('refunds'), format: 'inr' },
    ],
    chartTitle: 'Collection per day',
    chart: {
      kind: 'stacked',
      dataKey: 'day',
      format: 'inr',
      series: modes.slice(0, COLORS.length).map((m, i) => ({ name: m, label: modeLabel(m), color: COLORS[i]! })),
      data: dayList.map((d) => {
        const rs = receipts.filter((r) => dateOf(r.at) === d && r.kind === 'payment')
        return { day: short(d), ...Object.fromEntries(modes.map((m) => [m, rs.flatMap((r) => r.lines).filter((l) => l.mode === m).reduce((t, l) => t + l.amountPaise, 0)])) }
      }),
    },
    columns: [
      { key: 'cashier', label: 'Cashier', format: 'text' },
      { key: 'receipts', label: 'Receipts', format: 'int' },
      ...modes.map((m) => ({ key: m, label: modeLabel(m), format: 'inr' as const })),
      { key: 'refunds', label: 'Refunds', format: 'inr' },
      { key: 'net', label: 'Net', format: 'inr' },
    ],
    rows,
    totals: { cashier: 'Total', receipts: sum('receipts'), ...Object.fromEntries(modes.map((m) => [m, sum(m)])), refunds: sum('refunds'), net: sum('net') },
    note: 'By the date the money was received. Panel amounts are billed to the panel and are not in this report.',
  })
}

/* ---------- 3. Doctor revenue ---------- */
function doctorRevenue(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const cons = consultServiceOf(s.clinicId)
  const bills = ctx.db.bills.filter((b) => b.clinicId === s.clinicId && b.status !== 'cancelled' && inRange(dateOf(b.createdAt), q) && s.billOk(b))
  type Acc = { doctor: string; department: string; consultation: number; tests: number; discount: number; gross: number; net: number; visits: Set<string> }
  const byDoc = new Map<string, Acc>()
  for (const b of bills) {
    const v = s.visitById.get(b.visitId)!
    const row = byDoc.get(v.doctorId) ?? { doctor: s.doctorName(v.doctorId), department: s.deptName(v.departmentId), consultation: 0, tests: 0, discount: 0, gross: 0, net: 0, visits: new Set<string>() }
    row.visits.add(v.id)
    for (const l of b.lines) {
      if (l.serviceId === cons) row.consultation += l.amountPaise
      else row.tests += l.amountPaise
    }
    const disc = b.discount && ['auto', 'approved'].includes(b.discount.status) ? b.discount.amountPaise : 0
    row.discount += disc
    row.gross += b.grossPaise
    row.net += b.grossPaise - disc
    byDoc.set(v.doctorId, row)
  }
  const rows: ReportRow[] = [...byDoc.values()]
    .map(({ visits, ...r }) => ({ ...r, patients: visits.size, perPatient: visits.size ? Math.round(r.net / visits.size) : 0 }))
    .sort((a, b) => (b.net as number) - (a.net as number))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  return result(ctx, 'doctorRevenue', q, {
    tiles: [
      { label: 'Net revenue', value: sum('net'), format: 'inr' },
      { label: 'Consultations', value: sum('consultation'), format: 'inr' },
      { label: 'Tests and procedures', value: sum('tests'), format: 'inr' },
      { label: 'Per patient', value: sum('patients') ? Math.round(sum('net') / sum('patients')) : 0, format: 'inr' },
    ],
    chartTitle: 'Net revenue by doctor',
    chart: { kind: 'bar', dataKey: 'doctor', format: 'inr', series: [{ name: 'net', label: 'Net revenue', color: 'teal.6' }], data: rows.map((r) => ({ doctor: String(r.doctor).replace('Dr. ', ''), net: r.net as number })) },
    columns: [
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'department', label: 'Department', format: 'text' },
      { key: 'patients', label: 'Patients billed', format: 'int' },
      { key: 'consultation', label: 'Consultation', format: 'inr' },
      { key: 'tests', label: 'Tests & procedures', format: 'inr' },
      { key: 'discount', label: 'Discounts', format: 'inr' },
      { key: 'net', label: 'Net', format: 'inr' },
      { key: 'perPatient', label: 'Per patient', format: 'inr' },
    ],
    rows,
    totals: { doctor: 'Total', department: '', patients: sum('patients'), consultation: sum('consultation'), tests: sum('tests'), discount: sum('discount'), net: sum('net'), perPatient: sum('patients') ? Math.round(sum('net') / sum('patients')) : 0 },
    note: 'Billed amounts (including the panel’s share), by bill date. Cancelled bills are left out.',
  })
}

/* ---------- 4. Appointments ---------- */
function appointments_(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const today = todayIST()
  const list = ctx.db.appointments.filter((a) => {
    if (a.clinicId !== s.clinicId || !inRange(a.date, q) || a.date > today) return false
    if (q.doctorId && a.doctorId !== q.doctorId) return false
    if (q.departmentId && ctx.db.doctors.find((d) => d.id === a.doctorId)?.departmentId !== q.departmentId) return false
    return true
  })
  const byDoc = new Map<string, ReportRow>()
  for (const a of list) {
    const doc = ctx.db.doctors.find((d) => d.id === a.doctorId)
    const row = byDoc.get(a.doctorId) ?? { doctor: doc?.name ?? '?', booked: 0, arrived: 0, noShow: 0, cancelled: 0, upcoming: 0, noShowRate: 0, cancelRate: 0 }
    row.booked = (row.booked as number) + 1
    const k = a.status === 'booked' ? 'upcoming' : a.status
    row[k] = (row[k] as number) + 1
    byDoc.set(a.doctorId, row)
  }
  const rows = [...byDoc.values()].sort((a, b) => (b.booked as number) - (a.booked as number))
  for (const r of rows) {
    r.noShowRate = pct(r.noShow as number, (r.arrived as number) + (r.noShow as number))
    r.cancelRate = pct(r.cancelled as number, r.booked as number)
  }
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const weeks = new Map<string, { arrived: number; noShow: number; cancelled: number; booked: number }>()
  for (const a of list) {
    const w = dayjs(a.date).startOf('week').add(1, 'day').format('YYYY-MM-DD')
    const x = weeks.get(w) ?? { arrived: 0, noShow: 0, cancelled: 0, booked: 0 }
    x.booked++
    if (a.status === 'arrived') x.arrived++
    if (a.status === 'noShow') x.noShow++
    if (a.status === 'cancelled') x.cancelled++
    weeks.set(w, x)
  }
  return result(ctx, 'appointments', q, {
    tiles: [
      { label: 'Appointments', value: sum('booked'), format: 'int' },
      { label: 'Arrived', value: sum('arrived'), format: 'int' },
      { label: 'No-show rate', value: pct(sum('noShow'), sum('arrived') + sum('noShow')), format: 'pct' },
      { label: 'Cancellation rate', value: pct(sum('cancelled'), sum('booked')), format: 'pct' },
    ],
    chartTitle: 'No-show and cancellation rate by week',
    chart: {
      kind: 'line',
      dataKey: 'week',
      format: 'pct',
      series: [
        { name: 'noShow', label: 'No-show %', color: 'blue.6' },
        { name: 'cancelled', label: 'Cancelled %', color: 'orange.6' },
      ],
      data: [...weeks.entries()].sort().map(([w, x]) => ({ week: `w/c ${short(w)}`, noShow: pct(x.noShow, x.arrived + x.noShow), cancelled: pct(x.cancelled, x.booked) })),
    },
    columns: [
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'booked', label: 'Booked', format: 'int' },
      { key: 'arrived', label: 'Arrived', format: 'int' },
      { key: 'noShow', label: 'No-show', format: 'int' },
      { key: 'cancelled', label: 'Cancelled', format: 'int' },
      { key: 'upcoming', label: 'Still booked', format: 'int' },
      { key: 'noShowRate', label: 'No-show rate', format: 'pct' },
      { key: 'cancelRate', label: 'Cancel rate', format: 'pct' },
    ],
    rows,
    totals: { doctor: 'Total', booked: sum('booked'), arrived: sum('arrived'), noShow: sum('noShow'), cancelled: sum('cancelled'), upcoming: sum('upcoming'), noShowRate: pct(sum('noShow'), sum('arrived') + sum('noShow')), cancelRate: pct(sum('cancelled'), sum('booked')) },
    note: 'No-show rate = no-shows ÷ (arrived + no-shows). Future appointments are left out.',
  })
}

/* ---------- 5. Waiting time ---------- */
function waitingTime(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const seen = s.visits.filter((v) => v.calledAt && !v.emergency)
  const waitOf = (v: Visit) => mins(v.checkedInAt, v.calledAt!)
  const all = seen.map(waitOf)
  const byDoc = new Map<string, number[]>()
  for (const v of seen) byDoc.set(v.doctorId, [...(byDoc.get(v.doctorId) ?? []), waitOf(v)])
  const rows: ReportRow[] = [...byDoc.entries()]
    .map(([id, xs]) => ({ doctor: s.doctorName(id), patients: xs.length, avg: avg(xs), median: median(xs), p90: percentile(xs, 90), over30: xs.filter((x) => x > 30).length, over30Pct: pct(xs.filter((x) => x > 30).length, xs.length) }))
    .sort((a, b) => b.avg - a.avg)
  const hours = Array.from({ length: 14 }, (_, i) => i + 8)
  const hourOf = (iso: string) => Number(dayjs(iso).tz('Asia/Kolkata').format('H'))
  return result(ctx, 'waitingTime', q, {
    tiles: [
      { label: 'Average wait', value: avg(all), format: 'min' },
      { label: 'Median', value: median(all), format: 'min' },
      { label: '90% seen within', value: percentile(all, 90), format: 'min' },
      { label: 'Waited over 30 min', value: pct(all.filter((x) => x > 30).length, all.length), format: 'pct' },
    ],
    chartTitle: 'Average wait by hour of check-in',
    chart: {
      kind: 'bar',
      dataKey: 'hour',
      format: 'min',
      series: [{ name: 'avg', label: 'Average wait (min)', color: 'teal.6' }],
      data: hours.map((h) => ({ hour: `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`, avg: avg(seen.filter((v) => hourOf(v.checkedInAt) === h).map(waitOf)) })),
    },
    columns: [
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'patients', label: 'Patients', format: 'int' },
      { key: 'avg', label: 'Average', format: 'min' },
      { key: 'median', label: 'Median', format: 'min' },
      { key: 'p90', label: '90th percentile', format: 'min' },
      { key: 'over30', label: 'Over 30 min', format: 'int' },
      { key: 'over30Pct', label: 'Over 30 min %', format: 'pct' },
    ],
    rows,
    totals: { doctor: 'All doctors', patients: all.length, avg: avg(all), median: median(all), p90: percentile(all, 90), over30: all.filter((x) => x > 30).length, over30Pct: pct(all.filter((x) => x > 30).length, all.length) },
    note: 'From check-in to being called into the room. Casualty visits are left out.',
  })
}

/* ---------- 6. Discounts and cancelled bills ---------- */
function discounts(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const reasonLabel = (type: string, code?: string) => (code ? label(ctx.db, s.clinicId, type, code) : '')
  const bills = ctx.db.bills.filter((b) => b.clinicId === s.clinicId && inRange(dateOf(b.createdAt), q) && s.billOk(b))
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const rows: ReportRow[] = []
  for (const b of bills) {
    const v = s.visitById.get(b.visitId)!
    const base = { date: dateOf(b.createdAt), billNo: b.billNo, uhid: patient(b.patientId)?.uhid ?? '', patient: patient(b.patientId)?.name ?? '', doctor: s.doctorName(v.doctorId) }
    if (b.discount && ['auto', 'approved', 'pending'].includes(b.discount.status)) {
      rows.push({ ...base, type: b.discount.status === 'pending' ? 'Discount (waiting)' : 'Discount', reason: reasonLabel('discountReason', b.discount.reason), percent: b.discount.percent, amount: b.discount.amountPaise, by: b.discount.requestedByName, approvedBy: b.discount.decidedByName ?? (b.discount.status === 'auto' ? 'Within limit' : '') })
    }
    if (b.status === 'cancelled') rows.push({ ...base, type: 'Cancelled bill', reason: reasonLabel('cancelReason', b.cancelReason), percent: null, amount: b.grossPaise, by: b.cancelledBy ?? '', approvedBy: '' })
  }
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.billNo).localeCompare(String(a.billNo)))
  const disc = rows.filter((r) => r.type === 'Discount')
  const canc = rows.filter((r) => r.type === 'Cancelled bill')
  const byReason = new Map<string, number>()
  for (const r of disc) byReason.set(String(r.reason), (byReason.get(String(r.reason)) ?? 0) + (r.amount as number))
  return result(ctx, 'discounts', q, {
    tiles: [
      { label: 'Discounts given', value: disc.reduce((t, r) => t + (r.amount as number), 0), format: 'inr', hint: `${disc.length} bills` },
      { label: 'Approved above the limit', value: disc.filter((r) => r.approvedBy && r.approvedBy !== 'Within limit').length, format: 'int' },
      { label: 'Cancelled bills', value: canc.length, format: 'int' },
      { label: 'Cancelled amount', value: canc.reduce((t, r) => t + (r.amount as number), 0), format: 'inr' },
    ],
    chartTitle: 'Discount by reason',
    chart: { kind: 'bar', dataKey: 'reason', format: 'inr', series: [{ name: 'amount', label: 'Discount', color: 'teal.6' }], data: [...byReason.entries()].map(([reason, amount]) => ({ reason, amount })).sort((a, b) => b.amount - a.amount) },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'type', label: 'Type', format: 'text' },
      { key: 'reason', label: 'Reason', format: 'text' },
      { key: 'percent', label: '%', format: 'pct' },
      { key: 'amount', label: 'Amount', format: 'inr' },
      { key: 'by', label: 'Asked / cancelled by', format: 'text' },
      { key: 'approvedBy', label: 'Approved by', format: 'text' },
    ],
    rows,
    note: '“Within limit” = inside the cashier’s role discount limit, so no approval was needed.',
  })
}

/* ---------- 7. Top diagnoses ---------- */
function diagnoses(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const ids = new Set(s.visits.filter((v) => !CLOSED.includes(v.status)).map((v) => v.id))
  const notes = ctx.db.notes.filter((n) => ids.has(n.visitId) && n.diagnoses.length)
  const counts = new Map<string, { code: string; name: string; count: number; depts: Map<string, number> }>()
  for (const n of notes) {
    const v = s.visitById.get(n.visitId)!
    for (const d of n.diagnoses) {
      const c = counts.get(d.code) ?? { code: d.code, name: d.name, count: 0, depts: new Map() }
      c.count++
      c.depts.set(v.departmentId, (c.depts.get(v.departmentId) ?? 0) + 1)
      counts.set(d.code, c)
    }
  }
  const top = [...counts.values()].sort((a, b) => b.count - a.count)
  const rows: ReportRow[] = top.slice(0, 30).map((c, i) => ({
    rank: i + 1,
    code: c.code,
    name: c.name,
    count: c.count,
    share: pct(c.count, notes.length),
    department: s.deptName([...c.depts.entries()].sort((a, b) => b[1] - a[1])[0]![0]),
  }))
  return result(ctx, 'diagnoses', q, {
    tiles: [
      { label: 'Visits with a diagnosis', value: notes.length, format: 'int' },
      { label: 'Different diagnoses', value: counts.size, format: 'int' },
      { label: `Most common: ${top[0]?.code ?? '—'}`, value: top[0]?.count ?? 0, format: 'int', hint: top[0]?.name },
      { label: 'Top 10 share', value: pct(top.slice(0, 10).reduce((t, c) => t + c.count, 0), notes.length), format: 'pct' },
    ],
    chartTitle: 'Top 10 diagnoses',
    chart: { kind: 'bar', dataKey: 'code', format: 'int', series: [{ name: 'count', label: 'Visits', color: 'teal.6' }], data: top.slice(0, 10).map((c) => ({ code: c.code, count: c.count })) },
    columns: [
      { key: 'rank', label: '#', format: 'int' },
      { key: 'code', label: 'ICD-10', format: 'text' },
      { key: 'name', label: 'Diagnosis', format: 'text' },
      { key: 'count', label: 'Visits', format: 'int' },
      { key: 'share', label: 'Share', format: 'pct' },
      { key: 'department', label: 'Mostly in', format: 'text' },
    ],
    rows,
    note: 'Share = visits with this diagnosis ÷ visits with any diagnosis. A visit can have more than one diagnosis.',
  })
}

/* ---------- 8. OPD bill register (P1 §7) ---------- */
function billRegister(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const bills = ctx.db.bills.filter((b) => b.clinicId === s.clinicId && inRange(dateOf(b.createdAt), q) && s.billOk(b))
  const rows: ReportRow[] = bills.map((b) => {
    const v = s.visitById.get(b.visitId)!
    const discountPaise = b.discount && ['auto', 'approved'].includes(b.discount.status) ? b.discount.amountPaise : 0
    // BUG-039: a bill has a patient share and a panel share; 'paid' is the patient's part only.
    const cancelled = b.status === 'cancelled'
    const panelShare = cancelled ? 0 : b.panelPaise
    const patientNet = b.patientNetPaise + (b.adjustmentPaise ?? 0)
    const net = patientNet + panelShare
    const patientBalance = cancelled ? 0 : patientNet - b.paidPaise
    return {
      date: dateOf(b.createdAt),
      billNo: b.billNo,
      uhid: patient(b.patientId)?.uhid ?? '',
      patient: patient(b.patientId)?.name ?? '',
      doctor: s.doctorName(v.doctorId),
      gross: b.grossPaise,
      panel: panelShare,
      patientShare: b.patientGrossPaise,
      discount: discountPaise,
      notes: b.adjustmentPaise ?? 0,
      net,
      paid: b.paidPaise,
      patientBalance,
      panelDue: panelShare,
      balance: patientBalance,
      status: b.status,
    }
  })
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.billNo).localeCompare(String(a.billNo)))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const byStatus = new Map<string, number>()
  for (const r of rows) byStatus.set(String(r.status), (byStatus.get(String(r.status)) ?? 0) + 1)
  return result(ctx, 'billRegister', q, {
    tiles: [
      { label: 'Bills', value: rows.length, format: 'int' },
      { label: 'Gross', value: sum('gross'), format: 'inr' },
      { label: 'Net', value: sum('net'), format: 'inr' },
      { label: 'Patient outstanding', value: sum('patientBalance'), format: 'inr' },
      { label: 'Panel due', value: sum('panelDue'), format: 'inr' },
    ],
    chartTitle: 'Bills by status',
    chart: { kind: 'bar', dataKey: 'status', format: 'int', series: [{ name: 'count', label: 'Bills', color: 'teal.6' }], data: [...byStatus.entries()].map(([status, count]) => ({ status, count })) },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'gross', label: 'Gross', format: 'inr' },
      { key: 'panel', label: 'Panel share', format: 'inr' },
      { key: 'patientShare', label: 'Patient share', format: 'inr' },
      { key: 'discount', label: 'Discount', format: 'inr' },
      { key: 'notes', label: 'Notes', format: 'inr' },
      { key: 'net', label: 'Net', format: 'inr' },
      { key: 'paid', label: 'Paid by patient', format: 'inr' },
      { key: 'patientBalance', label: 'Patient balance', format: 'inr' },
      { key: 'panelDue', label: 'Panel due', format: 'inr' },
      { key: 'status', label: 'Status', format: 'text' },
    ],
    rows,
    totals: { billNo: 'Total', gross: sum('gross'), panel: sum('panel'), patientShare: sum('patientShare'), discount: sum('discount'), notes: sum('notes'), net: sum('net'), paid: sum('paid'), patientBalance: sum('patientBalance'), panelDue: sum('panelDue') },
    note: 'By bill date. Net = patient share + panel share. "Paid by patient" is the patient’s own part only; what the panel owes is the panel due, shown separately. "Notes" = net effect of approved credit/debit notes. A cancelled bill always shows a zero balance and a zero panel due.',
  })
}

/* ---------- 9. Bill collection detail (P1 §7) ---------- */
function billCollectionDetail(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const bills = new Map(ctx.db.bills.filter((b) => b.clinicId === s.clinicId).map((b) => [b.id, b]))
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const allocs = ctx.db.billAllocations.filter((a) => a.clinicId === s.clinicId && inRange(dateOf(a.createdAt), q) && s.billOk(bills.get(a.billId)!))
  const receiptsById = new Map(ctx.db.receipts.map((r) => [r.id, r]))
  const rows: ReportRow[] = allocs.map((a) => {
    const b = bills.get(a.billId)!
    const v = s.visitById.get(b.visitId)!
    return {
      date: dateOf(a.createdAt),
      billNo: b.billNo,
      uhid: patient(a.patientId)?.uhid ?? '',
      patient: patient(a.patientId)?.name ?? '',
      doctor: s.doctorName(v.doctorId),
      source: a.source === 'advance' ? 'Advance' : 'Receipt',
      receiptNo: a.source === 'receipt' && a.receiptId ? (receiptsById.get(a.receiptId)?.receiptNo ?? '') : '',
      amount: a.amountPaise,
      reason: a.reason,
    }
  })
  rows.sort((x, y) => String(y.date).localeCompare(String(x.date)) || String(y.billNo).localeCompare(String(x.billNo)))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const fromReceipts = rows.filter((r) => r.source === 'Receipt').reduce((t, r) => t + (r.amount as number), 0)
  const fromAdvance = rows.filter((r) => r.source === 'Advance').reduce((t, r) => t + (r.amount as number), 0)
  return result(ctx, 'billCollectionDetail', q, {
    tiles: [
      { label: 'Allocations', value: rows.length, format: 'int' },
      { label: 'From receipts', value: fromReceipts, format: 'inr' },
      { label: 'From advance', value: fromAdvance, format: 'inr' },
      { label: 'Net to bills', value: sum('amount'), format: 'inr' },
    ],
    chartTitle: 'Allocated per day',
    chart: {
      kind: 'stacked',
      dataKey: 'day',
      format: 'inr',
      series: [
        { name: 'receipt', label: 'From receipts', color: COLORS[0]! },
        { name: 'advance', label: 'From advance', color: COLORS[1]! },
      ],
      data: days(q).map((d) => ({
        day: short(d),
        receipt: rows.filter((r) => r.date === d && r.source === 'Receipt').reduce((t, r) => t + (r.amount as number), 0),
        advance: rows.filter((r) => r.date === d && r.source === 'Advance').reduce((t, r) => t + (r.amount as number), 0),
      })),
    },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'source', label: 'Source', format: 'text' },
      { key: 'receiptNo', label: 'Receipt', format: 'text' },
      { key: 'amount', label: 'Amount', format: 'inr' },
      { key: 'reason', label: 'Reason', format: 'text' },
    ],
    rows,
    totals: { billNo: 'Total', amount: sum('amount') },
    note: 'One row per allocation — a negative amount is money taken back off the bill, to advance or cash. By the date the allocation was made.',
  })
}

/* ---------- 10. Receipt-wise collection (P1 §7) ---------- */
function receiptCollection(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const bills = new Map(ctx.db.bills.filter((b) => b.clinicId === s.clinicId).map((b) => [b.id, b]))
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const receiptsInRange = ctx.db.receipts.filter((r) => r.clinicId === s.clinicId && inRange(dateOf(r.at), q))
  // Bill-tied receipts are scoped by doctor/department through their bill; an advance-only
  // receipt (deposit/refund) has no such attribution, so it's included regardless (P1 §7
  // design note — same reasoning as collection's panel-amount caveat).
  const receiptsFiltered = receiptsInRange.filter((r) => r.billId === null || s.billOk(bills.get(r.billId)!))
  const kindLabel = (k: string) => (k === 'payment' ? 'Payment' : k === 'advance' ? 'Advance deposit' : k === 'advanceRefund' ? 'Advance refund' : 'Refund')
  const rows: ReportRow[] = receiptsFiltered.map((r) => {
    const b = r.billId ? bills.get(r.billId) : undefined
    const pid = r.patientId ?? b?.patientId ?? ''
    return {
      date: dateOf(r.at),
      receiptNo: r.receiptNo,
      kind: kindLabel(r.kind),
      billNo: b?.billNo ?? '',
      uhid: patient(pid)?.uhid ?? '',
      patient: patient(pid)?.name ?? '',
      amount: r.totalPaise,
      mode: r.lines.map((l) => l.mode).join(', '),
      receivedBy: r.receivedByName,
    }
  })
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.receiptNo).localeCompare(String(a.receiptNo)))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const byKind = new Map<string, number>()
  for (const r of rows) byKind.set(String(r.kind), (byKind.get(String(r.kind)) ?? 0) + (r.amount as number))
  return result(ctx, 'receiptCollection', q, {
    tiles: [
      { label: 'Receipts', value: rows.length, format: 'int' },
      { label: 'Net amount', value: sum('amount'), format: 'inr' },
      { label: 'Payments', value: rows.filter((r) => r.kind === 'Payment').length, format: 'int' },
      { label: 'Refunds', value: rows.filter((r) => r.kind === 'Refund' || r.kind === 'Advance refund').length, format: 'int' },
    ],
    chartTitle: 'Amount by kind',
    chart: { kind: 'bar', dataKey: 'kind', format: 'inr', series: [{ name: 'amount', label: 'Amount', color: 'teal.6' }], data: [...byKind.entries()].map(([kind, amount]) => ({ kind, amount })) },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'receiptNo', label: 'Receipt', format: 'text' },
      { key: 'kind', label: 'Kind', format: 'text' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'amount', label: 'Amount', format: 'inr' },
      { key: 'mode', label: 'Mode', format: 'text' },
      { key: 'receivedBy', label: 'Received by', format: 'text' },
    ],
    rows,
    totals: { receiptNo: 'Total', amount: sum('amount') },
    note: 'One row per receipt — payment, advance deposit, refund or advance refund alike. An advance deposit/refund has no doctor or department, so it is always included regardless of those filters. By the date the money moved.',
  })
}

/* ---------- 11. Outstanding (P1 §7) ---------- */
function outstanding(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const asOf = q.to
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const bills = ctx.db.bills.filter((b) => b.clinicId === s.clinicId && b.status !== 'cancelled' && s.billOk(b) && dateOf(b.createdAt) <= asOf)
  interface Acc {
    uhid: string
    patient: string
    bills: number
    d0_30: number
    d31_60: number
    d61_90: number
    d90plus: number
    total: number
    oldest: string
  }
  const byPatient = new Map<string, Acc>()
  for (const b of bills) {
    const balance = b.patientNetPaise + (b.adjustmentPaise ?? 0) - b.paidPaise
    if (balance <= 0) continue
    const billDate = dateOf(b.createdAt)
    const ageDays = dayjs(asOf).diff(dayjs(billDate), 'day')
    const row = byPatient.get(b.patientId) ?? { uhid: patient(b.patientId)?.uhid ?? '', patient: patient(b.patientId)?.name ?? '', bills: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, total: 0, oldest: billDate }
    const bucket: keyof Acc = ageDays <= 30 ? 'd0_30' : ageDays <= 60 ? 'd31_60' : ageDays <= 90 ? 'd61_90' : 'd90plus'
    ;(row[bucket] as number) += balance
    row.total += balance
    row.bills += 1
    if (billDate < row.oldest) row.oldest = billDate
    byPatient.set(b.patientId, row)
  }
  const rows: ReportRow[] = [...byPatient.values()].sort((a, b) => b.total - a.total).map((r) => ({ ...r }))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  return result(ctx, 'outstanding', q, {
    tiles: [
      { label: 'Outstanding', value: sum('total'), format: 'inr' },
      { label: 'Patients', value: rows.length, format: 'int' },
      { label: '90+ days', value: sum('d90plus'), format: 'inr' },
      { label: 'Bills unpaid', value: sum('bills'), format: 'int' },
    ],
    chartTitle: 'Outstanding by age',
    chart: {
      kind: 'bar',
      dataKey: 'bucket',
      format: 'inr',
      series: [{ name: 'amount', label: 'Outstanding', color: 'teal.6' }],
      data: [
        { bucket: '0–30 days', amount: sum('d0_30') },
        { bucket: '31–60 days', amount: sum('d31_60') },
        { bucket: '61–90 days', amount: sum('d61_90') },
        { bucket: '90+ days', amount: sum('d90plus') },
      ],
    },
    columns: [
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'bills', label: 'Unpaid bills', format: 'int' },
      { key: 'd0_30', label: '0–30 days', format: 'inr' },
      { key: 'd31_60', label: '31–60 days', format: 'inr' },
      { key: 'd61_90', label: '61–90 days', format: 'inr' },
      { key: 'd90plus', label: '90+ days', format: 'inr' },
      { key: 'total', label: 'Total', format: 'inr' },
      { key: 'oldest', label: 'Oldest bill', format: 'date' },
    ],
    rows,
    totals: { patient: 'Total', bills: sum('bills'), d0_30: sum('d0_30'), d31_60: sum('d31_60'), d61_90: sum('d61_90'), d90plus: sum('d90plus'), total: sum('total') },
    note: 'A snapshot as of the range’s "to" date — bills created after it are left out, and age is counted from each bill’s date to it. Balances are each bill’s current recorded figures, not a dated ledger, so a note or payment made after that date is already reflected.',
  })
}

/* ---------- 12. Advance utilization (P1 §7) ---------- */
function advanceUtilization(ctx: RequestContext, q: ReportQuery): ReportResult {
  const clinicId = requireClinic(ctx)
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  // Advance deposits/refunds and advance-sourced allocations carry no doctor/department, so
  // this report (unlike every other one) is not scoped by those filters (P1 §7 design note).
  const receiptsInRange = ctx.db.receipts.filter((r) => r.clinicId === clinicId && inRange(dateOf(r.at), q) && (r.advancePaise ?? 0) !== 0 && r.patientId)
  const allocsInRange = ctx.db.billAllocations.filter((a) => a.clinicId === clinicId && inRange(dateOf(a.createdAt), q) && a.source === 'advance')
  const patientIds = [...new Set([...receiptsInRange.map((r) => r.patientId as string), ...allocsInRange.map((a) => a.patientId)])]
  const allReceiptsFor = (pid: string) => ctx.db.receipts.filter((r) => r.clinicId === clinicId && r.patientId === pid)
  const allAllocsFor = (pid: string) => ctx.db.billAllocations.filter((a) => a.clinicId === clinicId && a.patientId === pid && a.source === 'advance')
  const rows: ReportRow[] = patientIds.map((patientId) => {
    const deposits = receiptsInRange.filter((r) => r.patientId === patientId && (r.advancePaise ?? 0) > 0).reduce((t, r) => t + (r.advancePaise ?? 0), 0)
    const refunded = receiptsInRange.filter((r) => r.patientId === patientId && (r.advancePaise ?? 0) < 0).reduce((t, r) => t - (r.advancePaise ?? 0), 0)
    const used = allocsInRange.filter((a) => a.patientId === patientId).reduce((t, a) => t + a.amountPaise, 0)
    // All-time balance (not range-limited — a balance is inherently a running total to date),
    // replicating advanceBalanceOf's formula (deposits+refunds − used-from-advance, P1 §3.4).
    const depositsAll = allReceiptsFor(patientId).reduce((t, r) => t + (r.advancePaise ?? 0), 0)
    const usedAll = allAllocsFor(patientId).reduce((t, a) => t + a.amountPaise, 0)
    const balance = depositsAll - usedAll
    return { uhid: patient(patientId)?.uhid ?? '', patient: patient(patientId)?.name ?? '', deposits, used, refunded, balance }
  })
  rows.sort((a, b) => (b.balance as number) - (a.balance as number))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  return result(ctx, 'advanceUtilization', q, {
    tiles: [
      { label: 'Deposits', value: sum('deposits'), format: 'inr' },
      { label: 'Used', value: sum('used'), format: 'inr' },
      { label: 'Refunded', value: sum('refunded'), format: 'inr' },
      { label: 'Balance held', value: sum('balance'), format: 'inr' },
    ],
    chartTitle: 'Balance by patient (top 10)',
    chart: { kind: 'bar', dataKey: 'patient', format: 'inr', series: [{ name: 'balance', label: 'Balance', color: 'teal.6' }], data: rows.slice(0, 10).map((r) => ({ patient: String(r.patient), balance: r.balance as number })) },
    columns: [
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'deposits', label: 'Deposits', format: 'inr' },
      { key: 'used', label: 'Used', format: 'inr' },
      { key: 'refunded', label: 'Refunded', format: 'inr' },
      { key: 'balance', label: 'Balance', format: 'inr' },
    ],
    rows,
    totals: { patient: 'Total', deposits: sum('deposits'), used: sum('used'), refunded: sum('refunded'), balance: sum('balance') },
    note: 'Deposits, used and refunded are within the chosen range; balance is the patient’s current advance balance, all time. Doctor and department filters don’t apply here — advance money isn’t tied to either.',
  })
}

/* ---------- 13. Credit/debit note report (P1 §7) ---------- */
function creditDebitNotes(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const bills = new Map(ctx.db.bills.filter((b) => b.clinicId === s.clinicId).map((b) => [b.id, b]))
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const notes = ctx.db.billNotes.filter((n) => n.clinicId === s.clinicId && inRange(dateOf(n.createdAt), q) && s.billOk(bills.get(n.billId)!))
  const rows: ReportRow[] = notes.map((n) => {
    const b = bills.get(n.billId)!
    const v = s.visitById.get(b.visitId)!
    return {
      date: dateOf(n.createdAt),
      noteNo: n.noteNo,
      billNo: b.billNo,
      uhid: patient(n.patientId)?.uhid ?? '',
      patient: patient(n.patientId)?.name ?? '',
      doctor: s.doctorName(v.doctorId),
      kind: n.kind === 'credit' ? 'Credit' : 'Debit',
      reason: n.reason,
      amount: n.patientPaise,
      status: n.status,
      requestedBy: n.requestedByName,
      decidedBy: n.decidedByName ?? '',
    }
  })
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.noteNo).localeCompare(String(a.noteNo)))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const credit = rows.filter((r) => r.kind === 'Credit')
  const debit = rows.filter((r) => r.kind === 'Debit')
  return result(ctx, 'creditDebitNotes', q, {
    tiles: [
      { label: 'Notes', value: rows.length, format: 'int' },
      { label: 'Credit notes', value: credit.reduce((t, r) => t + (r.amount as number), 0), format: 'inr', hint: `${credit.length} notes` },
      { label: 'Debit notes', value: debit.reduce((t, r) => t + (r.amount as number), 0), format: 'inr', hint: `${debit.length} notes` },
      { label: 'Awaiting approval', value: rows.filter((r) => r.status === 'pending').length, format: 'int' },
    ],
    chartTitle: 'Notes by kind',
    chart: {
      kind: 'bar',
      dataKey: 'kind',
      format: 'inr',
      series: [{ name: 'amount', label: 'Amount', color: 'teal.6' }],
      data: [
        { kind: 'Credit', amount: credit.reduce((t, r) => t + (r.amount as number), 0) },
        { kind: 'Debit', amount: debit.reduce((t, r) => t + (r.amount as number), 0) },
      ],
    },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'noteNo', label: 'Note', format: 'text' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'doctor', label: 'Doctor', format: 'text' },
      { key: 'kind', label: 'Kind', format: 'text' },
      { key: 'reason', label: 'Reason', format: 'text' },
      { key: 'amount', label: 'Amount', format: 'inr' },
      { key: 'status', label: 'Status', format: 'text' },
      { key: 'requestedBy', label: 'Asked by', format: 'text' },
      { key: 'decidedBy', label: 'Approved by', format: 'text' },
    ],
    rows,
    totals: { noteNo: 'Total', amount: sum('amount') },
    note: 'Amount is the note’s effect on the patient share (a credit note reduces it, a debit note adds to it) — always shown as a positive figure here; "kind" says which way. By the date the note was raised, whatever its approval status.',
  })
}

/* ---------- 14. Refund details (P1 §7) ---------- */
function refundDetails(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const bills = new Map(ctx.db.bills.filter((b) => b.clinicId === s.clinicId).map((b) => [b.id, b]))
  const patient = (id: string) => ctx.db.patients.find((p) => p.id === id)
  const receiptsInRange = ctx.db.receipts.filter((r) => r.clinicId === s.clinicId && inRange(dateOf(r.at), q))
  // A bill-cancellation refund is scoped by its bill's doctor/department; an advance refund
  // has neither, so it's always included regardless of those filters (same reasoning as
  // receiptCollection and advanceUtilization — P1 §7 design note).
  const refunds = receiptsInRange.filter((r) => (r.kind === 'refund' && s.billOk(bills.get(r.billId!)!)) || r.kind === 'advanceRefund')
  const rows: ReportRow[] = refunds.map((r) => {
    const b = r.billId ? bills.get(r.billId) : undefined
    const pid = r.patientId ?? b?.patientId ?? ''
    return {
      date: dateOf(r.at),
      receiptNo: r.receiptNo,
      kind: r.kind === 'refund' ? 'Bill cancellation' : 'Advance refund',
      billNo: b?.billNo ?? '',
      uhid: patient(pid)?.uhid ?? '',
      patient: patient(pid)?.name ?? '',
      amount: -r.totalPaise,
      mode: r.lines.map((l) => l.mode).join(', '),
      receivedBy: r.receivedByName,
    }
  })
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.receiptNo).localeCompare(String(a.receiptNo)))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const billCancel = rows.filter((r) => r.kind === 'Bill cancellation').reduce((t, r) => t + (r.amount as number), 0)
  const advRefund = rows.filter((r) => r.kind === 'Advance refund').reduce((t, r) => t + (r.amount as number), 0)
  return result(ctx, 'refundDetails', q, {
    tiles: [
      { label: 'Refunded', value: sum('amount'), format: 'inr', hint: `${rows.length} receipts` },
      { label: 'Bill cancellations', value: billCancel, format: 'inr' },
      { label: 'Advance refunds', value: advRefund, format: 'inr' },
      { label: 'Receipts', value: rows.length, format: 'int' },
    ],
    chartTitle: 'Refunds by kind',
    chart: {
      kind: 'bar',
      dataKey: 'kind',
      format: 'inr',
      series: [{ name: 'amount', label: 'Amount', color: 'orange.6' }],
      data: [
        { kind: 'Bill cancellation', amount: billCancel },
        { kind: 'Advance refund', amount: advRefund },
      ],
    },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'receiptNo', label: 'Receipt', format: 'text' },
      { key: 'kind', label: 'Kind', format: 'text' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'amount', label: 'Amount', format: 'inr' },
      { key: 'mode', label: 'Mode', format: 'text' },
      { key: 'receivedBy', label: 'Received by', format: 'text' },
    ],
    rows,
    totals: { receiptNo: 'Total', amount: sum('amount') },
    note: 'Every cash refund — a bill-cancellation refund or a standalone advance refund alike, shown as a positive amount. An advance refund has no doctor or department, so it’s always included regardless of those filters. By the date the money moved.',
  })
}

/* ---------- 15. Panel dues (P2 §6 open shares — BUG-039) ---------- */
function panelDues(ctx: RequestContext, q: ReportQuery): ReportResult {
  const s = scope(ctx, q)
  const panelName = (id: string) => ctx.db.panels.find((p) => p.id === id)?.name ?? '?'
  const bills = ctx.db.bills.filter((b) => b.clinicId === s.clinicId && b.status !== 'cancelled' && b.payerId !== 'cash' && b.panelPaise > 0 && s.billOk(b) && dateOf(b.createdAt) <= q.to)
  const rows: ReportRow[] = bills.map((b) => {
    const v = s.visitById.get(b.visitId)!
    const p = ctx.db.patients.find((x) => x.id === b.patientId)
    return {
      date: dateOf(b.createdAt),
      billNo: b.billNo,
      uhid: p?.uhid ?? '',
      patient: p?.name ?? '',
      panel: panelName(b.payerId),
      approvalNo: v.panelApprovalNo ?? '',
      panelShare: b.panelPaise,
      ageDays: Math.max(0, dayjs(q.to).diff(dayjs(dateOf(b.createdAt)), 'day')),
    }
  })
  rows.sort((a, b) => String(a.panel).localeCompare(String(b.panel)) || String(a.date).localeCompare(String(b.date)) || String(a.billNo).localeCompare(String(b.billNo)))
  const sum = (k: string) => rows.reduce((t, r) => t + (r[k] as number), 0)
  const byPanel = new Map<string, number>()
  for (const r of rows) byPanel.set(String(r.panel), (byPanel.get(String(r.panel)) ?? 0) + (r.panelShare as number))
  const oldest = rows.reduce((m, r) => Math.max(m, r.ageDays as number), 0)
  return result(ctx, 'panelDues', q, {
    tiles: [
      { label: 'Panel due', value: sum('panelShare'), format: 'inr', hint: `${rows.length} bills` },
      { label: 'Panels', value: byPanel.size, format: 'int' },
      { label: 'Oldest bill', value: oldest, format: 'int', hint: 'days' },
      { label: 'Over 30 days', value: rows.filter((r) => (r.ageDays as number) > 30).reduce((t, r) => t + (r.panelShare as number), 0), format: 'inr' },
    ],
    chartTitle: 'Panel due by panel',
    chart: {
      kind: 'bar',
      dataKey: 'panel',
      format: 'inr',
      series: [{ name: 'due', label: 'Panel due', color: 'grape.6' }],
      data: [...byPanel.entries()].map(([panel, due]) => ({ panel, due })).sort((a, b) => b.due - a.due),
    },
    columns: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'billNo', label: 'Bill', format: 'text' },
      { key: 'uhid', label: 'UHID', format: 'text' },
      { key: 'patient', label: 'Patient', format: 'text' },
      { key: 'panel', label: 'Panel', format: 'text' },
      { key: 'approvalNo', label: 'Approval no.', format: 'text' },
      { key: 'panelShare', label: 'Panel share', format: 'inr' },
      { key: 'ageDays', label: 'Age (days)', format: 'int' },
    ],
    rows,
    totals: { billNo: 'Total', panelShare: sum('panelShare') },
    note: 'The chart totals each panel. Every non-cancelled bill with a panel share, as of the range’s "to" date; age is counted from the bill date to it. Cancelled bills are left out. Panel invoices and settlements come later (P2).',
  })
}

const BUILDERS: Record<ReportKey, (ctx: RequestContext, q: ReportQuery) => ReportResult> = {
  footfall,
  collection,
  doctorRevenue,
  appointments: appointments_,
  waitingTime,
  discounts,
  diagnoses,
  billRegister,
  billCollectionDetail,
  receiptCollection,
  outstanding,
  advanceUtilization,
  creditDebitNotes,
  refundDetails,
  panelDues,
}

const REPORT_VIEW_PERMS = REPORTS.map((r) => `reports.${r.key}.view` as Permission)

function mdDashboard(ctx: RequestContext): MdDashboard {
  const clinicId = requireClinic(ctx)
  const today = todayIST()
  const visits = ctx.db.visits.filter((v) => v.clinicId === clinicId)
  const todays = visits.filter((v) => v.date === today)
  const seenToday = todays.filter((v) => !CLOSED.includes(v.status))
  const receiptsByDay = new Map<string, number>()
  for (const r of ctx.db.receipts) if (r.clinicId === clinicId) receiptsByDay.set(dateOf(r.at), (receiptsByDay.get(dateOf(r.at)) ?? 0) + r.totalPaise)
  const billsToday = ctx.db.bills.filter((b) => b.clinicId === clinicId && b.status !== 'cancelled' && dateOf(b.createdAt) === today)
  const waits = todays.filter((v) => v.calledAt && !v.emergency).map((v) => mins(v.checkedInAt, v.calledAt!))
  const doctorIds = [...new Set(todays.map((v) => v.doctorId))]
  const trendDays = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29))
  const visitsOn = (d: string) => visits.filter((v) => v.date === d && !CLOSED.includes(v.status)).length
  const sumRange = (from: number, to: number) => {
    let p = 0
    let rev = 0
    for (let i = from; i <= to; i++) {
      const d = addDays(today, -i)
      p += visitsOn(d)
      rev += receiptsByDay.get(d) ?? 0
    }
    return { p, rev }
  }
  const last = sumRange(0, 29)
  const prev = sumRange(30, 59)
  const change = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null)
  const since = addDays(today, -29)
  const recent = visits.filter((v) => v.date >= since && !CLOSED.includes(v.status))
  const payer = new Map<string, { payer: string; visits: number; grossPaise: number }>()
  for (const v of recent) {
    const key = v.payerId
    const x = payer.get(key) ?? { payer: payerName(ctx.db, key), visits: 0, grossPaise: 0 }
    x.visits++
    payer.set(key, x)
  }
  for (const b of ctx.db.bills) {
    const x = payer.get(b.payerId)
    if (x && b.clinicId === clinicId && b.status !== 'cancelled' && dateOf(b.createdAt) >= since) x.grossPaise += b.grossPaise
  }
  const recentIds = new Set(recent.map((v) => v.id))
  const dx = new Map<string, { code: string; name: string; count: number }>()
  for (const n of ctx.db.notes) if (recentIds.has(n.visitId)) for (const d of n.diagnoses) dx.set(d.code, { code: d.code, name: d.name, count: (dx.get(d.code)?.count ?? 0) + 1 })
  return {
    today: {
      patients: seenToday.length,
      newPatients: seenToday.filter((v) => v.visitType === 'new' && !v.emergency).length,
      followUps: seenToday.filter((v) => v.visitType !== 'new' && !v.emergency).length,
      emergencies: seenToday.filter((v) => v.emergency).length,
      waitingNow: todays.filter((v) => ['checkedIn', 'billed', 'vitalsDone'].includes(v.status)).length,
      inConsultationNow: todays.filter((v) => v.status === 'inConsultation').length,
      collectedPaise: receiptsByDay.get(today) ?? 0,
      panelDuesPaise: billsToday.reduce((t, b) => t + b.panelPaise, 0),
      discountsPaise: billsToday.reduce((t, b) => t + (b.discount && ['auto', 'approved'].includes(b.discount.status) ? b.discount.amountPaise : 0), 0),
      avgWaitMinutes: waits.length ? avg(waits) : null,
      noShows: todays.filter((v) => v.status === 'noShow').length + ctx.db.appointments.filter((a) => a.clinicId === clinicId && a.date === today && a.status === 'noShow').length,
    },
    doctors: doctorIds
      .map((id) => {
        const mine = todays.filter((v) => v.doctorId === id)
        const d = ctx.db.doctors.find((x) => x.id === id)!
        const w = mine.filter((v) => v.calledAt && !v.emergency).map((v) => mins(v.checkedInAt, v.calledAt!))
        return {
          doctorId: id,
          name: d.name,
          department: ctx.db.departments.find((x) => x.id === d.departmentId)?.name ?? '',
          waiting: mine.filter((v) => ['checkedIn', 'billed', 'vitalsDone'].includes(v.status)).length,
          inRoom: mine.filter((v) => v.status === 'inConsultation').length,
          done: mine.filter((v) => v.status === 'completed').length,
          avgWait: w.length ? avg(w) : null,
        }
      })
      .sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name)),
    trend: trendDays.map((d) => ({ date: d, patients: visitsOn(d), revenue: receiptsByDay.get(d) ?? 0 })),
    change: { patientsPct: change(last.p, prev.p), revenuePct: change(last.rev, prev.rev), patients30: last.p, revenue30Paise: last.rev },
    payerMix: [...payer.values()].sort((a, b) => b.visits - a.visits),
    topDiagnoses: [...dx.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  }
}

export const reportsHandlers: HttpHandler[] = [
  http.get(url('/reports/filters'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, [...REPORT_VIEW_PERMS, 'reports.mdDashboard.view'])
      const clinicId = requireClinic(ctx)
      return {
        doctors: ctx.db.doctors.filter((d) => d.clinicId === clinicId).map((d) => ({ id: d.id, name: d.name, departmentId: d.departmentId })),
        departments: ctx.db.departments.filter((d) => d.clinicId === clinicId && d.type === 'clinical').map((d) => ({ id: d.id, name: d.name })),
      }
    }),
  ),

  http.get(url('/reports/md-dashboard'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'reports.mdDashboard.view')
      return mdDashboard(ctx)
    }),
  ),

  http.get(url('/reports/:key'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      const key = params.key as string
      const builder = (BUILDERS as Record<string, (ctx: RequestContext, q: ReportQuery) => ReportResult>)[key]
      if (!builder) throw new ApiError(404, 'not_found', 'Unknown report.')
      requirePermission(ctx, `reports.${key}.view` as Permission)
      const search = new URL(request.url).searchParams
      const q: ReportQuery = { from: search.get('from') ?? '', to: search.get('to') ?? '', doctorId: search.get('doctorId') ?? undefined, departmentId: search.get('departmentId') ?? undefined }
      validateQuery(q)
      return builder(ctx, q)
    }),
  ),
]

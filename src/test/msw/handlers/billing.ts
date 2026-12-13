/** HTTP-shaped twin of src/api/billing.ts's old mock logic (Stage 6d). */
import { http, type HttpHandler } from 'msw'
import { todayIST } from '@/lib/dates'
import { checkDiscount, splitLines } from '@/lib/opd/billSplit'
import { nextBillNo, nextCreditNoteNo, nextDebitNoteNo, nextReceiptNo, nextToken, nextVisitNo } from '@/mock/numbers'
import type { SupervisorPinInput, User } from '@/types/auth'
import type { Bill, BillDetails, BillDetailsInput, BillDraftLine, BillLine, BillNote, BillNoteLine, CreditApproval, Receipt, Visit } from '@/types/opd'
import { cancelBillInputSchema, creditNoteInputSchema, debitNoteInputSchema, decideNoteInputSchema, payLaterInputSchema, paymentInputSchema } from '@/types/opd'
import { ApiError } from '@/api/client'
import { findInClinic, nowIso, notFound, requireClinic, requirePermission, validate, writeAudit, type RequestContext } from '@/api/_server'
import { activeDayClose, advanceBalanceOf, applyClearance, brief, consultServiceOf, label, payerName, priceFor, settingsOf, toRow } from './opdCommon.js'
import { authenticateFromRequest, respond, url } from './common.js'
import { refundNeedsSecond } from './selfApproval.js'
import { verifySupervisorCredentials } from './supervisorCredentials.js'

/** Highest discount % a user may give without approval: their own limit (13-Dec), or one an active role still carries. */
function discountLimitOf(ctx: RequestContext, user: Pick<User, 'roleIds' | 'discountLimitPercent'>): number {
  const roles = ctx.db.roles.filter((r) => user.roleIds.includes(r.id) && r.active)
  return Math.max(0, user.discountLimitPercent ?? 0, ...roles.map((r) => r.discountLimitPercent ?? 0))
}
const myLimit = (ctx: RequestContext) => discountLimitOf(ctx, ctx.user)

/** BUG-032/034 — the same two rules the backend applies at the counter. */
function selfApprovalOf(clinic: { opdSettings?: { singleUserMode?: boolean } } | undefined, requesterId: string, deciderId: string, reason: string | undefined) {
  if (requesterId !== deciderId) return
  if (clinic?.opdSettings?.singleUserMode && reason?.trim()) return
  throw new ApiError(403, 'self', clinic?.opdSettings?.singleUserMode ? 'Type a reason to decide your own request.' : 'Needs another approver or a supervisor PIN.')
}

/** Highest unapproved balance a user may leave outstanding/pay-later without approval
 *  (max over their active roles) — P1 §4/§5.1/§5.2. */
function outstandingLimitOf(ctx: RequestContext, user: Pick<User, 'roleIds'>): number {
  const roles = ctx.db.roles.filter((r) => user.roleIds.includes(r.id) && r.active)
  return Math.max(0, ...roles.map((r) => r.outstandingLimitPaise ?? 0))
}
const myOutstandingLimit = (ctx: RequestContext) => outstandingLimitOf(ctx, ctx.user)

/** Identity, not-self and permission checks shared by every on-the-spot supervisor approval
 *  (a discount above the cashier's limit, or an amount left outstanding/pay-later above it). */
/**
 * A supervisor's PIN, typed at the counter, approves a discount above the cashier's own
 * limit on the spot (OPD-05) — the alternative to leaving the bill pending for later approval.
 */
function verifySupervisorOverride(ctx: RequestContext, pct: number, input: SupervisorPinInput): { id: string; name: string } {
  const supervisor = verifySupervisorCredentials(ctx, input)
  const limit = discountLimitOf(ctx, supervisor)
  if (pct > limit) throw new ApiError(403, 'limit', `${supervisor.name}’s limit is ${limit}%.`, { pin: `${supervisor.name}’s limit is ${limit}%` })
  return { id: supervisor.id, name: supervisor.name }
}

/** Supervisor PIN check for leaving an amount outstanding/pay-later above the cashier's own
 *  limit (P1 §4: holding opd.billing.approve is what lets someone approve this, at any
 *  amount — unlike a discount override, there's no separate per-role outstanding ceiling on
 *  the approver themself). */
function verifySupervisorOutstandingOverride(ctx: RequestContext, input: SupervisorPinInput): { id: string; name: string } {
  const supervisor = verifySupervisorCredentials(ctx, input)
  return { id: supervisor.id, name: supervisor.name }
}

function categoryDiscount(ctx: RequestContext, category: string): { percent: number; label: string } {
  const item = ctx.db.valueListItems.find((v) => v.clinicId === ctx.clinicId && v.type === 'patientCategory' && v.code === category)
  return { percent: Number(item?.meta.discountPercent ?? 0), label: item?.label ?? category }
}

function consultationDue(ctx: RequestContext, v: Visit): boolean {
  if (v.consultPaid || v.waiveConsultation) return false
  const cons = consultServiceOf(v.clinicId)
  return !ctx.db.bills.some((b) => b.visitId === v.id && b.status !== 'cancelled' && b.lines.some((l) => l.serviceId === cons))
}

interface BillDraftInput {
  details?: BillDetailsInput
  lines: BillDraftLine[]
  discountPercent: number
  discountReason?: string
  supervisorOverride?: SupervisorPinInput
  /** A supervisor's PIN for a bill that would pass the panel's credit limit (BUG-043). */
  creditOverride?: SupervisorPinInput
}

interface BillPreview {
  lines: BillLine[]
  grossPaise: number
  panelPaise: number
  panelCredit: { panelName: string; openPaise: number; limitPaise: number; thisBillPaise: number; exceeded: boolean } | null
  patientGrossPaise: number
  discountPaise: number
  patientNetPaise: number
  discountNeedsApproval: boolean
  copayPercent: number
  copayPaise: number
}

function compute(ctx: RequestContext, v: Visit, draft: BillDraftInput): BillPreview {
  if (!draft.lines.length) throw new ApiError(400, 'invalid', 'Add at least one service.')
  const panel = v.payerId !== 'cash' ? (ctx.db.panels.find((p) => p.id === v.payerId) ?? null) : null
  const priced = draft.lines.map((d) => {
    const s = ctx.db.services.find((x) => x.id === d.serviceId && x.clinicId === v.clinicId && x.active)
    if (!s) throw new ApiError(400, 'invalid', 'A service on the bill is not available.')
    const qty = Math.max(1, Math.floor(d.qty || 1))
    let rate: number
    let note: string
    if (s.openPrice && d.ratePaise !== undefined) {
      if (d.ratePaise < 0) throw new ApiError(400, 'invalid', 'Rate cannot be negative.')
      rate = d.ratePaise
      note = 'Open price entered at the counter'
    } else {
      const p = priceFor(ctx.db, v, s.id)
      rate = p.amountPaise
      note = p.explanation
    }
    if (d.orderId && !ctx.db.orders.some((o) => o.id === d.orderId && o.visitId === v.id && o.status === 'ordered')) throw new ApiError(409, 'order', `${s.name} was already billed or cancelled.`)
    return { s, qty, rate, note, orderId: d.orderId }
  })
  const split = splitLines(
    priced.map((p) => ({ amountPaise: p.rate * p.qty, group: p.s.group, serviceId: p.s.id })),
    panel,
  )
  const lines: BillLine[] = priced.map((p, i) => ({
    id: crypto.randomUUID(),
    serviceId: p.s.id,
    code: p.s.code,
    name: p.s.id === consultServiceOf(v.clinicId) ? `Consultation – ${ctx.db.doctors.find((d) => d.id === v.doctorId)?.name} (${label(ctx.db, v.clinicId, 'visitType', v.visitType)})` : p.s.name,
    group: p.s.group,
    qty: p.qty,
    ratePaise: p.rate,
    amountPaise: p.rate * p.qty,
    panelPaise: split[i]!.panelPaise,
    patientPaise: split[i]!.patientPaise,
    orderId: p.orderId,
    priceNote: p.note,
  }))
  const grossPaise = lines.reduce((s, l) => s + l.amountPaise, 0)
  const panelPaise = lines.reduce((s, l) => s + l.panelPaise, 0)
  const patientGrossPaise = grossPaise - panelPaise
  const pct = Math.min(100, Math.max(0, draft.discountPercent || 0))
  const cat = categoryDiscount(ctx, v.category)
  const d = checkDiscount(patientGrossPaise, pct, Math.max(myLimit(ctx), cat.percent))
  const openPaise = panel ? ctx.db.bills.filter((b) => b.clinicId === v.clinicId && b.payerId === panel.id && b.status !== 'cancelled').reduce((t, b) => t + b.panelPaise, 0) : 0
  const limitPaise = panel?.contract.creditLimitPaise ?? 0
  return {
    lines,
    grossPaise,
    panelPaise,
    panelCredit: panel ? { panelName: panel.name, openPaise, limitPaise, thisBillPaise: panelPaise, exceeded: limitPaise > 0 && openPaise + panelPaise > limitPaise } : null,
    patientGrossPaise,
    discountPaise: d.amountPaise,
    patientNetPaise: patientGrossPaise - d.amountPaise,
    discountNeedsApproval: pct > 0 && d.needsApproval,
    copayPercent: panel?.coverage.copayPercent ?? 0,
    copayPaise: lines
      .filter((l) => !!panel && !(panel.coverage.excludedGroups as string[]).includes(l.group) && !(panel.coverage.excludedServiceIds ?? []).includes(l.serviceId))
      .reduce((s, l) => s + l.patientPaise, 0),
  }
}

/** Same as the backend's detailsOf: only the fields that apply. */
function detailsOf(d: BillDetailsInput): BillDetails {
  return {
    referralType: d.referralType,
    ...(d.referralType !== 'walkIn' && d.referredBy ? { referredBy: d.referredBy } : {}),
    ...(d.serviceType ? { serviceType: d.serviceType } : {}),
    dispatchMode: d.dispatchMode,
    ...(d.remarks ? { remarks: d.remarks } : {}),
  }
}

function checkDetails(d: BillDetailsInput | undefined) {
  if (d && d.referralType !== 'walkIn' && !d.referredBy?.trim()) throw new ApiError(400, 'invalid', 'Enter the referring doctor or hospital', { referredBy: 'Enter the referring doctor or hospital' })
}

interface DirectBillInput extends BillDraftInput {
  patientId: string
  payerId?: string
  panelApprovalNo?: string
  departmentId?: string
  doctorId?: string | null
}

/** Mirrors the backend's directVisit: checks, the hidden SELF doctor, an unsaved visit. */
function directVisit(ctx: RequestContext, input: DirectBillInput, withNumbers: boolean): { visit: Visit; pricingDoctorId: string; details: BillDetails } {
  const clinicId = requireClinic(ctx)
  const today = todayIST()
  const patient = findInClinic(ctx.db.patients, ctx, input.patientId, 'Patient')
  const payerId = input.payerId ?? 'cash'
  if (input.lines.some((l) => l.orderId)) throw new ApiError(400, 'invalid', "A direct bill cannot carry a doctor's order. Bill orders on their visit.")
  if (input.lines.some((l) => l.serviceId === consultServiceOf(clinicId))) throw new ApiError(400, 'invalid', 'A consultation is billed at check-in, not on a direct bill.')
  checkDetails(input.details)
  if (payerId !== 'cash') {
    const panel = ctx.db.panels.find((p) => p.id === payerId && p.clinicId === clinicId && p.active)
    if (!panel) throw new ApiError(400, 'invalid', 'Choose an active panel.', { payerId: 'Choose an active panel' })
    if (panel.contract.validTo < today) throw new ApiError(409, 'contract_expired', `${panel.name}'s contract ended on ${panel.contract.validTo}. Bill as cash or renew the contract.`, { payerId: 'Contract expired' })
    if (panel.requirements.priorApproval && !input.panelApprovalNo) throw new ApiError(400, 'approval', `${panel.name} needs a prior-approval number.`, { panelApprovalNo: 'Enter the approval number' })
  }
  const doctor = input.doctorId ? ctx.db.doctors.find((d) => d.id === input.doctorId && d.clinicId === clinicId && d.active) : undefined
  if (input.doctorId && !doctor) throw new ApiError(400, 'invalid', 'Choose an active doctor, or SELF.', { doctorId: 'Choose an active doctor' })
  const depts = ctx.db.departments.filter((d) => d.clinicId === clinicId && d.active)
  const department = input.departmentId ? depts.find((d) => d.id === input.departmentId) : doctor ? ctx.db.departments.find((d) => d.id === doctor.departmentId) : [...depts].sort((a, b) => a.name.localeCompare(b.name))[0]
  if (!department) throw new ApiError(400, 'invalid', 'Choose an active department.', { departmentId: 'Choose an active department' })
  if (doctor && doctor.departmentId !== department.id) throw new ApiError(400, 'invalid', `${doctor.name} is not in ${department.name}.`, { doctorId: 'Choose a doctor of this department' })
  let self = ctx.db.doctors.find((d) => d.clinicId === clinicId && (d.type as string) === 'self')
  if (!self) {
    const template = ctx.db.doctors.find((d) => d.clinicId === clinicId)!
    self = { ...template, id: crypto.randomUUID(), name: 'SELF', departmentId: department.id, qualification: '', council: '', registrationNo: 'SELF (no doctor)', feeNewPaise: 0, feeFollowUpPaise: 0, type: 'self' as never, mobile: undefined, userId: undefined, sortOrder: 9999, active: false }
    ctx.db.doctors.push(self)
  }
  const at = nowIso()
  const tokenNo = withNumbers ? nextToken(ctx.db, clinicId, self.id, today) : 0
  const visit: Visit = {
    id: crypto.randomUUID(),
    clinicId,
    visitNo: withNumbers ? nextVisitNo(ctx.db, clinicId, today) : '',
    patientId: patient.id,
    doctorId: self.id,
    departmentId: department.id,
    date: today,
    visitType: 'direct',
    payerId,
    category: patient.category,
    tokenNo,
    token: `D${tokenNo}`,
    priority: false,
    queueOrder: tokenNo,
    status: 'completed',
    consultPaid: true,
    panelApprovalNo: input.panelApprovalNo || undefined,
    waiveConsultation: true,
    checkedInAt: at,
    completedAt: at,
    history: [{ at, by: ctx.user.name, action: `Direct billing (no check-in)${doctor ? `, doctor ${doctor.name}` : ', SELF'}` }],
  }
  const details: BillDetails = { ...detailsOf(input.details ?? { referralType: 'walkIn', dispatchMode: 'handOver' }), departmentName: department.name, doctorName: doctor?.name ?? 'SELF' }
  return { visit, pricingDoctorId: doctor?.id ?? self.id, details }
}

/** Runs whenever a bill is cleared (fully paid, or an approved outstanding/pay-later) —
 *  the consultation may be called and orders go to lab, whether or not everything was
 *  actually collected. Callers set bill.status/clearance themselves before calling this
 *  (P1 §5.1/§5.2 — it must also run for a credit-approved, not-fully-paid bill, which is
 *  not "paid"). */
function view(ctx: RequestContext, b: Bill) {
  const v = ctx.db.visits.find((x) => x.id === b.visitId)!
  const p = ctx.db.patients.find((x) => x.id === b.patientId)!
  return {
    ...b,
    patient: brief(ctx.db, p),
    visit: {
      visitNo: v.visitNo,
      tokenNo: v.tokenNo,
      token: v.token,
      mlc: v.mlc,
      date: v.date,
      visitType: v.visitType,
      doctorName: ctx.db.doctors.find((d) => d.id === v.doctorId)?.name ?? '?',
      visitTypeLabel: label(ctx.db, v.clinicId, 'visitType', v.visitType),
    },
    payerName: payerName(ctx.db, b.payerId),
    receipts: ctx.db.receipts.filter((r) => r.billId === b.id).sort((a, c) => a.at.localeCompare(c.at)),
  }
}

/** Blocks new payments once the day has been closed (Stage 3c's day-end). */
function assertDayOpen(ctx: RequestContext, clinicId: string, date = todayIST()) {
  const closed = activeDayClose(ctx.db, clinicId, date)
  if (closed) throw new ApiError(409, 'day_closed', `The day-end for today was closed by ${closed.closedByName}. New payments cannot be taken until Accounts reopens the day.`)
}

/** A bill of a closed day can be cancelled only by someone who approves day-ends. */
function assertCanTouchBillDay(ctx: RequestContext, billCreatedAt: string) {
  const date = todayIST(new Date(billCreatedAt))
  const closed = activeDayClose(ctx.db, requireClinic(ctx), date)
  if (closed && !ctx.permissions.has('opd.dayEnd.approve')) {
    throw new ApiError(403, 'day_closed', `This bill is from ${date}, which is closed. Only Accounts can cancel it; the refund goes into today's cash.`)
  }
}

/** How much of one bill line has already been credited by approved credit notes — a line
 *  can be credited piecemeal, but never more than its own qty in total (P1 §5.5, T5). */
function creditedQtyOf(ctx: RequestContext, billId: string, billLineId: string): number {
  return ctx.db.billNotes
    .filter((n) => n.billId === billId && n.kind === 'credit' && n.status === 'approved')
    .reduce((sum, n) => sum + n.lines.filter((l) => l.billLineId === billLineId).reduce((s, l) => s + l.qty, 0), 0)
}

/** The §5.5 approval side-effects, shared by an on-the-spot approval at creation and by a
 *  later decideNote approval: move the bill's adjustment, park any excess (an already-paid
 *  bill credited past zero) back in the patient's advance, clear the bill if it reaches zero,
 *  and un-charge a fully-credited line's order (same rule workbench's cancelOrder enforces
 *  the other way: "already billed, cancel it on the bill instead"). */
function applyApprovedCreditNote(ctx: RequestContext, bill: Bill, note: BillNote) {
  const at = nowIso()
  bill.adjustmentPaise = (bill.adjustmentPaise ?? 0) - note.patientPaise
  const newBalance = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
  if (newBalance < 0) {
    const excess = -newBalance
    bill.paidPaise -= excess
    ctx.db.billAllocations.push({
      id: crypto.randomUUID(),
      clinicId: bill.clinicId,
      patientId: bill.patientId,
      billId: bill.id,
      amountPaise: -excess,
      source: 'advance',
      receiptId: null,
      noteId: note.id,
      reason: `Credit note ${note.noteNo}: excess to advance`,
      createdBy: ctx.user.id,
      createdByName: ctx.user.name,
      createdAt: at,
    })
    bill.status = 'paid'
    bill.clearance = 'paid'
  } else if (newBalance === 0) {
    bill.status = 'paid'
    bill.clearance = 'paid'
  }
  if (bill.status === 'paid') applyClearance(ctx, bill)
  for (const l of note.lines) {
    if (!l.billLineId) continue
    const billLine = bill.lines.find((bl) => bl.id === l.billLineId)
    if (!billLine?.orderId) continue
    if (creditedQtyOf(ctx, bill.id, l.billLineId) >= billLine.qty) {
      const o = ctx.db.orders.find((x) => x.id === billLine.orderId)
      if (o && (o.status === 'ordered' || o.status === 'billed')) o.status = 'cancelled'
    }
  }
}

/** Bills a visit. A direct bill passes its new visit (saved here) and the doctor priced on it. */
function billVisit(ctx: RequestContext, v: Visit, draft: BillDraftInput, direct: { pricingDoctorId: string; details: BillDetails } | null) {
  checkDetails(draft.details)
  const c = compute(ctx, direct ? { ...v, doctorId: direct.pricingDoctorId } : v, draft)
  if (direct) ctx.db.visits.push(v)
  if (c.discountPaise > 0 && !draft.discountReason) throw new ApiError(400, 'invalid', 'Choose a discount reason.', { discountReason: 'Choose a reason' })
  if (draft.lines.some((l) => l.serviceId === consultServiceOf(v.clinicId)) && !consultationDue(ctx, v)) throw new ApiError(409, 'duplicate', 'The consultation is already billed for this visit.')
  // BUG-043: open panel dues plus this bill may not pass the panel's credit limit without a supervisor PIN.
  if (c.panelCredit?.exceeded) {
    if (!draft.creditOverride) {
      const { panelName, openPaise, thisBillPaise, limitPaise } = c.panelCredit
      throw new ApiError(
        403,
        'panel_limit',
        `This bill takes ${panelName}'s open dues to ₹${((openPaise + thisBillPaise) / 100).toFixed(2)}, above its ₹${(limitPaise / 100).toFixed(2)} credit limit — a supervisor PIN is needed.`,
        { creditOverride: 'Ask a supervisor to approve' },
      )
    }
    verifySupervisorOutstandingOverride(ctx, draft.creditOverride)
  }
  const override = c.discountNeedsApproval && draft.supervisorOverride ? verifySupervisorOverride(ctx, draft.discountPercent, draft.supervisorOverride) : null
  const at = nowIso()
  const bill: Bill = {
    id: crypto.randomUUID(),
    clinicId: v.clinicId,
    billNo: nextBillNo(ctx.db, v.clinicId, todayIST()),
    visitId: v.id,
    patientId: v.patientId,
    payerId: v.payerId,
    lines: c.lines,
    grossPaise: c.grossPaise,
    panelPaise: c.panelPaise,
    patientGrossPaise: c.patientGrossPaise,
    discount:
      c.discountPaise > 0
        ? {
            percent: draft.discountPercent,
            amountPaise: c.discountPaise,
            reason: draft.discountReason!,
            status: override ? 'approved' : c.discountNeedsApproval ? 'pending' : 'auto',
            requestedBy: ctx.user.id,
            requestedByName: ctx.user.name,
            ...(override ? { decidedBy: override.id, decidedByName: override.name, decidedAt: at } : {}),
          }
        : null,
    patientNetPaise: c.discountNeedsApproval && !override ? c.patientGrossPaise : c.patientNetPaise,
    paidPaise: 0,
    status: 'unpaid',
    details: direct ? direct.details : draft.details ? detailsOf(draft.details) : null,
    createdBy: ctx.user.id,
    createdByName: ctx.user.name,
    createdAt: at,
  }
  ctx.db.bills.push(bill)
  // Nothing to collect (free follow-up, fully covered by the panel): settled at once.
  if (bill.patientNetPaise === 0 && bill.discount?.status !== 'pending') {
    bill.status = 'paid'
    bill.clearance = 'paid'
    applyClearance(ctx, bill)
  }
  writeAudit(ctx, {
    action: 'create',
    entity: 'bill',
    entityId: bill.id,
    summary: `${direct ? 'Direct bill' : 'Bill'} ${bill.billNo} for ${v.visitNo}: ₹${(bill.grossPaise / 100).toFixed(2)}${bill.discount ? `, discount ${bill.discount.percent}% (${bill.discount.status === 'pending' ? 'awaiting approval' : override ? `approved by ${override.name} via PIN` : bill.discount.reason})` : ''}`,
  })
  return view(ctx, bill)
}

export const billingHandlers: HttpHandler[] = [
  http.get(url('/opd/billing/visits/:visitId/context'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.view')
      const visitId = params.visitId as string
      const v = findInClinic(ctx.db.visits, ctx, visitId, 'Visit')
      const suggested: BillDraftLine[] = []
      if (consultationDue(ctx, v)) suggested.push({ serviceId: consultServiceOf(v.clinicId), qty: 1 })
      for (const o of ctx.db.orders.filter((x) => x.visitId === visitId && x.status === 'ordered')) suggested.push({ serviceId: o.serviceId, qty: 1, orderId: o.id })
      const panel = v.payerId !== 'cash' ? ctx.db.panels.find((p) => p.id === v.payerId) : undefined
      const cat = categoryDiscount(ctx, v.category)
      const settings = settingsOf(ctx.db, v.clinicId)
      return {
        visit: toRow(ctx.db, v),
        suggested,
        categoryDiscountPercent: cat.percent,
        categoryLabel: cat.label,
        myDiscountLimit: myLimit(ctx),
        panel: panel
          ? {
              name: panel.name,
              copayPercent: panel.coverage.copayPercent,
              excluded: panel.coverage.excludedGroups,
              excludedServiceIds: panel.coverage.excludedServiceIds ?? [],
              capPaise: panel.coverage.perVisitCapPaise,
              creditLimitPaise: panel.contract.creditLimitPaise,
              openDuesPaise: ctx.db.bills.filter((b) => b.clinicId === v.clinicId && b.payerId === panel.id && b.status !== 'cancelled').reduce((s, b) => s + b.panelPaise, 0),
            }
          : null,
        bills: ctx.db.bills
          .filter((b) => b.visitId === visitId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((b) => view(ctx, b)),
        paymentTiming: settings.paymentTiming,
        upiId: settings.upiId,
      }
    }),
  ),

  http.post(url('/opd/billing/visits/:visitId/preview'), async ({ request, params }) => {
    const raw = (await request.json()) as BillDraftInput
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.view')
      return compute(ctx, findInClinic(ctx.db.visits, ctx, params.visitId as string, 'Visit'), raw)
    })
  }),

  http.post(url('/opd/billing/visits/:visitId'), async ({ request, params }) => {
    const draft = (await request.json()) as BillDraftInput
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.create')
      const visitId = params.visitId as string
      const v = findInClinic(ctx.db.visits, ctx, visitId, 'Visit')
      if (['cancelled', 'noShow'].includes(v.status)) throw new ApiError(409, 'state', 'This visit is cancelled.')
      return billVisit(ctx, v, draft, null)
    }, 201)
  }),

  http.post(url('/opd/billing/direct/preview'), async ({ request }) => {
    const raw = (await request.json()) as DirectBillInput
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.view')
      const { visit, pricingDoctorId } = directVisit(ctx, raw, false)
      return compute(ctx, { ...visit, doctorId: pricingDoctorId }, raw)
    }, 201)
  }),

  http.post(url('/opd/billing/direct'), async ({ request }) => {
    const raw = (await request.json()) as DirectBillInput
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.create')
      directVisit(ctx, raw, false)
      const { visit, pricingDoctorId, details } = directVisit(ctx, raw, true)
      return billVisit(ctx, visit, raw, { pricingDoctorId, details })
    }, 201)
  }),

  http.post(url('/opd/billing/:id/discount'), async ({ request, params }) => {
    const { approve, selfApprovalReason } = (await request.json()) as { approve: boolean; selfApprovalReason?: string }
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.approve')
      const bill = findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill')
      if (bill.discount?.status !== 'pending') throw new ApiError(409, 'not_pending', 'No discount is waiting for approval on this bill.')
      if (approve && bill.discount.percent > myLimit(ctx)) throw new ApiError(403, 'limit', `Your limit is ${myLimit(ctx)}%. Ask someone with a higher limit.`)
      const clinic = ctx.db.clinics.find((c) => c.id === bill.clinicId)
      if (approve) selfApprovalOf(clinic, bill.discount.requestedBy, ctx.user.id, selfApprovalReason)
      bill.discount = { ...bill.discount, status: approve ? 'approved' : 'rejected', decidedBy: ctx.user.id, decidedByName: ctx.user.name, decidedAt: nowIso() }
      bill.patientNetPaise = bill.patientGrossPaise - (approve ? bill.discount.amountPaise : 0)
      if (bill.patientNetPaise === 0) {
        bill.status = 'paid'
        bill.clearance = 'paid'
        applyClearance(ctx, bill)
      }
      writeAudit(ctx, { action: approve ? 'edit' : 'cancel', entity: 'bill', entityId: bill.id, summary: `${approve ? 'Approved' : 'Rejected'} ${bill.discount.percent}% discount on ${bill.billNo}` })
      return view(ctx, bill)
    })
  }),

  http.post(url('/opd/billing/:id/payment'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.create')
      const data = validate(paymentInputSchema, raw)
      const bill = findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill')
      assertDayOpen(ctx, bill.clinicId)
      if (bill.status === 'paid' || bill.status === 'cancelled') throw new ApiError(409, 'state', `Bill ${bill.billNo} is ${bill.status}.`)
      if (bill.discount?.status === 'pending') throw new ApiError(409, 'pending_discount', 'The discount is waiting for approval. Payment can be taken after approval or rejection.')
      // P1 §5.1 — balance now accounts for any approved credit/debit note (adjustmentPaise),
      // not just the original patientNetPaise.
      const balance = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
      // P1 §5.4 — useAdvancePaise applies money already in the patient's advance first, ahead
      // of any cash/UPI/card lines; a bill can be paid entirely from advance, no lines at all.
      const useAdvance = data.useAdvancePaise ?? 0
      if (useAdvance > 0) {
        const advanceBalance = advanceBalanceOf(ctx.db, bill.clinicId, bill.patientId)
        if (useAdvance > advanceBalance) throw new ApiError(400, 'advance', `Only ₹${(advanceBalance / 100).toFixed(2)} is available in advance.`)
      }
      const linesTotal = data.lines.reduce((s, l) => s + l.amountPaise, 0)
      const total = useAdvance + linesTotal
      if (total > balance) throw new ApiError(400, 'amount', `That's more than the ₹${(balance / 100).toFixed(2)} balance (entered ₹${(total / 100).toFixed(2)}).`)
      const remaining = balance - total
      if (remaining > 0 && !data.keepOutstanding) {
        throw new ApiError(400, 'amount', `That leaves ₹${(remaining / 100).toFixed(2)} outstanding — choose a reason to keep it outstanding, or collect ₹${(balance / 100).toFixed(2)}.`, {
          keepOutstanding: 'Choose a reason',
        })
      }
      for (const l of data.lines) {
        const mode = ctx.db.valueListItems.find((v) => v.clinicId === bill.clinicId && v.type === 'paymentMode' && v.code === l.mode && v.active)
        if (!mode) throw new ApiError(400, 'invalid', `Unknown payment mode ${l.mode}.`)
        if (mode.meta.needsReference && !l.reference) throw new ApiError(400, 'reference', `${mode.label} needs a reference number (UTR / approval code).`, { reference: 'Enter the reference number' })
      }
      let approver: { id: string; name: string } | null = null
      if (remaining > 0) {
        const limit = myOutstandingLimit(ctx)
        if (remaining > limit) {
          if (!data.supervisorOverride) {
            throw new ApiError(403, 'limit', `That leaves ₹${(remaining / 100).toFixed(2)} outstanding, above your ₹${(limit / 100).toFixed(2)} limit — a supervisor PIN is needed.`, {
              supervisorOverride: 'Ask a supervisor to approve',
            })
          }
          approver = verifySupervisorOutstandingOverride(ctx, data.supervisorOverride)
        }
      }
      const at = nowIso()
      // A Receipt is specifically money that moved (P1 §2) — when the whole amount came from
      // advance, nothing physically moved, so there is no Receipt to create (§5.1/§5.4).
      let receipt: Receipt | null = null
      if (linesTotal > 0) {
        receipt = {
          id: crypto.randomUUID(),
          clinicId: bill.clinicId,
          receiptNo: nextReceiptNo(ctx.db, bill.clinicId, todayIST()),
          billId: bill.id,
          patientId: bill.patientId,
          lines: data.lines,
          totalPaise: linesTotal,
          kind: 'payment',
          receivedBy: ctx.user.id,
          receivedByName: ctx.user.name,
          at,
        }
        ctx.db.receipts.push(receipt)
        ctx.db.billAllocations.push({
          id: crypto.randomUUID(),
          clinicId: bill.clinicId,
          patientId: bill.patientId,
          billId: bill.id,
          amountPaise: linesTotal,
          source: 'receipt',
          receiptId: receipt.id,
          noteId: null,
          reason: `Receipt ${receipt.receiptNo}`,
          createdBy: ctx.user.id,
          createdByName: ctx.user.name,
          createdAt: at,
        })
      }
      if (useAdvance > 0) {
        ctx.db.billAllocations.push({
          id: crypto.randomUUID(),
          clinicId: bill.clinicId,
          patientId: bill.patientId,
          billId: bill.id,
          amountPaise: useAdvance,
          source: 'advance',
          receiptId: null,
          noteId: null,
          reason: `Applied to ${bill.billNo}`,
          createdBy: ctx.user.id,
          createdByName: ctx.user.name,
          createdAt: at,
        })
      }
      bill.paidPaise += total
      if (remaining > 0) {
        bill.status = 'partlyPaid'
        bill.clearance = 'creditApproved'
        const creditApproval: CreditApproval = {
          amountPaise: remaining,
          reason: data.keepOutstanding!.reason,
          approvedBy: approver?.id ?? ctx.user.id,
          approvedByName: approver?.name ?? ctx.user.name,
          at,
          kind: 'outstanding',
        }
        bill.creditApproval = creditApproval
      } else {
        bill.status = 'paid'
        bill.clearance = 'paid'
      }
      applyClearance(ctx, bill)
      const sources = [...(linesTotal > 0 ? [`by ${data.lines.map((l) => l.mode).join(' + ')}`] : []), ...(useAdvance > 0 ? [`₹${(useAdvance / 100).toFixed(2)} from advance`] : [])].join(' + ')
      writeAudit(ctx, {
        action: 'create',
        entity: 'receipt',
        entityId: receipt?.id ?? bill.id,
        summary: `₹${(total / 100).toFixed(2)} ${sources} for ${bill.billNo}${
          remaining > 0 ? `, ₹${(remaining / 100).toFixed(2)} kept outstanding (${data.keepOutstanding!.reason})${approver ? `, approved by ${approver.name} via PIN` : ''}` : ''
        }`,
      })
      return receipt ?? view(ctx, bill)
    }, 201)
  }),

  http.post(url('/opd/billing/:id/pay-later'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.create')
      const data = validate(payLaterInputSchema, raw)
      const bill = findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill')
      assertDayOpen(ctx, bill.clinicId)
      if (bill.status === 'paid' || bill.status === 'cancelled') throw new ApiError(409, 'state', `Bill ${bill.billNo} is ${bill.status}.`)
      if (bill.discount?.status === 'pending') throw new ApiError(409, 'pending_discount', 'The discount is waiting for approval. Payment can be taken after approval or rejection.')
      const balance = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
      if (balance <= 0) throw new ApiError(409, 'state', 'Nothing is outstanding on this bill.')
      let approver: { id: string; name: string } | null = null
      const limit = myOutstandingLimit(ctx)
      if (balance > limit) {
        if (!data.supervisorOverride) {
          throw new ApiError(403, 'limit', `₹${(balance / 100).toFixed(2)} is above your ₹${(limit / 100).toFixed(2)} limit — a supervisor PIN is needed.`, {
            supervisorOverride: 'Ask a supervisor to approve',
          })
        }
        approver = verifySupervisorOutstandingOverride(ctx, data.supervisorOverride)
      }
      const at = nowIso()
      // Status stays 'unpaid' (nothing was collected) — only clearance/creditApproval change.
      bill.clearance = 'creditApproved'
      const creditApproval: CreditApproval = {
        amountPaise: balance,
        reason: data.reason,
        approvedBy: approver?.id ?? ctx.user.id,
        approvedByName: approver?.name ?? ctx.user.name,
        at,
        kind: 'payLater',
      }
      bill.creditApproval = creditApproval
      applyClearance(ctx, bill)
      writeAudit(ctx, {
        action: 'edit',
        entity: 'bill',
        entityId: bill.id,
        summary: `₹${(balance / 100).toFixed(2)} deferred on ${bill.billNo} (${data.reason})${approver ? `, approved by ${approver.name} via PIN` : ''}`,
      })
      return view(ctx, bill)
    }, 201)
  }),

  // BUG-032/034 — the two clinic rules, no permission: every counter screen reads them.
  http.get(url('/opd/billing/settings'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      const settings = settingsOf(ctx.db, requireClinic(ctx))
      return { singleUserMode: settings.singleUserMode, refundApprovalAbovePaise: settings.refundApprovalAbovePaise }
    })
  ),

  http.post(url('/opd/billing/:id/cancel'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.cancel')
      const data = validate(cancelBillInputSchema, raw)
      const bill = findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill')
      if (bill.status === 'cancelled') throw new ApiError(409, 'state', 'Already cancelled.')
      const isAdmin = ctx.db.roles.some((r) => ctx.user.roleIds.includes(r.id) && r.templateKey === 'admin')
      assertCanTouchBillDay(ctx, bill.createdAt)
      // P1 §5.8: a closed day blocks cash refunds from cancellations specifically — a
      // refundTo 'advance' cancellation moves no cash at all, so (like a credit/debit note)
      // it's allowed even on a closed day.
      if (bill.paidPaise > 0 && data.refundTo !== 'advance') assertDayOpen(ctx, bill.clinicId)
      const closedDay = !!activeDayClose(ctx.db, bill.clinicId, todayIST(new Date(bill.createdAt)))
      if (settingsOf(ctx.db, bill.clinicId).billCancelSameDayOnly && todayIST(new Date(bill.createdAt)) !== todayIST() && !isAdmin && !closedDay) {
        throw new ApiError(403, 'not_same_day', 'Bills from earlier days can be cancelled only by the Clinic Admin.')
      }
      // BUG-049: an earlier day is a closed period — its bills need a second person's PIN.
      // BUG-034: so does a refund above the clinic's threshold; the amount is the bill's
      // paid total, the same figure the cancel dialog checks.
      const earlierDay = todayIST(new Date(bill.createdAt)) !== todayIST()
      const cancelClinic = ctx.db.clinics.find((c) => c.id === bill.clinicId)
      const needsSecond = earlierDay || (bill.paidPaise > 0 && data.refundTo !== 'advance' && refundNeedsSecond(cancelClinic, bill.paidPaise))
      let cancelApprover: { id: string; name: string } | null = null
      if (needsSecond) {
        if (data.supervisorOverride) {
          const supervisor = verifySupervisorCredentials(ctx, data.supervisorOverride)
          cancelApprover = { id: supervisor.id, name: supervisor.name }
        } else {
          // BUG-032: single-user mode lets the one approver decide with a typed reason;
          // otherwise throws 403 'self' (mirrors the backend's selfApprovalOf).
          selfApprovalOf(cancelClinic, ctx.user.id, ctx.user.id, data.selfApprovalReason)
        }
      }
      const at = nowIso()
      const refundedPaise = bill.paidPaise
      // Keep paidPaise = SUM(allocations) holding true going forward too (P1 §3.1, T10): a
      // cancellation takes its earlier allocation(s) back off the bill in full, by the mode
      // the patient paid in (BUG-050), in cash, or — P1 §5.7 — to the patient's advance.
      if (refundedPaise > 0) {
        const paymentLines = ctx.db.receipts.filter((r) => r.billId === bill.id && r.kind === 'payment').flatMap((r) => r.lines)
        const byMode = new Map<string, { amountPaise: number; reference?: string }>()
        for (const l of paymentLines) {
          const entry = byMode.get(l.mode) ?? { amountPaise: 0 }
          entry.amountPaise += l.amountPaise
          if (l.reference) entry.reference = l.reference
          byMode.set(l.mode, entry)
        }
        const receiptsTotal = [...byMode.values()].reduce((s, m) => s + m.amountPaise, 0)
        const paidByReceipts = Math.min(refundedPaise, receiptsTotal)
        const toAdvancePaise = refundedPaise - paidByReceipts
        const saveAllocation = (amountPaise: number, source: 'receipt' | 'advance', receiptId: string | null, reason: string) =>
          ctx.db.billAllocations.push({
            id: crypto.randomUUID(),
            clinicId: bill.clinicId,
            patientId: bill.patientId,
            billId: bill.id,
            amountPaise,
            source,
            receiptId,
            noteId: null,
            reason,
            createdBy: ctx.user.id,
            createdByName: ctx.user.name,
            createdAt: at,
          })
        if (data.refundTo === 'advance' || (data.refundTo === 'original' && paidByReceipts === 0)) {
          saveAllocation(-refundedPaise, 'advance', null, `Bill ${bill.billNo} cancelled: refunded to advance`)
        } else {
          let refundLines: Receipt['lines']
          if (data.refundTo === 'cash') {
            refundLines = [{ mode: 'cash', amountPaise: -refundedPaise, reference: data.refundReference?.trim() || 'Refund' }]
          } else {
            const scale = receiptsTotal > 0 ? paidByReceipts / receiptsTotal : 0
            refundLines = [...byMode.entries()].map(([mode, m]) => ({
              mode,
              amountPaise: -Math.round(m.amountPaise * scale),
              reference: data.refundReference?.trim() || m.reference || 'Refund',
            }))
            const rounded = refundLines.reduce((s, l) => s + l.amountPaise, 0)
            const diff = -paidByReceipts - rounded
            if (diff !== 0 && refundLines.length) refundLines[0] = { ...refundLines[0]!, amountPaise: refundLines[0]!.amountPaise + diff }
          }
          const refundTotal = refundLines.reduce((s, l) => s + l.amountPaise, 0)
          const refund: Receipt = {
            id: crypto.randomUUID(),
            clinicId: bill.clinicId,
            receiptNo: nextReceiptNo(ctx.db, bill.clinicId, todayIST()),
            billId: bill.id,
            patientId: bill.patientId,
            lines: refundLines,
            totalPaise: refundTotal,
            kind: 'refund',
            receivedBy: ctx.user.id,
            receivedByName: ctx.user.name,
            at,
          }
          ctx.db.receipts.push(refund)
          saveAllocation(refundTotal, 'receipt', refund.id, `Refund ${refund.receiptNo} (bill cancelled)`)
          if (toAdvancePaise > 0) saveAllocation(-toAdvancePaise, 'advance', null, `Bill ${bill.billNo} cancelled: advance part returned`)
        }
        bill.paidPaise = 0
      }
      bill.status = 'cancelled'
      bill.cancelReason = data.reason.trim()
      bill.cancelledBy = ctx.user.name
      bill.cancelledAt = at
      // Orders become chargeable again; the consultation is unpaid again.
      for (const o of ctx.db.orders.filter((x) => x.billId === bill.id)) {
        o.status = 'ordered'
        delete o.billId
      }
      const v = ctx.db.visits.find((x) => x.id === bill.visitId)!
      if (bill.lines.some((l) => l.serviceId === consultServiceOf(v.clinicId))) {
        v.consultPaid = false
        if (v.status === 'billed') v.status = 'checkedIn'
      }
      v.history.push({ at, by: ctx.user.name, action: `Bill ${bill.billNo} cancelled: ${data.reason.trim()}` })
      // A direct bill's visit exists only for its bills: with none left, it is cancelled too.
      if (v.visitType === 'direct' && !ctx.db.bills.some((b) => b.visitId === v.id && b.status !== 'cancelled')) {
        v.status = 'cancelled'
        v.cancelReason = `Bill ${bill.billNo} cancelled`
      }
      writeAudit(ctx, {
        action: 'cancel',
        entity: 'bill',
        entityId: bill.id,
        summary: `Cancelled bill ${bill.billNo} (₹${(bill.grossPaise / 100).toFixed(2)}): ${data.reason.trim()}${
          refundedPaise ? `; ${data.refundTo === 'advance' ? 'moved' : 'refunded'} ₹${(refundedPaise / 100).toFixed(2)}${data.refundTo === 'advance' ? ' to advance' : data.refundTo === 'original' ? ' by the original mode' : ' by cash'}` : ''
        }${cancelApprover ? `; earlier-day cancel approved by ${cancelApprover.name} via PIN` : ''}`,
      })
      return view(ctx, bill)
    })
  }),

  // P1 §5.5/§6 screen 6 — remove a service (pro rata on qty) or give a flat discount on the
  // patient share, after the bill is already made. Pending unless a supervisor PIN decides
  // it on the spot (the approver can never be the requester — verifySupervisorCredentials
  // enforces this the same way a discount override does).
  http.post(url('/opd/billing/:id/credit-notes'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.creditNotes.create')
      const data = validate(creditNoteInputSchema, raw)
      const bill = findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill')
      if (bill.status === 'cancelled') throw new ApiError(409, 'state', `Bill ${bill.billNo} is cancelled.`)

      const noteLines: BillNoteLine[] = []
      let patientPaise = 0
      let panelPaise = 0
      let discountPaise: number | null = null
      if (data.lines?.length) {
        for (const l of data.lines) {
          const billLine = bill.lines.find((bl) => bl.id === l.billLineId)
          if (!billLine) throw new ApiError(400, 'invalid', 'That bill line was not found on this bill.')
          const already = creditedQtyOf(ctx, bill.id, l.billLineId)
          if (already + l.qty > billLine.qty) throw new ApiError(400, 'amount', `Only ${billLine.qty - already} of ${billLine.name} is left to credit on ${bill.billNo}.`)
          const linePatientPaise = Math.round((billLine.patientPaise * l.qty) / billLine.qty)
          const linePanelPaise = Math.round((billLine.panelPaise * l.qty) / billLine.qty)
          noteLines.push({
            billLineId: l.billLineId,
            serviceId: billLine.serviceId,
            name: billLine.name,
            qty: l.qty,
            amountPaise: Math.round((billLine.amountPaise * l.qty) / billLine.qty),
            panelPaise: linePanelPaise,
            patientPaise: linePatientPaise,
          })
          patientPaise += linePatientPaise
          panelPaise += linePanelPaise
        }
      } else {
        discountPaise = data.discountPaise!
        const chargedToPatient = bill.patientNetPaise + (bill.adjustmentPaise ?? 0)
        if (discountPaise > chargedToPatient) throw new ApiError(400, 'amount', `Only ₹${(chargedToPatient / 100).toFixed(2)} is left on the patient share of ${bill.billNo}.`)
        patientPaise = discountPaise
      }

      let approver: { id: string; name: string } | null = null
      if (data.supervisorOverride) {
        const supervisor = verifySupervisorCredentials(ctx, data.supervisorOverride, 'opd.creditNotes.approve')
        approver = { id: supervisor.id, name: supervisor.name }
      }
      const status: BillNote['status'] = approver ? 'approved' : 'pending'
      const at = nowIso()
      const note: BillNote = {
        id: crypto.randomUUID(),
        clinicId: bill.clinicId,
        patientId: bill.patientId,
        billId: bill.id,
        noteNo: nextCreditNoteNo(ctx.db, bill.clinicId, todayIST()),
        kind: 'credit',
        lines: noteLines,
        discountPaise,
        patientPaise,
        panelPaise,
        reason: data.reason,
        status,
        requestedBy: ctx.user.id,
        requestedByName: ctx.user.name,
        decidedBy: approver?.id ?? null,
        decidedByName: approver?.name ?? null,
        decidedAt: approver ? at : null,
        createdAt: at,
      }
      ctx.db.billNotes.push(note)
      if (status === 'approved') applyApprovedCreditNote(ctx, bill, note)
      writeAudit(ctx, {
        action: 'create',
        entity: 'billNote',
        entityId: note.id,
        summary: `${note.noteNo}: ₹${(patientPaise / 100).toFixed(2)} credit note on ${bill.billNo} (${data.reason})${approver ? `, approved by ${approver.name} via PIN` : status === 'pending' ? ', awaiting approval' : ''}`,
      })
      return note
    }, 201)
  }),

  // P1 §5.6/§6 screen 6 — add a missed charge after the bill is made. No pending state: the
  // route itself requires opd.creditNotes.approve, so creating one already needed the approve
  // permission and takes effect immediately, decided by the same person who raised it.
  http.post(url('/opd/billing/:id/debit-notes'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.creditNotes.approve')
      const data = validate(debitNoteInputSchema, raw)
      const bill = findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill')
      if (bill.status === 'cancelled') throw new ApiError(409, 'state', `Bill ${bill.billNo} is cancelled.`)
      const v = ctx.db.visits.find((x) => x.id === bill.visitId)!
      const panel = v.payerId !== 'cash' ? (ctx.db.panels.find((p) => p.id === v.payerId) ?? null) : null

      const priced = data.lines.map((l) => {
        const s = ctx.db.services.find((x) => x.id === l.serviceId && x.clinicId === bill.clinicId && x.active)
        if (!s) throw new ApiError(400, 'invalid', 'A service on the debit note is not available.')
        let rate: number
        if (s.openPrice && l.ratePaise !== undefined) {
          if (l.ratePaise < 0) throw new ApiError(400, 'invalid', 'Rate cannot be negative.')
          rate = l.ratePaise
        } else {
          rate = priceFor(ctx.db, v, s.id).amountPaise
        }
        return { s, qty: l.qty, rate }
      })
      const split = splitLines(
        priced.map((p) => ({ amountPaise: p.rate * p.qty, group: p.s.group, serviceId: p.s.id })),
        panel,
      )
      const noteLines: BillNoteLine[] = priced.map((p, i) => ({
        serviceId: p.s.id,
        name: p.s.name,
        qty: p.qty,
        amountPaise: p.rate * p.qty,
        panelPaise: split[i]!.panelPaise,
        patientPaise: split[i]!.patientPaise,
      }))
      const patientPaise = noteLines.reduce((s, l) => s + l.patientPaise, 0)
      const panelPaise = noteLines.reduce((s, l) => s + l.panelPaise, 0)

      const at = nowIso()
      const note: BillNote = {
        id: crypto.randomUUID(),
        clinicId: bill.clinicId,
        patientId: bill.patientId,
        billId: bill.id,
        noteNo: nextDebitNoteNo(ctx.db, bill.clinicId, todayIST()),
        kind: 'debit',
        lines: noteLines,
        discountPaise: null,
        patientPaise,
        panelPaise,
        reason: data.reason,
        status: 'approved',
        requestedBy: ctx.user.id,
        requestedByName: ctx.user.name,
        decidedBy: ctx.user.id,
        decidedByName: ctx.user.name,
        decidedAt: at,
        createdAt: at,
      }
      ctx.db.billNotes.push(note)
      bill.adjustmentPaise = (bill.adjustmentPaise ?? 0) + patientPaise
      const newBalance = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
      if (newBalance > 0 && bill.status === 'paid') bill.status = 'partlyPaid'
      writeAudit(ctx, {
        action: 'create',
        entity: 'billNote',
        entityId: note.id,
        summary: `${note.noteNo}: ₹${(patientPaise / 100).toFixed(2)} debit note on ${bill.billNo} (${data.reason})`,
      })
      return note
    }, 201)
  }),

  // Static-first, ahead of ':id/credit-notes' above and ':id' below — P1 §6 screen 7's
  // approvals inbox decides a pending credit note from here (never a debit note — there's no
  // pending debit note to decide). Mirrors decideDiscount: the requester can never decide
  // their own note.
  http.post(url('/opd/billing/credit-notes/:noteId/decide'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.creditNotes.approve')
      const data = validate(decideNoteInputSchema, raw)
      const note = ctx.db.billNotes.find((n) => n.id === params.noteId && n.clinicId === ctx.clinicId) ?? notFound('Credit note')
      if (note.status !== 'pending') throw new ApiError(409, 'not_pending', 'This note is not waiting for approval.')
      const noteClinic = ctx.db.clinics.find((c) => c.id === note.clinicId)
      if (data.approve) selfApprovalOf(noteClinic, note.requestedBy, ctx.user.id, data.selfApprovalReason)
      const bill = findInClinic(ctx.db.bills, ctx, note.billId, 'Bill')
      if (data.approve && bill.status === 'cancelled') throw new ApiError(409, 'state', `Bill ${bill.billNo} is cancelled.`)
      // Re-check the line room now, in case another note on the same line was approved
      // between this one's creation and this decision (T5's "cannot exceed it in total").
      if (data.approve) {
        for (const l of note.lines) {
          if (!l.billLineId) continue
          const billLine = bill.lines.find((bl) => bl.id === l.billLineId)
          if (!billLine) continue
          const already = creditedQtyOf(ctx, bill.id, l.billLineId)
          if (already + l.qty > billLine.qty) throw new ApiError(400, 'amount', `Only ${billLine.qty - already} of ${billLine.name} is left to credit on ${bill.billNo}.`)
        }
      }
      note.status = data.approve ? 'approved' : 'rejected'
      // BUG-032: the reason a single-user-mode approver typed for their own note.
      if (data.approve && note.requestedBy === ctx.user.id) note.selfApprovedReason = data.selfApprovalReason?.trim() || undefined
      note.decidedBy = ctx.user.id
      note.decidedByName = ctx.user.name
      note.decidedAt = nowIso()
      if (data.approve) applyApprovedCreditNote(ctx, bill, note)
      writeAudit(ctx, {
        action: data.approve ? 'approve' : 'reject',
        entity: 'billNote',
        entityId: note.id,
        summary: `${data.approve ? 'Approved' : 'Rejected'} ${note.noteNo} (₹${(note.patientPaise / 100).toFixed(2)}) on ${bill.billNo}${data.reason ? `: ${data.reason}` : ''}`,
      })
      return note
    })
  }),

  // Static-first too — P1 §6 screen 7 "Approvals inbox": the two genuinely pending states in
  // this system (a discount above the requester's limit, and a credit note). Outstanding,
  // pay-later and advance refunds are synchronous allow-or-403 by design — nothing "pending"
  // about them to list here.
  //
  // Returns both sections unconditionally; the page (ApprovalsInboxPage) is what decides
  // which one a given viewer actually sees, via Can — someone who only holds
  // opd.billing.approve (not opd.creditNotes.approve) still needs to fetch this to see their
  // own pending discounts, and the reverse for a credit-notes-only approver, so the route
  // opens for any of the three approve permissions (P1 frontend review fix #2).
  http.get(url('/opd/billing/approvals'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, ['opd.billing.approve', 'opd.creditNotes.approve', 'opd.advance.approve'])
      const clinicId = requireClinic(ctx)
      const discounts = ctx.db.bills
        .filter((b) => b.clinicId === clinicId && b.discount?.status === 'pending')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((b) => view(ctx, b))
      const pendingNotes = ctx.db.billNotes.filter((n) => n.clinicId === clinicId && n.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      const creditNotes = pendingNotes.map((n) => ({ ...n, billNo: ctx.db.bills.find((b) => b.id === n.billId)?.billNo ?? '?' }))
      return { discounts, creditNotes }
    }),
  ),

  // Static-first too — P1 §6 screen 9's credit/debit-note print. Read-only, no "duplicate"
  // concept here (unlike the receipt reprint-search flow): a note isn't re-printed through a
  // search, it's printed from the bill it's on.
  http.get(url('/opd/billing/notes/:noteId/print-view'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.print')
      const clinicId = requireClinic(ctx)
      const note = ctx.db.billNotes.find((n) => n.id === params.noteId && n.clinicId === clinicId) ?? notFound('Note')
      const bill = ctx.db.bills.find((b) => b.id === note.billId && b.clinicId === clinicId) ?? notFound('Bill')
      const patient = ctx.db.patients.find((p) => p.id === note.patientId && p.clinicId === clinicId) ?? notFound('Patient')
      const c = ctx.db.clinics.find((x) => x.id === clinicId)!
      return {
        clinic: {
          name: c.name,
          legalName: c.legalName,
          addressLine: c.addressLine,
          city: c.city,
          pinCode: c.pinCode,
          phone: c.phone,
          email: c.email,
          logoDataUrl: c.logoDataUrl,
          registrationNo: c.registrationNo,
        },
        patient: brief(ctx.db, patient),
        bill: { id: bill.id, billNo: bill.billNo },
        note,
        printedAt: nowIso(),
      }
    }),
  ),

  http.get(url('/opd/billing/by-no'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.view')
      const billNo = new URL(request.url).searchParams.get('billNo') ?? ''
      const b = ctx.db.bills.find((x) => x.clinicId === ctx.clinicId && x.billNo === billNo) ?? notFound('Bill')
      return view(ctx, b)
    }),
  ),

  http.get(url('/opd/billing'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.view')
      const clinicId = requireClinic(ctx)
      const date = new URL(request.url).searchParams.get('date') ?? todayIST()
      const visitsOfDay = new Set(ctx.db.visits.filter((v) => v.clinicId === clinicId && v.date === date).map((v) => v.id))
      const bills = ctx.db.bills.filter((b) => b.clinicId === clinicId && visitsOfDay.has(b.visitId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      // BUG-030: the same money the day-end My-counter totals — this cashier's receipts for
      // the day, every kind (so refunds subtract), not only today's visits' bills.
      const collectedByMode: Record<string, number> = {}
      for (const r of ctx.db.receipts.filter((x) => x.clinicId === clinicId && x.receivedBy === ctx.user.id && todayIST(new Date(x.at)) === date)) {
        for (const l of r.lines) collectedByMode[l.mode] = (collectedByMode[l.mode] ?? 0) + l.amountPaise
      }
      const rows = bills.map((b) => {
        const v = ctx.db.visits.find((x) => x.id === b.visitId)!
        const p = ctx.db.patients.find((x) => x.id === b.patientId)!
        return {
          id: b.id,
          billNo: b.billNo,
          visitId: b.visitId,
          patientName: p.name,
          uhid: p.uhid,
          doctorName: ctx.db.doctors.find((d) => d.id === v.doctorId)?.name ?? '?',
          grossPaise: b.grossPaise,
          patientNetPaise: b.patientNetPaise,
          panelPaise: b.panelPaise,
          paidPaise: b.paidPaise,
          status: b.status,
          discountPending: b.discount?.status === 'pending',
          discountRequestedBy: b.discount?.requestedBy ?? null,
          discountPercent: b.discount?.percent ?? 0,
          createdAt: b.createdAt,
          createdByName: b.createdByName,
          modes: [...new Set(ctx.db.receipts.filter((r) => r.billId === b.id && r.kind === 'payment').flatMap((r) => r.lines.map((l) => l.mode)))],
        }
      })
      return { rows, collectedByMode, pendingApprovals: rows.filter((r) => r.discountPending && r.status !== 'cancelled').length }
    }),
  ),

  http.get(url('/opd/billing/:id'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, ['opd.billing.view', 'opd.billing.print'])
      return view(ctx, findInClinic(ctx.db.bills, ctx, params.id as string, 'Bill'))
    }),
  ),
]

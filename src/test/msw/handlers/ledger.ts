/**
 * HTTP-shaped twin of the real backend's PatientLedgerController/Service (P1 §5.3/§5.4):
 * advance deposit/balance/refund, and the patient account summary (outstanding bills +
 * advance + recent ledger) that backs the account strip (step 3) and, from step 4, the full
 * account page.
 */
import { http, type HttpHandler } from 'msw'
import { todayIST } from '@/lib/dates'
import { nextReceiptNo } from '@/mock/numbers'
import { advanceDepositInputSchema, advanceRefundInputSchema, settleInputSchema, type Bill, type Receipt } from '@/types/opd'
import { ApiError } from '@/api/client'
import { findInClinic, nowIso, requirePermission, validate, writeAudit, type RequestContext } from '@/api/_server'
import { activeDayClose, advanceBalanceOf, applyClearance, brief } from './opdCommon.js'
import { authenticateFromRequest, respond, url } from './common.js'
import { refundNeedsSecond } from './selfApproval.js'
import { verifySupervisorCredentials } from './supervisorCredentials.js'

/** Blocks new advance deposits/refunds once the day has been closed — same rule as billing's
 *  takePayment (P1 §5.8 extends day-end blocking to these too). */
function assertDayOpen(ctx: RequestContext, clinicId: string, date = todayIST()) {
  const closed = activeDayClose(ctx.db, clinicId, date)
  if (closed) throw new ApiError(409, 'day_closed', `The day-end for today was closed by ${closed.closedByName}. New advance deposits/refunds cannot be taken until Accounts reopens the day.`)
}

function openBillsOf(ctx: RequestContext, clinicId: string, patientId: string) {
  return ctx.db.bills
    .filter((b): b is Bill => b.clinicId === clinicId && b.patientId === patientId && b.status !== 'cancelled')
    .map((b) => ({
      billId: b.id,
      billNo: b.billNo,
      date: b.createdAt,
      patientNet: b.patientNetPaise,
      adjustments: b.adjustmentPaise ?? 0,
      paid: b.paidPaise,
      balance: b.patientNetPaise + (b.adjustmentPaise ?? 0) - b.paidPaise,
      status: b.status,
    }))
    .filter((b) => b.balance > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export const ledgerHandlers: HttpHandler[] = [
  http.get(url('/opd/patients/:id/advance'), ({ request, params }) => {
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.advance.view')
      const patient = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      return { advancePaise: advanceBalanceOf(ctx.db, patient.clinicId, patient.id) }
    })
  }),

  http.post(url('/opd/patients/:id/advance'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.advance.create')
      const data = validate(advanceDepositInputSchema, raw)
      const patient = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      assertDayOpen(ctx, patient.clinicId)
      const total = data.lines.reduce((s, l) => s + l.amountPaise, 0)
      for (const l of data.lines) {
        const mode = ctx.db.valueListItems.find((v) => v.clinicId === patient.clinicId && v.type === 'paymentMode' && v.code === l.mode && v.active)
        if (!mode) throw new ApiError(400, 'invalid', `Unknown payment mode ${l.mode}.`)
        if (mode.meta.needsReference && !l.reference) throw new ApiError(400, 'reference', `${mode.label} needs a reference number (UTR / approval code).`, { reference: 'Enter the reference number' })
      }
      const at = nowIso()
      const receipt: Receipt = {
        id: crypto.randomUUID(),
        clinicId: patient.clinicId,
        receiptNo: nextReceiptNo(ctx.db, patient.clinicId, todayIST()),
        billId: null,
        patientId: patient.id,
        lines: data.lines,
        totalPaise: total,
        kind: 'advance',
        advancePaise: total,
        receivedBy: ctx.user.id,
        receivedByName: ctx.user.name,
        at,
      }
      ctx.db.receipts.push(receipt)
      writeAudit(ctx, {
        action: 'create',
        entity: 'receipt',
        entityId: receipt.id,
        summary: `Receipt ${receipt.receiptNo}: ₹${(total / 100).toFixed(2)} advance deposit for ${patient.name}${data.note ? ` (${data.note})` : ''}`,
      })
      return receipt
    }, 201)
  }),

  // Baseline permission is opd.advance.create — same as deposit. Whether the refund itself
  // goes through directly (opd.advance.approve) or needs a supervisor PIN is decided
  // dynamically below (P1 §5.4), not by the route's own permission — mirrors the backend.
  http.post(url('/opd/patients/:id/advance-refund'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.advance.create')
      const data = validate(advanceRefundInputSchema, raw)
      const patient = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      assertDayOpen(ctx, patient.clinicId)
      const mode = ctx.db.valueListItems.find((v) => v.clinicId === patient.clinicId && v.type === 'paymentMode' && v.code === data.mode && v.active)
      if (!mode) throw new ApiError(400, 'invalid', `Unknown payment mode ${data.mode}.`)

      // BUG-034: above the clinic's threshold even a normal approver needs a second
      // person or a supervisor PIN — in single-user mode, a typed reason is enough.
      const clinic = ctx.db.clinics.find((c) => c.id === patient.clinicId)
      const aboveThreshold = refundNeedsSecond(clinic, data.amountPaise)
      const singleUserMode = clinic?.opdSettings?.singleUserMode ?? false
      let approver: { id: string; name: string } | null = null
      if (!ctx.permissions.has('opd.advance.approve') || (aboveThreshold && !data.selfApprovalReason?.trim())) {
        if (!data.supervisorOverride && !(singleUserMode && data.selfApprovalReason?.trim())) {
          throw new ApiError(403, 'forbidden', aboveThreshold ? 'A refund above the threshold needs a second person or a supervisor PIN.' : 'An advance refund needs approval.', {
            supervisorOverride: 'Ask a supervisor to approve',
          })
        }
        if (data.supervisorOverride) {
          const supervisor = verifySupervisorCredentials(ctx, data.supervisorOverride, 'opd.advance.approve')
          approver = { id: supervisor.id, name: supervisor.name }
        }
      }

      const balance = advanceBalanceOf(ctx.db, patient.clinicId, patient.id)
      if (data.amountPaise > balance) throw new ApiError(400, 'amount', `Only ₹${(balance / 100).toFixed(2)} is available to refund.`)
      const at = nowIso()
      const receipt: Receipt = {
        id: crypto.randomUUID(),
        clinicId: patient.clinicId,
        receiptNo: nextReceiptNo(ctx.db, patient.clinicId, todayIST()),
        billId: null,
        patientId: patient.id,
        lines: [{ mode: data.mode, amountPaise: -data.amountPaise, reference: 'Advance refund' }],
        totalPaise: -data.amountPaise,
        kind: 'advanceRefund',
        advancePaise: -data.amountPaise,
        receivedBy: ctx.user.id,
        receivedByName: ctx.user.name,
        at,
      }
      ctx.db.receipts.push(receipt)
      writeAudit(ctx, {
        action: 'approve',
        entity: 'receipt',
        entityId: receipt.id,
        summary: `Receipt ${receipt.receiptNo}: ₹${(data.amountPaise / 100).toFixed(2)} advance refund to ${patient.name} (${data.reason})${approver ? `, approved by ${approver.name} via PIN` : ''}`,
      })
      return receipt
    }, 201)
  }),

  // P1 §5.3/§6.4 — the patient account summary: outstanding bills (oldest first, for the
  // settlement screen to pick from, step 4), advance balance, and a short recent ledger. The
  // account strip (step 3) only reads outstandingPaise/advancePaise off this.
  http.get(url('/opd/patients/:id/account'), ({ request, params }) => {
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.settlement.view')
      const patient = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      const bills = openBillsOf(ctx, patient.clinicId, patient.id)
      const outstandingPaise = bills.reduce((s, b) => s + b.balance, 0)
      const advancePaise = advanceBalanceOf(ctx.db, patient.clinicId, patient.id)
      // BUG-035: one ledger — bills, receipts, notes and cancellations — with a running
      // balance of the patient's net position, instead of receipts alone.
      const allBills = ctx.db.bills.filter((b) => b.clinicId === patient.clinicId && b.patientId === patient.id)
      type Entry = { kind: string; label: string; amountPaise: number; at: string; summary: string }
      const entries: Entry[] = []
      for (const b of allBills) {
        entries.push({ kind: 'bill', label: 'Bill', amountPaise: b.patientNetPaise, at: b.createdAt, summary: `Bill ${b.billNo} raised` })
        if (b.status === 'cancelled' && b.cancelledAt) {
          entries.push({
            kind: 'cancellation',
            label: 'Bill cancelled',
            amountPaise: -(b.patientNetPaise + (b.adjustmentPaise ?? 0)),
            at: b.cancelledAt,
            summary: `Bill ${b.billNo} cancelled${b.cancelReason ? `: ${b.cancelReason}` : ''}`,
          })
        }
      }
      const receiptLabels: Record<string, string> = { payment: 'Payment', refund: 'Refund', advance: 'Advance deposit', advanceRefund: 'Advance refund' }
      for (const r of ctx.db.receipts.filter((x) => x.clinicId === patient.clinicId && x.patientId === patient.id)) {
        const billNo = r.billId ? allBills.find((b) => b.id === r.billId)?.billNo : undefined
        entries.push({
          kind: r.kind,
          label: receiptLabels[r.kind] ?? r.kind,
          amountPaise: -r.totalPaise,
          at: r.at,
          summary: `Receipt ${r.receiptNo}${billNo ? ` · bill ${billNo}` : ''}`,
        })
      }
      for (const n of ctx.db.billNotes.filter((x) => x.clinicId === patient.clinicId && x.patientId === patient.id && x.status === 'approved')) {
        const credit = n.kind === 'credit'
        entries.push({
          kind: credit ? 'creditNote' : 'debitNote',
          label: credit ? 'Credit note' : 'Debit note',
          amountPaise: credit ? -n.patientPaise : n.patientPaise,
          at: n.decidedAt ?? n.createdAt,
          summary: `${n.noteNo}${n.reason ? ` · ${n.reason}` : ''}`,
        })
      }
      for (const a of ctx.db.billAllocations.filter((x) => x.clinicId === patient.clinicId && x.patientId === patient.id && x.source === 'advance' && x.amountPaise > 0)) {
        entries.push({ kind: 'advanceUse', label: 'From advance', amountPaise: 0, at: a.createdAt, summary: `₹${(a.amountPaise / 100).toFixed(2)} from advance` })
      }
      entries.sort((a, b) => a.at.localeCompare(b.at))
      let balancePaise = 0
      const ledger = entries.map((e) => {
        balancePaise += e.amountPaise
        return { ...e, balancePaise }
      })
      const recent = ledger.slice(-25).reverse()
      return { outstandingPaise, advancePaise, bills, recent }
    })
  }),

  // P1 §5.3 — settle several of a patient's bills with one payment, any excess optionally
  // parked in the patient's advance (P1 §6 screen 5). One receipt, one allocation per bill;
  // a bill reaching 0 balance becomes `paid` and gets the same clearance side-effects
  // takePayment/payLater give (applyClearance, shared with billing.ts).
  http.post(url('/opd/patients/:id/settle'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.settlement.create')
      const data = validate(settleInputSchema, raw)
      const patient = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      assertDayOpen(ctx, patient.clinicId)
      for (const l of data.lines) {
        const mode = ctx.db.valueListItems.find((v) => v.clinicId === patient.clinicId && v.type === 'paymentMode' && v.code === l.mode && v.active)
        if (!mode) throw new ApiError(400, 'invalid', `Unknown payment mode ${l.mode}.`)
        if (mode.meta.needsReference && !l.reference) throw new ApiError(400, 'reference', `${mode.label} needs a reference number (UTR / approval code).`, { reference: 'Enter the reference number' })
      }
      const bills: Bill[] = []
      for (const a of data.allocations) {
        const bill = ctx.db.bills.find((b) => b.id === a.billId)
        if (!bill || bill.clinicId !== patient.clinicId) throw new ApiError(404, 'not_found', 'Bill not found.')
        if (bill.patientId !== patient.id) throw new ApiError(400, 'invalid', `Bill ${bill.billNo} does not belong to this patient.`)
        if (bill.status === 'cancelled') throw new ApiError(409, 'state', `Bill ${bill.billNo} is cancelled.`)
        const balance = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
        if (a.amountPaise > balance) throw new ApiError(400, 'amount', `Bill ${bill.billNo}'s balance is only ₹${(balance / 100).toFixed(2)}.`)
        bills.push(bill)
      }

      const at = nowIso()
      const linesTotal = data.lines.reduce((s, l) => s + l.amountPaise, 0)
      const receipt: Receipt = {
        id: crypto.randomUUID(),
        clinicId: patient.clinicId,
        receiptNo: nextReceiptNo(ctx.db, patient.clinicId, todayIST()),
        billId: null,
        patientId: patient.id,
        lines: data.lines,
        totalPaise: linesTotal,
        kind: 'payment',
        advancePaise: data.toAdvancePaise ?? 0,
        receivedBy: ctx.user.id,
        receivedByName: ctx.user.name,
        at,
      }
      ctx.db.receipts.push(receipt)

      for (const a of data.allocations) {
        const bill = bills.find((b) => b.id === a.billId)!
        ctx.db.billAllocations.push({
          id: crypto.randomUUID(),
          clinicId: patient.clinicId,
          patientId: patient.id,
          billId: bill.id,
          amountPaise: a.amountPaise,
          source: 'receipt',
          receiptId: receipt.id,
          noteId: null,
          reason: `Settlement receipt ${receipt.receiptNo}`,
          createdBy: ctx.user.id,
          createdByName: ctx.user.name,
          createdAt: at,
        })
        bill.paidPaise += a.amountPaise
        const remaining = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
        if (remaining <= 0) {
          bill.status = 'paid'
          bill.clearance = 'paid'
          applyClearance(ctx, bill)
        } else {
          // BUG-048: a part payment leaves the bill partly paid.
          bill.status = 'partlyPaid'
        }
      }

      writeAudit(ctx, {
        action: 'create',
        entity: 'receipt',
        entityId: receipt.id,
        summary: `Receipt ${receipt.receiptNo}: ₹${(linesTotal / 100).toFixed(2)} settlement for ${patient.name} across ${data.allocations.length} bill(s)${data.toAdvancePaise ? `, ₹${(data.toAdvancePaise / 100).toFixed(2)} to advance` : ''}`,
      })
      return receipt
    }, 201)
  }),

  // P1 §6 screen 9 — the printable patient statement: the *whole* record (every bill,
  // cancelled included; every receipt ever made), uncapped, unlike account()'s `take: 20`.
  http.get(url('/opd/patients/:id/statement-view'), ({ request, params }) => {
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.settlement.view')
      const patient = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      const allBills = ctx.db.bills
        .filter((b): b is Bill => b.clinicId === patient.clinicId && b.patientId === patient.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      const bills = allBills.map((b) => ({
        billId: b.id,
        billNo: b.billNo,
        date: b.createdAt,
        patientNet: b.patientNetPaise,
        adjustments: b.adjustmentPaise ?? 0,
        paid: b.paidPaise,
        balance: b.patientNetPaise + (b.adjustmentPaise ?? 0) - b.paidPaise,
        status: b.status,
      }))
      const outstandingPaise = bills.filter((b) => b.status !== 'cancelled' && b.balance > 0).reduce((s, b) => s + b.balance, 0)
      const advancePaise = advanceBalanceOf(ctx.db, patient.clinicId, patient.id)
      const billNoById = new Map(allBills.map((b) => [b.id, b.billNo]))
      const receipts = ctx.db.receipts
        .filter((r) => r.clinicId === patient.clinicId && r.patientId === patient.id)
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((r) => ({ receiptNo: r.receiptNo, kind: r.kind, amountPaise: r.totalPaise, at: r.at, billNo: r.billId ? (billNoById.get(r.billId) ?? null) : null }))
      const c = ctx.db.clinics.find((x) => x.id === patient.clinicId)!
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
        outstandingPaise,
        advancePaise,
        bills,
        receipts,
        printedAt: nowIso(),
      }
    })
  }),
]

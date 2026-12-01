/**
 * HTTP-shaped twin of the real backend's PatientLedgerController/Service (P1 §5.3/§5.4):
 * advance deposit/balance/refund, and the patient account summary (outstanding bills +
 * advance + recent ledger) that backs the account strip (step 3) and, from step 4, the full
 * account page.
 */
import { http, type HttpHandler } from 'msw'
import { todayIST } from '@/lib/dates'
import { nextReceiptNo } from '@/mock/numbers'
import { advanceDepositInputSchema, advanceRefundInputSchema, type Bill, type Receipt } from '@/types/opd'
import { ApiError } from '@/api/client'
import { findInClinic, nowIso, requirePermission, validate, writeAudit, type RequestContext } from '@/api/_server'
import { activeDayClose, advanceBalanceOf } from './opdCommon.js'
import { authenticateFromRequest, respond, url } from './common.js'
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

      let approver: { id: string; name: string } | null = null
      if (!ctx.permissions.has('opd.advance.approve')) {
        if (!data.supervisorOverride) throw new ApiError(403, 'forbidden', 'An advance refund needs approval.', { supervisorOverride: 'Ask a supervisor to approve' })
        const supervisor = verifySupervisorCredentials(ctx, data.supervisorOverride, 'opd.advance.approve')
        approver = { id: supervisor.id, name: supervisor.name }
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
      const recent = ctx.db.receipts
        .filter((r) => r.clinicId === patient.clinicId && r.patientId === patient.id)
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 20)
        .map((r) => ({ kind: r.kind, amountPaise: r.totalPaise, at: r.at, summary: `Receipt ${r.receiptNo}` }))
      return { outstandingPaise, advancePaise, bills, recent }
    })
  }),
]

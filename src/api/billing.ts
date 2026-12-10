/**
 * OPD billing counter (OPD-05): fee from tariff, pending orders, panel split, discount
 * with approval above the user's limit, cash/UPI/card/split payments, receipts,
 * cancellation with reason (bill never deleted). Wired to the real backend (Stage 6d).
 */
import { todayIST } from '@/lib/dates'
import type { SupervisorPinInput } from '@/types/auth'
import type { Bill, BillDetailsInput, BillDraftLine, BillLine, BillNote, BillView, CancelBillInput, CreditNoteInput, DebitNoteInput, PatientBrief, PaymentInput, PaymentResult, PayLaterInput, VisitRow } from '@/types/opd'
import { request } from './client'

export interface BillingContext {
  visit: VisitRow
  suggested: BillDraftLine[]
  categoryDiscountPercent: number
  categoryLabel: string
  myDiscountLimit: number
  panel: {
    name: string
    copayPercent: number
    excluded: string[]
    excludedServiceIds: string[]
    capPaise: number
    creditLimitPaise: number
    /** Panel share already due on this panel's other open bills (BUG-043). */
    openDuesPaise: number
  } | null
  bills: BillView[]
  paymentTiming: 'before' | 'after'
  upiId: string
}

export function getBillingContext(visitId: string): Promise<BillingContext> {
  return request(`/opd/billing/visits/${visitId}/context`)
}

export interface BillDraft {
  /** Referral, service type, dispatch mode and remarks (client change, 09-Dec). */
  details?: BillDetailsInput
  lines: BillDraftLine[]
  discountPercent: number
  discountReason?: string
  /** A supervisor's PIN, in place of leaving the discount pending for later approval. */
  supervisorOverride?: SupervisorPinInput
  /** A supervisor's PIN for a bill that would take the panel past its credit limit. */
  creditOverride?: SupervisorPinInput
}

export interface BillPreview {
  lines: BillLine[]
  grossPaise: number
  panelPaise: number
  /** This bill's panel share against the panel's credit limit and its open dues. */
  panelCredit: { panelName: string; openPaise: number; limitPaise: number; thisBillPaise: number; exceeded: boolean } | null
  patientGrossPaise: number
  discountPaise: number
  patientNetPaise: number
  discountNeedsApproval: boolean
  /** The panel's co-pay % (0 for cash) and what the patient pays on the lines the panel covers. */
  copayPercent: number
  copayPaise: number
}

/** Live totals while the cashier builds the bill (nothing saved). */
export function previewBill(visitId: string, draft: BillDraft): Promise<BillPreview> {
  return request(`/opd/billing/visits/${visitId}/preview`, { method: 'POST', body: draft })
}

export function createBill(visitId: string, draft: BillDraft): Promise<BillView> {
  return request(`/opd/billing/visits/${visitId}`, { method: 'POST', body: draft })
}

/** Client change (09-Dec): bill services straight to any registered patient, with no check-in.
 *  `doctorId` null means SELF (no consulting doctor). */
export interface DirectBillDraft extends BillDraft {
  patientId: string
  payerId: string
  panelApprovalNo?: string
  departmentId?: string
  doctorId?: string | null
}

export function previewDirectBill(draft: DirectBillDraft): Promise<BillPreview> {
  return request('/opd/billing/direct/preview', { method: 'POST', body: draft })
}

export function createDirectBill(draft: DirectBillDraft): Promise<BillView> {
  return request('/opd/billing/direct', { method: 'POST', body: draft })
}

/** Approve or reject a discount above the requester's limit (OPD-05). `selfApprovalReason`
 *  lets the requester decide their own request in single-user mode (BUG-032). */
export function decideDiscount(billId: string, approve: boolean, selfApprovalReason?: string): Promise<BillView> {
  return request(`/opd/billing/${billId}/discount`, { method: 'POST', body: { approve, ...(selfApprovalReason ? { selfApprovalReason } : {}) } })
}

/** BUG-032/034 — the two clinic rules the counter screens need: whether one person may
 *  decide their own request (single-user mode), and the refund threshold. */
export interface BillingSettings {
  singleUserMode: boolean
  refundApprovalAbovePaise: number
}

export function getBillingSettings(): Promise<BillingSettings> {
  return request('/opd/billing/settings')
}

/** P1 §5.1/§5.4 — a `Receipt` when money physically moved, or the updated `BillView` when the
 *  whole balance was covered from advance (no payment lines at all). See `PaymentResult`. */
export function takePayment(billId: string, input: PaymentInput): Promise<PaymentResult> {
  return request(`/opd/billing/${billId}/payment`, { method: 'POST', body: input })
}

/** Defer the whole remaining balance instead of collecting anything now (P1 §5.2). */
export function payLater(billId: string, input: PayLaterInput): Promise<BillView> {
  return request(`/opd/billing/${billId}/pay-later`, { method: 'POST', body: input })
}

/**
 * Cancel with a reason (OPD-05): the bill stays, marked cancelled; a paid bill's money
 * comes back by the mode it was paid in (`refundTo: 'original'`, the default — BUG-050), as
 * a cash refund receipt (`refundTo: 'cash'`) or straight into the patient's advance with no
 * cash movement at all (`refundTo: 'advance'`, P1 §5.7). Same day only, unless the user is a
 * Clinic Admin — and an earlier day's bill always needs a supervisor's PIN (BUG-049).
 */
export function cancelBill(billId: string, input: CancelBillInput): Promise<BillView> {
  return request(`/opd/billing/${billId}/cancel`, { method: 'POST', body: input })
}

export function getBill(id: string): Promise<BillView> {
  return request(`/opd/billing/${id}`)
}

export interface BillListRow {
  id: string
  billNo: string
  visitId: string
  patientName: string
  uhid: string
  doctorName: string
  grossPaise: number
  patientNetPaise: number
  panelPaise: number
  paidPaise: number
  status: Bill['status']
  discountPending: boolean
  /** BUG-032: hidden Approve/Reject for the requester's own ask. */
  discountRequestedBy: string | null
  discountPercent: number
  createdAt: string
  createdByName: string
  modes: string[]
}

/** A day's bills (newest first), with collection totals by payment mode. */
export function listBills(date = todayIST()): Promise<{ rows: BillListRow[]; collectedByMode: Record<string, number>; pendingApprovals: number }> {
  return request(`/opd/billing?date=${date}`)
}

export function findBillByNo(billNo: string): Promise<BillView> {
  return request(`/opd/billing/by-no?billNo=${encodeURIComponent(billNo)}`)
}

/** P1 §5.5 — remove a service (pro rata on qty) or give a flat discount on the patient
 *  share, after the bill is already made. Pending unless a supervisor PIN decides it at
 *  creation (P1 §6 screen 6). */
export function createCreditNote(billId: string, input: CreditNoteInput): Promise<BillNote> {
  return request(`/opd/billing/${billId}/credit-notes`, { method: 'POST', body: input })
}

/** P1 §5.6 — add a missed charge after the bill is made. No pending state: already needs
 *  `opd.creditNotes.approve` to create, so it takes effect immediately. */
export function createDebitNote(billId: string, input: DebitNoteInput): Promise<BillNote> {
  return request(`/opd/billing/${billId}/debit-notes`, { method: 'POST', body: input })
}

/** Approve or reject a pending credit note (P1 §6 screen 7). `selfApprovalReason` lets the
 *  requester decide their own note in single-user mode (BUG-032). */
export function decideNote(noteId: string, approve: boolean, reason?: string, selfApprovalReason?: string): Promise<BillNote> {
  return request(`/opd/billing/credit-notes/${noteId}/decide`, {
    method: 'POST',
    body: { approve, reason, ...(selfApprovalReason ? { selfApprovalReason } : {}) },
  })
}

/** P1 §6 screen 7 — the two genuinely pending states: a discount above the requester's own
 *  limit, and a credit note. */
export function getApprovalsInbox(): Promise<{ discounts: BillView[]; creditNotes: (BillNote & { billNo: string })[] }> {
  return request('/opd/billing/approvals')
}

export interface NotePrintView {
  clinic: { name: string; legalName: string; addressLine: string; city: string; pinCode: string; phone: string; email?: string; logoDataUrl?: string; registrationNo: string }
  patient: PatientBrief
  bill: { id: string; billNo: string }
  note: BillNote
  printedAt: string
}

/** P1 §6 screen 9 — the printable slip for a credit or debit note. */
export function getNotePrintView(noteId: string): Promise<NotePrintView> {
  return request(`/opd/billing/notes/${noteId}/print-view`)
}

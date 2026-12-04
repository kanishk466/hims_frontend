/**
 * Patient ledger (P1 §5.3/§5.4): advance deposit/balance/refund, and the patient account
 * summary (outstanding bills + advance + recent ledger) that backs the account strip (step
 * 3) and, from step 4, the full account page. Wired to the real backend's
 * PatientLedgerController (`opd/patients/:id/...`).
 */
import type { AdvanceDepositInput, AdvanceRefundInput, PatientBrief, Receipt, SettleInput } from '@/types/opd'
import { request } from './client'

export function getAdvanceBalance(patientId: string): Promise<{ advancePaise: number }> {
  return request(`/opd/patients/${patientId}/advance`)
}

/** Deposit money into the patient's advance, not tied to any one bill. */
export function depositAdvance(patientId: string, input: AdvanceDepositInput): Promise<Receipt> {
  return request(`/opd/patients/${patientId}/advance`, { method: 'POST', body: input })
}

/** Refund part or all of the patient's advance — always needs approval (direct or PIN). */
export function refundAdvance(patientId: string, input: AdvanceRefundInput): Promise<Receipt> {
  return request(`/opd/patients/${patientId}/advance-refund`, { method: 'POST', body: input })
}

export interface PatientAccountBill {
  billId: string
  billNo: string
  date: string
  patientNet: number
  adjustments: number
  paid: number
  balance: number
  /** What the panel owes on this bill — "billed to panel", never the patient's balance. */
  panelPaise: number
  status: string
}

export interface PatientAccountLedgerLine {
  kind: string
  label: string
  /** Signed: money owed to the clinic positive, money back to the patient negative. */
  amountPaise: number
  /** Running balance after this line (BUG-035). */
  balancePaise: number
  at: string
  summary: string
}

/** The patient account summary (P1 §5.3) — the account strip (step 3) only needs
 *  `outstandingPaise`/`advancePaise`; `bills`/`recent` back the full account page (step 4). */
export interface PatientAccount {
  outstandingPaise: number
  advancePaise: number
  bills: PatientAccountBill[]
  recent: PatientAccountLedgerLine[]
}

export function getPatientAccount(patientId: string): Promise<PatientAccount> {
  return request(`/opd/patients/${patientId}/account`)
}

/** P1 §5.3 — settle several of a patient's bills with one payment (P1 §6 screen 5). */
export function settle(patientId: string, input: SettleInput): Promise<Receipt> {
  return request(`/opd/patients/${patientId}/settle`, { method: 'POST', body: input })
}

export interface StatementReceipt {
  receiptNo: string
  kind: string
  amountPaise: number
  at: string
  billNo: string | null
}

/** P1 §6 screen 9 — the printable patient statement. Mirrors the backend's own response
 *  shape exactly, `clinic` included — but the statement print page sources clinic branding
 *  from `useLetterhead()` instead (the same convention every other print page follows),
 *  since this `clinic` sub-object is missing `state`/`gstin` that `Letterhead` needs. */
export interface StatementView {
  clinic: {
    name: string
    legalName: string
    addressLine: string
    city: string
    pinCode: string
    phone: string
    email?: string
    logoDataUrl?: string
    registrationNo: string
  }
  patient: PatientBrief
  outstandingPaise: number
  advancePaise: number
  bills: PatientAccountBill[]
  receipts: StatementReceipt[]
  printedAt: string
}

export function getStatementView(patientId: string): Promise<StatementView> {
  return request(`/opd/patients/${patientId}/statement-view`)
}

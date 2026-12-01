/**
 * Patient ledger (P1 §5.3/§5.4): advance deposit/balance/refund, and the patient account
 * summary (outstanding bills + advance + recent ledger) that backs the account strip (step
 * 3) and, from step 4, the full account page. Wired to the real backend's
 * PatientLedgerController (`opd/patients/:id/...`).
 */
import type { AdvanceDepositInput, AdvanceRefundInput, Receipt } from '@/types/opd'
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
  status: string
}

export interface PatientAccountLedgerLine {
  kind: string
  amountPaise: number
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

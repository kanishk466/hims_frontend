/**
 * P1 §6 screen 8 — receipt reprint search: a cashier or Accounts looks up any past receipt —
 * payment, advance deposit, refund, or advance refund alike — across the whole clinic, not
 * scoped to one bill or patient, and prints it again. No new entity: this is a read-only
 * search/print layer over the existing `Receipt`, the same way `getPrescriptionView`
 * (workbench) is a read-only print layer over a clinical note.
 */
import type { PatientBrief, Receipt, ReceiptKind } from '@/types/opd'
import { request } from './client'

export interface ReceiptSearchRow {
  id: string
  receiptNo: string
  kind: ReceiptKind
  totalPaise: number
  at: string
  patientName: string
  uhid: string
  billId: string | null
  billNo: string | null
  /** A cash refund of returned items: the credit note it pays out (older servers leave it out). */
  returnNoteNo?: string | null
  receivedByName: string
}

export interface ReceiptSearchFilters {
  uhid?: string
  billNo?: string
  receiptNo?: string
  date?: string
  /** App modifications (13-Dec): a date range (YYYY-MM-DD). */
  from?: string
  to?: string
}

/** At least one filter is required (the backend 400s otherwise); any combination narrows further. */
export function searchReceipts(filters: ReceiptSearchFilters): Promise<ReceiptSearchRow[]> {
  const params = new URLSearchParams()
  if (filters.uhid) params.set('uhid', filters.uhid)
  if (filters.billNo) params.set('billNo', filters.billNo)
  if (filters.receiptNo) params.set('receiptNo', filters.receiptNo)
  if (filters.date) params.set('date', filters.date)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  return request(`/opd/receipts?${params.toString()}`)
}

export interface ReceiptPrintView {
  clinic: { name: string; legalName: string; addressLine: string; city: string; pinCode: string; phone: string; email?: string; logoDataUrl?: string; registrationNo: string }
  patient: PatientBrief
  bill: { id: string; billNo: string } | null
  receipt: Receipt
  duplicate: boolean
  printedAt: string
}

// `duplicate` is the caller's own say-so, not something the backend tracks: the screen that
// prints immediately after taking a payment/advance/refund omits it (a first print), while
// the reprint-search screen (screen 8) always passes `duplicate=true` so the slip carries its
// "DUPLICATE COPY" mark.
export function getReceiptPrintView(receiptId: string, duplicate = false): Promise<ReceiptPrintView> {
  return request(`/opd/receipts/${receiptId}/print-view?duplicate=${duplicate}`)
}

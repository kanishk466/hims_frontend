/** Credit control (23-Dec): panel invoices, settlement, panel advances. */
export type InvoiceType = 'opd' | 'ipd' | 'emergency'
export type InvoiceStatus = 'open' | 'partlySettled' | 'settled' | 'cancelled'
export type SettlementMode = 'cash' | 'bank' | 'online' | 'cheque' | 'advance'
export type AdvanceMode = 'cash' | 'bank' | 'online' | 'cheque'
export type ChequeStatus = 'na' | 'pending' | 'cleared' | 'bounced'

export interface CreditPanel {
  id: string
  code: string
  name: string
  parentId: string | null
  isGroup: boolean
  active: boolean
  creditDays: number
}
export interface CandidateBill {
  billId: string
  billNo: string
  billDate: string
  type: InvoiceType
  ipdNo: string
  panelId: string
  panelName: string
  patient: { id: string; name: string; uhid: string; policyNo: string }
  approvalNo: string
  grossPaise: number
  panelPayablePaise: number
  patientPayablePaise: number
}
export interface Amounts {
  receivedPaise: number
  tdsPaise: number
  writeOffPaise: number
  deductionPaise: number
}
export interface InvoiceView extends Amounts {
  id: string
  invoiceNo: string
  panelId: string
  panelName: string
  type: InvoiceType
  typeLabel: string
  docketNo: string
  dispatchNo: string
  dispatchDate: string
  remarks: string
  status: InvoiceStatus
  statusLabel: string
  panelPayablePaise: number
  patientPayablePaise: number
  balancePaise: number
  bills: number
  dueDate: string | null
  ageDays: number
  overdue: boolean
  cancelReason: string | null
  createdAt: string
  createdByName: string
  history: { at: string; by: string; action: string }[]
}
export interface InvoiceLine extends Amounts {
  id: string
  billId: string
  billNo: string
  billDate: string
  ipdNo: string
  patient: { id: string; name: string; uhid: string; policyNo: string }
  approvalNo: string
  grossPaise: number
  panelPayablePaise: number
  patientPayablePaise: number
  balancePaise: number
  status: 'active' | 'cancelled'
}
export interface SettlementView extends Amounts {
  id: string
  settlementNo: string
  invoiceId: string
  invoiceNo?: string
  docketNo?: string
  panelName?: string
  date: string
  mode: SettlementMode
  bankName: string
  reference: string
  lines: (Amounts & { lineId: string; billId: string; billNo: string })[]
  advanceUses: { advanceId: string; receiptNo: string; paise: number }[]
  batchId: string | null
  remarks: string
  createdAt: string
  createdByName: string
}
export interface InvoiceDetail extends InvoiceView {
  panel: { id: string; name: string; code: string; address: string | null; gstin: string | null; contactPerson: string | null; phone: string | null; email: string | null } | null
  lines: InvoiceLine[]
  settlements: SettlementView[]
  availableAdvancePaise: number
}
export interface AdvanceView {
  id: string
  receiptNo: string
  onBehalf: 'group' | 'panel'
  panelId: string
  panelName: string
  amountPaise: number
  usedPaise: number
  availablePaise: number
  receivedDate: string
  mode: AdvanceMode
  bankName: string
  reference: string
  chequeStatus: ChequeStatus
  bounceReason: string | null
  remarks: string
  createdAt: string
  createdByName: string
}
export interface ReceivableRow {
  panelId: string
  panelName: string
  invoices: number
  outstandingPaise: number
  d0_30: number
  d31_60: number
  d61_90: number
  d90plus: number
  overdue: number
  advancePaise: number
  chequesPendingPaise: number
}
export interface PaymentInput {
  date: string
  mode: SettlementMode
  bankName: string
  reference: string
  remarks: string
}

import type { AdvanceMode, AdvanceView, Amounts, CandidateBill, CreditPanel, InvoiceDetail, InvoiceType, InvoiceView, PaymentInput, ReceivableRow, SettlementView } from '@/types/credit'
import { request } from './client'

/** Credit control (23-Dec). */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
const post = <T>(url: string, body: unknown = {}): Promise<T> => request(url, { method: 'POST', body })

export const creditContext = (): Promise<{ panels: CreditPanel[] }> => request('/credit/context')
export type CandidateQuery = { from: string; to: string; panelId?: string; type?: InvoiceType; q?: string }
export const candidates = (q: CandidateQuery): Promise<CandidateBill[]> => request(`/credit/candidates${qs(q)}`)
export const generateInvoice = (body: { panelId: string; type: InvoiceType; billIds: string[]; docketNo: string; dispatchNo: string; dispatchDate: string; remarks: string }): Promise<InvoiceDetail> =>
  post('/credit/invoices', body)
export type InvoiceQuery = { panelId?: string; type?: InvoiceType; status?: string; from?: string; to?: string; q?: string }
export const invoices = (q: InvoiceQuery): Promise<InvoiceView[]> => request(`/credit/invoices${qs(q)}`)
export const invoice = (id: string): Promise<InvoiceDetail> => request(`/credit/invoices/${id}`)
export const cancelInvoice = (id: string, reason: string): Promise<InvoiceDetail> => post(`/credit/invoices/${id}/cancel`, { reason })
export const settleInvoice = (id: string, body: PaymentInput & { lines: (Amounts & { lineId: string })[] }): Promise<InvoiceDetail> => post(`/credit/invoices/${id}/settle`, body)
export const bulkSettle = (
  body: PaymentInput & { panelId: string; items: { invoiceId: string; receivedPaise: number; tdsPaise: number }[] },
): Promise<{ batchId: string; receivedPaise: number; settlements: SettlementView[] }> => post('/credit/settlements/bulk', body)
export const settlements = (q: { from: string; to: string; panelId?: string; q?: string }): Promise<SettlementView[]> => request(`/credit/settlements${qs(q)}`)
export const advances = (q: { panelId?: string; status?: string }): Promise<AdvanceView[]> => request(`/credit/advances${qs(q)}`)
export const addAdvance = (body: {
  onBehalf: 'group' | 'panel'
  panelId: string
  amountPaise: number
  receivedDate: string
  mode: AdvanceMode
  bankName: string
  reference: string
  remarks: string
}): Promise<AdvanceView> => post('/credit/advances', body)
export const clearCheque = (id: string): Promise<AdvanceView> => post(`/credit/advances/${id}/clear`)
export const bounceCheque = (id: string, reason: string): Promise<AdvanceView> => post(`/credit/advances/${id}/bounce`, { reason })
export const receivables = (): Promise<ReceivableRow[]> => request('/credit/receivables')

import type { Amounts, InvoiceStatus, SettlementMode } from '@/types/credit'

/** Credit control (23-Dec): labels and the settlement arithmetic shared by the screens and tests. */
export const INVOICE_STATUS_COLORS: Record<InvoiceStatus, string> = { open: 'blue', partlySettled: 'yellow', settled: 'teal', cancelled: 'gray' }
export const MODE_LABELS: Record<SettlementMode, string> = { cash: 'Cash', bank: 'Bank transfer', online: 'Online (UPI / NEFT)', cheque: 'Cheque', advance: 'Panel advance' }
export const needsReference = (mode: string) => mode === 'bank' || mode === 'online' || mode === 'cheque'
export const panelInvoicePrintPath = (id: string, summary = false) => `/print/panel-invoice/${id}${summary ? '?summary=1' : ''}`

export const settledOf = (a: Amounts) => a.receivedPaise + a.tdsPaise + a.writeOffPaise + a.deductionPaise

/** How a bill row stands after the amounts typed against it (the manual's row colours). */
export function rowState(balancePaise: number, a: Amounts): 'none' | 'partial' | 'full' | 'wrong' {
  const t = settledOf(a)
  if (t === 0) return 'none'
  if (t > balancePaise) return 'wrong'
  return t === balancePaise ? 'full' : 'partial'
}

/** Sum the typed amounts of every row. */
export function totals(rows: Amounts[]): Amounts & { total: number } {
  const t = rows.reduce(
    (s, r) => ({
      receivedPaise: s.receivedPaise + r.receivedPaise,
      tdsPaise: s.tdsPaise + r.tdsPaise,
      writeOffPaise: s.writeOffPaise + r.writeOffPaise,
      deductionPaise: s.deductionPaise + r.deductionPaise,
    }),
    { receivedPaise: 0, tdsPaise: 0, writeOffPaise: 0, deductionPaise: 0 },
  )
  return { ...t, total: settledOf(t) }
}

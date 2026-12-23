import { useQueries } from '@tanstack/react-query'
import type { CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getBill } from '@/api/billing'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { useValueList } from '@/features/masters/queries'
import { formatDateTime } from '@/lib/dates'
import { amountInWords, formatINR } from '@/lib/money'
import type { BillView } from '@/types/opd'
import { billTotals } from './hospitalLib'

const cell: CSSProperties = { border: '1px solid #777', padding: '3px 6px' }
const num: CSSProperties = { ...cell, textAlign: 'right' }
const head: CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }

/** How a bill was paid, from its receipts ("UPI", "Cash + UPI", "Advance"); the payer (cash or panel) is separate. */
function paidBy(b: BillView, label: (code: string) => string): string {
  const modes = new Set<string>()
  let viaReceipts = 0
  for (const r of b.receipts ?? [])
    for (const l of r.lines)
      if (l.amountPaise > 0) {
        modes.add(label(l.mode))
        viaReceipts += l.amountPaise
      }
  // Money taken from the advance is not a receipt line of the bill.
  if (b.paidPaise > viaReceipts) modes.add('Advance')
  return [...modes].join(' + ')
}

/** Combined bill (billing manual, 22-Dec): several bills of one patient printed together, bill by bill, with one total. */
export function CombinedBillPrint() {
  const [params] = useSearchParams()
  const ids = [...new Set((params.get('ids') ?? '').split(',').filter(Boolean))]
  const res = useQueries({ queries: ids.map((id) => ({ queryKey: ['bills', 'one', id], queryFn: () => getBill(id) })) })
  const { data: lh } = useLetterhead()
  const { data: modes } = useValueList('paymentMode')
  const modeLabel = (c: string) => modes?.find((m) => m.code === c)?.label ?? c
  const bills = res
    .map((r) => r.data)
    .filter((b): b is BillView => !!b)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const err = res.find((r) => r.error)?.error
  const ready = !!lh && ids.length > 0 && bills.length === ids.length
  const patients = new Set(bills.map((b) => b.patientId))
  const p = bills[0]?.patient
  const t = bills
    .map(billTotals)
    .reduce((s, x) => ({ gross: s.gross + x.gross, panel: s.panel + x.panel, discount: s.discount + x.discount, net: s.net + x.net, paid: s.paid + x.paid, balance: s.balance + x.balance }), {
      gross: 0,
      panel: 0,
      discount: 0,
      net: 0,
      paid: 0,
      balance: 0,
    })
  return (
    <PrintSheet title="Combined bill" size="a4" ready={ready} error={isApiError(err) ? err.message : !ids.length ? 'Choose the bills to combine.' : undefined}>
      {ready && p && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>Combined bill</div>
          {patients.size > 1 && <div style={{ color: '#c00', fontWeight: 700, marginBottom: 6 }}>These bills are of more than one patient.</div>}
          <div style={{ marginBottom: 8 }}>
            <b>Patient:</b> {p.name} ({p.uhid}) · {p.mobile} · <b>Bills:</b> {bills.map((b) => b.billNo).join(', ')}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <td style={head}>Service</td>
                <td style={head}>Qty</td>
                <td style={{ ...head, textAlign: 'right' }}>Rate</td>
                <td style={{ ...head, textAlign: 'right' }}>Amount</td>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => {
                const x = billTotals(b)
                return [
                  <tr key={`${b.id}-h`}>
                    <td style={{ ...cell, fontWeight: 700, background: '#fafafa' }} colSpan={4}>
                      {b.billNo} · {formatDateTime(b.createdAt)} · Payer: {b.payerName}
                      {paidBy(b, modeLabel) ? ` · Paid by ${paidBy(b, modeLabel)}` : ''}
                      {b.status === 'cancelled' ? ' · CANCELLED' : ''}
                    </td>
                  </tr>,
                  ...b.lines.map((l) => (
                    <tr key={l.id}>
                      <td style={cell}>{l.name}</td>
                      <td style={cell}>{l.qty}</td>
                      <td style={num}>{formatINR(l.ratePaise)}</td>
                      <td style={num}>{formatINR(l.amountPaise)}</td>
                    </tr>
                  )),
                  <tr key={`${b.id}-t`}>
                    <td style={{ ...cell, textAlign: 'right' }} colSpan={3}>
                      Bill total{x.discount ? ` (discount ${formatINR(x.discount)})` : ''}
                      {x.panel ? ` · panel ${formatINR(x.panel)}` : ''} · paid {formatINR(x.paid)}
                    </td>
                    <td style={{ ...num, fontWeight: 700 }}>{formatINR(x.net)}</td>
                  </tr>,
                ]
              })}
            </tbody>
          </table>
          <table style={{ width: '50%', marginLeft: 'auto', marginTop: 10, borderCollapse: 'collapse' }}>
            <tbody>
              {(
                [
                  ['Gross', t.gross],
                  ['Panel share', t.panel],
                  ['Discount', t.discount],
                  ['Patient net', t.net],
                  ['Paid', t.paid],
                  ['Balance', t.balance],
                ] as const
              ).map(([label, v]) => (
                <tr key={label}>
                  <td style={head}>{label}</td>
                  <td style={num}>{formatINR(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 6 }}>Patient net in words: {amountInWords(t.net)}</div>
        </>
      )}
    </PrintSheet>
  )
}

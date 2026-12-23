import type { CSSProperties } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { formatDate } from '@/lib/dates'
import { amountInWords, formatINR } from '@/lib/money'
import { useInvoice } from './queries'

const cell: CSSProperties = { border: '1px solid #777', padding: '3px 5px', fontSize: 11 }
const num: CSSProperties = { ...cell, textAlign: 'right' }
const head: CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }

/** Panel invoice (claim) for the panel: detailed (bill by bill) or summary. */
export function PanelInvoicePrint() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const summary = params.get('summary') === '1'
  const { data: inv, error } = useInvoice(id)
  const { data: lh } = useLetterhead()
  const lines = (inv?.lines ?? []).filter((l) => l.status === 'active')
  return (
    <PrintSheet title={inv ? `Panel invoice ${inv.invoiceNo}` : 'Panel invoice'} size="a4" ready={!!(inv && lh)} error={isApiError(error) ? error.message : undefined}>
      {inv && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>
            Panel invoice {summary ? '(summary)' : ''}
            {inv.status === 'cancelled' ? ' · CANCELLED' : ''}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}>
            <tbody>
              <tr>
                <td style={head}>Invoice No.</td>
                <td style={cell}>{inv.invoiceNo}</td>
                <td style={head}>Date</td>
                <td style={cell}>{formatDate(inv.dispatchDate)}</td>
              </tr>
              <tr>
                <td style={head}>To</td>
                <td style={cell}>
                  {inv.panel?.name}
                  {inv.panel?.address ? `, ${inv.panel.address}` : ''}
                  {inv.panel?.gstin ? ` · GSTIN ${inv.panel.gstin}` : ''}
                </td>
                <td style={head}>Docket / dispatch</td>
                <td style={cell}>
                  {inv.docketNo}
                  {inv.dispatchNo ? ` / ${inv.dispatchNo}` : ''}
                </td>
              </tr>
              <tr>
                <td style={head}>Type</td>
                <td style={cell}>{inv.typeLabel}</td>
                <td style={head}>Bills</td>
                <td style={cell}>{lines.length}</td>
              </tr>
            </tbody>
          </table>
          {!summary && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <td style={head}>#</td>
                  <td style={head}>Bill No. / date</td>
                  <td style={head}>Patient (UHID)</td>
                  <td style={head}>Policy / card</td>
                  <td style={head}>Approval No.</td>
                  <td style={{ ...head, textAlign: 'right' }}>Bill amount</td>
                  <td style={{ ...head, textAlign: 'right' }}>Patient paid</td>
                  <td style={{ ...head, textAlign: 'right' }}>Panel payable</td>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.id}>
                    <td style={cell}>{i + 1}</td>
                    <td style={cell}>
                      {l.billNo} · {formatDate(l.billDate)}
                      {l.ipdNo ? ` · ${l.ipdNo}` : ''}
                    </td>
                    <td style={cell}>
                      {l.patient.name} ({l.patient.uhid})
                    </td>
                    <td style={cell}>{l.patient.policyNo}</td>
                    <td style={cell}>{l.approvalNo}</td>
                    <td style={num}>{formatINR(l.grossPaise)}</td>
                    <td style={num}>{formatINR(l.patientPayablePaise)}</td>
                    <td style={num}>{formatINR(l.panelPayablePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <table style={{ width: '50%', marginLeft: 'auto', marginTop: 10, borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <td style={head}>Total claimed</td>
                <td style={{ ...num, fontWeight: 700 }}>{formatINR(inv.panelPayablePaise)}</td>
              </tr>
              {inv.receivedPaise > 0 && (
                <>
                  <tr>
                    <td style={head}>Received</td>
                    <td style={num}>{formatINR(inv.receivedPaise)}</td>
                  </tr>
                  <tr>
                    <td style={head}>Balance</td>
                    <td style={num}>{formatINR(inv.balancePaise)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
          <div style={{ marginTop: 6, fontSize: 11 }}>Amount claimed in words: {amountInWords(inv.panelPayablePaise)}</div>
          <div style={{ marginTop: 36, display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
            <span>Prepared by {inv.createdByName}</span>
            <span>Authorised signatory</span>
          </div>
        </>
      )}
    </PrintSheet>
  )
}

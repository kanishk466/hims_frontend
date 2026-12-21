import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { rxSummary } from '@/features/eye/eyeLib'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { Letterhead } from '@/features/print/Letterhead'
import type { PageSize } from '@/features/print/pageSizes'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDateTime, formatDay } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { OPTICAL_STATUS_LABELS } from '@/types/optical'
import { useOpticalOrder, useOpticalReport } from './queries'

const cell: React.CSSProperties = { border: '1px solid #555', padding: '3px 6px' }
const head: React.CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }

/** Optical (21-Dec): the order slip the patient keeps (A5): items, deposit, balance, delivery date. Doubles as the order's receipt reprint. */
export function OpticalOrderPrint() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const size: PageSize = params.get('size') === 'a4' ? 'a4' : 'a5'
  const { data: o, error } = useOpticalOrder(id)
  const { data: lh } = useLetterhead()
  const receipts = o?.bill?.receipts ?? []
  return (
    <PrintSheet title={o ? `Optical order ${o.orderNo}` : 'Optical order'} size={size} sizes={['a5', 'a4']} ready={!!(o && lh)} error={isApiError(error) ? error.message : undefined}>
      {o && lh && (
        <div>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, margin: '6px 0' }}>OPTICAL ORDER</div>
          <table style={{ width: '100%', marginBottom: 8 }}>
            <tbody>
              <tr>
                <td className="muted">Order no.</td>
                <td>
                  <b>{o.orderNo}</b>
                </td>
                <td className="muted">Booked</td>
                <td>{formatDateTime(o.createdAt)}</td>
              </tr>
              <tr>
                <td className="muted">Patient</td>
                <td>
                  <b>{o.patient.name}</b> ({o.patient.ageText} / {o.patient.gender})
                </td>
                <td className="muted">UHID</td>
                <td>{o.patient.uhid}</td>
              </tr>
              <tr>
                <td className="muted">Bill no.</td>
                <td>{o.billNo}</td>
                <td className="muted">Payer</td>
                <td>{o.payerName}</td>
              </tr>
              <tr>
                <td className="muted">Status</td>
                <td>{OPTICAL_STATUS_LABELS[o.status]}</td>
                <td className="muted">Expected</td>
                <td>{o.expectedDate ? formatDay(o.expectedDate) : '—'}</td>
              </tr>
            </tbody>
          </table>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12 }} aria-label="Order items">
            <thead>
              <tr>
                <th style={head}>Item</th>
                <th style={head}>Category</th>
                <th style={{ ...head, textAlign: 'right' }}>Qty</th>
                <th style={{ ...head, textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(o.bill?.lines ?? []).map((l) => (
                <tr key={l.id}>
                  <td style={cell}>{l.name}</td>
                  <td style={cell}>{o.lines.find((x) => x.itemId === l.item?.itemId)?.category ?? ''}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{l.qty}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{formatINR(l.amountPaise)}</td>
                </tr>
              ))}
              {o.freeItems.map((f) => (
                <tr key={`${f.batchId}-${f.at}`}>
                  <td style={cell}>{f.name}</td>
                  <td style={cell}>Free</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{f.qty}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{formatINR(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table style={{ width: '100%', marginTop: 8, fontSize: 12 }}>
            <tbody>
              {o.bill && o.bill.discount && o.bill.discount.amountPaise > 0 && (
                <tr>
                  <td className="muted">Discount</td>
                  <td style={{ textAlign: 'right' }}>− {formatINR(o.bill.discount.amountPaise)}</td>
                </tr>
              )}
              {o.panelPaise > 0 && (
                <tr>
                  <td className="muted">Panel pays</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(o.panelPaise)}</td>
                </tr>
              )}
              <tr>
                <td>
                  <b>Patient pays</b>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <b>{formatINR(o.netPaise)}</b>
                </td>
              </tr>
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td className="muted">
                    {r.totalPaise < 0 ? 'Refund' : 'Paid'} {r.receiptNo} · {formatDateTime(r.at)}
                  </td>
                  <td style={{ textAlign: 'right' }}>{formatINR(r.totalPaise)}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <b>Balance at delivery</b>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <b>{formatINR(o.balancePaise)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          {o.rx && (
            <div style={{ marginTop: 8, fontSize: 12 }}>
              <span className="muted">Prescription: </span>
              <span style={{ fontFamily: 'monospace' }}>{rxSummary(o.rx.rx)}</span>
              {o.rx.rx.lensType ? ` · ${o.rx.rx.lensType}` : ''}
              {o.rx.version > 1 ? ` (version ${o.rx.version}, ${o.rx.byName})` : ` (${o.rx.doctorName})`}
            </div>
          )}
          {o.remarks && (
            <div style={{ marginTop: 4, fontSize: 12 }}>
              <span className="muted">Remarks: </span>
              {o.remarks}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 28, fontSize: 11 }}>
            <div className="muted">Please bring this slip when you collect your glasses.</div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ height: 22 }} />
              <b>{o.createdByName}</b>
              <div className="muted">Optical store</div>
            </div>
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

/** A4 print of an optical report with the filters it was run with. */
export function OpticalReportPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = queryFromParams(p)
  const { data: r, error } = useOpticalReport(key, q)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={r?.title ?? 'Report'} size="a4" ready={!!(r && lh)} error={isApiError(error) ? error.message : undefined}>
      {r && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ fontSize: 16, fontWeight: 700 }}>{r.title}</div>
          <div className="muted" style={{ marginBottom: 8 }}>
            {formatDay(q.from)} to {formatDay(q.to)} · printed {formatDateTime(r.generatedAt)}
          </div>
          <ReportBody r={asReport(r)} forPrint />
        </>
      )}
    </PrintSheet>
  )
}

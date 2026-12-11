import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useValueList } from '@/features/masters/queries'
import { patientAgeSex } from '@/features/opd/format'
import { useBill } from '@/features/opd/queries'
import { Letterhead } from '@/features/print/Letterhead'
import type { PageSize } from '@/features/print/pageSizes'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { formatDateTime, formatDay } from '@/lib/dates'
import { amountInWords, formatINR } from '@/lib/money'
import { gstSummary } from './lib'

/** Pharmacy invoice (10-Dec): batch, expiry and GST per line. A5 for the file, 80 mm at the counter. */
export function PharmacyBillPrint() {
  const { billId } = useParams()
  const [params] = useSearchParams()
  const size: PageSize = params.get('size') === 'a5' ? 'a5' : 'thermal'
  const thermal = size === 'thermal'
  const { data: b, error } = useBill(billId)
  const { data: lh } = useLetterhead()
  const { data: modes } = useValueList('paymentMode')
  const modeName = (code: string) => modes?.find((m) => m.code === code)?.label ?? code
  const ph = b?.details?.pharmacy
  const returned = b ? Math.max(0, -(b.adjustmentPaise ?? 0)) : 0
  const balance = b ? b.patientNetPaise + (b.adjustmentPaise ?? 0) - b.paidPaise : 0

  return (
    <PrintSheet title={b ? `Pharmacy bill ${b.billNo}` : 'Pharmacy bill'} size={size} sizes={['thermal', 'a5']} ready={!!(b && lh)} error={isApiError(error) ? error.message : undefined}>
      {b && lh && (
        <div style={{ position: 'relative' }}>
          {b.status === 'cancelled' && (
            <div
              style={{
                position: 'absolute',
                top: '40%',
                left: 0,
                right: 0,
                textAlign: 'center',
                transform: 'rotate(-18deg)',
                fontSize: 40,
                fontWeight: 800,
                color: 'rgba(200,0,0,0.25)',
                pointerEvents: 'none',
              }}
            >
              CANCELLED
            </div>
          )}
          <Letterhead c={lh} compact={thermal} />
          {thermal && <hr />}
          <div style={{ textAlign: 'center', fontWeight: 700, margin: '4px 0' }}>PHARMACY TAX INVOICE{ph ? ` · ${ph.storeName}` : ''}</div>
          <table>
            <tbody>
              <tr>
                <td className="muted">Bill no.</td>
                <td>
                  <b>{b.billNo}</b>
                </td>
                {!thermal && <td className="muted">Date</td>}
                {!thermal && <td>{formatDateTime(b.createdAt)}</td>}
              </tr>
              {thermal && (
                <tr>
                  <td className="muted">Date</td>
                  <td>{formatDateTime(b.createdAt)}</td>
                </tr>
              )}
              <tr>
                <td className="muted">{ph?.walkIn ? 'Customer' : 'Patient'}</td>
                <td>
                  <b>{ph?.walkIn?.name ?? b.patient.name}</b>
                </td>
                {!thermal && <td className="muted">{ph?.walkIn ? 'Mobile' : 'UHID'}</td>}
                {!thermal && <td>{ph?.walkIn ? (ph.walkIn.mobile ?? '') : `${b.patient.uhid} · ${patientAgeSex(b.patient)}`}</td>}
              </tr>
              {ph?.prescribedBy && (
                <tr>
                  <td className="muted">Prescribed by</td>
                  <td colSpan={3}>{ph.prescribedBy}</td>
                </tr>
              )}
            </tbody>
          </table>
          <hr />
          <table>
            <thead>
              <tr className="rule">
                <th>Item</th>
                {!thermal && <th>HSN</th>}
                <th>Batch / exp</th>
                <th className="num">Qty</th>
                {!thermal && <th className="num">MRP</th>}
                {!thermal && <th className="num">GST</th>}
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {b.lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}</td>
                  {!thermal && <td>{l.item?.hsnCode ?? ''}</td>}
                  <td style={{ fontSize: 10 }}>
                    {l.item?.batchNo}
                    <br />
                    {l.item ? formatDay(l.item.expiry).slice(3) : ''}
                  </td>
                  <td className="num">{l.qty}</td>
                  {!thermal && <td className="num">{formatINR(l.ratePaise)}</td>}
                  {!thermal && <td className="num">{l.item?.gstPercent ?? 0}%</td>}
                  <td className="num">{formatINR(l.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <hr />
          <table>
            <tbody>
              <tr>
                <td>Total (MRP)</td>
                <td className="num">{formatINR(b.grossPaise)}</td>
              </tr>
              {b.discount && ['auto', 'approved'].includes(b.discount.status) && (
                <tr>
                  <td>Discount ({b.discount.reason})</td>
                  <td className="num">− {formatINR(b.discount.amountPaise)}</td>
                </tr>
              )}
              <tr style={{ fontWeight: 700 }}>
                <td>Net payable</td>
                <td className="num">{formatINR(b.patientNetPaise)}</td>
              </tr>
              {returned > 0 && (
                <tr>
                  <td>Returned</td>
                  <td className="num">− {formatINR(returned)}</td>
                </tr>
              )}
              <tr>
                <td>Paid</td>
                <td className="num">{formatINR(b.paidPaise)}</td>
              </tr>
              {balance > 0 && b.status !== 'cancelled' && (
                <tr style={{ fontWeight: 700 }}>
                  <td>Balance due</td>
                  <td className="num">{formatINR(balance)}</td>
                </tr>
              )}
            </tbody>
          </table>
          <div style={{ fontSize: 10, marginTop: 4 }}>{amountInWords(b.patientNetPaise)}</div>
          <hr />
          <table style={{ fontSize: 10 }}>
            <thead>
              <tr className="rule">
                <th>GST</th>
                <th className="num">Taxable</th>
                <th className="num">CGST</th>
                <th className="num">SGST</th>
              </tr>
            </thead>
            <tbody>
              {gstSummary(b).map(([rate, r]) => (
                <tr key={rate}>
                  <td>{rate}%</td>
                  <td className="num">{formatINR(r.taxable)}</td>
                  <td className="num">{formatINR(Math.floor(r.tax / 2))}</td>
                  <td className="num">{formatINR(r.tax - Math.floor(r.tax / 2))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="muted" style={{ fontSize: 9 }}>
            Prices are MRP inclusive of GST.
          </div>
          {b.receipts.length > 0 && (
            <>
              <hr />
              <table style={{ fontSize: 11 }}>
                <tbody>
                  {b.receipts.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.kind === 'refund' ? 'Refund ' : ''}
                        {r.receiptNo} <span className="muted">{r.lines.map((l) => modeName(l.mode)).join(' + ')}</span>
                      </td>
                      <td className="num">{formatINR(r.totalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <hr />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, marginTop: thermal ? 0 : 24 }}>
            <span>Dispensed by {ph?.dispenserName ?? b.createdByName}</span>
            {!thermal && <span>Pharmacist's signature</span>}
          </div>
          <div className="muted" style={{ fontSize: 9, textAlign: 'center', marginTop: 4 }}>
            Medicines once sold are taken back only with this bill. Keep out of reach of children.
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

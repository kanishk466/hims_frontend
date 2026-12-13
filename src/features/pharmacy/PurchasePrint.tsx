import { useParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { formatDateTime, formatDay } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { PO_STATUS_LABELS } from '@/types/pharmacy'
import { useLocations, usePurchaseOrder, useStockEntry } from './queries'

/** Main Drug Store (13-Dec): A4 print of a purchase order, to send to the supplier. */
export function PurchaseOrderPrint() {
  const { id } = useParams() as { id: string }
  const { data: o, error } = usePurchaseOrder(id)
  const { data: lh } = useLetterhead()
  const total = (l: { qty: number; ratePaise: number; gstPercent: number }) => Math.round(l.qty * l.ratePaise * (1 + l.gstPercent / 100))
  return (
    <PrintSheet title={o ? `Purchase order ${o.poNo}` : 'Purchase order'} size="a4" ready={!!(o && lh)} error={isApiError(error) ? error.message : undefined}>
      {o && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 16, margin: '6px 0' }}>PURCHASE ORDER</div>
          <table>
            <tbody>
              <tr>
                <td className="muted">PO no.</td>
                <td>{o.poNo}</td>
                <td className="muted">Date</td>
                <td>{formatDateTime(o.createdAt)}</td>
              </tr>
              <tr>
                <td className="muted">To</td>
                <td>{o.supplierName}</td>
                <td className="muted">Deliver to</td>
                <td>{o.storeName}</td>
              </tr>
              <tr>
                <td className="muted">Expected by</td>
                <td>{o.expectedDate ? formatDay(o.expectedDate) : '—'}</td>
                <td className="muted">Status</td>
                <td>{PO_STATUS_LABELS[o.status]}</td>
              </tr>
            </tbody>
          </table>
          <table className="lines" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>#</th>
                <th>Item</th>
                <th style={{ textAlign: 'right' }}>Qty</th>
                <th>Unit</th>
                <th style={{ textAlign: 'right' }}>Rate</th>
                <th style={{ textAlign: 'right' }}>GST</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{l.name}</td>
                  <td style={{ textAlign: 'right' }}>{l.qty}</td>
                  <td>{l.unit}</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(l.ratePaise)}</td>
                  <td style={{ textAlign: 'right' }}>{l.gstPercent}%</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(total(l))}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={6} style={{ textAlign: 'right', fontWeight: 700 }}>
                  Total
                </td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(o.totalPaise)}</td>
              </tr>
            </tbody>
          </table>
          {o.remarks && <div style={{ marginTop: 8 }}>Remark: {o.remarks}</div>}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40 }}>
            <div>Prepared by: {o.createdByName}</div>
            <div>Approved by: {o.approvedByName ?? '________________'}</div>
          </div>
        </>
      )}
    </PrintSheet>
  )
}

/** Main Drug Store (13-Dec): A4 print of a GRN (goods received note). */
export function GrnPrint() {
  const { id } = useParams() as { id: string }
  const { data: e, error } = useStockEntry(id)
  const { data: lh } = useLetterhead()
  const { data: locs } = useLocations()
  const kind = e?.kind === 'opening' ? 'OPENING STOCK' : e?.kind === 'adjustIn' ? 'STOCK-IN WITHOUT GRN' : 'GOODS RECEIVED NOTE'
  return (
    <PrintSheet title={e ? `GRN ${e.entryNo}` : 'GRN'} size="a4" ready={!!(e && lh)} error={isApiError(error) ? error.message : undefined}>
      {e && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 16, margin: '6px 0' }}>
            {kind}
            {e.status === 'draft' ? ' (DRAFT — not in stock)' : ''}
          </div>
          <table>
            <tbody>
              <tr>
                <td className="muted">GRN no.</td>
                <td>{e.entryNo}</td>
                <td className="muted">Date</td>
                <td>{formatDateTime(e.postedAt ?? e.at)}</td>
              </tr>
              <tr>
                <td className="muted">Supplier</td>
                <td>{e.supplierName ?? '—'}</td>
                <td className="muted">Store</td>
                <td>{locs?.find((l) => l.id === e.storeId)?.name ?? ''}</td>
              </tr>
              <tr>
                <td className="muted">Invoice</td>
                <td>
                  {e.invoiceNo ?? '—'}
                  {e.invoiceDate ? ` · ${formatDay(e.invoiceDate)}` : ''}
                </td>
                <td className="muted">Purchase order</td>
                <td>{e.poNo ?? (e.source === 'pr' ? 'By purchase request' : '—')}</td>
              </tr>
            </tbody>
          </table>
          <table className="lines" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>#</th>
                <th>Item</th>
                <th>Batch</th>
                <th>Expiry</th>
                <th style={{ textAlign: 'right' }}>Qty</th>
                <th style={{ textAlign: 'right' }}>Free</th>
                <th style={{ textAlign: 'right' }}>Rate</th>
                <th style={{ textAlign: 'right' }}>MRP</th>
                <th style={{ textAlign: 'right' }}>Value</th>
              </tr>
            </thead>
            <tbody>
              {e.lines.map((l, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{l.name}</td>
                  <td>{l.batchNo}</td>
                  <td>{l.expiry >= '2099-01-01' ? '—' : formatDay(l.expiry)}</td>
                  <td style={{ textAlign: 'right' }}>{l.qty}</td>
                  <td style={{ textAlign: 'right' }}>{l.freeQty || ''}</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(l.costPaise)}</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(l.mrpPaise)}</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(l.qty * l.costPaise)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={8} style={{ textAlign: 'right', fontWeight: 700 }}>
                  Total
                </td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(e.totalCostPaise)}</td>
              </tr>
            </tbody>
          </table>
          {e.remarks && <div style={{ marginTop: 8 }}>Remark: {e.remarks}</div>}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40 }}>
            <div>Entered by: {e.byName}</div>
            <div>Posted by: {e.postedByName ?? '________________'}</div>
          </div>
        </>
      )}
    </PrintSheet>
  )
}

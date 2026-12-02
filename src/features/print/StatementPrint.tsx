import { useParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { useStatementView } from '../opd/queries'
import { patientAgeSex } from '../opd/format'
import { Letterhead } from './Letterhead'
import { PrintSheet } from './PrintLayout'
import { useLetterhead } from './queries'

const STATUS_LABEL: Record<string, string> = {
  unpaid: 'Unpaid',
  partlyPaid: 'Partly paid',
  paid: 'Paid',
  cancelled: 'Cancelled',
}

/** P1 §6 screen 9 — the printable patient statement: every bill (cancelled included) and
 *  every receipt ever made, A4. Uses the shared `useLetterhead()` for clinic branding, like
 *  every other print page, rather than `getStatementView()`'s own bundled (and incompatible —
 *  no `state`/`gstin`) `clinic` field. */
export function StatementPrint() {
  const { patientId } = useParams()
  const { data: s, error } = useStatementView(patientId)
  const { data: lh } = useLetterhead()

  return (
    <PrintSheet title={s ? `Statement · ${s.patient.name}` : 'Statement'} size="a4" ready={!!(s && lh)} error={isApiError(error) ? error.message : undefined}>
      {s && lh && (
        <div>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, margin: '4px 0 12px' }}>PATIENT STATEMENT</div>
          <table>
            <tbody>
              <tr>
                <td className="muted" style={{ width: '14%' }}>
                  Patient
                </td>
                <td style={{ width: '36%' }}>
                  <b>{s.patient.name}</b>
                </td>
                <td className="muted" style={{ width: '14%' }}>
                  UHID
                </td>
                <td>{s.patient.uhid}</td>
              </tr>
              <tr>
                <td className="muted">Age/Sex</td>
                <td>{patientAgeSex(s.patient)}</td>
                <td className="muted">Printed</td>
                <td>{formatDateTime(s.printedAt)}</td>
              </tr>
            </tbody>
          </table>
          <hr />
          <table>
            <tbody>
              <tr>
                <td>Outstanding</td>
                <td className="num" style={{ fontWeight: 700 }}>
                  {formatINR(s.outstandingPaise)}
                </td>
              </tr>
              <tr>
                <td>Advance balance</td>
                <td className="num" style={{ fontWeight: 700 }}>
                  {formatINR(s.advancePaise)}
                </td>
              </tr>
            </tbody>
          </table>
          <hr />
          <div style={{ fontWeight: 600, margin: '8px 0 4px' }}>Bills</div>
          <table>
            <thead>
              <tr className="rule">
                <th>Date</th>
                <th>Bill no.</th>
                <th>Status</th>
                <th className="num">Net</th>
                <th className="num">Paid</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {s.bills.map((b) => (
                <tr key={b.billId}>
                  <td>{formatDateTime(b.date)}</td>
                  <td>{b.billNo}</td>
                  <td>{STATUS_LABEL[b.status] ?? b.status}</td>
                  <td className="num">{formatINR(b.patientNet + b.adjustments)}</td>
                  <td className="num">{formatINR(b.paid)}</td>
                  <td className="num">{formatINR(b.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontWeight: 600, margin: '12px 0 4px' }}>Receipts</div>
          <table>
            <thead>
              <tr className="rule">
                <th>Date</th>
                <th>Receipt no.</th>
                <th>Kind</th>
                <th>Bill</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {s.receipts.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    No receipts yet.
                  </td>
                </tr>
              )}
              {s.receipts.map((r) => (
                <tr key={r.receiptNo}>
                  <td>{formatDateTime(r.at)}</td>
                  <td>{r.receiptNo}</td>
                  <td>{r.kind}</td>
                  <td>{r.billNo ?? '—'}</td>
                  <td className="num">{formatINR(r.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="muted" style={{ fontSize: 9, textAlign: 'center', marginTop: 16 }}>
            This is a computer-generated statement.
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

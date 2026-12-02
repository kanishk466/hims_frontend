import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { formatDateTime } from '@/lib/dates'
import { amountInWords, formatINR } from '@/lib/money'
import { useNotePrintView } from '../opd/queries'
import { patientAgeSex } from '../opd/format'
import { Letterhead } from './Letterhead'
import type { PageSize } from './pageSizes'
import { PrintSheet } from './PrintLayout'
import { useLetterhead } from './queries'

/** P1 §6 screen 9 — the printable slip for a credit or debit note. Uses the shared
 *  `useLetterhead()` for clinic branding, like every other print page, rather than
 *  `getNotePrintView()`'s own bundled `clinic` field. */
export function NotePrint() {
  const { noteId } = useParams()
  const [params] = useSearchParams()
  const size: PageSize = params.get('size') === 'thermal' ? 'thermal' : 'a5'
  const { data: n, error } = useNotePrintView(noteId)
  const { data: lh } = useLetterhead()
  const thermal = size === 'thermal'
  const isCredit = n?.note.kind === 'credit'

  return (
    <PrintSheet title={n ? `${n.note.noteNo}` : 'Note'} size={size} sizes={['thermal', 'a5']} ready={!!(n && lh)} error={isApiError(error) ? error.message : undefined}>
      {n && lh && (
        <div>
          <Letterhead c={lh} compact={thermal} />
          {thermal && <hr />}
          <div style={{ textAlign: 'center', fontWeight: 700, margin: '4px 0' }}>{isCredit ? 'CREDIT NOTE' : 'DEBIT NOTE'}</div>
          <table>
            <tbody>
              <tr>
                <td className="muted" style={{ width: '14%' }}>
                  Note no.
                </td>
                <td style={{ width: '36%' }}>
                  <b>{n.note.noteNo}</b>
                </td>
                <td className="muted" style={{ width: '14%' }}>
                  Date
                </td>
                <td>{formatDateTime(n.note.createdAt)}</td>
              </tr>
              <tr>
                <td className="muted">Patient</td>
                <td>
                  {n.patient.name} · {patientAgeSex(n.patient)}
                </td>
                <td className="muted">Bill no.</td>
                <td>{n.bill.billNo}</td>
              </tr>
            </tbody>
          </table>
          <hr />
          {n.note.lines.length > 0 ? (
            <table>
              <thead>
                <tr className="rule">
                  <th>Service</th>
                  <th className="num">Qty</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {n.note.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{l.name}</td>
                    <td className="num">{l.qty}</td>
                    <td className="num">{formatINR(l.patientPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Text>Flat discount on the patient share.</Text>
          )}
          <hr />
          <table>
            <tbody>
              <tr style={{ fontWeight: 700 }}>
                <td>Total {isCredit ? 'credited' : 'added'}</td>
                <td className="num">{formatINR(n.note.patientPaise)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ fontSize: 10, marginTop: 4 }}>{amountInWords(n.note.patientPaise)}</div>
          <div style={{ fontSize: 11, marginTop: 8 }}>
            Reason: {n.note.reason}
            {n.note.status === 'approved' && n.note.decidedByName ? ` · approved by ${n.note.decidedByName}` : ''}
            {n.note.status === 'pending' ? ' · awaiting approval' : ''}
          </div>
          <hr />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              marginTop: thermal ? 0 : 24,
            }}
          >
            <span>Raised by {n.note.requestedByName}</span>
            {!thermal && <span>Authorised signatory</span>}
          </div>
          <div className="muted" style={{ fontSize: 9, textAlign: 'center', marginTop: 4 }}>
            This is a computer-generated note. Printed {formatDateTime(n.printedAt)}.
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

function Text({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12 }}>{children}</div>
}

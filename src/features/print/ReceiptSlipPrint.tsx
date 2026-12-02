import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { formatDateTime } from '@/lib/dates'
import { amountInWords, formatINR } from '@/lib/money'
import type { ReceiptKind } from '@/types/opd'
import { useValueList } from '../masters/queries'
import { patientAgeSex } from '../opd/format'
import { useReceiptPrintView } from '../opd/queries'
import { Letterhead } from './Letterhead'
import type { PageSize } from './pageSizes'
import { PrintSheet } from './PrintLayout'
import { useLetterhead } from './queries'

const TITLE: Record<ReceiptKind, string> = {
  payment: 'PAYMENT RECEIPT',
  advance: 'ADVANCE DEPOSIT RECEIPT',
  refund: 'REFUND RECEIPT',
  advanceRefund: 'ADVANCE REFUND RECEIPT',
}

/**
 * P1 §6 screen 8 — the printable slip for any one receipt (payment, advance deposit,
 * refund, or advance refund alike), reached from the reprint-search screen or straight
 * after taking money. Uses the shared `useLetterhead()` for clinic branding, like every
 * other print page, rather than `getReceiptPrintView()`'s own bundled `clinic` field.
 */
export function ReceiptSlipPrint() {
  const { receiptId } = useParams()
  const [params] = useSearchParams()
  const size: PageSize = params.get('size') === 'a5' ? 'a5' : 'thermal'
  const duplicate = params.get('duplicate') === '1'
  const { data: r, error } = useReceiptPrintView(receiptId, duplicate)
  const { data: lh } = useLetterhead()
  const { data: modes } = useValueList('paymentMode')
  const modeName = (code: string) => modes?.find((m) => m.code === code)?.label ?? code
  const thermal = size === 'thermal'

  return (
    <PrintSheet title={r ? r.receipt.receiptNo : 'Receipt'} size={size} sizes={['thermal', 'a5']} ready={!!(r && lh)} error={isApiError(error) ? error.message : undefined}>
      {r && lh && (
        <div style={{ position: 'relative' }}>
          {r.duplicate && <Stamp text="DUPLICATE COPY" />}
          <Letterhead c={lh} compact={thermal} />
          {thermal && <hr />}
          <div style={{ textAlign: 'center', fontWeight: 700, margin: '4px 0' }}>{TITLE[r.receipt.kind]}</div>
          <table>
            <tbody>
              <Row a="Receipt no." b={r.receipt.receiptNo} c="Date" d={formatDateTime(r.receipt.at)} thermal={thermal} />
              <Row a="Patient" b={r.patient.name} c="UHID" d={r.patient.uhid} thermal={thermal} />
              {!thermal && <Row a="Age/Sex" b={patientAgeSex(r.patient)} c="Bill no." d={r.bill?.billNo ?? '—'} thermal={thermal} />}
              {thermal && r.bill && <Row a="Bill no." b={r.bill.billNo} c="Received by" d={r.receipt.receivedByName} thermal={thermal} />}
            </tbody>
          </table>
          <hr />
          <table>
            <tbody>
              {r.receipt.lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    {modeName(l.mode)}
                    {l.reference ? ` (${l.reference})` : ''}
                  </td>
                  <td className="num">{formatINR(l.amountPaise)}</td>
                </tr>
              ))}
              <tr style={{ fontWeight: 700 }}>
                <td>Total</td>
                <td className="num">{r.receipt.totalPaise < 0 ? `− ${formatINR(-r.receipt.totalPaise)}` : formatINR(r.receipt.totalPaise)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ fontSize: 10, marginTop: 4 }}>{amountInWords(Math.abs(r.receipt.totalPaise))}</div>
          <hr />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              marginTop: thermal ? 0 : 24,
            }}
          >
            <span>Received by {r.receipt.receivedByName}</span>
            {!thermal && <span>Authorised signatory</span>}
          </div>
          <div className="muted" style={{ fontSize: 9, textAlign: 'center', marginTop: 4 }}>
            This is a computer-generated receipt. Printed {formatDateTime(r.printedAt)}.
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

function Row({ a, b, c, d, thermal }: { a: string; b: string; c: string; d: string; thermal: boolean }) {
  if (thermal)
    return (
      <>
        <tr>
          <td className="muted">{a}</td>
          <td>{b}</td>
        </tr>
        <tr>
          <td className="muted">{c}</td>
          <td>{d}</td>
        </tr>
      </>
    )
  return (
    <tr>
      <td className="muted" style={{ width: '14%' }}>
        {a}
      </td>
      <td style={{ width: '36%' }}>
        <b>{b}</b>
      </td>
      <td className="muted" style={{ width: '14%' }}>
        {c}
      </td>
      <td>{d}</td>
    </tr>
  )
}

function Stamp({ text }: { text: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: '40%',
        left: 0,
        right: 0,
        textAlign: 'center',
        transform: 'rotate(-18deg)',
        fontSize: 32,
        fontWeight: 800,
        color: 'rgba(0,0,0,0.2)',
        border: '4px solid rgba(0,0,0,0.2)',
        pointerEvents: 'none',
      }}
    >
      {text}
    </div>
  )
}

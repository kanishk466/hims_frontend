import type { CSSProperties, ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDate, formatDateTime } from '@/lib/dates'
import { useOtBooking, useOtReport } from './queries'

const cell: CSSProperties = { border: '1px solid #555', padding: '3px 6px', verticalAlign: 'top' }
const head: CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }
const WOUND: Record<string, string> = { clean: 'Clean', cleanContaminated: 'Clean-contaminated', contaminated: 'Contaminated', dirty: 'Dirty' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontWeight: 700, borderBottom: '1px solid #999', marginBottom: 3 }}>{title}</div>
      <div style={{ whiteSpace: 'pre-wrap' }}>{children}</div>
    </div>
  )
}

/** Operation notes (22-Dec), printed for the patient file. */
export function OtNotePrint() {
  const { id } = useParams()
  const { data: b, error } = useOtBooking(id)
  const { data: lh } = useLetterhead()
  const n = b?.operativeNote
  return (
    <PrintSheet title={b ? `Operation notes ${b.bookingNo}` : 'Operation notes'} size="a4" ready={!!(b && lh)} error={isApiError(error) ? error.message : undefined}>
      {b && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>Department of surgery — operation notes</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}>
            <tbody>
              <tr>
                <td style={head}>Patient</td>
                <td style={cell}>
                  {b.patient.name} ({b.patient.uhid}) · {b.patient.gender} · {b.patient.ageText}
                </td>
                <td style={head}>IPD No.</td>
                <td style={cell}>{b.ipdNo}</td>
              </tr>
              <tr>
                <td style={head}>Date / OT</td>
                <td style={cell}>
                  {formatDate(b.date)} {b.startTime}–{b.endTime} · {b.theatre} · {b.bookingNo}
                </td>
                <td style={head}>Surgeon</td>
                <td style={cell}>{b.surgeonName}</td>
              </tr>
              <tr>
                <td style={head}>Anaesthesia</td>
                <td style={cell}>{[n?.anaesthesiaType || b.anaesthesia, b.anaesthetist].filter(Boolean).join(' · ')}</td>
                <td style={head}>Approach</td>
                <td style={cell}>{n?.approach ?? ''}</td>
              </tr>
              <tr>
                <td style={head}>Surgery</td>
                <td style={cell} colSpan={3}>
                  {[b.procedure, ...b.extraSurgeries.map((x) => x.name)].join(' + ')}
                </td>
              </tr>
            </tbody>
          </table>
          {n && (
            <>
              {n.preOpDiagnosis && <Section title="Pre-operative diagnosis">{n.preOpDiagnosis}</Section>}
              {n.postOpDiagnosis && <Section title="Post-operative diagnosis">{n.postOpDiagnosis}</Section>}
              <Section title="Procedure">{n.procedureDone}</Section>
              {n.findings && <Section title="Findings">{n.findings}</Section>}
              {n.complications && <Section title="Complications">{n.complications}</Section>}
              {n.countsCorrect && <Section title="Counts correct">{n.countsCorrect}</Section>}
              {n.drains && <Section title="Drains">{n.drains}</Section>}
              {n.implants && <Section title="Implants">{n.implants}</Section>}
              {n.bloodLoss && <Section title="Blood loss">{n.bloodLoss}</Section>}
              {n.postOpInstructions && <Section title="Post-operative instructions">{n.postOpInstructions}</Section>}
              <Section title="Classification">
                {[
                  n.department && `Department: ${n.department}`,
                  n.natureOfSurgery && `Nature: ${n.natureOfSurgery === 'emergency' ? 'Emergency' : 'Elective'}`,
                  n.woundClass && `Wound: ${WOUND[n.woundClass]}`,
                  n.asaClass && `ASA ${n.asaClass}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Section>
              {b.doneAt && (
                <div style={{ marginTop: 6, fontSize: 11 }}>
                  Surgery done {formatDateTime(b.doneAt)} · entry by {n.by}
                </div>
              )}
            </>
          )}
          <div style={{ borderTop: '1px solid #000', paddingTop: 4, marginTop: 40, width: '45%' }}>{b.surgeonName} — signature</div>
        </>
      )}
    </PrintSheet>
  )
}

/** An OT report, printed. */
export function OtReportPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = queryFromParams(p)
  const { data: r, error } = useOtReport(key, { from: q.from, to: q.to })
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={r?.title ?? 'Report'} size="a4" ready={!!(r && lh)} error={isApiError(error) ? error.message : undefined}>
      {r && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ fontSize: 16, fontWeight: 700 }}>{r.title}</div>
          <div className="muted" style={{ marginBottom: 8 }}>
            {formatDate(q.from)} to {formatDate(q.to)} · printed {formatDateTime(r.generatedAt)}
          </div>
          <ReportBody r={asReport(r)} forPrint />
        </>
      )}
    </PrintSheet>
  )
}

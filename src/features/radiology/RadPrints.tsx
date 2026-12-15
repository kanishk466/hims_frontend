import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { useObjectUrl } from '@/features/opd/patientMedia.lib'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDateTime, formatDay } from '@/lib/dates'
import { radQueryFromParams } from './lib'
import { useRadDetail, useRadLists, useRadReport, useSignatureBlob } from './queries'

/** Formatting the editor makes, as it should look on paper. */
const REPORT_CSS = `
.rad-report p { margin: 0 0 4px; }
.rad-report h2, .rad-report h3, .rad-report h4 { margin: 8px 0 4px; }
.rad-report ul, .rad-report ol { margin: 0 0 4px; padding-left: 20px; }
.rad-report table { border-collapse: collapse; margin: 4px 0; }
.rad-report td, .rad-report th { border: 1px solid #888; padding: 2px 6px; vertical-align: top; }
.rad-report td p, .rad-report th p { margin: 0; }
`

/** Radiology (15-Dec): one study's report on A4 — letterhead, patient, report, impression, signature. */
export function RadReportPrint() {
  const { id } = useParams() as { id: string }
  const { data: d, error } = useRadDetail(id)
  const { data: lh } = useLetterhead()
  const { data: lists } = useRadLists()
  const approved = d?.reportStatus === 'approved'
  const sig = useSignatureBlob(d?.approvedBy ?? null, !!(approved && d?.signature))
  const sigUrl = useObjectUrl(sig.data)
  const sigReady = !(approved && d?.signature) || !!sigUrl || sig.isError
  const section = lists?.sections.find((s) => s.code === d?.section)?.label
  return (
    <PrintSheet title={d ? `${d.testName} — ${d.patient.name}` : 'Radiology report'} size="a4" ready={!!(d && lh && sigReady)} error={isApiError(error) ? error.message : undefined}>
      <style>{REPORT_CSS}</style>
      {d && lh && (
        <div style={{ position: 'relative' }}>
          {!approved && (
            <div
              aria-label="Draft"
              style={{
                position: 'absolute',
                top: '40%',
                left: 0,
                right: 0,
                textAlign: 'center',
                fontSize: 56,
                fontWeight: 800,
                color: 'rgba(200,0,0,0.12)',
                transform: 'rotate(-20deg)',
                pointerEvents: 'none',
              }}
            >
              DRAFT — NOT APPROVED
            </div>
          )}
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, margin: '4px 0 6px' }}>{(section ? `${section} report` : 'Radiology report').toUpperCase()}</div>
          <table>
            <tbody>
              <tr>
                <td className="muted">Patient</td>
                <td>
                  <b>{d.patient.name}</b> ({d.patient.ageText} / {d.patient.gender})
                </td>
                <td className="muted">UHID</td>
                <td>{d.patient.uhid}</td>
              </tr>
              <tr>
                <td className="muted">Referred by</td>
                <td>{d.doctorName ?? 'SELF'}</td>
                <td className="muted">Accession no.</td>
                <td>{d.accessionNo}</td>
              </tr>
              <tr>
                <td className="muted">Study date</td>
                <td>{d.inAt ? formatDateTime(d.inAt) : ''}</td>
                <td className="muted">Reported</td>
                <td>{d.approvedAt ? formatDateTime(d.approvedAt) : ''}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 14, margin: '12px 0 8px', textDecoration: 'underline' }}>{d.testName.toUpperCase()}</div>
          {/* Cleaned by the server on save: only the editor's own formatting is kept. */}
          <div className="rad-report" dangerouslySetInnerHTML={{ __html: d.report ?? '' }} />
          {d.finding && (
            <div style={{ marginTop: 10 }}>
              <b>IMPRESSION:</b> <b>{d.finding}</b>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 32, fontSize: 11 }}>
            <div className="muted" style={{ maxWidth: '55%' }}>
              {d.technicianName ? `Technician: ${d.technicianName}. ` : ''}Please correlate clinically. This report is not valid for medico-legal purposes.
            </div>
            {approved && (
              <div style={{ textAlign: 'right' }}>
                {sigUrl ? <img src={sigUrl} alt="Signature" style={{ height: 44, maxWidth: 180, objectFit: 'contain' }} /> : <div style={{ height: 36 }} />}
                <div>
                  <b>{d.approvedByName}</b>
                </div>
                {d.approvedByDesignation && <div className="muted">{d.approvedByDesignation}</div>}
              </div>
            )}
          </div>
          <div className="muted" style={{ textAlign: 'center', marginTop: 8, fontSize: 10 }}>
            — End of report —
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

/** A4 print of a radiology MIS report with the filters it was run with. */
export function RadReportListPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = radQueryFromParams(p)
  const { data: r, error } = useRadReport(key, q)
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
          <ReportBody r={r} forPrint />
        </>
      )}
    </PrintSheet>
  )
}

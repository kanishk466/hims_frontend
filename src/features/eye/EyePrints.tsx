import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import type { PageSize } from '@/features/print/pageSizes'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { formatDate, formatDateTime, formatDay } from '@/lib/dates'
import { amountInWords, formatINR } from '@/lib/money'
import { headLabel } from '@/types/eye'
import { fullRx } from './eyeLib'
import { useRxVersion } from '@/features/optical/queries'
import { useEstimate, useEyeVisit } from './queries'

const cell: React.CSSProperties = { border: '1px solid #555', padding: '3px 2px', textAlign: 'center' }
const head: React.CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }

/** Eye (20-Dec): the spectacle prescription the patient takes to the optician (A5 by default). */
export function GlassRxPrint() {
  const { visitId } = useParams()
  const [params] = useSearchParams()
  const size: PageSize = params.get('size') === 'a4' ? 'a4' : 'a5'
  const { data: v, error } = useEyeVisit(visitId)
  const { data: lh } = useLetterhead()
  // Optical (21-Dec): ?version= prints a version changed at the optical store.
  const versionId = params.get('version')
  const { data: changed, error: versionError } = useRxVersion(versionId)
  const rx = versionId ? (changed ? fullRx(changed.rx) : null) : v?.exam?.glassRx ? fullRx(v.exam.glassRx) : null
  return (
    <PrintSheet
      title={v ? `Glass prescription · ${v.patient.name}` : 'Glass prescription'}
      size={size}
      sizes={['a5', 'a4']}
      ready={!!(v && lh && (!versionId || changed))}
      error={
        isApiError(error) ? error.message : isApiError(versionError) ? versionError.message : v && !rx && (!versionId || changed) ? 'No spectacle prescription was saved for this visit.' : undefined
      }
    >
      {v && lh && rx && (
        <div>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, margin: '6px 0' }}>SPECTACLE PRESCRIPTION</div>
          <table style={{ width: '100%', marginBottom: 8 }}>
            <tbody>
              <tr>
                <td className="muted">Patient</td>
                <td>
                  <b>{v.patient.name}</b> ({v.patient.ageText} / {v.patient.gender})
                </td>
                <td className="muted">UHID</td>
                <td>{v.patient.uhid}</td>
              </tr>
              <tr>
                <td className="muted">Date</td>
                <td>{formatDay(v.visit.date)}</td>
                <td className="muted">Visit</td>
                <td>{v.visit.visitNo}</td>
              </tr>
            </tbody>
          </table>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 11, tableLayout: 'fixed' }} aria-label="Spectacle prescription">
            <colgroup>
              <col style={{ width: '14%' }} />
            </colgroup>
            <thead>
              <tr>
                <th style={head} rowSpan={2} />
                <th style={head} colSpan={5}>
                  RIGHT EYE (OD)
                </th>
                <th style={head} colSpan={5}>
                  LEFT EYE (OS)
                </th>
              </tr>
              <tr>
                {['Sph', 'Cyl', 'Axis', 'Prism', 'VA', 'Sph', 'Cyl', 'Axis', 'Prism', 'VA'].map((h, i) => (
                  <th key={i} style={head}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ ...cell, fontWeight: 700 }}>Distance</td>
                {(['od', 'os'] as const).flatMap((e) =>
                  (['sph', 'cyl', 'axis', 'prism', 'va'] as const).map((c) => (
                    <td key={`${e}-${c}`} style={cell}>
                      {rx.distance[e][c]}
                    </td>
                  )),
                )}
              </tr>
              <tr>
                <td style={{ ...cell, fontWeight: 700 }}>Add</td>
                <td style={cell} colSpan={5}>
                  {rx.add.od}
                </td>
                <td style={cell} colSpan={5}>
                  {rx.add.os}
                </td>
              </tr>
              <tr>
                <td style={{ ...cell, fontWeight: 700 }}>Near</td>
                {(['od', 'os'] as const).flatMap((e) => [
                  ...(['sph', 'cyl', 'axis'] as const).map((c) => (
                    <td key={`${e}-${c}`} style={cell}>
                      {rx.near[e][c]}
                    </td>
                  )),
                  <td key={`${e}-nv`} style={cell} colSpan={2}>
                    {rx.near[e].nv}
                  </td>,
                ])}
              </tr>
            </tbody>
          </table>
          <table style={{ width: '100%', marginTop: 8, fontSize: 12 }}>
            <tbody>
              {(rx.pd.distance || rx.pd.near) && (
                <tr>
                  <td className="muted" style={{ width: 130 }}>
                    PD
                  </td>
                  <td>
                    {rx.pd.distance && `Distance ${rx.pd.distance} mm`}
                    {rx.pd.distance && rx.pd.near ? ' · ' : ''}
                    {rx.pd.near && `Near ${rx.pd.near} mm`}
                  </td>
                </tr>
              )}
              {rx.lensType && (
                <tr>
                  <td className="muted">Lens</td>
                  <td>{rx.lensType}</td>
                </tr>
              )}
              {rx.use && (
                <tr>
                  <td className="muted">Use</td>
                  <td>{rx.use}</td>
                </tr>
              )}
              {rx.frame && (
                <tr>
                  <td className="muted">Advice</td>
                  <td>{rx.frame}</td>
                </tr>
              )}
              {rx.remarks && (
                <tr>
                  <td className="muted">Remarks</td>
                  <td>{rx.remarks}</td>
                </tr>
              )}
            </tbody>
          </table>
          {changed && changed.version > 1 && (
            <div className="muted" style={{ marginTop: 6, fontSize: 11 }}>
              Version {changed.version}: changed at the optical store by {changed.byName} on {formatDate(changed.at)}
              {changed.reason ? ` (${changed.reason})` : ''}. Original prescription by {v.visit.doctorName}.
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 36, fontSize: 11 }}>
            <div className="muted">Please get your eyes checked again in one year, or earlier if vision changes.</div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ height: 28 }} />
              <b>{v.visit.doctorName}</b>
              {v.visit.doctorQualification && <div className="muted">{v.visit.doctorQualification}</div>}
              <div className="muted">{v.visit.departmentName}</div>
              {v.visit.doctorRegistrationNo && (
                <div className="muted">
                  Reg. no. {v.visit.doctorRegistrationNo}
                  {v.visit.doctorCouncil ? ` (${v.visit.doctorCouncil})` : ''}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

/** Eye (20-Dec): the surgery cost estimate given to the patient (A4). */
export function EyeEstimatePrint() {
  const { id } = useParams()
  const { data: e, error } = useEstimate(id)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={e ? `Estimate ${e.estimateNo} · ${e.patient.name}` : 'Surgery estimate'} size="a4" ready={!!(e && lh)} error={isApiError(error) ? error.message : undefined}>
      {e && lh && (
        <div style={{ position: 'relative' }}>
          {e.status === 'cancelled' && (
            <div
              aria-label="Cancelled"
              style={{
                position: 'absolute',
                top: '35%',
                left: 0,
                right: 0,
                textAlign: 'center',
                fontSize: 64,
                fontWeight: 800,
                color: 'rgba(200,0,0,0.15)',
                transform: 'rotate(-20deg)',
                pointerEvents: 'none',
              }}
            >
              CANCELLED
            </div>
          )}
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, margin: '6px 0' }}>SURGERY ESTIMATE</div>
          <table style={{ width: '100%', marginBottom: 10 }}>
            <tbody>
              <tr>
                <td className="muted">Patient</td>
                <td>
                  <b>{e.patient.name}</b> ({e.patient.ageText} / {e.patient.gender})
                </td>
                <td className="muted">Estimate no.</td>
                <td>
                  <b>{e.estimateNo}</b>
                </td>
              </tr>
              <tr>
                <td className="muted">UHID</td>
                <td>{e.patient.uhid}</td>
                <td className="muted">Date</td>
                <td>{formatDate(e.createdAt)}</td>
              </tr>
              <tr>
                <td className="muted">Surgery</td>
                <td>
                  <b>{e.advice.surgeryName}</b> — {e.advice.eye}
                </td>
                <td className="muted">Valid till</td>
                <td>{formatDay(e.validUntil)}</td>
              </tr>
              <tr>
                <td className="muted">Surgeon</td>
                <td>{e.advice.doctorName}</td>
                <td className="muted">Payer</td>
                <td>{e.payer || 'Cash'}</td>
              </tr>
              {e.advice.diagnosis && (
                <tr>
                  <td className="muted">Diagnosis</td>
                  <td colSpan={3}>{e.advice.diagnosis}</td>
                </tr>
              )}
            </tbody>
          </table>
          <table style={{ borderCollapse: 'collapse', width: '100%' }} aria-label="Estimate charges">
            <thead>
              <tr>
                <th style={{ ...head, textAlign: 'left', width: 40 }}>#</th>
                <th style={{ ...head, textAlign: 'left' }}>Particulars</th>
                <th style={{ ...head, textAlign: 'right', width: 140 }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {e.lines.map((l, i) => (
                <tr key={i}>
                  <td style={{ ...cell, textAlign: 'left' }}>{i + 1}</td>
                  <td style={{ ...cell, textAlign: 'left' }}>{l.label || headLabel(l.head)}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{formatINR(l.amountPaise)}</td>
                </tr>
              ))}
              <tr>
                <td style={cell} />
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>Total</td>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{formatINR(e.grossPaise)}</td>
              </tr>
              {e.discountPaise > 0 && (
                <tr>
                  <td style={cell} />
                  <td style={{ ...cell, textAlign: 'right' }}>Discount</td>
                  <td style={{ ...cell, textAlign: 'right' }}>− {formatINR(e.discountPaise)}</td>
                </tr>
              )}
              <tr>
                <td style={cell} />
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>Estimated amount</td>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700, fontSize: 14 }}>{formatINR(e.netPaise)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ marginTop: 6 }}>
            <b>In words:</b> {amountInWords(e.netPaise)}
          </div>
          {e.notes && <div style={{ marginTop: 6 }}>Note: {e.notes}</div>}
          <ul style={{ fontSize: 11, marginTop: 12, paddingLeft: 18 }} className="muted">
            <li>This is an estimate, not a bill. The final bill may differ with the lens chosen, length of stay, medicines and any complication.</li>
            <li>Investigations and fitness for surgery are charged separately unless included above.</li>
            <li>The estimate is valid till {formatDay(e.validUntil)}.</li>
          </ul>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 12 }}>
            <div>
              <div style={{ borderTop: '1px solid #555', width: 200, paddingTop: 4 }}>Patient / relative</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ borderTop: '1px solid #555', width: 200, paddingTop: 4 }}>{e.createdByName} (Counsellor)</div>
            </div>
          </div>
          <div className="muted" style={{ fontSize: 10, marginTop: 10 }}>
            Made {formatDateTime(e.createdAt)}
          </div>
        </div>
      )}
    </PrintSheet>
  )
}

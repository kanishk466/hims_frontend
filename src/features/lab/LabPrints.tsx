import { Fragment } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDateTime, formatDay } from '@/lib/dates'
import type { LabRequestDetail } from '@/types/lab'
import { code128Svg } from './barcode'
import { FLAG_LABEL, labQueryFromParams } from './lib'
import { useLabLists, useLabReport, useLabVisit, useSampleLabels } from './queries'

/** Laboratory (14-Dec): 50 × 25 mm barcode labels, one per sample (thermal label printer or any printer). */
export function LabLabelsPrint() {
  const [p] = useSearchParams()
  const ids = (p.get('ids') ?? '').split(',').filter(Boolean)
  const { data: samples, error } = useSampleLabels(ids)
  const { data: lists } = useLabLists()
  return (
    <PrintSheet title="Sample labels" size="label" ready={!!(samples && lists)} error={isApiError(error) ? error.message : undefined}>
      {samples?.map((s, i) => (
        <div key={s.id} className="lab-label" style={{ height: '22mm', overflow: 'hidden', pageBreakAfter: i < samples.length - 1 ? 'always' : undefined }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontWeight: 700 }}>
            <span style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', maxWidth: '70%' }}>{s.patient.name}</span>
            <span>
              {s.patient.ageText}/{s.patient.gender}
            </span>
          </div>
          <div dangerouslySetInnerHTML={{ __html: code128Svg(s.sampleNo, 26) }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8 }}>
            <span style={{ fontWeight: 700 }}>{s.sampleNo}</span>
            <span>{s.patient.uhid}</span>
          </div>
          <div style={{ fontSize: 7, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
            {lists?.containers.find((c) => c.code === s.container)?.label ?? s.container} · {s.tests.map((t) => t.testName).join(', ')}
          </div>
        </div>
      ))}
    </PrintSheet>
  )
}

/** Laboratory (14-Dec): the patient's lab report (approved tests only), section by section. */
export function LabReportPrint() {
  const { visitId } = useParams() as { visitId: string }
  const { data: v, error } = useLabVisit(visitId)
  const { data: lh } = useLetterhead()
  const { data: lists } = useLabLists()
  const approved = (v?.requests ?? []).filter((r) => r.status === 'approved').sort((a, b) => a.printOrder - b.printOrder)
  // Tests printed on their own page go last, one per page; the rest share pages by section.
  const shared = approved.filter((r) => !r.printSeparate)
  const separate = approved.filter((r) => r.printSeparate)
  const sections = [...new Set(shared.map((r) => r.section))]
  const sectionName = (c: string) => lists?.sections.find((s) => s.code === c)?.label ?? c
  // Microbiology (17-Dec): a culture not yet final prints its preliminary report on its own page.
  const prelims = (v?.requests ?? []).filter((r) => r.status !== 'approved' && r.culture?.prelim)
  const pages: { title: string; tests: LabRequestDetail[]; prelim?: boolean }[] = [
    ...(shared.length ? [{ title: '', tests: shared }] : []),
    ...separate.map((r) => ({ title: r.testName, tests: [r] })),
    ...prelims.map((r) => ({ title: r.testName, tests: [r], prelim: true })),
  ]
  const approvers = [...new Map(approved.map((r) => [r.approvedByName, r.approvedByDesignation])).entries()]
  const first = approved[0] ?? prelims[0]
  return (
    <PrintSheet title={v ? `Lab report — ${v.patient.name}` : 'Lab report'} size="a4" ready={!!(v && lh && lists)} error={isApiError(error) ? error.message : undefined}>
      {v && lh && !approved.length && !prelims.length && <p>No approved results on this visit yet.</p>}
      {v &&
        lh &&
        pages.map((page, pi) => (
          <div key={pi} style={{ pageBreakAfter: pi < pages.length - 1 ? 'always' : undefined }}>
            <Letterhead c={lh} />
            <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, margin: '4px 0 6px' }}>{page.prelim ? 'PRELIMINARY REPORT' : 'LABORATORY REPORT'}</div>
            <table>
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
                  <td className="muted">Referred by</td>
                  <td>{v.doctorName ?? 'SELF'}</td>
                  <td className="muted">Visit</td>
                  <td>
                    {v.visitNo} · {formatDay(v.date)}
                  </td>
                </tr>
                <tr>
                  <td className="muted">Collected</td>
                  <td>{first?.collectedAt ? formatDateTime(first.collectedAt) : ''}</td>
                  <td className="muted">Reported</td>
                  <td>
                    {page.prelim
                      ? formatDateTime(page.tests[0]!.culture!.prelim!.at)
                      : first?.approvedAt
                        ? formatDateTime(
                            approved
                              .map((r) => r.approvedAt!)
                              .sort()
                              .at(-1)!,
                          )
                        : ''}
                  </td>
                </tr>
              </tbody>
            </table>
            {(page.title ? [page.tests[0]!.section] : sections).map((sec) => (
              <div key={sec} style={{ marginTop: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 13, borderBottom: '1px solid #000', textTransform: 'uppercase' }}>{sectionName(sec)}</div>
                {page.tests
                  .filter((r) => r.section === sec)
                  .map((r) => (
                    <TestBlock key={r.id} r={r} prelim={page.prelim} />
                  ))}
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 28, fontSize: 11 }}>
              <div className="muted">Results relate only to the sample tested. Please correlate clinically.</div>
              <div style={{ textAlign: 'right' }}>
                {(page.prelim ? [[page.tests[0]!.culture!.prelim!.byName, null] as const] : approvers).map(([name, des]) => (
                  <div key={name} style={{ marginLeft: 24 }}>
                    <div style={{ height: 28 }} />
                    <b>{name}</b>
                    {des && <div className="muted">{des}</div>}
                  </div>
                ))}
              </div>
            </div>
            <div className="muted" style={{ textAlign: 'center', marginTop: 8, fontSize: 10 }}>
              — End of report —
            </div>
          </div>
        ))}
    </PrintSheet>
  )
}

function TestBlock({ r, prelim }: { r: LabRequestDetail; prelim?: boolean }) {
  const all = r.values ?? r.rows
  // A heading prints only when a result under it does.
  const rows = all.filter((x, i) => {
    if (x.kind !== 'header') return true
    for (let j = i + 1; j < all.length && all[j]!.kind !== 'header'; j++) if (all[j]!.value) return true
    return false
  })
  return (
    <div style={{ marginTop: 6, breakInside: 'avoid' }}>
      <div style={{ fontWeight: 700 }}>
        {r.testName}
        <span className="muted" style={{ fontWeight: 400 }}>
          {' '}
          · Sample {r.sampleNo}
          {r.method ? ` · ${r.method}` : ''}
        </span>
      </div>
      {r.reportType === 'values' && (
        <table className="lines" style={{ marginTop: 2 }}>
          <thead>
            <tr>
              <th style={{ width: '38%' }}>Test</th>
              <th>Result</th>
              <th>Unit</th>
              <th>Biological reference range</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) =>
              x.kind === 'header' ? (
                <tr key={i}>
                  <td colSpan={4} style={{ fontWeight: 700 }}>
                    {x.name}
                  </td>
                </tr>
              ) : x.value ? (
                <tr key={i}>
                  <td style={{ fontWeight: x.bold ? 700 : undefined, paddingLeft: 8 }}>
                    {x.name}
                    {x.comment && <div className="muted">{x.comment}</div>}
                  </td>
                  <td style={{ fontWeight: x.flag ? 700 : undefined }}>
                    {x.value}
                    {x.flag && <span style={{ marginLeft: 6 }}>{x.flag === 'A' ? '*' : x.flag}</span>}
                  </td>
                  <td>{x.unit ?? ''}</td>
                  <td>{x.range}</td>
                </tr>
              ) : null,
            )}
          </tbody>
        </table>
      )}
      {r.textReport && <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{r.textReport}</div>}
      {r.reportType === 'culture' && r.culture && <CultureBlock r={r} prelim={prelim} />}
      {!prelim && r.comment && (
        <div style={{ marginTop: 4 }}>
          <b>Comment:</b> {r.comment}
        </div>
      )}
      {r.interpretation && (
        <div className="muted" style={{ marginTop: 4 }}>
          <b>Interpretation:</b> {r.interpretation}
        </div>
      )}
      {rows.some((x) => x.flag) && (
        <div className="muted" style={{ fontSize: 10 }}>
          {Object.entries(FLAG_LABEL)
            .filter(([k]) => rows.some((x) => x.flag === k))
            .map(([k, l]) => `${k === 'A' ? '*' : k} = ${l}`)
            .join(' · ')}
        </div>
      )}
    </div>
  )
}

const SIR: Record<string, string> = { S: 'Sensitive', I: 'Intermediate', R: 'Resistant' }

/** Microbiology (17-Dec): microscopy, growth, and each organism's sensitivity by antibiotic group. */
function CultureBlock({ r, prelim }: { r: LabRequestDetail; prelim?: boolean }) {
  const c = r.culture!
  if (prelim)
    return (
      <div style={{ marginTop: 4 }}>
        <div style={{ whiteSpace: 'pre-wrap' }}>
          <b>Preliminary:</b> {c.prelim!.text}
        </div>
        <div className="muted" style={{ marginTop: 4 }}>
          This is not the final report. The final report follows when the culture is complete.
        </div>
      </div>
    )
  const m = c.microscopy
  const seen = m
    ? [m.gramStain && `Gram stain: ${m.gramStain}`, m.pusCells && `Pus cells: ${m.pusCells}`, m.epithelialCells && `Epithelial cells: ${m.epithelialCells}`, m.rbc && `RBC: ${m.rbc}`, m.other].filter(
        Boolean,
      )
    : []
  return (
    <div style={{ marginTop: 4 }}>
      {seen.length > 0 && (
        <div>
          <b>Microscopy:</b> {seen.join(' · ')}
        </div>
      )}
      {c.growth === 'noGrowth' && (
        <div style={{ marginTop: 4 }}>
          <b>Culture:</b> {c.noGrowthText}
        </div>
      )}
      {c.growth === 'growth' &&
        c.isolates.map((iso, i) => {
          const groups = [...new Set(iso.antibiotics.map((a) => a.group ?? 'Others'))]
          const mic = iso.antibiotics.some((a) => a.mic)
          return (
            <div key={iso.organismId} style={{ marginTop: 6, breakInside: 'avoid' }}>
              <div>
                <b>Organism isolated{c.isolates.length > 1 ? ` (${i + 1})` : ''}:</b>{' '}
                <b>
                  <i>{iso.organismName}</i>
                </b>
                {iso.colonyCount ? ` · Colony count: ${iso.colonyCount}` : ''}
              </div>
              {iso.comment && <div className="muted">{iso.comment}</div>}
              {iso.antibiotics.length > 0 && (
                <table className="lines" style={{ marginTop: 2 }}>
                  <thead>
                    <tr>
                      <th style={{ width: '45%' }}>Antibiotic</th>
                      <th>Interpretation</th>
                      {mic && <th>MIC (µg/mL)</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <Fragment key={g}>
                        <tr>
                          <td colSpan={mic ? 3 : 2} style={{ fontWeight: 700 }}>
                            {g}
                          </td>
                        </tr>
                        {iso.antibiotics
                          .filter((a) => (a.group ?? 'Others') === g)
                          .map((a) => (
                            <tr key={a.antibioticId}>
                              <td style={{ paddingLeft: 8 }}>{a.name}</td>
                              <td style={{ fontWeight: a.result === 'R' ? 700 : undefined }}>{a.result ? `${SIR[a.result]} (${a.result})` : ''}</td>
                              {mic && <td>{a.mic ?? ''}</td>}
                            </tr>
                          ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )
        })}
    </div>
  )
}

/** A4 print of a lab report list with the filters it was run with. */
export function LabReportListPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = labQueryFromParams(p)
  const { data: r, error } = useLabReport(key, q)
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

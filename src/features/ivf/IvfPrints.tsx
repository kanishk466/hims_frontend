import type { CSSProperties, ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDateTime, formatDay } from '@/lib/dates'
import { CYCLE_TYPE_LABELS, EMBRYO_DAYS, type IvfPatient } from '@/types/ivf'
import { useConsentPrint, useCycle, useIvfReport } from './queries'

const cell: CSSProperties = { border: '1px solid #555', padding: '3px 6px', verticalAlign: 'top' }
const head: CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }
const who = (p: IvfPatient) => `${p.name} (${p.uhid}, ${p.ageText})`

/** An IVF consent (21-Dec): the clinic's text with the couple's names filled in, signed on paper and scanned back. */
export function IvfConsentPrint() {
  const { coupleId, key } = useParams()
  const [params] = useSearchParams()
  const { data: c, error } = useConsentPrint(coupleId, key, params.get('cycle'))
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={c?.title ?? 'Consent'} size="a4" ready={!!(c && lh)} error={isApiError(error) ? error.message : undefined}>
      {c && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>{c.title}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 10 }}>
            <tbody>
              <tr>
                <td style={head}>Patient</td>
                <td style={cell}>{who(c.female)}</td>
                <td style={head}>Couple ID</td>
                <td style={cell}>{c.coupleNo}</td>
              </tr>
              <tr>
                <td style={head}>Spouse</td>
                <td style={cell}>{who(c.male)}</td>
                <td style={head}>IVF No.</td>
                <td style={cell}>
                  {c.ivfNo ?? '—'}
                  {c.cycleNo ? ` · cycle ${c.cycleNo}` : ''}
                </td>
              </tr>
            </tbody>
          </table>
          {c.paragraphs.map((p, i) => (
            <p key={i} style={{ margin: '0 0 8px', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
              {p}
            </p>
          ))}
          <p style={{ margin: '10px 0', fontWeight: 600 }}>Declaration: {c.declaration}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '28px 40px', marginTop: 30 }}>
            {c.signatories.map((s) => (
              <div key={s}>
                <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>
                  {s} — name, signature
                  <span style={{ float: 'right' }}>Date: ____________</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </PrintSheet>
  )
}

/** Cycle summary (21-Dec): stimulation, egg pick-up, lab, transfer, freezing and outcome on one sheet. */
export function IvfCyclePrint() {
  const { id } = useParams()
  const { data: x, error } = useCycle(id)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={x ? `Cycle ${x.cycleNo}` : 'IVF cycle'} size="a4" ready={!!(x && lh)} error={isApiError(error) ? error.message : undefined}>
      {x && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ fontSize: 16, fontWeight: 700, margin: '6px 0' }}>
            {CYCLE_TYPE_LABELS[x.type]} cycle {x.cycleNo} — {x.statusLabel}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}>
            <tbody>
              <tr>
                <td style={head}>Female</td>
                <td style={cell}>{who(x.female)}</td>
                <td style={head}>Male</td>
                <td style={cell}>{who(x.male)}</td>
              </tr>
              <tr>
                <td style={head}>Couple / IVF No.</td>
                <td style={cell}>
                  {x.coupleNo} / {x.ivfNo}
                </td>
                <td style={head}>Protocol, start</td>
                <td style={cell}>
                  {x.protocol || '—'}, {formatDay(x.startDate)} · {x.doctorName}
                </td>
              </tr>
            </tbody>
          </table>
          {!!x.stimulation.drugs?.length && (
            <Section title="Stimulation">
              {x.stimulation.drugs.map((d) => `${d.name} ${d.dose} (D${d.fromDay}–D${d.toDay})`).join('; ')}
              {x.stimulation.triggerAt ? `. Trigger ${x.stimulation.triggerDrug ?? ''} at ${x.stimulation.triggerAt.replace('T', ' ')}` : ''}
              {!!x.stimulation.scans?.length && (
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 4 }}>
                  <thead>
                    <tr>
                      {['Date', 'Day', 'Right', 'Left', 'ET', 'E2', 'LH', 'P4'].map((h) => (
                        <th key={h} style={head}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {x.stimulation.scans.map((s, i) => (
                      <tr key={i}>
                        <td style={cell}>{formatDay(s.date)}</td>
                        <td style={cell}>D{s.day}</td>
                        <td style={cell}>{s.rightFollicles}</td>
                        <td style={cell}>{s.leftFollicles}</td>
                        <td style={cell}>{s.endometriumMm ?? ''}</td>
                        <td style={cell}>{s.e2 ?? ''}</td>
                        <td style={cell}>{s.lh ?? ''}</td>
                        <td style={cell}>{s.p4 ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          )}
          {x.opu && (
            <Section title="Egg pick-up">
              {x.opu.at.replace('T', ' ')}: {x.opu.follicles} follicles, {x.opu.total} eggs (MII {x.opu.mii}, MI {x.opu.mi}, GV {x.opu.gv}, degenerate {x.opu.degenerate}). {x.opu.complications}
            </Section>
          )}
          {x.sperm && (
            <Section title="Sperm">
              {x.sperm.source}, {x.sperm.collection}. Raw: {x.sperm.volumeMl ?? '—'} ml, {x.sperm.countMillion ?? '—'} M/ml, motility {x.sperm.motilityPct ?? '—'}%, morphology{' '}
              {x.sperm.morphologyPct ?? '—'}%. Processed ({x.sperm.processing}): {x.sperm.finalMotileMillion ?? '—'} M motile.
            </Section>
          )}
          {x.fertilization && (
            <Section title="Fertilization">
              IVF {x.fertilization.ivfEggs}, ICSI {x.fertilization.icsiEggs}: 2PN {x.fertilization.twoPn}
              {x.fertilization.ivfEggs + x.fertilization.icsiEggs ? ` (${Math.round((x.fertilization.twoPn / (x.fertilization.ivfEggs + x.fertilization.icsiEggs)) * 100)}%)` : ''}.{' '}
              {x.fertilization.remarks}
            </Section>
          )}
          {x.thaw && <Section title="Thaw">{x.thaw.straws.map((s) => `${s.strawCode}: ${s.survived}/${s.count} survived`).join('; ')}</Section>}
          {!!x.embryos.length && (
            <Section title="Embryos">
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={head}>#</th>
                    {EMBRYO_DAYS.map((d) => (
                      <th key={d} style={head}>
                        {d.toUpperCase()}
                      </th>
                    ))}
                    <th style={head}>Fate</th>
                  </tr>
                </thead>
                <tbody>
                  {x.embryos.map((e) => (
                    <tr key={e.no}>
                      <td style={cell}>E{e.no}</td>
                      {EMBRYO_DAYS.map((d) => (
                        <td key={d} style={cell}>
                          {[e[d]?.cells, e[d]?.grade].filter(Boolean).join(' ')}
                        </td>
                      ))}
                      <td style={cell}>{e.fate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}
          {x.transfer && (
            <Section title="Embryo transfer">
              {x.transfer.at.replace('T', ' ')}: {x.transfer.embryoNos.map((n) => `E${n}`).join(', ')} ({x.transfer.stage}
              {x.transfer.grade ? `, ${x.transfer.grade}` : ''}), {x.transfer.difficulty}. Doctor {x.transfer.doctorName}, embryologist {x.transfer.embryologist}.{' '}
              {x.transfer.lutealSupport ? `Luteal support: ${x.transfer.lutealSupport}.` : ''}
            </Section>
          )}
          {!!x.straws.length && (
            <Section title="Cryopreserved">
              {x.straws
                .map(
                  (s) =>
                    `${s.strawCode} (${s.material}${s.material === 'embryo' ? ` ${s.embryoNos.map((n) => `E${n}`).join('+')}` : ` ×${s.count}`}) tank ${s.tank}/${s.canister}, until ${formatDay(s.storageUntil)}, ${s.status}`,
                )
                .join('; ')}
            </Section>
          )}
          {x.outcomeRecord && (
            <Section title="Outcome">
              {x.outcome}
              {x.outcomeRecord.betaHcgValue !== undefined ? `. β-hCG ${x.outcomeRecord.betaHcgValue} (${x.outcomeRecord.betaHcgDate ? formatDay(x.outcomeRecord.betaHcgDate) : ''})` : ''}
              {x.outcomeRecord.sacs !== undefined ? `. Sacs ${x.outcomeRecord.sacs}, heartbeats ${x.outcomeRecord.heartbeats ?? 0}` : ''}
              {x.outcomeRecord.nextPlan ? `. Next: ${x.outcomeRecord.nextPlan}` : ''}
            </Section>
          )}
        </>
      )}
    </PrintSheet>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontWeight: 700, borderBottom: '1px solid #999', marginBottom: 3 }}>{title}</div>
      <div>{children}</div>
    </div>
  )
}

/** An IVF report, printed. */
export function IvfReportPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = queryFromParams(p)
  const { data: r, error } = useIvfReport(key, { from: q.from, to: q.to })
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

import type { CSSProperties, ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDate, formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { ADMISSION_TYPE_LABELS, CHARGE_SOURCE_LABELS, type AdmissionView } from '@/types/ipd'
import { useAdmission, useIpdReport, useRunningBill } from './queries'

const cell: CSSProperties = { border: '1px solid #555', padding: '3px 6px', verticalAlign: 'top' }
const head: CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5' }
const right: CSSProperties = { ...cell, textAlign: 'right' }

/** Patient, IPD No., bed and doctor, on every IPD print. */
function PatientBlock({ a }: { a: AdmissionView }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}>
      <tbody>
        <tr>
          <td style={head}>Patient</td>
          <td style={cell}>
            {a.patient.name} ({a.patient.uhid}) · {a.patient.gender} · {a.patient.ageText}
          </td>
          <td style={head}>IPD No.</td>
          <td style={cell}>{a.ipdNo}</td>
        </tr>
        <tr>
          <td style={head}>Consultant</td>
          <td style={cell}>
            {a.doctorName}
            {a.departmentName ? ` (${a.departmentName})` : ''}
          </td>
          <td style={head}>Ward / bed</td>
          <td style={cell}>{a.bed?.label ?? ''}</td>
        </tr>
        <tr>
          <td style={head}>Admitted</td>
          <td style={cell}>{formatDateTime(a.admittedAt)}</td>
          <td style={head}>{a.dischargedAt ? 'Discharged' : 'Payer'}</td>
          <td style={cell}>{a.dischargedAt ? formatDateTime(a.dischargedAt) : a.payerName}</td>
        </tr>
      </tbody>
    </table>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontWeight: 700, borderBottom: '1px solid #999', marginBottom: 3 }}>{title}</div>
      <div style={{ whiteSpace: 'pre-wrap' }}>{children}</div>
    </div>
  )
}

/** Admission sheet (22-Dec): admission details and the attendant's consent line. */
export function IpdAdmissionPrint() {
  const { id } = useParams()
  const { data: a, error } = useAdmission(id)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={a ? `Admission ${a.ipdNo}` : 'Admission'} size="a4" ready={!!(a && lh)} error={isApiError(error) ? error.message : undefined}>
      {a && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>Admission sheet</div>
          <PatientBlock a={a} />
          <Section title="Admission">
            {ADMISSION_TYPE_LABELS[a.admissionType]} admission. Reason: {a.reason}
            {a.provisionalDiagnosis ? `\nProvisional diagnosis: ${a.provisionalDiagnosis}` : ''}
            {a.referredBy ? `\nReferred by: ${a.referredBy}` : ''}
            {a.panelApprovalNo ? `\nPanel approval: ${a.panelApprovalNo}` : ''}
          </Section>
          <Section title="Attendant">{[a.attendant.name, a.attendant.relation, a.attendant.mobile].filter(Boolean).join(' · ') || '—'}</Section>
          <Section title="Allergies">{a.patient.allergies.join(', ') || 'None recorded'}</Section>
          <p style={{ marginTop: 16 }}>
            I agree to the admission of the patient named above and to the investigations and treatment the treating doctors find necessary. The hospital’s charges and rules have been explained to me.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, marginTop: 40 }}>
            <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>Patient / attendant — name, signature</div>
            <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>Admitted by: {a.history[0]?.by ?? ''}</div>
          </div>
        </>
      )}
    </PrintSheet>
  )
}

/** Interim / running bill (22-Dec): bed days and every charge so far. */
export function IpdBillPrint() {
  const { id } = useParams()
  const { data: a, error } = useAdmission(id)
  const { data: b } = useRunningBill(id)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={a ? `Interim bill ${a.ipdNo}` : 'Interim bill'} size="a4" ready={!!(a && b && lh)} error={isApiError(error) ? error.message : undefined}>
      {a && b && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>
            {b.finalBill ? `IPD bill details (final bill ${b.finalBill.billNo})` : 'Interim bill (not a final bill)'}
          </div>
          <PatientBlock a={a} />
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={head}>Date</th>
                <th style={head}>Particulars</th>
                <th style={head}>Head</th>
                <th style={head}>Qty</th>
                <th style={head}>Rate</th>
                <th style={head}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {b.bedDays.map((d, i) => (
                <tr key={`bed${i}`}>
                  <td style={cell}>
                    {formatDate(d.from)}
                    {d.to !== d.from ? ` – ${formatDate(d.to)}` : ''}
                  </td>
                  <td style={cell}>
                    {d.serviceName} ({d.wardName})
                  </td>
                  <td style={cell}>{CHARGE_SOURCE_LABELS.bed}</td>
                  <td style={right}>{d.days}</td>
                  <td style={right}>{formatINR(d.ratePaise)}</td>
                  <td style={right}>{formatINR(d.amountPaise)}</td>
                </tr>
              ))}
              {b.charges
                .filter((c) => c.status === 'active')
                .map((c) => (
                  <tr key={c.id}>
                    <td style={cell}>{formatDate(c.at)}</td>
                    <td style={cell}>{c.name}</td>
                    <td style={cell}>{CHARGE_SOURCE_LABELS[c.source]}</td>
                    <td style={right}>{c.qty}</td>
                    <td style={right}>{formatINR(c.ratePaise)}</td>
                    <td style={right}>{formatINR(c.amountPaise)}</td>
                  </tr>
                ))}
              <tr>
                <td style={{ ...head, textAlign: 'right' }} colSpan={5}>
                  Total
                </td>
                <td style={{ ...right, fontWeight: 700 }}>{formatINR(b.totalPaise)}</td>
              </tr>
            </tbody>
          </table>
          <table style={{ width: '50%', borderCollapse: 'collapse', marginTop: 8 }}>
            <tbody>
              {b.bySource.map((s) => (
                <tr key={s.source}>
                  <td style={cell}>{CHARGE_SOURCE_LABELS[s.source]}</td>
                  <td style={right}>{formatINR(s.amountPaise)}</td>
                </tr>
              ))}
              <tr>
                <td style={cell}>Advance with the hospital</td>
                <td style={right}>{formatINR(b.advancePaise)}</td>
              </tr>
            </tbody>
          </table>
          <div className="muted" style={{ marginTop: 8 }}>
            Rates are as per {b.payerName === 'Cash' ? 'the hospital tariff' : `the ${b.payerName} tariff`}; the panel’s share, if any, is worked out on the final bill.
          </div>
        </>
      )}
    </PrintSheet>
  )
}

/** Discharge summary (22-Dec). */
export function IpdDischargePrint() {
  const { id } = useParams()
  const { data: a, error } = useAdmission(id)
  const { data: lh } = useLetterhead()
  const s = a?.dischargeSummary
  return (
    <PrintSheet title={a ? `Discharge summary ${a.ipdNo}` : 'Discharge summary'} size="a4" ready={!!(a && lh)} error={isApiError(error) ? error.message : undefined}>
      {a && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, margin: '6px 0' }}>
            {a.dischargeAdvice && a.dischargeAdvice.type !== 'normal' ? `Discharge summary — ${a.dischargeAdvice.typeLabel}` : 'Discharge summary'}
          </div>
          <PatientBlock a={a} />
          <Section title="Final diagnosis">
            {a.finalDiagnosis.length ? a.finalDiagnosis.map((d) => `${d.name}${d.code ? ` (ICD-10 ${d.code})` : ''}${d.primary ? ' — primary' : ''}`).join('\n') : a.provisionalDiagnosis || '—'}
          </Section>
          {s?.presentingComplaints && <Section title="Presenting complaints">{s.presentingComplaints}</Section>}
          {s?.history && <Section title="History">{s.history}</Section>}
          {s?.examination && <Section title="Examination at admission">{s.examination}</Section>}
          {s?.investigations && <Section title="Significant investigations">{s.investigations}</Section>}
          {s?.course && <Section title="Course in hospital">{s.course}</Section>}
          {s?.procedures && <Section title="Procedures / surgery">{s.procedures}</Section>}
          {s?.conditionAtDischarge && <Section title="Condition at discharge">{s.conditionAtDischarge}</Section>}
          {s?.medications && <Section title="Medicines on discharge">{s.medications}</Section>}
          {s?.advice && <Section title="Advice">{s.advice}</Section>}
          {s?.followUp && <Section title="Follow-up">{s.followUp}</Section>}
          {a.patient.allergies.length > 0 && <Section title="Allergies">{a.patient.allergies.join(', ')}</Section>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, marginTop: 40 }}>
            <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>{a.doctorName} — signature</div>
            <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>Received by (patient / attendant)</div>
          </div>
        </>
      )}
    </PrintSheet>
  )
}

/** An IPD report, printed. */
export function IpdReportPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = queryFromParams(p)
  const { data: r, error } = useIpdReport(key, { from: q.from, to: q.to })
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

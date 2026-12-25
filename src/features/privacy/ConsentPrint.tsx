import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { formatDay } from '@/lib/dates'
import { useNotices, usePatientConsents } from './queries'

const box: React.CSSProperties = {
  display: 'inline-block',
  width: 11,
  height: 11,
  border: '1px solid #333',
  marginRight: 4,
  verticalAlign: 'middle',
  textAlign: 'center',
  lineHeight: '10px',
  fontSize: 10,
}

/**
 * DPDP (24-Dec): the consent form the patient (or parent / guardian) reads and signs. Each use of
 * the data has its own Yes / No; choices already on record are ticked.
 */
export function ConsentPrint() {
  const { patientId } = useParams()
  const { data, error } = usePatientConsents(patientId)
  const { data: notices } = useNotices()
  const { data: lh } = useLetterhead()
  const [printedAt] = useState(() => new Date().toISOString())
  const p = data?.patient
  return (
    <PrintSheet title={p ? `Consent form · ${p.name}` : 'Consent form'} size="a4" sizes={['a4']} ready={!!(data && notices && lh)} error={isApiError(error) ? error.message : undefined}>
      {data && notices && lh && p && (
        <div style={{ fontSize: 12 }}>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, margin: '6px 0 2px' }}>CONSENT FOR USE OF PERSONAL DATA</div>
          <div className="muted" style={{ textAlign: 'center', marginBottom: 8 }}>
            Digital Personal Data Protection Act, 2023
          </div>
          <table style={{ width: '100%', marginBottom: 8 }}>
            <tbody>
              <tr>
                <td className="muted">Patient</td>
                <td>
                  <b>{p.name}</b> ({p.ageYears ?? '—'} Y / {p.gender})
                </td>
                <td className="muted">UHID</td>
                <td>{p.uhid}</td>
              </tr>
              <tr>
                <td className="muted">Mobile</td>
                <td>{p.mobile}</td>
                <td className="muted">Date</td>
                <td>{formatDay(printedAt)}</td>
              </tr>
            </tbody>
          </table>
          <p style={{ margin: '4px 0 8px' }}>
            {lh.name} will use your personal data only for the purposes you agree to below. Tick Yes or No for each. You can withdraw any consent at any time at the front desk; this does not affect
            care already given or records the law requires us to keep.
          </p>
          {notices.map((n) => {
            const c = data.consents.find((x) => x.purpose === n.purpose)
            const yes = c?.status === 'given' && !c.renew
            const no = c?.status === 'withdrawn'
            return (
              <div key={n.purpose} style={{ borderTop: '1px solid #ccc', padding: '6px 0', breakInside: 'avoid' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <b>
                    {n.title}
                    {n.required ? ' (needed for treatment)' : ''}
                  </b>
                  <span style={{ whiteSpace: 'nowrap' }}>
                    <span style={box}>{yes ? '✓' : ''}</span>Yes &nbsp; <span style={box}>{no ? '✓' : ''}</span>No
                  </span>
                </div>
                <div>{n.body}</div>
                <div className="muted" style={{ fontSize: 10 }}>
                  Notice version {n.version}
                </div>
              </div>
            )
          })}
          <table style={{ width: '100%', marginTop: 24 }}>
            <tbody>
              <tr>
                <td style={{ width: '50%', paddingTop: 28, borderTop: '1px solid #333' }}>
                  Signature of {p.minor ? 'parent / guardian' : 'patient'}
                  <br />
                  Name: {p.minor ? (p.guardianName ?? '') : p.name} {p.minor && p.guardianRelation ? `(${p.guardianRelation})` : ''}
                </td>
                <td style={{ width: 24 }} />
                <td style={{ paddingTop: 28, borderTop: '1px solid #333' }}>
                  Staff name and signature
                  <br />
                  Date / time:
                </td>
              </tr>
            </tbody>
          </table>
          {p.minor && (
            <p className="muted" style={{ fontSize: 10, marginTop: 8 }}>
              The patient is under 18: consent is given by a parent or lawful guardian, whose identity was checked.
            </p>
          )}
          <p className="muted" style={{ fontSize: 10, marginTop: 8 }}>
            To see, correct or erase your data, or to raise a grievance, contact the front desk{lh.phone ? ` or call ${lh.phone}` : ''}. We reply within 90 days.
          </p>
        </div>
      )}
    </PrintSheet>
  )
}

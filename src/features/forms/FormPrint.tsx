/**
 * Printed body of one form (spec §7.1): the prescription letterhead and footer, then either the
 * frozen document HTML or label/value lines for a structured form. The server already keeps only
 * positive, printable answers. Document HTML is sanitised again here before it is inserted.
 *
 * Route wiring (the print page and the workbench button) is F1-B2. This file is only the view.
 */
import { formatDateTime, formatDay } from '@/lib/dates'
import { sanitizeBody } from '@/lib/forms/render'
import type { PrintView } from '@/types/forms'
import { Letterhead } from '../print/Letterhead'

export function FormPrint({ view, embedded = false }: { view: PrintView; embedded?: boolean }) {
  const { clinic, doctor } = view.letterhead
  return (
    <div className="form-print" style={{ position: 'relative', fontSize: 12 }}>
      {view.watermark && (
        <div
          aria-label={`Watermark: ${view.watermark}`}
          style={{
            position: 'absolute',
            top: '35%',
            left: 0,
            right: 0,
            textAlign: 'center',
            fontSize: 72,
            fontWeight: 700,
            color: 'rgba(0, 0, 0, 0.08)',
            transform: 'rotate(-20deg)',
            pointerEvents: 'none',
          }}
        >
          {view.watermark}
        </div>
      )}

      {!embedded && (
        <>
          <Letterhead
            c={{ ...clinic, state: '', gstin: '' }}
            extra={
              <div style={{ textAlign: 'right', fontSize: 11 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{doctor.name}</div>
                <div>{doctor.qualification}</div>
                <div>{doctor.departmentName}</div>
                <div className="muted">
                  Reg. no. {doctor.registrationNo} ({doctor.council})
                </div>
              </div>
            }
          />

          <table style={{ fontSize: 11, width: '100%' }}>
            <tbody>
              <tr>
                <td>
                  <b>{view.patient.name}</b> · {view.patient.ageYears} Y · {view.patient.gender} · {view.patient.uhid}
                </td>
                <td className="num">
                  {view.visit ? `${view.visit.visitNo} · ${formatDay(view.visit.date)}` : ''}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <div style={{ textAlign: 'center', fontWeight: 700, margin: '10px 0' }}>
        {view.templateName}
        {view.document?.number ? ` · ${view.document.number}` : ''}
      </div>

      {view.document ? (
        <div style={{ minHeight: 120 }} dangerouslySetInnerHTML={{ __html: sanitizeBody(view.document.html) }} />
      ) : (
        view.sections.map((section) => (
          <div key={section.title} style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 700, borderBottom: '1px solid #999', marginBottom: 4 }}>{section.title}</div>
            <table style={{ width: '100%', fontSize: 11 }}>
              <tbody>
                {section.lines.map((line) => (
                  <tr key={line.label}>
                    <td style={{ width: '35%', verticalAlign: 'top', color: '#444' }}>{line.label}</td>
                    <td style={{ whiteSpace: 'pre-wrap' }}>{line.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}

      {!embedded && (
        <div className="muted" style={{ marginTop: 16, fontSize: 10 }}>
          Printed {formatDateTime(view.printedAt)}
        </div>
      )}
    </div>
  )
}

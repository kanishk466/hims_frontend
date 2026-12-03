import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { listVisits } from '@/api/visits'
import { resetForms, seedPrintView, seedVisitForms } from '@/test/msw/handlers/forms'
import { loginAs, renderRoute } from '@/test/utils'
import type { FormResponseSummary, PrintView } from '@/types/forms'

beforeEach(() => resetForms())

function printView(templateName: string, line: string): PrintView {
  return {
    watermark: null,
    templateName,
    letterhead: {
      clinic: { name: 'Sunrise Hospital', legalName: 'Sunrise Hospital Pvt Ltd', addressLine: 'MG Road', city: 'Pune', pinCode: '411001', phone: '020-1234567', registrationNo: 'MH/1234' },
      doctor: { name: 'Dr. Vikram Rao', qualification: 'MBBS, MD', registrationNo: 'MMC-1', council: 'MMC', departmentName: 'Medicine' },
    },
    patient: { name: 'Sunita Patil', uhid: 'SUN-000123', ageYears: 34, gender: 'F' },
    visit: { visitNo: 'V-0001', date: '2026-12-02' },
    document: null,
    sections: [{ title: templateName, lines: [{ label: 'Notes', value: line }] }],
    printedAt: '2026-12-02T10:00:00.000Z',
  } as unknown as PrintView
}

function row(id: string, templateCode: string, confidential: boolean): FormResponseSummary {
  return { id, templateId: `tpl-${templateCode}`, templateCode, templateName: templateCode, templateCategory: 'history', visitId: 'v', status: 'final', docNumber: null, confidential, updatedAt: '2026-12-02T09:00:00.000Z', finalizedAt: '2026-12-02T09:00:00.000Z', data: null, outcome: null }
}

describe('visit print with history and examination forms (UI)', () => {
  it('appends final, non-confidential history forms by default, and leaves them out when unticked', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    seedVisitForms(v.id, v.patient.id, {
      responses: [row('resp-past', 'hx_past', false), row('resp-personal', 'hx_personal', true)],
      available: [],
    })
    seedPrintView('resp-past', printView('Past history', 'Asthma since childhood'))
    seedPrintView('resp-personal', printView('Personal history', 'Smokes ten cigarettes a day'))

    renderRoute(`/print/rx/${v.id}`)
    const box = await screen.findByRole('checkbox', { name: 'Include history & examination forms' })
    expect(box).toBeChecked()
    await waitFor(() => expect(screen.getByText('Asthma since childhood')).toBeInTheDocument())
    expect(screen.queryByText('Smokes ten cigarettes a day')).not.toBeInTheDocument()

    await userEvent.click(box)
    await waitFor(() => expect(screen.queryByText('Asthma since childhood')).not.toBeInTheDocument())
  })
})

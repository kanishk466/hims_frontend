import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { detailFixture, templateFixture } from '@/test/fixtures/forms'
import { formPuts, resetForms, seedForm, seedTemplate, seedVisitForms } from '@/test/msw/handlers/forms'
import { loginAs, renderWithProviders } from '@/test/utils'
import type { FormResponseSummary, TemplateSummary, VisitForms } from '@/types/forms'
import type { Vitals } from '@/types/opd'
import type { FormSchema } from '@/lib/forms/formSchema'
import { ExamSystemicPanel } from './ExamSystemicPanel'

const VISIT = 'visit-1'
const PATIENT = 'patient-1'

const examSchema = {
  sections: [
    { key: 'systems', title: 'Systems', fields: [{ key: 'systemsExamined', label: 'Systems examined', type: 'checklist', options: [{ value: 'cvs', label: 'CVS' }, { value: 'rs', label: 'RS' }] }] },
    { key: 'cvs', title: 'CVS examination', showIf: { field: 'systemsExamined', contains: 'cvs' }, fields: [{ key: 'cvsFindings', label: 'CVS findings', type: 'textarea' }] },
  ],
} as unknown as FormSchema

const EXAM = templateFixture({ id: 'tpl-exam', code: 'exam_systemic', name: 'Systematic examination', category: 'examination', scope: 'visit', schema: examSchema })

function summaryOf(t: typeof EXAM): TemplateSummary {
  return { id: t.id, code: t.code, name: t.name, category: t.category, scope: t.scope, numberSeries: t.numberSeries, kind: t.kind, pinned: t.pinned, appliesTo: t.appliesTo, version: t.version }
}

const vitals = {
  id: 'v1',
  clinicId: 'c1',
  visitId: VISIT,
  bpSys: 120,
  bpDia: 80,
  pulse: 72,
  spo2: 98,
  bmi: 24.1,
  recordedBy: 'u1',
  recordedByName: 'Nurse Meena',
  recordedAt: '2026-12-02T09:30:00.000Z',
} as unknown as Vitals

beforeEach(() => {
  resetForms()
  seedTemplate(EXAM)
})

describe('ExamSystemicPanel', () => {
  it('shows the latest vitals read-only, with no form inputs when nothing is open', async () => {
    await loginAs('doctor')
    seedVisitForms(VISIT, PATIENT, { responses: [], available: [] } satisfies VisitForms)
    const { container } = renderWithProviders(<ExamSystemicPanel visitId={VISIT} vitals={vitals} />)

    expect(await screen.findByText('120/80 mmHg')).toBeInTheDocument()
    expect(screen.getByText('72 /min')).toBeInTheDocument()
    expect(screen.getByText('BMI')).toBeInTheDocument()
    expect(screen.getByText(/Recorded 02-12-2026, 03:00 PM by Nurse Meena/)).toBeInTheDocument()
    expect(container.querySelector('input, textarea')).toBeNull()
  })

  it('opens the systematic exam, and ticking a system saves it and shows its findings', async () => {
    await loginAs('doctor')
    seedVisitForms(VISIT, PATIENT, { responses: [], available: [summaryOf(EXAM)] })
    renderWithProviders(<ExamSystemicPanel visitId={VISIT} vitals={vitals} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Start' }))
    await userEvent.click(await screen.findByRole('checkbox', { name: 'CVS' }))

    expect(screen.getByText('CVS examination')).toBeInTheDocument()
    await waitFor(() => expect(formPuts().at(-1)?.body.data).toEqual({ systemsExamined: ['cvs'] }), { timeout: 3000 })
  })

  it('hides Start without opd.forms.create', async () => {
    await loginAs('frontOffice')
    seedVisitForms(VISIT, PATIENT, { responses: [], available: [summaryOf(EXAM)] })
    renderWithProviders(<ExamSystemicPanel visitId={VISIT} vitals={vitals} />)

    expect(await screen.findByText('Not recorded for this visit.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
  })

  it('shows an open exam read-only for a user without opd.forms.edit', async () => {
    await loginAs('frontOffice')
    const detail = detailFixture(EXAM, { id: 'resp-exam', status: 'draft', visitId: VISIT, patientId: PATIENT, data: { systemsExamined: ['cvs'] } })
    seedForm(detail)
    const summary: FormResponseSummary = { id: 'resp-exam', templateId: EXAM.id, templateCode: 'exam_systemic', templateName: 'Systematic examination', templateCategory: 'examination', outcome: null, visitId: VISIT, status: 'draft', docNumber: null, confidential: false, updatedAt: detail.response.updatedAt, finalizedAt: null, data: detail.response.data }
    seedVisitForms(VISIT, PATIENT, { responses: [summary], available: [] })
    renderWithProviders(<ExamSystemicPanel visitId={VISIT} vitals={null} />)

    expect(await screen.findByRole('checkbox', { name: 'CVS' })).toBeDisabled()
    expect(screen.getByText('No vitals recorded for this visit.')).toBeInTheDocument()
  })
})

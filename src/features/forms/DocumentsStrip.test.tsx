import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, todayIST } from '@/lib/dates'
import { sickLeaveSeed } from '@/test/fixtures/formSeeds'
import { detailFixture, obstetricSchema, templateFixture } from '@/test/fixtures/forms'
import { formRequests, resetForms, seedForm, seedTemplate, seedVisitForms } from '@/test/msw/handlers/forms'
import { loginAs, renderWithProviders } from '@/test/utils'
import type { FormResponseSummary, TemplateSummary, VisitForms } from '@/types/forms'
import type { Patient } from '@/types/opd'
import type { FormSchema } from '@/lib/forms/formSchema'
import { DocumentsStrip } from './DocumentsStrip'

const VISIT = 'visit-1'
const PATIENT = 'patient-1'
const patient = { id: PATIENT, name: 'Sunita Patil', uhid: 'SUN-000123', gender: 'F', dob: '1992-01-01', addressLine: 'MG Road', mobile: '9800000000' } as unknown as Patient

const SICK = templateFixture({ id: 'tpl-sl', code: 'cert_sick_leave', name: 'Sick leave certificate', category: 'certificate', kind: 'document', scope: 'visit', numberSeries: 'SL', schema: sickLeaveSeed.schema as FormSchema, body: sickLeaveSeed.body })
const REF = templateFixture({ id: 'tpl-ref', code: 'ref_letter', name: 'Referral letter', category: 'referral', kind: 'structured', scope: 'visit', schema: obstetricSchema })
const CONSENT = templateFixture({ id: 'tpl-consent', code: 'consent_general_en', name: 'General consent', category: 'consent', kind: 'structured', scope: 'visit', numberSeries: 'CN', schema: { sections: [] } as unknown as FormSchema })

function summaryOf(t: typeof SICK): TemplateSummary {
  return { id: t.id, code: t.code, name: t.name, category: t.category, scope: t.scope, numberSeries: t.numberSeries, kind: t.kind, pinned: t.pinned, appliesTo: t.appliesTo, version: t.version }
}

function responseSummary(id: string, t: typeof SICK, status: FormResponseSummary['status'], updatedAt: string, data: Record<string, unknown> | null = null): FormResponseSummary {
  return { id, templateId: t.id, templateCode: t.code, templateName: t.name, templateCategory: t.category, visitId: VISIT, status, docNumber: null, confidential: false, updatedAt, finalizedAt: null, data, outcome: null }
}

function visitWith(available: typeof SICK[], responses: FormResponseSummary[] = []): VisitForms {
  return { responses, available: available.map(summaryOf) }
}

beforeEach(async () => {
  resetForms()
  for (const t of [SICK, REF, CONSENT]) seedTemplate(t)
  await loginAs('doctor')
})

describe('DocumentsStrip: sick-leave drawer', () => {
  it('computes days live, and blocks finalize on a backdate until a reason is given', async () => {
    const today = todayIST()
    const detail = detailFixture(SICK, { id: 'resp-sl', status: 'draft', visitId: VISIT, patientId: PATIENT, data: { leaveFrom: addDays(today, -2), leaveTo: today, diagnosis: 'Viral fever' } })
    seedForm(detail)
    seedVisitForms(VISIT, PATIENT, visitWith([SICK], [responseSummary('resp-sl', SICK, 'draft', detail.response.updatedAt, detail.response.data)]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Sick leave' }))
    expect(await screen.findByRole('button', { name: 'Finalize & print' })).toBeEnabled()
    expect(formRequests().created).toEqual([])
    await waitFor(() => expect(document.body.textContent).toContain('(3 days)'))

    fireEvent.change(screen.getByLabelText(/Leave from/), { target: { value: addDays(today, -6) } })
    await waitFor(() => expect(document.body.textContent).toContain('(7 days)'))
    expect(screen.getByRole('button', { name: 'Finalize & print' })).toBeDisabled()
    expect(screen.getByText(/Add a backdate reason to finalize/)).toBeInTheDocument()

    await userEvent.type(await screen.findByLabelText(/Backdate reason/), 'Admitted late after the fever')
    expect(screen.getByRole('button', { name: 'Finalize & print' })).toBeEnabled()
  })
})

describe('DocumentsStrip: drafts and permissions', () => {
  it('reuses an open draft for a template rather than creating a second one', async () => {
    const detail = detailFixture(REF, { id: 'resp-ref', status: 'draft', visitId: VISIT, patientId: PATIENT, data: {} })
    seedForm(detail)
    seedVisitForms(VISIT, PATIENT, visitWith([REF], [responseSummary('resp-ref', REF, 'draft', detail.response.updatedAt, {})]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Referral letter' }))
    await screen.findByRole('button', { name: 'Finalize & print' })
    expect(formRequests().created).toEqual([])
  })

  it('hides Void from a user without opd.forms.void', async () => {
    const detail = detailFixture(REF, { id: 'resp-ref', status: 'draft', visitId: VISIT, patientId: PATIENT, data: {} })
    seedForm(detail)
    seedVisitForms(VISIT, PATIENT, visitWith([REF], [responseSummary('resp-ref', REF, 'draft', detail.response.updatedAt, {})]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Referral letter' }))
    await screen.findByRole('button', { name: 'Finalize & print' })
    expect(screen.queryByRole('button', { name: 'Void' })).not.toBeInTheDocument()
  })

  it('voids with a reason for a user who has opd.forms.void', async () => {
    await loginAs('admin')
    const detail = detailFixture(REF, { id: 'resp-ref', status: 'draft', visitId: VISIT, patientId: PATIENT, data: {} })
    seedForm(detail)
    seedVisitForms(VISIT, PATIENT, visitWith([REF], [responseSummary('resp-ref', REF, 'draft', detail.response.updatedAt, {})]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Referral letter' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Void' }))
    const dialog = await screen.findByRole('dialog', { name: 'Void this document' })
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Entered on the wrong patient')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Void' }))
    await waitFor(() => expect(formRequests().voids).toEqual([{ id: 'resp-ref', reason: 'Entered on the wrong patient' }]))
  })
})

describe('DocumentsStrip: consent', () => {
  it('finalizes a consent and records the outcome in the same drawer', async () => {
    seedVisitForms(VISIT, PATIENT, visitWith([CONSENT]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Consent' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'General consent' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Finalize & print' }))
    await userEvent.type(await screen.findByLabelText(/Signer name/), 'Ramesh Patil')
    await userEvent.click(screen.getByRole('button', { name: 'Record outcome' }))

    await waitFor(() => expect(formRequests().outcomes).toHaveLength(1))
    expect(formRequests().outcomes[0]?.input).toMatchObject({ result: 'signed', signerName: 'Ramesh Patil' })
  })
})

describe('DocumentDrawer: finalize and print', () => {
  it('after a successful finalize, opens the print view with autoprint', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    const EMPTY_REF = templateFixture({ id: 'tpl-ref', code: 'ref_letter', name: 'Referral letter', category: 'referral', kind: 'structured', scope: 'visit', numberSeries: 'RL', schema: { sections: [] } as unknown as FormSchema })
    seedTemplate(EMPTY_REF)
    const detail = detailFixture(EMPTY_REF, { id: 'resp-ref', status: 'draft', visitId: VISIT, patientId: PATIENT, data: {} })
    seedForm(detail)
    seedVisitForms(VISIT, PATIENT, visitWithRef(EMPTY_REF, detail.response.updatedAt))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Referral letter' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Finalize & print' }))

    await waitFor(() => expect(opened).toHaveBeenCalledWith('/print/form/resp-ref?autoprint=1', '_blank'))
    opened.mockRestore()
  })
})

const CERT = templateFixture({ id: 'tpl-mc', code: 'cert_medical', name: 'Medical certificate', category: 'certificate', kind: 'document', scope: 'visit', numberSeries: 'MC', schema: { sections: [] } as unknown as FormSchema, body: 'Certificate for {{patient.name}}' })

/** The "Issued for this visit" list under the Documents strip. */
function issuedList(): HTMLElement {
  return screen.getByText('Issued for this visit').parentElement as HTMLElement
}

describe('DocumentsStrip: issued for this visit', () => {
  it('records the consent outcome from the issued list after the consent is finalized', async () => {
    seedVisitForms(VISIT, PATIENT, visitWith([CONSENT]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await userEvent.click(await screen.findByRole('button', { name: 'Consent' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'General consent' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Finalize & print' }))
    await screen.findByRole('button', { name: 'Record outcome' })
    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(within(issuedList()).getByText('Outcome not recorded')).toBeInTheDocument())
    await userEvent.click(within(issuedList()).getByRole('button', { name: /General consent/ }))
    await userEvent.type(await screen.findByLabelText(/Signer name/), 'Ramesh Patil')
    await userEvent.click(screen.getByRole('button', { name: 'Record outcome' }))

    await waitFor(() => expect(formRequests().outcomes).toHaveLength(1))
    expect(formRequests().outcomes[0]?.input).toMatchObject({ result: 'signed', signerName: 'Ramesh Patil' })
    await waitFor(() => expect(within(issuedList()).getByText('Signed by Ramesh Patil')).toBeInTheDocument())
  })

  it('voids a finalized certificate from the issued list and keeps it listed with a VOID badge', async () => {
    await loginAs('admin')
    seedTemplate(CERT)
    const updatedAt = '2026-12-02T10:00:00.000Z'
    const final = detailFixture(CERT, { id: 'resp-mc', status: 'final', docNumber: 'MC-0001', visitId: VISIT, patientId: PATIENT, data: {}, finalizedAt: '2026-12-02T10:05:00.000Z' })
    seedForm(final)
    const row: FormResponseSummary = { id: 'resp-mc', templateId: CERT.id, templateCode: CERT.code, templateName: CERT.name, templateCategory: CERT.category, visitId: VISIT, status: 'final', docNumber: 'MC-0001', confidential: false, updatedAt, finalizedAt: '2026-12-02T10:05:00.000Z', data: {}, outcome: null }
    seedVisitForms(VISIT, PATIENT, visitWith([CERT], [row]))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)

    await waitFor(() => expect(within(issuedList()).getByText('MC-0001')).toBeInTheDocument())
    await userEvent.click(within(issuedList()).getByRole('button', { name: /Medical certificate/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Void' }))
    const dialog = await screen.findByRole('dialog', { name: 'Void this document' })
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Issued to the wrong patient')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Void' }))

    await waitFor(() => expect(formRequests().voids).toEqual([{ id: 'resp-mc', reason: 'Issued to the wrong patient' }]))
    await waitFor(() => expect(within(issuedList()).getByText('VOID')).toBeInTheDocument())
    expect(within(issuedList()).getByRole('button', { name: /Medical certificate/ })).toBeInTheDocument()
  })
})

function visitWithRef(t: ReturnType<typeof templateFixture>, updatedAt: string): VisitForms {
  return { responses: [{ id: 'resp-ref', templateId: t.id, templateCode: t.code, templateName: t.name, templateCategory: t.category, visitId: VISIT, status: 'draft', docNumber: null, confidential: false, updatedAt, finalizedAt: null, data: {}, outcome: null }], available: [summaryOf(t)] }
}

describe('DocumentsStrip: long "More forms" list (BUG-078)', () => {
  it('scrolls inside the menu instead of running off the screen', async () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      templateFixture({ id: `tpl-sp-${i}`, code: `speciality_${i}`, name: `Speciality form ${i + 1}`, category: 'speciality', kind: 'structured', scope: 'visit', schema: obstetricSchema }),
    )
    for (const t of many) seedTemplate(t)
    seedVisitForms(VISIT, PATIENT, visitWith(many))
    renderWithProviders(<DocumentsStrip visitId={VISIT} patient={patient} doctorName="Dr. Asha Rao" />)
    await userEvent.click(await screen.findByRole('button', { name: '+ More forms' }))
    const scroller = await screen.findByTestId('more-forms-scroll')
    expect(within(scroller).getAllByRole('menuitem')).toHaveLength(14)
    expect(within(scroller).getByRole('menuitem', { name: 'Speciality form 14' })).toBeInTheDocument()
    expect(scroller.getAttribute('style') ?? '').toMatch(/max-height/)
  })
})

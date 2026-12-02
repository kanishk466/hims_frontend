import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { listVisits } from '@/api/visits'
import { getPrescriptionView } from '@/api/emr'
import { templateFixture, detailFixture, obstetricSchema } from '@/test/fixtures/forms'
import { formRequests, resetForms, seedForm, seedTemplate, seedVisitForms } from '@/test/msw/handlers/forms'
import { loginAs, renderRoute } from '@/test/utils'
import type { FormResponseSummary, TemplateSummary } from '@/types/forms'

afterEach(() => resetForms())

const summary = (t: ReturnType<typeof templateFixture>): TemplateSummary => ({ id: t.id, code: t.code, name: t.name, category: t.category, scope: t.scope, numberSeries: t.numberSeries, kind: t.kind, pinned: t.pinned, appliesTo: t.appliesTo, version: t.version })

describe('workbench with open form drafts (UI)', () => {
  it('still completes the consultation while an exam draft and a history form are open', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!

    const exam = templateFixture({ id: 'tpl-exam', code: 'exam_systemic', name: 'Systematic examination', category: 'examination', scope: 'visit', schema: obstetricSchema })
    const past = templateFixture({ id: 'tpl-past', code: 'hx_past', name: 'Past history', category: 'history', scope: 'patient', schema: obstetricSchema })
    seedTemplate(exam)
    seedTemplate(past)
    const draft = detailFixture(exam, { id: 'resp-exam', status: 'draft', visitId: v.id, patientId: v.patient.id, data: { systemsExamined: ['cvs'] } })
    seedForm(draft)
    const row: FormResponseSummary = { id: 'resp-exam', templateId: exam.id, templateCode: exam.code, visitId: v.id, status: 'draft', docNumber: null, confidential: false, updatedAt: draft.response.updatedAt, finalizedAt: null, data: draft.response.data }
    seedVisitForms(v.id, v.patient.id, { responses: [row], available: [summary(past)] })

    const { router } = renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Templates' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Viral fever \(adult\)/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Complete & print' }))

    await screen.findByText(/Signed electronically/)
    expect(router.state.location.pathname).toBe(`/print/rx/${v.id}`)
    // The backend finalizes or voids the form drafts on Complete. The client never finalizes them.
    expect(formRequests().finalized).toEqual([])
  })

  it('the medical certificate preview shows the doctor’s qualification and registration number', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    const rx = await getPrescriptionView(v.id)
    const cert = templateFixture({
      id: 'tpl-cert',
      code: 'cert_medical',
      name: 'Medical certificate',
      category: 'certificate',
      kind: 'document',
      scope: 'visit',
      numberSeries: 'MC',
      schema: { sections: [] } as never,
      body: 'Dr {{doctor.name}}, {{doctor.qualification}}, Reg. no. {{doctor.registrationNo}}',
    })
    seedTemplate(cert)
    seedVisitForms(v.id, v.patient.id, { responses: [], available: [summary(cert)] })

    renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Medical certificate' }))

    await waitFor(() => expect(document.querySelector('.doc-preview')?.textContent).toContain(`Reg. no. ${rx.doctor.registrationNo}`))
    expect(document.querySelector('.doc-preview')?.textContent).toContain(rx.doctor.qualification)
    expect(document.querySelector('.doc-preview')?.textContent).not.toMatch(/Reg\. no\. \s*$/)
  })
})

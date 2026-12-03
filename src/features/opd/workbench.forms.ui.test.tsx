import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listVisits } from '@/api/visits'
import { getPrescriptionView } from '@/api/emr'
import { templateFixture, detailFixture, obstetricSchema } from '@/test/fixtures/forms'
import { formRequests, resetForms, seedForm, seedPrintView, seedTemplate, seedVisitForms } from '@/test/msw/handlers/forms'
import { loginAs, renderRoute } from '@/test/utils'
import type { FormResponseSummary, PrintView, TemplateSummary } from '@/types/forms'

afterEach(() => resetForms())

const summary = (t: ReturnType<typeof templateFixture>): TemplateSummary => ({ id: t.id, code: t.code, name: t.name, category: t.category, scope: t.scope, numberSeries: t.numberSeries, kind: t.kind, pinned: t.pinned, appliesTo: t.appliesTo, version: t.version })

/** A print view with one line of text, so the test can see which form printed. */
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
  }
}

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
    const row: FormResponseSummary = { id: 'resp-exam', templateId: exam.id, templateCode: exam.code, templateName: exam.name, templateCategory: exam.category, outcome: null, visitId: v.id, status: 'draft', docNumber: null, confidential: false, updatedAt: draft.response.updatedAt, finalizedAt: null, data: draft.response.data }
    seedVisitForms(v.id, v.patient.id, { responses: [row], available: [summary(past)] })

    const { router } = renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Templates' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Viral fever \(adult\)/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Complete & print' }))

    await screen.findByText(/Signed electronically/)
    expect(router.state.location.pathname).toBe(`/print/rx/${v.id}`)
    // The server finalizes the exam draft as part of Complete (the client sends no finalize request of its own).
    expect(formRequests().finalized).toEqual(['resp-exam'])
  })

  it('the medical certificate preview shows the doctor’s registration number before any note is saved (BUG-007)', async () => {
    await loginAs('doctor')
    // A visit with vitals taken but no consultation note yet: the prescription view answers 404.
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'vitalsDone')!
    await expect(getPrescriptionView(v.id)).rejects.toMatchObject({ status: 404 })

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
    const draft = detailFixture(cert, { id: 'resp-cert', status: 'draft', visitId: v.id, patientId: v.patient.id, data: {} })
    seedForm(draft)
    const row: FormResponseSummary = { id: 'resp-cert', templateId: cert.id, templateCode: cert.code, templateName: cert.name, templateCategory: cert.category, visitId: v.id, status: 'draft', docNumber: null, confidential: false, updatedAt: draft.response.updatedAt, finalizedAt: null, data: {}, outcome: null }
    seedVisitForms(v.id, v.patient.id, { responses: [row], available: [summary(cert)] })
    seedPrintView('resp-cert', { ...printView('Medical certificate', ''), watermark: 'DRAFT', sections: [] })

    renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Medical certificate' }))

    await waitFor(() => expect(document.querySelector('.doc-preview')?.textContent).toContain('Reg. no. MMC-1'))
    expect(document.querySelector('.doc-preview')?.textContent).toContain('MBBS, MD')
    expect(document.querySelector('.doc-preview')?.textContent).not.toMatch(/Reg\. no\. \s*$/)
  })

  it('autoprints only after both finalized forms are on the page (BUG-019)', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    const exam = templateFixture({ id: 'tpl-exam', code: 'exam_systemic', name: 'Systematic examination', category: 'examination', scope: 'visit', schema: obstetricSchema })
    const past = templateFixture({ id: 'tpl-past', code: 'hx_past', name: 'Past history', category: 'history', scope: 'patient', schema: obstetricSchema })
    seedTemplate(exam)
    seedTemplate(past)
    const examDraft = detailFixture(exam, { id: 'resp-exam', status: 'draft', visitId: v.id, patientId: v.patient.id, data: { systemsExamined: ['cvs'] } })
    const pastDraft = detailFixture(past, { id: 'resp-past', status: 'draft', visitId: v.id, patientId: v.patient.id, data: { notes: 'Asthma since childhood' } })
    seedForm(examDraft)
    seedForm(pastDraft)
    const rowOf = (d: typeof examDraft): FormResponseSummary => ({ id: d.response.id, templateId: d.template.id, templateCode: d.template.code, templateName: d.template.name, templateCategory: d.template.category, visitId: v.id, status: 'draft', docNumber: null, confidential: false, updatedAt: d.response.updatedAt, finalizedAt: null, data: d.response.data, outcome: null })
    seedVisitForms(v.id, v.patient.id, { responses: [rowOf(examDraft), rowOf(pastDraft)], available: [] })
    // Once the server finalizes the drafts on Complete, their print views carry the printed text.
    seedPrintView('resp-exam', printView('Systematic examination', 'CVS: normal'))
    seedPrintView('resp-past', printView('Past history', 'Asthma since childhood'))

    const printed: string[] = []
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      printed.push(document.body.textContent ?? '')
    })

    const { router } = renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Templates' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Viral fever \(adult\)/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Complete & print' }))

    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
    expect(router.state.location.pathname).toBe(`/print/rx/${v.id}`)
    // Both finalized forms were on the page when the print dialog opened.
    expect(printed[0]).toContain('CVS: normal')
    expect(printed[0]).toContain('Asthma since childhood')
    print.mockRestore()
  })
})

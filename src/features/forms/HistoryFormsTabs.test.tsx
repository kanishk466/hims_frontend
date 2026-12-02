import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { loginAs, renderWithProviders } from '@/test/utils'
import { detailFixture, obstetricSchema, templateFixture } from '@/test/fixtures/forms'
import { formRequests, resetForms, seedForm, seedPatientHistory, seedTemplate, seedVisitForms } from '@/test/msw/handlers/forms'
import type { FormResponseSummary, TemplateSummary, VisitForms } from '@/types/forms'
import { HistoryFormsTabs } from './HistoryFormsTabs'

const VISIT = 'visit-1'
const PATIENT = 'patient-1'

const tpl = (id: string, code: string, name: string) =>
  templateFixture({ id, code, name, category: 'history', scope: 'patient', schema: obstetricSchema })

const PAST = tpl('tpl-past', 'hx_past', 'Past history')
const PERSONAL = tpl('tpl-personal', 'hx_personal', 'Personal history')
const FAMILY = tpl('tpl-family', 'hx_family', 'Family history')
const ALLERGY = tpl('tpl-allergy', 'hx_allergy_meds', 'Allergies & meds')
const OBSTETRIC = tpl('tpl-obs', 'hx_obstetric', 'Obstetric history')
const GYNE = tpl('tpl-gyne', 'hx_gyne', 'Gyne history')
const ALL = [PAST, PERSONAL, FAMILY, ALLERGY, OBSTETRIC, GYNE]

function summary(t: { id: string; code: string; name: string; category: TemplateSummary['category']; scope: TemplateSummary['scope']; numberSeries: string | null; kind: TemplateSummary['kind']; pinned: boolean; appliesTo: TemplateSummary['appliesTo']; version: number }): TemplateSummary {
  return { id: t.id, code: t.code, name: t.name, category: t.category, scope: t.scope, numberSeries: t.numberSeries, kind: t.kind, pinned: t.pinned, appliesTo: t.appliesTo, version: t.version }
}

/** The list the server returns for this patient: the applicable templates, nothing else. */
function visitFor(available: typeof ALL, responses: FormResponseSummary[] = []): VisitForms {
  return { responses, available: available.map(summary) }
}

beforeEach(async () => {
  resetForms()
  for (const t of ALL) seedTemplate(t)
  await loginAs('doctor')
})

function renderTabs() {
  return renderWithProviders(<HistoryFormsTabs visitId={VISIT} patientId={PATIENT} notes={<p>HPI notes here</p>} />)
}

describe('HistoryFormsTabs', () => {
  it('shows Notes first, then the form tabs in spec order', async () => {
    seedVisitForms(VISIT, PATIENT, visitFor([PAST, PERSONAL, FAMILY, ALLERGY, OBSTETRIC, GYNE]))
    renderTabs()
    await waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(7))
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Notes', 'Past', 'Personal', 'Family', 'Allergies & meds', 'Obstetric', 'Gyne'])
  })

  it('has no Obstetric or Gyne tabs for a male patient, because the server does not list them', async () => {
    seedVisitForms(VISIT, PATIENT, visitFor([PAST, PERSONAL, FAMILY, ALLERGY]))
    renderTabs()
    await screen.findByRole('tab', { name: 'Past' })
    expect(screen.queryByRole('tab', { name: 'Obstetric' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Gyne' })).not.toBeInTheDocument()
  })

  it('keeps the existing Notes content in the Notes tab', async () => {
    seedVisitForms(VISIT, PATIENT, visitFor([PAST]))
    renderTabs()
    expect(await screen.findByText('HPI notes here')).toBeInTheDocument()
  })

  it('shows the carry-forward banner, and "No change" finalizes the response', async () => {
    const detail = detailFixture(PAST, { id: 'resp-cf', status: 'draft', visitId: VISIT, patientId: PATIENT, data: {} })
    seedForm({ ...detail, carriedFrom: { responseId: 'prev-1', finalizedAt: '2026-11-20T10:00:00.000Z', finalizedByName: 'Dr. Asha Rao', doctorName: 'Dr. Asha Rao' } })
    seedVisitForms(
      VISIT,
      PATIENT,
      visitFor([PAST], [{ id: 'resp-cf', templateId: PAST.id, templateCode: 'hx_past', visitId: VISIT, status: 'draft', docNumber: null, confidential: false, updatedAt: detail.response.updatedAt, finalizedAt: null, data: {} }]),
    )
    renderTabs()
    await userEvent.click(await screen.findByRole('tab', { name: 'Past' }))

    expect(await screen.findByText('Carried forward from 20-11-2026 · Dr. Asha Rao')).toBeInTheDocument()
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'No change' }))
    })
    await waitFor(() => expect(screen.queryByText(/Carried forward from/)).not.toBeInTheDocument())
    expect(formRequests().finalized).toEqual(['resp-cf'])
    expect(await screen.findByText('Finalized')).toBeInTheDocument()
  })

  it('opens a draft from the Start button', async () => {
    seedVisitForms(VISIT, PATIENT, visitFor([PAST]))
    renderTabs()
    await userEvent.click(await screen.findByRole('tab', { name: 'Past' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Start Past' }))
    await waitFor(() => expect(formRequests().created).toEqual([{ visitId: VISIT, templateId: PAST.id }]))
  })

  it('hides the Start button without opd.forms.create', async () => {
    await loginAs('frontOffice')
    seedVisitForms(VISIT, PATIENT, visitFor([PAST]))
    renderTabs()
    await userEvent.click(await screen.findByRole('tab', { name: 'Past' }))
    expect(await screen.findByText('Not recorded for this visit.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start Past' })).not.toBeInTheDocument()
  })

  it('marks a tab with a dot when it already holds data', async () => {
    seedPatientHistory(PATIENT, [{ id: 'h1', templateCode: 'hx_past', visitId: null, docNumber: null, finalizedAt: '2026-11-01T10:00:00Z', confidential: false, data: { notes: 'Asthma' } }])
    seedVisitForms(VISIT, PATIENT, visitFor([PAST, PERSONAL]))
    renderTabs()
    await screen.findByRole('tab', { name: 'Past' })
    await waitFor(() => expect(document.querySelectorAll('.mantine-Indicator-root').length).toBeGreaterThan(0))
  })
})

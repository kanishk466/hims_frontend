import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { ConsentState, PatientConsents } from '@/types/privacy'
import { PrivacyPage } from './PrivacyPage'
import { consentChanges } from './privacyLib'

const mutate = vi.fn()
const c = (purpose: ConsentState['purpose'], over: Partial<ConsentState> = {}): ConsentState => ({
  purpose,
  title: purpose === 'treatment' ? 'Treatment and care' : purpose === 'reminders' ? 'Messages and reminders' : purpose,
  required: purpose === 'treatment',
  status: 'none',
  noticeVersion: null,
  currentVersion: 1,
  renew: false,
  at: null,
  byName: null,
  byRelation: null,
  ...over,
})
let patient: PatientConsents
vi.mock('./queries', () => ({
  usePrivacyOverview: () => ({
    data: { requests: { open: 2, overdue: 1, dueSoon: 0 }, breaches: { open: 0, reportOverdue: 0 }, coverage: { seen: 4, consented: 3 }, requestDays: 90, reportHours: 72 },
  }),
  usePatientConsents: () => ({ data: patient, isLoading: false }),
  useNotices: () => ({ data: [] }),
  usePrivacyRequests: () => ({ data: [], isLoading: false }),
  useBreaches: () => ({ data: [], isLoading: false }),
  usePrivacyMutation: () => ({ mutate, isPending: false }),
}))
vi.mock('@/auth/useCan', () => ({ useCan: () => true }))

describe('Privacy & consent (24-Dec)', () => {
  beforeEach(() => mutate.mockClear())

  it('works out only the real changes', () => {
    const list = [c('treatment', { status: 'given', noticeVersion: 1 }), c('reminders', { status: 'given', noticeVersion: 1, currentVersion: 2, renew: true }), c('marketing')]
    expect(consentChanges(list, { treatment: true, reminders: true, marketing: false })).toEqual([{ purpose: 'reminders', given: true }])
    expect(consentChanges(list, { treatment: false, reminders: true, marketing: true })).toEqual([
      { purpose: 'treatment', given: false },
      { purpose: 'reminders', given: true },
      { purpose: 'marketing', given: true },
    ])
  })

  it('a child: the parent gives consent; "Self" is stopped', async () => {
    patient = {
      patient: { id: 'p1', name: 'Aarav Pawar', uhid: 'DPH-1', mobile: '9822500002', gender: 'M', ageYears: 8, minor: true, guardianName: 'Sunita Pawar', guardianRelation: 'Mother' },
      consents: [c('treatment'), c('reminders')],
      history: [],
      access: [],
      requests: [],
    }
    renderWithProviders(
      <MemoryRouter initialEntries={['/privacy?patient=p1']}>
        <PrivacyPage />
      </MemoryRouter>,
    )
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText('1 past 90 days')).toBeInTheDocument()
    expect(screen.getByText('Patient is under 18')).toBeInTheDocument()
    expect(screen.getByLabelText('Given by')).toHaveValue('Sunita Pawar')
    expect(screen.getByLabelText('Relation')).toHaveValue('Mother')
    expect(screen.getByRole('button', { name: 'Save consent' })).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Agrees: Treatment and care'))
    expect(screen.getByText('1 change to save')).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Relation'))
    await userEvent.type(screen.getByLabelText('Relation'), 'Self')
    await userEvent.click(screen.getByRole('button', { name: 'Save consent' }))
    expect(screen.getByText('Under 18: father, mother or guardian')).toBeInTheDocument()
    expect(mutate).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText('Relation'))
    await userEvent.type(screen.getByLabelText('Relation'), 'Mother')
    await userEvent.click(screen.getByRole('button', { name: 'Save consent' }))
    expect(mutate).toHaveBeenCalledWith({ choices: [{ purpose: 'treatment', given: true }], method: 'paper', byName: 'Sunita Pawar', byRelation: 'Mother' }, expect.anything())
  })
})

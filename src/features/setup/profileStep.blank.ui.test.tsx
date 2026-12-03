/**
 * The setup profile with no logo (and the other blank optional fields) came back from the server
 * as null. The step must load it and save it without a logo, as '' in the payload.
 */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getClinicProfile, updateClinicProfile } from '@/api/setup'
import { loginAs, renderWithProviders } from '@/test/utils'
import { ProfileStep } from './ProfileStep'

vi.mock('@/api/setup', async (orig) => {
  const actual = await orig<typeof import('@/api/setup')>()
  return {
    ...actual,
    getClinicProfile: vi.fn(async () => {
      const c = await actual.getClinicProfile()
      return { ...c, logoDataUrl: null, hfrId: null, website: null, email: null, gstin: null, pan: null }
    }),
    updateClinicProfile: vi.fn(actual.updateClinicProfile),
  }
})

beforeEach(async () => {
  vi.mocked(updateClinicProfile).mockClear()
  await loginAs('admin')
})

describe('setup profile step with blank optional fields', () => {
  it('saves when the logo, HFR ID, website, email, GSTIN and PAN came back null', async () => {
    renderWithProviders(<ProfileStep onNext={() => {}} canEdit />)
    await waitFor(() => expect(getClinicProfile).toHaveBeenCalled())
    await userEvent.click(await screen.findByRole('button', { name: 'Save and continue' }))
    await waitFor(() => expect(updateClinicProfile).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(vi.mocked(updateClinicProfile).mock.calls[0]![0]).toMatchObject({ logoDataUrl: '', hfrId: '', website: '', email: '', gstin: '', pan: '' })
  })
})

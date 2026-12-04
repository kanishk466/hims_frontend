import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppProviders } from '@/app/providers'
import { createQueryClient } from '@/app/queryClient'
import { PatientForm } from './PatientForm'

const form = (prefill: string) => (
  <AppProviders client={createQueryClient()}>
    <PatientForm patient={null} prefill={prefill} onCancel={() => {}} onSaved={() => {}} />
  </AppProviders>
)

describe('PatientForm defaults (BUG-038)', () => {
  it('keeps a name typed while the defaults are still settling', async () => {
    const { rerender } = render(form(''))
    await userEvent.type(screen.getByLabelText(/^Full name/), 'Sunita')
    rerender(form('Sunita Patil'))
    expect(screen.getByLabelText(/^Full name/)).toHaveValue('Sunita')
  })
})

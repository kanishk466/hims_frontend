import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import { obstetricSchema } from '@/test/fixtures/forms'
import { FormBody } from './FormEditor'
import type { FormState } from './FormEditor'

function formState(fieldErrors: Record<string, string>): FormState {
  return {
    template: { id: 'tpl', code: 'obstetric', name: 'Obstetric history', schema: obstetricSchema },
    response: { id: 'resp', status: 'draft' },
    values: {},
    fieldErrors,
    status: 'error',
    errorMessage: 'Fix these before finalizing.',
    conflict: null,
    setPatch: vi.fn(),
    resolveConflict: vi.fn(),
    readOnly: false,
  } as unknown as FormState
}

describe('FormBody server field errors', () => {
  it('lists an error for a field that is not on screen, with its label', () => {
    renderWithProviders(<FormBody form={formState({ ghostField: 'Enter the value' })} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Ghost field: Enter the value')
  })

  it('does not repeat an error for a field that is already shown', () => {
    const schema = obstetricSchema
    const firstKey = schema.sections[0]!.fields[0]!.key
    renderWithProviders(<FormBody form={formState({ [firstKey]: 'Pick an option' })} />)
    expect(screen.queryByText(/Pick an option/)).toBeTruthy()
    expect(screen.queryAllByRole('alert').filter((a) => a.textContent?.includes('Pick an option')).length).toBe(0)
  })
})

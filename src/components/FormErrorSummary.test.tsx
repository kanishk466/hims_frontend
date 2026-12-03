import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MantineProvider } from '@mantine/core'
import { FormErrorSummary } from './FormErrorSummary'
import { collectFormProblems, humanMessage, humanizeFieldName } from '@/lib/formErrors'

describe('humanizeFieldName', () => {
  it('turns camelCase keys into sentence labels', () => {
    expect(humanizeFieldName('panelApprovalNo')).toBe('Panel approval no')
    expect(humanizeFieldName('gstin')).toBe('Gstin')
  })
})

describe('humanMessage', () => {
  it('replaces raw zod text with an action-oriented message', () => {
    expect(humanMessage('Invalid input: expected string, received undefined')).toBe('This field is required')
    expect(humanMessage('Invalid input: expected ""')).toBe('This value is not valid')
  })
  it('keeps messages that were written for the user', () => {
    expect(humanMessage('Enter a valid email or leave it blank')).toBe('Enter a valid email or leave it blank')
  })
})

describe('collectFormProblems', () => {
  it('flattens nested and array errors with labels', () => {
    const problems = collectFormProblems(
      { email: { message: 'Enter a valid email or leave it blank', type: 'custom' }, rows: [{ amount: { message: 'Enter an amount' } }] },
      { email: 'Email address' },
    )
    expect(problems).toEqual([
      { field: 'email', label: 'Email address', message: 'Enter a valid email or leave it blank' },
      { field: 'rows.0.amount', label: 'Rows', message: 'Enter an amount' },
    ])
  })
})

describe('FormErrorSummary', () => {
  it('renders nothing when there are no errors', () => {
    const { container } = render(<MantineProvider><FormErrorSummary errors={{}} /></MantineProvider>)
    expect(container.querySelector('[data-testid="form-error-summary"]')).toBeNull()
  })
  it('lists each error with its field label', () => {
    render(
      <MantineProvider>
        <FormErrorSummary errors={{ mobile: { type: 'custom', message: 'Enter a 10-digit mobile number or leave it blank' } }} />
      </MantineProvider>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Mobile: Enter a 10-digit mobile number or leave it blank')
  })
})

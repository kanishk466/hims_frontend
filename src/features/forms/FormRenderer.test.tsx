import { fireEvent, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import { obstetricSchema, personalHistorySchema } from '@/test/fixtures/forms'
import { FormRenderer } from './FormRenderer'

/** Holds the values like the real screen does, so chained visibility can be seen changing. */
function Harness({ schema, initial, readOnly = false, spy }: { schema: Parameters<typeof FormRenderer>[0]['schema']; initial: Record<string, unknown>; readOnly?: boolean; spy?: (patch: Record<string, unknown>) => void }) {
  const [values, setValues] = useState(initial)
  return (
    <FormRenderer
      schema={schema}
      values={values}
      readOnly={readOnly}
      onChange={(patch) => {
        spy?.(patch)
        setValues((v) => ({ ...v, ...patch }))
      }}
    />
  )
}

describe('FormRenderer: yesNoRows', () => {
  it('shows details and comment only after a positive answer', () => {
    renderWithProviders(<Harness schema={personalHistorySchema} initial={{}} />)
    const smoking = document.querySelector('[data-row="smoking"]') as HTMLElement
    expect(within(smoking).queryByRole('textbox', { name: 'Smoking details' })).toBeNull()

    fireEvent.click(within(smoking).getByRole('radio', { name: 'Yes' }))
    expect(within(smoking).getByRole('textbox', { name: 'Smoking details' })).toBeInTheDocument()
    expect(within(smoking).getByRole('textbox', { name: 'Smoking comment' })).toBeInTheDocument()

    fireEvent.click(within(smoking).getByRole('radio', { name: 'No' }))
    expect(within(smoking).queryByRole('textbox', { name: 'Smoking details' })).toBeNull()
  })

  it('"All normal" fills the section preset in one click', () => {
    const spy = vi.fn()
    renderWithProviders(<Harness schema={personalHistorySchema} initial={{}} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'All normal' }))
    expect(spy).toHaveBeenCalledWith(personalHistorySchema.sections[0]!.normalPreset)
  })

  it('hides "All normal" when read-only', () => {
    renderWithProviders(<Harness schema={personalHistorySchema} initial={{}} readOnly />)
    expect(screen.queryByRole('button', { name: 'All normal' })).toBeNull()
    const smoking = document.querySelector('[data-row="smoking"]') as HTMLElement
    expect(within(smoking).getByRole('radio', { name: 'Yes' })).toBeDisabled()
  })
})

describe('FormRenderer: chained showIf and calculated fields', () => {
  it('hides the pregnancy section until pregnant = yes', () => {
    renderWithProviders(<Harness schema={obstetricSchema} initial={{}} />)
    expect(screen.queryByText('Last menstrual period')).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    expect(screen.getByLabelText(/Last menstrual period/)).toBeInTheDocument()
  })

  it('shows the calculated EDD from the LMP', () => {
    renderWithProviders(<Harness schema={obstetricSchema} initial={{ pregnant: 'yes', lmp: '2026-01-01' }} />)
    expect(screen.getByLabelText('Estimated date of delivery')).toHaveValue('08-Oct-2026')
  })

  it('hides EDD when the LMP is hidden, even though its own section is visible', () => {
    renderWithProviders(<Harness schema={obstetricSchema} initial={{ pregnant: 'no', lmp: '2026-01-01' }} />)
    expect(screen.getByText('Expected delivery')).toBeInTheDocument()
    expect(screen.queryByLabelText('Estimated date of delivery')).toBeNull()
  })

  it('shows a server field error under its field', () => {
    renderWithProviders(
      <FormRenderer schema={obstetricSchema} values={{ pregnant: 'yes', lmp: '2026-01-01' }} onChange={() => {}} fieldErrors={{ weight: 'must be at most 300' }} />,
    )
    expect(screen.getByText('must be at most 300')).toBeInTheDocument()
  })
})

const gatedSchema: Parameters<typeof FormRenderer>[0]['schema'] = {
  sections: [
    { key: 'systems', title: 'Systems', fields: [{ key: 'systemsExamined', label: 'Systems examined', type: 'checklist', options: [{ value: 'cvs', label: 'CVS' }, { value: 'rs', label: 'RS' }] }] },
    { key: 'cvs', title: 'CVS examination', showIf: { field: 'systemsExamined', contains: 'cvs' }, fields: [{ key: 'cvsFindings', label: 'CVS findings', type: 'textarea' }] },
    { key: 'rs', title: 'RS examination', showIf: { field: 'systemsExamined', contains: 'rs' }, fields: [{ key: 'rsFindings', label: 'RS findings', type: 'textarea' }] },
  ],
}

describe('FormRenderer: systems gated by contains', () => {
  it('shows only the ticked system, and adds the next one when it is ticked', () => {
    renderWithProviders(<Harness schema={gatedSchema} initial={{ systemsExamined: ['cvs'] }} />)
    expect(screen.getByText('CVS examination')).toBeInTheDocument()
    expect(screen.queryByText('RS examination')).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: 'RS' }))
    expect(screen.getByText('RS examination')).toBeInTheDocument()
  })
})

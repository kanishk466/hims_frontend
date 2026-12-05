import { fireEvent, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { FormSchema } from '@/lib/forms/formSchema'
import { FormRenderer } from './FormRenderer'

const freeSchema = {
  sections: [
    {
      key: 'drugs',
      title: 'Drugs',
      fields: [
        {
          key: 'drugs',
          label: 'Suspected drugs',
          type: 'table',
          maxRows: 2,
          columns: [
            { key: 'drug', label: 'Drug', type: 'text' },
            { key: 'dose', label: 'Dose', type: 'number' },
            { key: 'suspected', label: 'Suspected', type: 'checkbox' },
          ],
        },
      ],
    },
  ],
} as unknown as FormSchema

const fixedSchema = {
  sections: [
    {
      key: 'imm',
      title: 'Immunization',
      fields: [
        {
          key: 'chart',
          label: 'Chart',
          type: 'table',
          rows: [
            { value: 'bcg', label: 'BCG', group: 'Birth' },
            { value: 'opv0', label: 'OPV 0', group: 'Birth' },
            { value: 'penta1', label: 'Penta 1', group: '6 weeks' },
          ],
          columns: [{ key: 'date', label: 'Date', type: 'date' }],
        },
      ],
    },
  ],
} as unknown as FormSchema

function Harness({ schema, spy, readOnly = false, initial = {} }: { schema: FormSchema; spy?: (p: Record<string, unknown>) => void; readOnly?: boolean; initial?: Record<string, unknown> }) {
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

describe('FormRenderer: table field', () => {
  it('adds free rows up to maxRows and stores cell values', () => {
    const spy = vi.fn()
    renderWithProviders(<Harness schema={freeSchema} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add row' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Drug, Suspected drugs 1' }), { target: { value: 'Amoxicillin' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Suspected, Suspected drugs 1' }))
    expect(spy).toHaveBeenLastCalledWith({ drugs: [{ drug: 'Amoxicillin', suspected: true }] })

    fireEvent.click(screen.getByRole('button', { name: 'Add row' }))
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Suspected drugs 2' }))
    expect(spy).toHaveBeenLastCalledWith({ drugs: [{ drug: 'Amoxicillin', suspected: true }] })
  })

  it('shows fixed rows with group headings and stores only touched rows', () => {
    const spy = vi.fn()
    renderWithProviders(<Harness schema={fixedSchema} spy={spy} />)
    expect(screen.getByText('Birth')).toBeInTheDocument()
    expect(screen.getByText('6 weeks')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Date, OPV 0'), { target: { value: '2026-01-02' } })
    expect(spy).toHaveBeenLastCalledWith({ chart: [{ row: 'opv0', date: '2026-01-02' }] })
    fireEvent.change(screen.getByLabelText('Date, OPV 0'), { target: { value: '' } })
    expect(spy).toHaveBeenLastCalledWith({ chart: null })
  })

  it('is disabled when read-only', () => {
    renderWithProviders(<Harness schema={freeSchema} readOnly initial={{ drugs: [{ drug: 'X' }] }} />)
    expect(screen.getByRole('textbox', { name: 'Drug, Suspected drugs 1' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull()
  })
})

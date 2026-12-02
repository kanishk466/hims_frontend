import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import { FormConflictDialog } from './FormConflictDialog'

const conflict = { updatedAt: '2026-12-02T11:10:00Z', updatedByName: 'Dr. Asha Rao' }

describe('FormConflictDialog', () => {
  it('says who saved and when, in clinic time', () => {
    renderWithProviders(<FormConflictDialog conflict={conflict} onReload={() => undefined} onKeep={() => undefined} />)
    expect(screen.getByText(/Dr\. Asha Rao saved this at 02-12-2026, 04:40 PM\./)).toBeInTheDocument()
  })

  it('makes Reload the primary action and warns that Keep overwrites their changes', () => {
    renderWithProviders(<FormConflictDialog conflict={conflict} onReload={() => undefined} onKeep={() => undefined} />)
    expect(screen.getByRole('button', { name: 'Reload' })).toHaveAttribute('data-action', 'primary')
    expect(screen.getByRole('button', { name: 'Keep my changes' })).toHaveAttribute('data-action', 'secondary')
    expect(screen.getByText('Keep my changes overwrites what Dr. Asha Rao saved.')).toBeInTheDocument()
  })

  it('calls the handler for the choice the user makes', () => {
    const onReload = vi.fn()
    const onKeep = vi.fn()
    renderWithProviders(<FormConflictDialog conflict={conflict} onReload={onReload} onKeep={onKeep} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep my changes' }))
    expect(onReload).toHaveBeenCalledTimes(1)
    expect(onKeep).toHaveBeenCalledTimes(1)
  })

  it('is not shown without a conflict', () => {
    renderWithProviders(<FormConflictDialog conflict={null} onReload={() => undefined} onKeep={() => undefined} />)
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull()
  })
})

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { Vitals } from '@/types/opd'
import { VitalsSummary } from './ExamSystemicPanel'

describe('VitalsSummary', () => {
  it('leaves out readings the server sends as null (BUG-064)', () => {
    // The API returns null, not a missing key, for readings that were not taken.
    const vitals = { bpSys: 120, bpDia: 80, pulse: 88, rr: null, sugar: null, painScore: null, recordedAt: '2026-12-04T13:50:00Z' } as unknown as Vitals
    renderWithProviders(<VitalsSummary vitals={vitals} />)
    expect(screen.getByText('120/80 mmHg')).toBeInTheDocument()
    expect(screen.queryByText(/null/)).not.toBeInTheDocument()
    expect(screen.queryByText('Sugar')).not.toBeInTheDocument()
  })
})

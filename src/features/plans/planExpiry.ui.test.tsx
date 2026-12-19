import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PlanBanner } from '@/app/layout/PlanBanner'
import { renderWithProviders } from '@/test/utils'
import { renewedUntil, type PlanStatus } from '@/types/plans'
import { PlanStatusLine } from './planStatus'

let plan: (Partial<PlanStatus> & { name: string }) | null = null
let admin = true
vi.mock('@/auth/queries', () => ({ useSession: () => ({ data: { plan } }) }))
vi.mock('@/auth/useCan', () => ({ useCan: () => admin }))

const status = (state: PlanStatus['state'], daysLeft: number): PlanStatus => ({ state, daysLeft, expiresAt: '2027-01-10T18:29:59.999Z', graceEndsAt: '2027-01-25T18:29:59.999Z' })

describe('plan expiry (19-Dec)', () => {
  it('reminds admins before the end date, not everyone', () => {
    plan = { name: 'Standard', ...status('expiring', 10) }
    admin = true
    const { unmount } = renderWithProviders(<PlanBanner />)
    expect(screen.getByRole('status', { name: 'Plan status' })).toHaveTextContent('Your Standard plan ends on 10-01-2027 (10 days left)')
    unmount()
    admin = false
    renderWithProviders(<PlanBanner />)
    expect(screen.queryByRole('status', { name: 'Plan status' })).not.toBeInTheDocument()
  })

  it('tells everyone about grace and read-only', () => {
    admin = false
    plan = { name: 'Standard', ...status('grace', 5) }
    const { unmount } = renderWithProviders(<PlanBanner />)
    expect(screen.getByRole('status', { name: 'Plan status' })).toHaveTextContent('Everything works until 25-01-2027 (5 days)')
    unmount()
    plan = { name: 'Standard', ...status('readOnly', 0) }
    renderWithProviders(<PlanBanner />)
    expect(screen.getByRole('alert', { name: 'Plan status' })).toHaveTextContent('Read-only: your Standard plan ended on 10-01-2027. You can view and print')
  })

  it('shows nothing with no end date or an active plan', () => {
    plan = { name: 'Business', state: 'active', expiresAt: null, graceEndsAt: null, daysLeft: null }
    renderWithProviders(<PlanBanner />)
    expect(screen.queryByLabelText('Plan status')).not.toBeInTheDocument()
  })

  it('Platform → Clinics line and the renewal date rule', () => {
    renderWithProviders(<PlanStatusLine status={status('grace', 5)} />)
    expect(screen.getByText(/Ended 10-01-2027 · read-only in 5 days/)).toBeInTheDocument()
    expect(screen.getByText('In grace')).toBeInTheDocument()
    const now = new Date('2026-12-19T10:00:00Z')
    expect(renewedUntil('2027-01-10T00:00:00Z', 12, now).toISOString().slice(0, 10)).toBe('2028-01-10')
    expect(renewedUntil('2026-11-01T00:00:00Z', 1, now).toISOString().slice(0, 10)).toBe('2027-01-19')
  })
})

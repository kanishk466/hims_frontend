import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { Finding, RevenueOverview } from '@/types/revenue'
import { RevenueGuardPage } from './RevenueGuardPage'
import { fixLink } from './revenueLib'

const mutate = vi.fn()
const finding = (over: Partial<Finding>): Finding => ({
  id: 'f1',
  rule: 'opdOrderNotBilled',
  ruleLabel: 'Tests ordered, not billed',
  kind: 'leak',
  refDate: '2026-12-23',
  patientId: 'p1',
  patientName: 'Ramesh Pawar',
  uhid: 'RGH-1',
  title: '2 ordered items not billed',
  detail: 'Complete Blood Count, ECG · visit V-1',
  amountPaise: 55000,
  link: { kind: 'billing', id: 'v1' },
  status: 'open',
  firstSeenAt: '2026-12-23T10:00:00Z',
  lastSeenAt: '2026-12-23T10:00:00Z',
  closedAt: null,
  recoveredPaise: 0,
  okByName: null,
  okReason: null,
  ...over,
})
const list: Finding[] = [
  finding({}),
  finding({ id: 'f2', rule: 'dueNotCollected', ruleLabel: 'Bills not paid', kind: 'due', title: '₹200.00 due on bill OPB/1', amountPaise: 20000, link: { kind: 'bill', id: 'b1', visitId: 'v9' } }),
]
const overview = {
  lastRunAt: new Date().toISOString(),
  lastRunByName: 'Admin',
  kinds: { leak: { count: 1, amountPaise: 55000 }, due: { count: 1, amountPaise: 20000 }, review: { count: 0, amountPaise: 0 } },
  byRule: [],
  thisMonth: { fixed: 3, recoveredPaise: 125000 },
  settings: { mutedRules: [], discountPercent: 20, refundPaise: 200000 },
  rules: [{ rule: 'doctorVisitNotCharged', label: 'IPD doctor visits not charged', kind: 'leak', description: 'x', windowed: true, muted: false }],
  windowDays: 60,
} as RevenueOverview
vi.mock('./queries', () => ({
  useRevenueOverview: () => ({ data: overview }),
  useFindings: () => ({ data: list, isLoading: false }),
  useRevenueMutation: () => ({ mutate, isPending: false }),
}))
vi.mock('@/auth/useCan', () => ({ useCan: () => true }))

describe('Revenue guard (23-Dec)', () => {
  beforeEach(() => mutate.mockClear())

  it('fix links open the right screen', () => {
    expect(fixLink(list[0]!)).toEqual({ to: '/opd/billing?visit=v1', label: 'Bill it' })
    expect(fixLink(list[1]!)).toEqual({ to: '/opd/billing?visit=v9&pay=b1', label: 'Collect' })
    expect(fixLink(finding({ kind: 'review', link: { kind: 'bill', id: 'b1', visitId: 'v9' } }))?.to).toBe('/opd/billing?visit=v9')
    expect(fixLink(finding({ link: { kind: 'ipd', id: 'a1' } }))).toEqual({ to: '/ipd/patients/a1', label: 'Open running bill' })
    expect(fixLink(finding({ link: { kind: 'credit', id: 'b1' } }))?.to).toBe('/credit/generate')
    expect(fixLink(finding({ link: null }))).toBeNull()
  })

  it('shows totals, a fresh check does not run again, OK needs a reason', async () => {
    renderWithProviders(
      <MemoryRouter>
        <RevenueGuardPage />
      </MemoryRouter>,
    )
    expect(screen.getAllByText('₹550.00').length).toBe(2) // the card and the row
    expect(screen.getByText('₹1,250.00')).toBeInTheDocument()
    expect(screen.getByText('Total (2)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Collect' })).toHaveAttribute('href', '/opd/billing?visit=v9&pay=b1')
    // Checked just now: opening the screen does not check again.
    expect(mutate).not.toHaveBeenCalled()

    const row = screen.getByText('2 ordered items not billed').closest('tr')!
    await userEvent.click(within(row).getByRole('button', { name: 'OK' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mark OK' }))
    expect(screen.getByText('Say why this is OK')).toBeInTheDocument()
    expect(mutate).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('Why is this OK?'), 'Free camp patient')
    await userEvent.click(screen.getByRole('button', { name: 'Mark OK' }))
    expect(mutate).toHaveBeenCalledWith('Free camp patient', expect.anything())
  })
})

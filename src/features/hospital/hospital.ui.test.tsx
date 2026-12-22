import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { BillView } from '@/types/opd'
import type { TrackerRow, TransportView } from '@/types/hospital'
import { billTotals } from './hospitalLib'
import { DischargeTrackerPage } from './IpdDeskPages'
import { TransportPaymentPage } from './TransportPages'

const mutate = vi.fn()
const tracker: TrackerRow[] = [
  {
    admissionId: 'a1',
    ipdNo: 'IPD26000001',
    patient: { name: 'Ramesh Jadhav', uhid: 'UH001' },
    doctorName: 'Dr. Deshmukh',
    bed: 'General Ward / 101 / 1',
    dischargeType: 'Discharged (normal)',
    advisedAt: '2026-12-22T06:00:00Z',
    expectedAt: '2026-12-22T08:00:00Z',
    pharmacyClear: true,
    billGeneratedAt: '2026-12-22T07:00:00Z',
    billNo: 'B26000009',
    billPaid: false,
    dischargedAt: null,
    status: 'dischargeAdvised',
    tatMinutes: 150,
    delayed: true,
  },
]
const trip = {
  id: 't1',
  requestNo: 'TR26000001',
  kind: 'patient',
  fromRoleName: 'Ward Nursing',
  patient: { id: 'p1', name: 'Lata Shinde', uhid: 'UH002', mobile: '9822100002' },
  vehicleType: 'normal',
  travelAt: '2026-12-22T11:30:00Z',
  purpose: 'Drop home',
  address: 'Kothrud',
  status: 'complete',
  statusLabel: 'Complete',
  vehicle: { id: 'v1', name: 'Hospital car', vehicleNo: 'MH12AB1002', type: 'normal' },
  driverName: 'Anil More',
  km: 10,
  amountPaise: null,
  billNo: null,
  placeVisited: '',
  departedAt: null,
} as unknown as TransportView
vi.mock('./queries', () => ({
  useHsMutation: () => ({ mutate, isPending: false }),
  useTracker: () => ({ data: tracker }),
  useTransportRequests: () => ({ data: [trip] }),
  useTransportQuote: (_id: string, discountPaise: number) => ({
    data: { km: 10, baseFarePaise: 0, ratePerKmPaise: 1500, grossPaise: 15000, discountPaise, amountPaise: 15000 - discountPaise, admission: null },
  }),
}))
vi.mock('@/auth/useCan', () => ({ useCan: () => true }))
const show = (ui: ReactElement) => renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>)

describe('Billing manual (22-Dec)', () => {
  it('discharge tracker: each step, the bill number and a delay flag', () => {
    show(<DischargeTrackerPage />)
    expect(screen.getByText('Ramesh Jadhav')).toBeInTheDocument()
    expect(screen.getByText('Clear')).toBeInTheDocument()
    expect(screen.getByText('B26000009')).toBeInTheDocument()
    expect(screen.getAllByText('Pending')).toHaveLength(2)
    expect(screen.getByText('2h 30m · delayed')).toBeInTheDocument()
  })

  it('transport payment: the amount is KM × rate less the discount, billed for an OPD patient', async () => {
    mutate.mockClear()
    show(<TransportPaymentPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Bill trip' }))
    expect(screen.getByText('Amount: ₹150.00')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Discount (₹)'), '20')
    expect(screen.getByText('Amount: ₹130.00')).toBeInTheDocument()
    expect(screen.getByText(/collect it at the billing counter/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Make bill' }))
    expect(mutate).toHaveBeenCalled()
  })

  it('combined bill totals: a cancelled bill counts nothing', () => {
    const b = { status: 'paid', grossPaise: 10000, panelPaise: 0, patientGrossPaise: 10000, patientNetPaise: 9000, adjustmentPaise: 0, paidPaise: 9000 } as BillView
    expect(billTotals(b)).toEqual({ gross: 10000, panel: 0, discount: 1000, net: 9000, paid: 9000, balance: 0 })
    expect(billTotals({ ...b, status: 'cancelled' })).toEqual({ gross: 0, panel: 0, discount: 0, net: 0, paid: 0, balance: 0 })
  })
})

import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { AdmissionView, RunningBill } from '@/types/ipd'
import { BillingTab } from './IpdBillingTabs'
import { VitalsTab } from './IpdChartTabs'

const mutate = vi.fn()
const bill: RunningBill = {
  charges: [
    {
      id: 'c1',
      at: '2026-12-21T10:00:00Z',
      source: 'procedure',
      name: 'Dressing',
      group: 'procedure',
      qty: 2,
      ratePaise: 25000,
      amountPaise: 50000,
      byName: 'Nurse',
      doctorName: '',
      note: '',
      status: 'active',
      cancelReason: null,
      orderId: null,
    },
    {
      id: 'c2',
      at: '2026-12-21T11:00:00Z',
      source: 'service',
      name: 'Doctor visit – IPD',
      group: 'misc',
      qty: 1,
      ratePaise: 50000,
      amountPaise: 50000,
      byName: 'Nurse',
      doctorName: '',
      note: '',
      status: 'cancelled',
      cancelReason: 'Posted twice',
      orderId: null,
    },
  ],
  bedDays: [{ wardName: 'General Ward', serviceId: 's1', serviceName: 'Bed charges – general ward (per day)', from: '2026-12-20', to: '2026-12-21', days: 2, ratePaise: 100000, amountPaise: 200000 }],
  totalPaise: 250000,
  bySource: [
    { source: 'procedure', amountPaise: 50000 },
    { source: 'bed', amountPaise: 200000 },
  ],
  advancePaise: 1000000,
  payerName: 'Cash',
  finalBill: null,
  locked: false,
}
vi.mock('./queries', () => ({
  useIpdMutation: () => ({ mutate, isPending: false }),
  useRecords: () => ({ data: [] }),
  useRunningBill: () => ({ data: bill }),
}))
vi.mock('@/auth/useCan', () => ({ useCan: () => true }))

const a = {
  id: 'a1',
  ipdNo: 'IPD26000001',
  status: 'admitted',
  patient: { id: 'p1', name: 'Ramesh Jadhav', uhid: 'U1', gender: 'M', ageText: '46 Y', mobile: '', allergies: [] },
} as unknown as AdmissionView
const show = (ui: ReactElement) => renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>)

describe('IPD nursing frame (22-Dec)', () => {
  it('vitals need both BP values and send only what was entered', async () => {
    mutate.mockClear()
    show(<VitalsTab a={a} canEdit />)
    const save = screen.getByRole('button', { name: 'Save vitals' })
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/BP systolic/), '130')
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/BP diastolic/), '85')
    await userEvent.type(screen.getByLabelText('Pulse (/min)'), '96')
    await userEvent.click(save)
    expect(mutate.mock.calls[0]![0]).toMatchObject({ kind: 'vitals', data: { bpSys: 130, bpDia: 85, pulse: 96 } })
    expect(Object.keys(mutate.mock.calls[0]![0].data)).toEqual(['bpSys', 'bpDia', 'pulse'])
  })

  it('the billing frame shows the bed days, charges (cancelled struck) and the advance', () => {
    show(<BillingTab a={a} />)
    expect(screen.getByText('₹2,500.00')).toBeInTheDocument()
    expect(screen.getByText('₹10,000.00')).toBeInTheDocument()
    expect(screen.getByText('Bed charges – general ward (per day)')).toBeInTheDocument()
    expect(screen.getByText('Cancelled: Posted twice')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel Dressing' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel Doctor visit – IPD' })).not.toBeInTheDocument()
  })
})

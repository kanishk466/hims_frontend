import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { OpticalOrder } from '@/types/optical'
import { OrderDrawer } from './OrderDrawer'

const setStatus = vi.fn()
let order: OpticalOrder
const base: OpticalOrder = {
  id: 'o1',
  orderNo: 'OP26000001',
  status: 'sentToLab',
  statusLabel: 'Sent to lab',
  patient: { id: 'p1', name: 'Savita Kale', uhid: 'SUN-1', gender: 'F', ageText: '64 Y', mobile: '9812345670' },
  storeId: 's1',
  billId: 'b1',
  billNo: 'PHB/1',
  payerId: 'cash',
  payerName: 'Cash',
  items: 'Titan frame, SV lens',
  netPaise: 270000,
  paidPaise: 100000,
  balancePaise: 170000,
  panelPaise: 0,
  depositPaise: 100000,
  expectedDate: '2026-12-24',
  deliveredAt: null,
  createdAt: '2026-12-21T05:00:00Z',
  createdByName: 'Sneha',
  ageDays: 0,
  visitId: 'v1',
  rxVersionId: null,
  lines: [
    { itemId: 'i1', name: 'Titan frame', category: 'Frame', qty: 1 },
    { itemId: 'i2', name: 'SV lens', category: 'Lens', qty: 1 },
  ],
  freeItems: [],
  history: [{ at: '2026-12-21T05:00:00Z', status: 'pending', by: 'Sneha', note: 'Booked' }],
  remarks: '',
  bill: null,
  rx: {
    versionId: null,
    version: 1,
    visitId: 'v1',
    visitNo: 'OP/1',
    visitDate: '2026-12-21',
    doctorName: 'Dr. Eye',
    rx: { distance: { od: { sph: '-1.50', cyl: '-0.75', axis: '90', prism: '', va: '' }, os: { sph: '-2.00', cyl: '', axis: '', prism: '', va: '' } } },
    byName: 'Dr. Eye',
    at: '2026-12-21T05:00:00Z',
    reason: '',
  },
  returnable: [],
}

vi.mock('@/auth/useCan', () => ({ useCan: () => true }))
vi.mock('@/features/pharmacy/queries', () => ({ useStock: () => ({ data: [] }) }))
vi.mock('./queries', () => ({
  useOpticalOrder: () => ({ data: order }),
  useSetOpticalStatus: () => ({ mutate: setStatus, isPending: false }),
  useAddFreeItems: () => ({ mutate: vi.fn(), isPending: false }),
  useReturnOpticalItems: () => ({ mutate: vi.fn(), isPending: false }),
  useReverseOpticalOrder: () => ({ mutate: vi.fn(), isPending: false }),
}))

const open = () =>
  renderWithProviders(
    <MemoryRouter>
      <OrderDrawer id="o1" onClose={() => {}} />
    </MemoryRouter>,
  )

describe('Optical order (21-Dec)', () => {
  it('moves an order to the usual next stage, skipping the optional ones', async () => {
    order = base
    open()
    expect(await screen.findByText('OD -1.50/-0.75×90 · OS -2.00')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mark “Sent to quality”' }))
    expect(setStatus).toHaveBeenCalledWith({ id: 'o1', body: { status: 'sentToQuality' } }, expect.anything())
    expect(screen.getByRole('button', { name: 'Reverse order' })).toBeInTheDocument()
  })

  it('at "Ready for delivery": free items can be added, and delivery waits for the balance', async () => {
    order = { ...base, status: 'readyForDelivery' }
    open()
    expect(await screen.findByRole('button', { name: 'Add free items (₹0)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark delivered' })).toBeDisabled()
    expect(screen.getByText(/is still due on bill PHB\/1/)).toBeInTheDocument()
  })

  it('a delivered order offers a return, not a reverse', async () => {
    order = {
      ...base,
      status: 'delivered',
      balancePaise: 0,
      paidPaise: 270000,
      returnable: [
        {
          billLineId: 'l1',
          itemId: 'i1',
          name: 'Titan frame',
          batchNo: 'F1',
          expiry: '2099-12-31',
          unit: 'Nos',
          soldQty: 1,
          returnedQty: 0,
          returnableQty: 1,
          ratePaise: 180000,
          patientPaise: 180000,
        },
      ],
    }
    open()
    expect(await screen.findByRole('button', { name: 'Return items' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reverse order' })).not.toBeInTheDocument()
    expect(screen.queryByText('Next step')).not.toBeInTheDocument()
  })
})

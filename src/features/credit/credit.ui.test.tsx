import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { InvoiceDetail } from '@/types/credit'
import { rowState, totals } from './creditLib'
import { InvoiceDetailPage } from './CreditPages'

const mutate = vi.fn()
const zero = { receivedPaise: 0, tdsPaise: 0, writeOffPaise: 0, deductionPaise: 0 }
const inv = {
  id: 'i1',
  invoiceNo: 'PI26000001',
  panelId: 'p1',
  panelName: 'Star Health',
  type: 'opd',
  typeLabel: 'OPD',
  docketNo: 'DKT-501',
  dispatchNo: '',
  dispatchDate: '2026-12-23',
  remarks: '',
  status: 'open',
  statusLabel: 'Open',
  panelPayablePaise: 270000,
  patientPayablePaise: 30000,
  balancePaise: 270000,
  bills: 2,
  dueDate: '2027-01-22',
  ageDays: 0,
  overdue: false,
  cancelReason: null,
  createdAt: '2026-12-23T05:00:00Z',
  createdByName: 'Kavita',
  history: [],
  ...zero,
  panel: null,
  settlements: [],
  availableAdvancePaise: 0,
  lines: [
    {
      id: 'l1',
      billId: 'b1',
      billNo: 'B1',
      billDate: '2026-12-23',
      ipdNo: '',
      patient: { id: 'x', name: 'Ravi Kulkarni', uhid: 'U1', policyNo: 'POL-1' },
      approvalNo: '',
      grossPaise: 100000,
      panelPayablePaise: 90000,
      patientPayablePaise: 10000,
      balancePaise: 90000,
      status: 'active',
      ...zero,
    },
    {
      id: 'l2',
      billId: 'b2',
      billNo: 'B2',
      billDate: '2026-12-23',
      ipdNo: '',
      patient: { id: 'x', name: 'Ravi Kulkarni', uhid: 'U1', policyNo: 'POL-1' },
      approvalNo: '',
      grossPaise: 200000,
      panelPayablePaise: 180000,
      patientPayablePaise: 20000,
      balancePaise: 180000,
      status: 'active',
      ...zero,
    },
  ],
} as unknown as InvoiceDetail
vi.mock('./queries', () => ({ useInvoice: () => ({ data: inv }), useCreditMutation: () => ({ mutate, isPending: false }) }))
vi.mock('@/auth/useCan', () => ({ useCan: () => true }))

describe('Credit control (23-Dec)', () => {
  it('row state and totals follow the typed amounts', () => {
    expect(rowState(90000, zero)).toBe('none')
    expect(rowState(90000, { ...zero, receivedPaise: 80000, tdsPaise: 10000 })).toBe('full')
    expect(rowState(90000, { ...zero, receivedPaise: 50000 })).toBe('partial')
    expect(rowState(90000, { ...zero, receivedPaise: 95000 })).toBe('wrong')
    expect(
      totals([
        { ...zero, receivedPaise: 100, tdsPaise: 5 },
        { ...zero, deductionPaise: 20 },
      ]),
    ).toEqual({ receivedPaise: 100, tdsPaise: 5, writeOffPaise: 0, deductionPaise: 20, total: 125 })
  })

  it('settlement: totals bar, mismatch blocks saving, a reference is needed for a bank transfer', async () => {
    renderWithProviders(
      <MemoryRouter>
        <InvoiceDetailPage />
      </MemoryRouter>,
    )
    const save = screen.getByRole('button', { name: 'Save settlement' })
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Received B1'), '950')
    expect(screen.getByText('A bill gets more than its balance.')).toBeInTheDocument()
    expect(save).toBeDisabled()
    await userEvent.clear(screen.getByLabelText('Received B1'))
    await userEvent.type(screen.getByLabelText('Received B1'), '800')
    await userEvent.type(screen.getByLabelText('TDS B1'), '100')
    expect(screen.getByText('Total: ₹900.00')).toBeInTheDocument()
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Reference \/ UTR/), 'UTR1')
    expect(save).toBeEnabled()
    await userEvent.click(save)
    expect(mutate).toHaveBeenCalled()
  })
})

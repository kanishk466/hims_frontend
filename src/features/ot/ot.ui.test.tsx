import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { OtRecord, OtView, SlotGrid } from '@/types/ot'
import { SlotPicker } from './OtBookingPage'
import { CountSheetForm, TatAnalysis } from './OtForms'

const mutate = vi.fn()
const grid: SlotGrid = {
  date: '2026-12-23',
  theatres: [
    {
      id: 't1',
      name: 'OT A',
      startTime: '08:00',
      endTime: '10:00',
      slotMins: 30,
      slots: [
        { start: '08:00', end: '08:30', state: 'reserved', reservedFor: 'Dr. Kulkarni' },
        { start: '08:30', end: '09:00', state: 'available' },
        { start: '09:00', end: '09:30', state: 'available' },
        { start: '09:30', end: '10:00', state: 'booked', bookingNo: 'OTB26000001', label: 'Dr. Patil: Hernia' },
      ],
    },
  ],
}
const records: Record<string, OtRecord[]> = {
  tat: [
    {
      id: 'r1',
      kind: 'tat',
      at: '2026-12-23T05:00:00Z',
      data: { steps: { otEntrance: '2026-12-23T05:00:00Z', otRoomIn: '2026-12-23T05:10:00Z' }, staff: [] },
      byName: 'Sister',
      status: 'active',
      struckReason: null,
      updatedAt: '2026-12-23T05:10:00Z',
    },
  ],
  countSheet: [],
}
vi.mock('./queries', () => ({
  useOtMutation: () => ({ mutate, isPending: false }),
  useOtSlots: () => ({ data: grid, isFetching: false }),
  useOtRecords: (_id: string, kinds: string[]) => ({ data: records[kinds[0]!] ?? [], isPending: false }),
  useOtContext: () => ({
    data: {
      theatres: [],
      surgeons: [],
      services: [],
      templates: [],
      docForms: [],
      tatSteps: [
        { key: 'otEntrance', label: 'OT entrance' },
        { key: 'otRoomIn', label: 'OT room in' },
        { key: 'surgeryStart', label: 'Beginning of surgery' },
      ],
    },
  }),
}))
vi.mock('@/auth/useCan', () => ({ useCan: () => true }))

const b = { id: 'b1', bookingNo: 'OTB26000002', status: 'received', procedure: 'Lap cholecystectomy', surgeonName: 'Dr. Patil', date: '2026-12-23' } as unknown as OtView
const show = (ui: ReactElement) => renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>)

describe('OT (22-Dec)', () => {
  it('slot picker: only free slots can be picked; next slots make the booking longer', async () => {
    const onPick = vi.fn()
    show(<SlotPicker date="2026-12-23" doctorId="d2" onPick={onPick} onClose={() => undefined} />)
    const select = screen.getByRole('button', { name: 'Select' })
    expect(select).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'OT A 08:00 Kept for a surgeon' }))
    expect(select).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'OT A 08:30 Available' }))
    await userEvent.click(screen.getByRole('button', { name: 'OT A 09:00 Available' }))
    expect(screen.getByText('OT A: 08:30–09:30 on 23-12-2026')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'OT A 09:30 Booked' }))
    await userEvent.click(select)
    expect(onPick).toHaveBeenCalledWith({ theatreId: 't1', theatre: 'OT A', date: '2026-12-23', startTime: '08:30', endTime: '09:30' })
  })

  it('TAT analysis: steps reached are shown with their time', () => {
    show(<TatAnalysis b={b} />)
    expect(screen.getByRole('img', { name: 'OT TAT analysis' })).toBeInTheDocument()
    expect(screen.getByText('By Dr. Patil')).toBeInTheDocument()
    expect(screen.getByText('10:30')).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(1)
  })

  it('count sheet: a final count that does not match the total is flagged', async () => {
    mutate.mockClear()
    show(<CountSheetForm b={b} />)
    await userEvent.type(screen.getByLabelText('Raytec swabs initial'), '10')
    await userEvent.type(screen.getByLabelText('Raytec swabs additional 1'), '5')
    await userEvent.type(screen.getByLabelText('Raytec swabs final count'), '14')
    expect(screen.getByText(/Raytec swabs \(expected 15, counted 14\)/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ rows: [{ name: 'Raytec swabs', initial: 10, added: [5], final: 14 }] })
  })
})

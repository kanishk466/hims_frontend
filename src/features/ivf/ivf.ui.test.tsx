import type { ReactElement } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { CycleView } from '@/types/ivf'
import { EmbryosTab, FertilizationTab, FreezeTab, OpuTab, TransferTab } from './IvfLabTabs'

const mutate = vi.fn()
vi.mock('./queries', () => ({ useCycleStep: () => ({ mutate, isPending: false }) }))

const person = (name: string, gender: string) => ({ id: name, name, uhid: `U-${name}`, gender, ageText: '32 Y', mobile: '9800000000' })
const base: CycleView = {
  id: 'c1',
  cycleNo: 'IVF26000001/C1',
  coupleId: 'cp1',
  coupleNo: 'CPL26000001',
  ivfNo: 'IVF26000001',
  type: 'icsi',
  protocol: 'Antagonist',
  startDate: '2026-12-01',
  status: 'lab',
  statusLabel: 'Embryology lab',
  female: person('Neha', 'F'),
  male: person('Amol', 'M'),
  doctorName: 'Dr. Shilpa Agarwal',
  day: 15,
  oocytes: 10,
  mii: 8,
  twoPn: null,
  transferred: 0,
  frozen: 0,
  outcome: null,
  stimulation: { drugs: [], scans: [] },
  opu: { at: '2026-12-14T09:00', anaesthesia: 'Sedation', follicles: 12, total: 10, mii: 8, mi: 1, gv: 1, degenerate: 0, complications: '', remarks: '', by: 'Rohit' },
  sperm: { at: '2026-12-14T08:00', source: 'fresh', collection: 'Masturbation', processing: 'density', remarks: '', by: 'Rohit' },
  fertilization: null,
  embryos: [],
  transfer: null,
  thaw: null,
  outcomeRecord: null,
  remarks: '',
  cancelReason: null,
  history: [],
  straws: [],
  availableStraws: [],
  consentsDue: [],
}
const show = (ui: ReactElement) => renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>)

describe('IVF lab (21-Dec)', () => {
  it('egg pick-up refuses more graded eggs than were retrieved', async () => {
    show(<OpuTab x={{ ...base, opu: null }} canEdit />)
    await userEvent.clear(screen.getByLabelText('Eggs retrieved'))
    await userEvent.type(screen.getByLabelText('Eggs retrieved'), '5')
    await userEvent.clear(screen.getByLabelText('Mature (MII)'))
    await userEvent.type(screen.getByLabelText('Mature (MII)'), '6')
    expect(screen.getByText(/is more than the eggs retrieved/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('fertilization starts ICSI from the mature eggs and shows the rate', async () => {
    mutate.mockClear()
    show(<FertilizationTab x={base} canEdit />)
    expect(screen.getByLabelText('Eggs injected (ICSI)')).toHaveValue('8')
    await userEvent.clear(screen.getByLabelText('Fertilized (2PN), day 1'))
    await userEvent.type(screen.getByLabelText('Fertilized (2PN), day 1'), '6')
    expect(screen.getByText('75%')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ id: 'c1', step: 'fertilization', body: { icsiEggs: 8, ivfEggs: 0, twoPn: 6 } })
  })

  const withEmbryos: CycleView = {
    ...base,
    embryos: [
      { no: 1, fate: 'culture', d5: { grade: '4AA' } },
      { no: 2, fate: 'culture', d5: { grade: '3BB' } },
      { no: 3, fate: 'frozen' },
    ],
  }

  it('grading keeps transferred / frozen embryos locked', () => {
    show(<EmbryosTab x={withEmbryos} canEdit />)
    expect(screen.getByRole('combobox', { name: 'E1 fate' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'E3 fate' })).not.toBeInTheDocument()
    expect(screen.getByText('Frozen')).toBeInTheDocument()
  })

  it('transfer offers only embryos in culture, with their grade', async () => {
    mutate.mockClear()
    show(<TransferTab x={withEmbryos} canEdit />)
    expect(screen.queryByLabelText(/^E3/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('E1 (4AA)'))
    await userEvent.click(screen.getByRole('button', { name: 'Record transfer' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ step: 'transfer', body: { embryoNos: [1], stage: 'blastocyst' } })
  })

  it('freezing puts the chosen embryos in a straw and needs a canister', async () => {
    mutate.mockClear()
    show(<FreezeTab x={withEmbryos} canEdit />)
    await userEvent.click(screen.getByLabelText('E2'))
    expect(screen.getByRole('button', { name: 'Freeze' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Canister'), 'C3')
    await userEvent.click(screen.getByRole('button', { name: 'Freeze' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ step: 'freeze', body: { material: 'embryo', straws: [{ strawCode: 'IVF26000001-1', canister: 'C3', embryoNos: [2], count: 1 }] } })
  })
})

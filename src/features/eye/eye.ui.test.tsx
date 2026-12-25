import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { EyeVisit } from '@/types/eye'
import { emptyWorkup } from '@/types/eye'
import { EyeExamPanel } from './EyeExamPanel'
import { fullRx, rxIsEmpty, rxSummary } from './eyeLib'

const saveExam = vi.fn()
const visit: EyeVisit = {
  visit: { id: 'v1', visitNo: 'OP/1', date: '2026-12-20', token: '3', status: 'inConsultation', doctorId: 'd1', doctorName: 'Dr. Eye', departmentName: 'Ophthalmology' },
  patient: { id: 'p1', name: 'Savita Kale', uhid: 'SUN-1', gender: 'F', ageText: '64 Y', mobile: '9812345670', allergies: [], chronicConditions: [] },
  workup: {
    id: 'w1',
    visitId: 'v1',
    patientId: 'p1',
    doneAt: '2026-12-20T05:00:00Z',
    updatedByName: 'Kiran',
    updatedAt: '2026-12-20T05:00:00Z',
    data: {
      ...emptyWorkup(),
      vision: { distance: { unaided: { od: '6/18', os: '6/60' } } },
      iop: [{ time: '10:30', method: 'NCT', od: '18', os: '24', cctOd: '', cctOs: '', remarks: '' }],
      finalGlass: {
        distance: { od: { sph: '-1.50', cyl: '-0.75', axis: '90', prism: '', va: '6/6' }, os: { sph: '-2.00', cyl: '', axis: '', prism: '', va: '6/9' } },
        add: { od: '+2.00', os: '+2.00' },
      },
    },
  },
  previousWorkup: null,
  exam: null,
  advice: [],
}

vi.mock('@/auth/useCan', () => ({ useCan: () => true }))
vi.mock('./queries', () => ({
  useEyeVisit: () => ({ data: visit, isLoading: false }),
  useSaveExam: () => ({ mutate: saveExam, isPending: false }),
  useCancelAdvice: () => ({ mutate: vi.fn(), isPending: false }),
  useAddAdvice: () => ({ mutate: vi.fn(), isPending: false }),
  useSurgeryPackages: () => ({ data: [] }),
}))

describe('Eye (20-Dec)', () => {
  it('doctor sees the optometrist findings, loads normal findings and takes the final glass as the Rx', async () => {
    renderWithProviders(
      <MemoryRouter>
        <EyeExamPanel visitId="v1" />
      </MemoryRouter>,
    )
    expect(screen.getByText(/6\/18 \/ 6\/60/)).toBeInTheDocument()
    expect(screen.getByText(/18 \/ 24 \(NCT 10:30\)/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Load normal findings' }))
    expect(screen.getByRole('textbox', { name: 'Lens OD' })).toHaveValue('Clear')
    fireEvent.change(screen.getByRole('textbox', { name: 'Lens OS' }), { target: { value: 'Nuclear sclerosis 2' } })

    await userEvent.click(screen.getByRole('checkbox', { name: /Spectacle prescription/ }))
    expect(screen.getByRole('textbox', { name: 'Spectacle Rx distance Distance OD Sph' })).toHaveValue('-1.50')
    expect(screen.getByRole('textbox', { name: 'Spectacle Rx add Add OS' })).toHaveValue('+2.00')

    await userEvent.click(screen.getByRole('button', { name: 'Save eye exam' }))
    const body = saveExam.mock.calls[0]![0].body
    expect(body.findings.lens).toEqual({ od: 'Clear', os: 'Nuclear sclerosis 2' })
    expect(body.glassRx.distance.od.axis).toBe('90')
  })

  it('Save and print Rx saves the consult too, and opens the Rx in the app when the new tab is blocked (25-Dec)', async () => {
    saveExam.mockReset()
    saveExam.mockImplementation((_vars, opts) => opts.onSuccess({ updatedAt: '2026-12-25T11:00:00Z' }))
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const saveConsult = vi.fn()
    renderWithProviders(
      <MemoryRouter initialEntries={['/opd/workbench/v1']}>
        <Routes>
          <Route path="/opd/workbench/v1" element={<EyeExamPanel visitId="v1" onSaveConsult={saveConsult} />} />
          <Route path="/print/glass-rx/:visitId" element={<p>Rx print page</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('checkbox', { name: /Spectacle prescription/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save and print Rx' }))
    expect(saveConsult).toHaveBeenCalledTimes(1)
    expect(saveExam).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Rx print page')).toBeInTheDocument()
    open.mockRestore()
  })

  it('Rx helpers', () => {
    expect(rxIsEmpty(null)).toBe(true)
    expect(rxIsEmpty({ add: { od: '+1.00', os: '' } })).toBe(false)
    expect(rxSummary(visit.workup!.data.finalGlass)).toBe('OD -1.50/-0.75×90 · OS -2.00 · Add +2.00')
    expect(fullRx(undefined).near.os.nv).toBe('')
  })
})

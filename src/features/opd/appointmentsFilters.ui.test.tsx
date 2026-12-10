import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { addDays, todayIST } from '@/lib/dates'
import { loginAs, renderRoute } from '@/test/utils'

/** Client change request (28-Nov): department filter and slot status on the Appointments screen. */
describe('Appointments: department and slot-status filters', () => {
  it('lists only the picked department’s doctors (casualty never)', async () => {
    await loginAs('frontOffice')
    renderRoute(`/opd/appointments?date=${addDays(todayIST(), 7)}`)
    const dept = (await screen.findAllByLabelText('Department'))[0]!
    await userEvent.click(dept)
    expect(screen.queryByRole('option', { name: 'Casualty' })).toBeNull()
    await userEvent.click(await screen.findByRole('option', { name: 'Paediatrics' }))
    await userEvent.click(screen.getAllByLabelText('Doctor')[0]!)
    const names = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(names).toEqual(['Dr. Meera Iyer', 'Dr. Kavya Reddy'])
  })

  it('shows Available / Booked / Expired counts and filters the slots', async () => {
    await loginAs('frontOffice')
    renderRoute(`/opd/appointments?doctor=doc-harish&date=${addDays(todayIST(), -1)}`)
    const control = await screen.findByRole('radiogroup', { name: 'Slot status' })
    expect(within(control).getByText('Available (0)')).toBeInTheDocument()
    expect(within(control).getByText('Expired (14)')).toBeInTheDocument()
    await userEvent.click(within(control).getByText('Available (0)'))
    expect(await screen.findByText('No available slots in this session.')).toBeInTheDocument()
    // Only the legend still names Expired: no expired slot is listed.
    expect(document.querySelectorAll('[data-status="expired"]').length).toBe(0)
  })

  it('future day: every slot is available and marked so', async () => {
    await loginAs('frontOffice')
    renderRoute(`/opd/appointments?doctor=doc-harish&date=${addDays(todayIST(), 7)}`)
    const control = await screen.findByRole('radiogroup', { name: 'Slot status' })
    expect(within(control).getByText('Available (14)')).toBeInTheDocument()
    expect(within(control).getByText('Booked (0)')).toBeInTheDocument()
    // 14 slots plus the colour legend entry.
    expect(screen.getAllByText('Available').length).toBe(15)
  })
})

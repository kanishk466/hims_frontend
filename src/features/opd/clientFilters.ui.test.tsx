import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { loginAs, renderRoute } from '@/test/utils'

/** Client change request (28-Nov): Vitals filters + triage, workbench "Find patients", Patient History popup. */
describe('Vitals screen filters', () => {
  const STATUS = 'Vitals status'
  it('defaults to today’s pending patients and filters by patient name and status', async () => {
    await loginAs('nurse')
    renderRoute('/opd/vitals')
    expect(await screen.findByRole('radiogroup', { name: 'Vitals status' })).toBeInTheDocument()
    // Billed, not yet measured: on the pending worklist.
    expect(await screen.findByText('Swati Kadam')).toBeInTheDocument()
    // Vitals already done: not pending.
    expect(screen.queryByText('Mahesh Pawar')).toBeNull()
    await userEvent.click(within(screen.getByRole('radiogroup', { name: STATUS })).getByText('Completed'))
    expect(await screen.findByText('Mahesh Pawar')).toBeInTheDocument()
    expect(screen.queryByText('Swati Kadam')).toBeNull()
    await userEvent.click(within(screen.getByRole('radiogroup', { name: STATUS })).getByText('All'))
    await userEvent.type(screen.getByLabelText('Patient name'), 'swati')
    await waitFor(() => expect(screen.queryByText('Mahesh Pawar')).toBeNull())
    expect(screen.getByText('Swati Kadam')).toBeInTheDocument()
  })

  it('records a triage code; the triage filter finds the patient', async () => {
    await loginAs('nurse')
    renderRoute('/opd/vitals')
    await userEvent.click(await screen.findByText('Swati Kadam', undefined, { timeout: 5000 }))
    await userEvent.type(await screen.findByLabelText('Pulse'), '88')
    const triage = screen.getByRole('radiogroup', { name: 'Triage code' })
    await userEvent.click(within(triage).getByText('Yellow: priority'))
    await userEvent.click(screen.getByRole('button', { name: 'Save vitals' }))
    expect(await screen.findByText(/Vitals saved for token/)).toBeInTheDocument()
    await userEvent.click(within(await screen.findByRole('radiogroup', { name: STATUS })).getByText('All'))
    const filter = screen.getAllByLabelText('Triage code').find((el) => el.tagName === 'INPUT')!
    await userEvent.click(filter)
    await userEvent.click(await screen.findByRole('option', { name: 'Yellow: priority' }))
    // Wait for the filtered result itself (the list keeps the previous rows while it loads).
    await waitFor(() => {
      expect(screen.queryByText('Mahesh Pawar')).toBeNull()
      expect(screen.getByText('Swati Kadam')).toBeInTheDocument()
    })
  })
})

describe('Doctor workbench: Find patients', () => {
  const STATUS = 'Consultation status'
  it('lists today’s visits and filters by consultation status', async () => {
    await loginAs('admin')
    renderRoute('/opd/workbench')
    expect(await screen.findByText('Find patients')).toBeInTheDocument()
    expect(await screen.findByRole('row', { name: /Open Rohit Bhosale/ })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('radiogroup', { name: STATUS })).getByText('Pending'))
    await waitFor(() => expect(screen.queryByRole('row', { name: /Open Rohit Bhosale/ })).toBeNull())
    expect(screen.getByRole('row', { name: /Open Swati Kadam/ })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('radiogroup', { name: STATUS })).getByText('Completed'))
    expect(await screen.findByRole('row', { name: /Open Rohit Bhosale/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /Open Swati Kadam/ })).toBeNull()
  })
})

describe('Patient History', () => {
  it('is the menu name, and a visit row opens that day’s consultation in a popup', async () => {
    await loginAs('doctor')
    const { router } = renderRoute('/opd/patients')
    expect(await screen.findByRole('heading', { name: 'Patient History' })).toBeInTheDocument()
    expect(screen.getAllByText('Patient History').length).toBeGreaterThan(1)
    const omkar = await screen.findByText('Omkar Thorat')
    await userEvent.click(omkar)
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/opd\/patients\/.+/))
    await userEvent.click((await screen.findAllByRole('row', { name: /View visit/ }))[0]!)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Doctor workbench ·/)).toBeInTheDocument()
    expect(await within(dialog).findByText(/Bitten or struck by dog/)).toBeInTheDocument()
    expect(within(dialog).getByText(/anti-rabies vaccine/)).toBeInTheDocument()
  })
})

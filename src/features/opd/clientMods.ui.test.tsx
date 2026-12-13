import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { addDays, todayIST } from '@/lib/dates'
import { loginAs, renderRoute } from '@/test/utils'

/** Client change request "Application Modifications" (09-Dec). */
describe('Patient History and Patient Registration', () => {
  it('Patient History only searches: no Emergency / Register buttons and no key hints', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/patients')
    expect(await screen.findByRole('heading', { name: 'Patient History' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Emergency/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Register new patient/ })).toBeNull()
    expect(screen.queryByText(/to move/)).toBeNull()
  })

  it('Patient Registration is its own menu item and opens the full form', async () => {
    await loginAs('frontOffice')
    const { router } = renderRoute('/opd/patients')
    const nav = await screen.findByRole('navigation', { name: 'Main menu' })
    await userEvent.click(within(nav).getByText('Patient Registration'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/opd/registration'))
    expect(await screen.findByRole('heading', { name: 'Register new patient' })).toBeInTheDocument()
    expect(screen.getAllByLabelText(/Mobile/).length).toBeGreaterThan(0)
  })

  it('patient page: basic info in the top rows, no Check in / Book appointment, visits full width', async () => {
    await loginAs('frontOffice')
    const { router } = renderRoute('/opd/patients')
    await userEvent.click(await screen.findByText('Omkar Thorat'))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/opd\/patients\/.+/))
    const info = await screen.findByTestId('patient-basic-info')
    expect(within(info).getByText('Mobile')).toBeInTheDocument()
    expect(within(info).getByText('Date of birth')).toBeInTheDocument()
    expect(within(info).getByText('Registered')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Check in/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /Book appointment/ })).toBeNull()
  })

  it('the visit popup lists investigations, procedures and medications', async () => {
    await loginAs('doctor')
    const { router } = renderRoute('/opd/patients')
    await userEvent.click(await screen.findByText('Omkar Thorat'))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/opd\/patients\/.+/))
    await userEvent.click((await screen.findAllByRole('row', { name: /View visit/ }))[0]!)
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Investigations')).toBeInTheDocument()
    expect(within(dialog).getByText('Procedures')).toBeInTheDocument()
    expect(within(dialog).getByText('Medications')).toBeInTheDocument()
  })
})

describe('Advance deposit and refund menus', () => {
  it('search the patient, then receive the advance against their UHID', async () => {
    await loginAs('cashier')
    renderRoute('/opd/advance/deposit')
    expect(await screen.findByRole('heading', { name: 'Advance deposit' })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Search patients'), 'Swati')
    await userEvent.click(await screen.findByRole('option', { name: /Swati Kadam/ }))
    expect(await screen.findByText(/Advance balance/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Receive advance' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Deposit advance · Swati Kadam/)).toBeInTheDocument()
  })

  it('refund is refused politely when there is no advance', async () => {
    await loginAs('cashier')
    renderRoute('/opd/advance/refund')
    await userEvent.type(await screen.findByLabelText('Search patients'), 'Swati')
    await userEvent.click(await screen.findByRole('option', { name: /Swati Kadam/ }))
    expect(await screen.findByText('This patient has no advance to refund.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refund advance' })).toBeDisabled()
  })
})

describe('Appointments & Check-in', () => {
  it('is one menu item with two tabs; old /opd/checkin links open the Check-in tab', async () => {
    await loginAs('frontOffice')
    const { router } = renderRoute('/opd/checkin')
    await waitFor(() => expect(router.state.location.search).toContain('tab=checkin'))
    expect(await screen.findByRole('tab', { name: /Check-in/, selected: true })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main menu' })
    expect(within(nav).getByText('Appointments & Check-in')).toBeInTheDocument()
    expect(within(nav).queryByText(/^Check-in$/)).toBeNull()
  })

  it('books someone not registered with basic details, lists the booking, and Confirm opens registration with those details', async () => {
    await loginAs('frontOffice')
    const date = addDays(todayIST(), 7)
    const { router } = renderRoute(`/opd/appointments?doctor=doc-harish&date=${date}`)
    expect(await screen.findByLabelText('Slot colours')).toBeInTheDocument()
    const slot = (await screen.findAllByRole('button', { name: /^Book / }))[0]!
    expect(slot).toHaveAttribute('data-status', 'available')
    await userEvent.click(slot)
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Book appointment' }))
    expect(await within(dialog).findByText('Enter the name')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Ritu Guest')
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Mobile/ }), '9822001122')
    await userEvent.click(within(dialog).getByText('Female'))
    await userEvent.type(within(dialog).getByLabelText('Age (years)'), '34')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Book appointment' }))
    const list = await screen.findByRole('table', { name: 'Bookings' })
    const row = await within(list).findByRole('row', { name: /Ritu Guest/ })
    expect(within(row).getByText('Not registered')).toBeInTheDocument()
    expect(within(row).getByText('9822001122')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Confirm' }))
    const reg = await screen.findByRole('dialog', { name: /Register Ritu Guest/ })
    expect(within(reg).getByDisplayValue('Ritu Guest')).toBeInTheDocument()
    expect(within(reg).getByDisplayValue('9822001122')).toBeInTheDocument()
    // Title and guardian / next of kin are mandatory (App modifications, 13-Dec).
    await userEvent.click(within(reg).getByRole('combobox', { name: 'Title' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Mrs' }))
    await userEvent.type(within(reg).getByLabelText(/^Guardian \/ next of kin/), 'Raj Guest')
    await userEvent.click(within(reg).getByRole('button', { name: 'Register' }))
    await waitFor(() => expect(router.state.location.search).toMatch(/tab=checkin.*appointment=|appointment=.*tab=checkin/))
    expect(await screen.findByText('Ritu Guest')).toBeInTheDocument()
  })
})

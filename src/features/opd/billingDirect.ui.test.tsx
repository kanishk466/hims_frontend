import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { loginAs, renderRoute } from '@/test/utils'

/** Client change "Application Modifications" (09-Dec): the Billing screen. */
describe('Billing: bill any registered patient directly', () => {
  it('Old patients: only the search (no list of everyone); the picked one goes on top, with the billing details fields', async () => {
    await loginAs('cashier')
    const { router } = renderRoute('/opd/billing')
    expect(await screen.findByText('Old patients')).toBeInTheDocument()
    expect(screen.queryByText('Bill a patient')).toBeNull()
    const list = screen.getByRole('listbox', { name: 'Registered patients' })
    expect(within(list).queryAllByRole('option')).toHaveLength(0)
    await userEvent.type(screen.getByLabelText('Search registered patients'), 'Swati')
    await userEvent.click(await within(list).findByRole('option', { name: /Swati Kadam/ }))
    await waitFor(() => expect(router.state.location.search).toMatch(/patient=/))

    const top = await screen.findByTestId('billing-patient')
    expect(within(top).getByText(/Swati Kadam/)).toBeInTheDocument()
    expect(screen.queryByRole('listbox', { name: 'Registered patients' })).toBeNull()
    for (const label of ['Panel group', 'Panel', 'Referral type', 'Clinic/Dept.', 'Doctor', 'Service type', 'Type', 'Category', 'Depart/Subcat.', 'Dispatch mode', 'Disc. reason']) {
      expect(await screen.findByRole('combobox', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByRole('textbox', { name: 'Refer doc/hosp.' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Mobile/Remarks' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Doctor' })).toHaveValue('SELF (no doctor)')
    expect(screen.getByRole('combobox', { name: 'Referral type' })).toHaveValue('Walk-In')
    expect(screen.getByRole('combobox', { name: 'Dispatch mode' })).toHaveValue('Hand-Over')
    expect(screen.queryByRole('button', { name: /CPOE/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /ZHSF/ })).toBeNull()
    expect(screen.getByLabelText('Count')).toHaveTextContent('Count : 0')
  })

  it('bills a service with no check-in, then takes the payment', async () => {
    await loginAs('cashier')
    const { router } = renderRoute('/opd/billing')
    await userEvent.type(await screen.findByLabelText('Search registered patients'), 'Swati')
    await userEvent.click(await screen.findByRole('option', { name: /Swati Kadam/ }))

    await userEvent.click(await screen.findByRole('combobox', { name: 'Service type' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Urgent' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Mobile/Remarks' }), 'Fasting sample')
    await userEvent.click(screen.getByRole('combobox', { name: 'Add a service' }))
    await userEvent.type(screen.getByRole('combobox', { name: 'Add a service' }), 'Complete blood')
    await userEvent.click(await screen.findByRole('option', { name: /Complete blood count/ }))
    expect(screen.getByLabelText('Count')).toHaveTextContent('Count : 1')
    await waitFor(() => expect(screen.getByLabelText('Gross amount')).toHaveTextContent('350'))
    expect(screen.getByLabelText('Patient payable')).toHaveTextContent('350')
    expect(screen.getByLabelText('Balance amount')).toHaveTextContent('350')

    await userEvent.click(screen.getByRole('button', { name: 'Save bill' }))
    const pay = await screen.findByRole('dialog', { name: /Take payment/ })
    expect(router.state.location.search).toMatch(/visit=.*pay=/)
    await userEvent.click(within(pay).getByRole('button', { name: /received/ }))
    expect(await screen.findByRole('dialog', { name: 'Payment received' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByLabelText(/Billing details of /)).toHaveTextContent('Doctor: SELF · Dept.: ')
    expect(screen.getByLabelText(/Billing details of /)).toHaveTextContent('Walk-In · Service type: Urgent · Dispatch: Hand-Over · Remarks: Fasting sample')
  })

  it('a referral needs the doctor or hospital; a panel needs the panel; return amount from cash given', async () => {
    await loginAs('cashier')
    renderRoute('/opd/billing')
    await userEvent.type(await screen.findByLabelText('Search registered patients'), 'Swati')
    await userEvent.click(await screen.findByRole('option', { name: /Swati Kadam/ }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Add a service' }))
    await userEvent.type(screen.getByRole('combobox', { name: 'Add a service' }), 'Complete blood')
    await userEvent.click(await screen.findByRole('option', { name: /Complete blood count/ }))
    await waitFor(() => expect(screen.getByLabelText('Balance amount')).toHaveTextContent('350'))

    await userEvent.type(screen.getByLabelText('Cash given'), '500')
    await waitFor(() => expect(screen.getByLabelText('Return amt')).toHaveTextContent('150'))

    await userEvent.click(screen.getByRole('combobox', { name: 'Referral type' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Referred by hospital' }))
    expect(screen.getByRole('button', { name: 'Save bill' })).toBeDisabled()
    await userEvent.type(screen.getByRole('textbox', { name: 'Refer doc/hosp.' }), 'City Hospital')
    expect(screen.getByRole('button', { name: 'Save bill' })).toBeEnabled()

    await userEvent.click(screen.getByRole('combobox', { name: 'Panel group' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Corporate' }))
    expect(screen.getByRole('button', { name: 'Save bill' })).toBeDisabled()
    await userEvent.click(screen.getByRole('combobox', { name: 'Panel' }))
    await userEvent.click(await screen.findByRole('option', { name: /Tata Motors/ }))
    await waitFor(() => expect(screen.getByLabelText('Co-pay percent')).toHaveTextContent('10.00 %'))
    await waitFor(() => expect(Number(screen.getByLabelText('Panel payable').textContent!.replace(/[^\d.]/g, ''))).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: 'Save bill' })).toBeEnabled()
  })
})

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { pharmacyMock, resetPharmacyMock } from '@/test/msw/handlers/pharmacy'
import { loginAs, renderRoute } from '@/test/utils'

/** Pharmacy (10-Dec): the counter, stock, requisitions, reports and the item master. */
describe('Pharmacy screens', () => {
  beforeEach(() => resetPharmacyMock())

  it('shows the Pharmacy menu group to an admin', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/stock')
    for (const label of [
      'Patient issue',
      'View sales',
      'Returns',
      'Stock entry',
      'Stock & tools',
      'Requisitions',
      'Issue to role',
      'Consume items',
      'Pharmacy reports',
      'Suppliers',
      'Generics',
    ]) {
      expect(await screen.findByRole('link', { name: new RegExp(label) })).toBeInTheDocument()
    }
  })

  it('sells to a walk-in customer: search, quantity, total, then the payment opens', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/issue')
    await userEvent.click(await screen.findByRole('radio', { name: 'Walk-in' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Customer name' }), 'Ramesh Kale')
    await userEvent.type(screen.getByRole('combobox', { name: 'Search item to sell' }), 'croc')
    await userEvent.click(await screen.findByRole('option', { name: /Crocin 500 mg · 460 Tablet/ }))
    // Out-of-stock items are offered but cannot be picked.
    const qty = await screen.findByRole('textbox', { name: 'Quantity of Crocin 500 mg' })
    await userEvent.clear(qty)
    await userEvent.type(qty, '10')
    await waitFor(() => expect(screen.getByLabelText('Bill total')).toHaveTextContent('20.00'))
    await userEvent.click(screen.getByRole('button', { name: /Save bill/ }))
    expect(await screen.findByRole('dialog', { name: /Take payment · PHB/ })).toBeInTheDocument()
    expect(pharmacyMock.sales).toEqual([expect.objectContaining({ walkIn: expect.objectContaining({ name: 'Ramesh Kale' }), payerId: 'cash', lines: [{ itemId: 'item-para', qty: 10 }] })])
  })

  it('shows a stock problem from the server before saving', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/issue')
    await userEvent.click(await screen.findByRole('radio', { name: 'Walk-in' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Customer name' }), 'Asha')
    await userEvent.type(screen.getByRole('combobox', { name: 'Search item to sell' }), 'croc')
    await userEvent.click(await screen.findByRole('option', { name: /Crocin 500 mg/ }))
    const qty = await screen.findByRole('textbox', { name: 'Quantity of Crocin 500 mg' })
    await userEvent.clear(qty)
    await userEvent.type(qty, '999')
    expect(await screen.findByText(/Only 460 Tablet of Crocin 500 mg in stock/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save bill/ })).toBeDisabled()
  })

  it('lists stock with its status and opens an item’s batches', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/stock')
    expect(await screen.findByText('Pan 40 mg')).toBeInTheDocument()
    expect(screen.getByText('Low')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Crocin 500 mg'))
    expect(await screen.findByText('CR2312')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change expiry of CR2312' })).toBeInTheDocument()
  })

  it('lets the department head approve a requisition with a cut quantity', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/requisitions')
    await userEvent.click(await screen.findByRole('button', { name: 'Approve / reject' }))
    const dialog = await screen.findByRole('dialog')
    const qty = within(dialog).getByRole('textbox', { name: 'Approved quantity of Crocin 500 mg' })
    await userEvent.clear(qty)
    await userEvent.type(qty, '30')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(pharmacyMock.decisions).toEqual([{ id: 'req-1', body: { approve: true, lines: [{ itemId: 'item-para', approvedQty: 30 }] } }]))
  })

  it('runs a pharmacy report from the list', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/reports')
    await userEvent.click(await screen.findByText('Current stock'))
    expect(await screen.findByText('Items in stock')).toBeInTheDocument()
    expect(screen.getByText('Pan 40 mg')).toBeInTheDocument()
  })

  it('adds a consumable to the item master without a generic, strength or form', async () => {
    await loginAs('admin')
    renderRoute('/masters/drugs')
    await userEvent.click(await screen.findByRole('button', { name: 'Add item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add item' })
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Consumable' }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Item name' }), 'Cotton roll')
    await userEvent.clear(within(dialog).getByRole('textbox', { name: 'Strength' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add item' })).toBeNull())
    await userEvent.click(screen.getByRole('radio', { name: 'Consumable' }))
    expect(await screen.findByText('Cotton roll')).toBeInTheDocument()
  })
})

/** Role-wise stores (12-Dec). */
describe('role-wise pharmacy stores', () => {
  beforeEach(() => {
    resetPharmacyMock()
    localStorage.clear()
  })

  it('raises a requisition as one of your own roles, not a department', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/requisitions')
    await userEvent.click(await screen.findByRole('tab', { name: 'New requisition' }))
    const role = await screen.findByRole('combobox', { name: 'Requesting role' })
    // A user with one role gets it filled in.
    await waitFor(() => expect(role).toHaveValue('Clinic Admin'))
    expect(screen.queryByText('Requesting department')).toBeNull()
  })

  it('lets the Clinic Admin move a department’s old stock to a role', async () => {
    await loginAs('admin')
    renderRoute('/pharmacy/stock')
    expect(await screen.findByText('Move old department stock to roles')).toBeInTheDocument()
    expect(screen.getByText('35 in 2 batches')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('combobox', { name: 'Role for Old Ward' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Ward Nurse' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(screen.queryByText('Move old department stock to roles')).toBeNull())
  })
})

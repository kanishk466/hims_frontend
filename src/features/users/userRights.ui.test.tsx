import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { db } from '@/mock/db'
import { loginAs, renderRoute } from '@/test/utils'

/** User Registration and Right (13-Dec): details, roles and rights tabs; copy rights. */
describe('User Registration and Right (UI)', () => {
  it('adds a user over three tabs: details, roles, and rights on the role’s menus', async () => {
    await loginAs('admin')
    renderRoute('/admin/users/new')
    await screen.findByRole('tab', { name: /1\. Details/ })

    await userEvent.click(screen.getByRole('combobox', { name: 'Title' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Mrs' }))
    // Mrs fills the gender.
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Gender' })).toHaveValue('Female'))
    await userEvent.type(screen.getByRole('textbox', { name: /Full name/ }), 'Rekha Kulkarni')
    await userEvent.type(screen.getByRole('textbox', { name: /Job title/ }), 'Billing Executive')
    await userEvent.click(screen.getByRole('combobox', { name: /Department/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Accounts & billing' }))
    await userEvent.type(screen.getByRole('textbox', { name: /Mobile number/ }), '9812345670')
    await userEvent.type(screen.getByRole('textbox', { name: 'Full address' }), '14 FC Road')
    await userEvent.type(screen.getByRole('textbox', { name: 'City' }), 'Pune')
    await userEvent.type(screen.getByRole('textbox', { name: 'Pin code' }), '411004')

    await userEvent.click(screen.getByRole('tab', { name: /2\. Roles/ }))
    await userEvent.click(screen.getByRole('combobox', { name: /Roles/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Cashier' }))

    await userEvent.click(screen.getByRole('tab', { name: /3\. Rights/ }))
    const grid = await screen.findByRole('table', { name: 'User rights' })
    // View comes from the role; a new role starts with nothing else ticked.
    expect(within(grid).getByRole('checkbox', { name: 'OPD › Billing counter › View (from role)' })).toBeChecked()
    const create = within(grid).getByRole('checkbox', { name: 'OPD › Billing counter › Create (Cashier)' })
    expect(create).not.toBeChecked()
    await userEvent.click(create)
    await userEvent.clear(screen.getByRole('textbox', { name: /Discount limit/ }))
    await userEvent.type(screen.getByRole('textbox', { name: /Discount limit/ }), '5')

    await userEvent.click(screen.getByRole('button', { name: 'Save and send invite' }))
    expect(await screen.findByText('Invite created')).toBeInTheDocument()
    const saved = db().users.find((u) => u.name === 'Rekha Kulkarni')!
    expect(saved.permissions).toEqual(['opd.billing.create'])
    expect(saved.discountLimitPercent).toBe(5)
    expect(saved.details).toMatchObject({ title: 'MRS', gender: 'F', department: 'ACCOUNTS', address: '14 FC Road', city: 'Pune', pincode: '411004' })
  })

  it('a Clinic Admin needs no ticks', async () => {
    await loginAs('admin')
    renderRoute('/admin/users/user-admin/edit')
    await userEvent.click(await screen.findByRole('tab', { name: /3\. Rights/ }))
    expect(await screen.findByText(/Clinic Admin has every menu and every right/)).toBeInTheDocument()
  })

  it('copies one user’s rights to another', async () => {
    await loginAs('admin')
    renderRoute('/admin/users')
    expect(await screen.findByRole('heading', { name: 'User Registration and Right' })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Amit Joshi' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Copy rights to other users' }))
    const dialog = await screen.findByRole('dialog', { name: 'Copy rights of Amit Joshi' })
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Copy to' }))
    await userEvent.click(await screen.findByRole('option', { name: /Sneha Gaikwad/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Copy rights' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Copy rights of Amit Joshi' })).toBeNull())
    const d = db()
    const amit = d.users.find((u) => u.id === 'user-cashier')!
    const sneha = d.users.find((u) => u.id === 'user-nurse')!
    expect(sneha.roleIds).toEqual(amit.roleIds)
    expect(sneha.permissions).toEqual(amit.permissions)
  })
})

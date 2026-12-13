import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { loginAs, renderRoute } from '@/test/utils'

describe('roles page (UI)', () => {
  it('a role is a set of menus: View only, and saving clears the save bar (13-Dec)', async () => {
    await loginAs('admin')
    renderRoute('/admin/roles?role=role-sunrise-nurse')
    expect(await screen.findByRole('heading', { name: 'Role & Menu Configuration' })).toBeInTheDocument()
    const view = await screen.findByRole('checkbox', { name: 'OPD › Billing counter › View' })
    expect(screen.queryByRole('checkbox', { name: 'OPD › Billing counter › Cancel' })).toBeNull()
    expect(screen.queryByLabelText('Discount limit')).toBeNull()
    expect(view).not.toBeChecked()
    await userEvent.click(view)
    const bar = screen.getByRole('region', { name: 'Unsaved changes' })
    expect(bar).toHaveTextContent('1 menu change')
    await userEvent.click(within(bar).getByRole('button', { name: /Save changes/ }))
    expect(await screen.findByRole('checkbox', { name: 'OPD › Billing counter › View' })).toBeChecked()
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument()
  })

  it('locks the Clinic Admin grid', async () => {
    await loginAs('admin')
    renderRoute('/admin/roles?role=role-sunrise-admin')
    expect(await screen.findByRole('checkbox', { name: 'OPD › Billing counter › View' })).toBeDisabled()
    expect(screen.getByText(/always has every menu and every right/)).toBeInTheDocument()
  })
})

describe('See as this user (UI)', () => {
  it('shows the nurse’s menu under a banner, and goes back', async () => {
    await loginAs('admin')
    renderRoute('/admin/users')
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Sneha Gaikwad' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'See as this user' }))
    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent('You are seeing the app as Sneha Gaikwad')
    const nav = screen.getByRole('navigation', { name: 'Main menu' })
    expect(nav).toHaveTextContent('Vitals')
    expect(nav).not.toHaveTextContent('User Registration and Right')
    await userEvent.click(within(banner).getByRole('button', { name: 'Back to Sanjay Kulkarni' }))
    expect(await screen.findByRole('heading', { name: 'User Registration and Right' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('marks a role as running a pharmacy store (role-wise stores, 12-Dec)', async () => {
    await loginAs('admin')
    renderRoute('/admin/roles?role=role-sunrise-nurse')
    const store = await screen.findByRole('switch', { name: /Runs a pharmacy store/ })
    expect(store).not.toBeChecked()
    await userEvent.click(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(screen.getByRole('switch', { name: /Runs a pharmacy store/ })).toBeChecked())
  })
})

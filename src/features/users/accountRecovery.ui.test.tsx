import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { useSessionStore } from '@/auth/sessionStore'
import { db } from '@/mock/db'
import { SEED_IDS } from '@/mock/seed'
import { loginAs, renderRoute } from '@/test/utils'

/** Account recovery (10-Dec): admin resets, the reset-link page, and the platform side. */
describe('Account recovery', () => {
  const turnOnApp = (userId: string) => {
    db().credentials.find((c) => c.userId === userId)!.totpEnabled = true
  }

  it('an admin resets a doctor’s two-step login; never their own; no button for someone without the app', async () => {
    await loginAs('admin')
    turnOnApp(SEED_IDS.users.doctor)
    renderRoute('/admin/users')

    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Priya Patil' }))
    expect(await screen.findByRole('menuitem', { name: 'Reset password' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Reset two-step login' })).toBeNull()
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Sanjay Kulkarni' }))
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Reset password' })).toBeNull())
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Dr. Vikram Rao' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reset two-step login' }))
    const dialog = await screen.findByRole('dialog', { name: /Reset two-step login · Dr. Vikram Rao/ })
    expect(within(dialog).getByText(/Check that you are really talking to this person/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset two-step login' }))
    expect(await screen.findByText(/Two-step login reset for Dr. Vikram Rao/)).toBeInTheDocument()
    expect(db().credentials.find((c) => c.userId === SEED_IDS.users.doctor)!.totpEnabled).toBe(false)
  })

  it('an admin makes a reset link; the user opens it, chooses a password and is signed in', async () => {
    await loginAs('admin')
    renderRoute('/admin/users')
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Priya Patil' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reset password' }))
    const dialog = await screen.findByRole('dialog', { name: /Reset password · Priya Patil/ })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Make reset link' }))
    const link = (await within(dialog).findByRole('textbox', { name: 'Reset link' })) as HTMLInputElement
    expect(link.value).toMatch(/\/reset\/rst_/)
    expect(within(dialog).getByRole('button', { name: /Copy/ })).toBeInTheDocument()
    expect(within(dialog).getByText('WhatsApp')).toBeInTheDocument()
    const token = link.value.split('/reset/')[1]!

    useSessionStore.getState().clear()
    const { router } = renderRoute(`/reset/${token}`)
    expect(await screen.findByText('For Priya Patil (priya.patil)')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/New password/), 'brandnew1')
    await userEvent.type(screen.getByLabelText(/Type it again/), 'brandnew1')
    await userEvent.click(screen.getByRole('button', { name: 'Save password and sign in' }))
    await waitFor(() => expect(router.state.location.pathname).not.toMatch(/^\/reset/))
    expect(useSessionStore.getState().token).toBeTruthy()
  })

  it('a used or unknown reset link says so', async () => {
    useSessionStore.getState().clear()
    renderRoute('/reset/rst_nope')
    expect(await screen.findByText(/not valid or has already been used/)).toBeInTheDocument()
  })

  it('“Forgot password?” sends the user to their admin', async () => {
    useSessionStore.getState().clear()
    renderRoute('/login')
    await userEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }))
    expect(await screen.findByText(/Ask your hospital admin to reset your password/)).toBeInTheDocument()
  })

  it('the super admin resets a clinic admin, and sees the super admins (not themselves)', async () => {
    await loginAs('superAdmin')
    turnOnApp(SEED_IDS.users.admin)
    renderRoute('/platform/clinics')
    const supers = await screen.findByRole('table', { name: 'Super admins' })
    expect(within(supers).getByText('Ask another super admin')).toBeInTheDocument()
    expect(screen.getByText(/You are the only super admin/)).toBeInTheDocument()

    await userEvent.click(screen.getAllByRole('button', { name: /Actions for Sunrise/ })[0]!)
    await userEvent.click(await screen.findByRole('menuitem', { name: /Logins: reset password or two-step login/ }))
    const logins = await screen.findByRole('table', { name: 'Clinic logins' })
    const first = within(logins).getAllByRole('row')[0]!
    expect(first).toHaveTextContent('Sanjay Kulkarni')
    expect(first).toHaveTextContent('Admin')
    await userEvent.click(within(first).getByRole('button', { name: 'Reset two-step login for Sanjay Kulkarni' }))
    const confirm = await screen.findByRole('dialog', { name: /Reset two-step login · Sanjay Kulkarni/ })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Reset two-step login' }))
    await waitFor(() => expect(db().credentials.find((c) => c.userId === SEED_IDS.users.admin)!.totpEnabled).toBe(false))
  })
})

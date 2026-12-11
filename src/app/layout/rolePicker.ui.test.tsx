import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { commit, db } from '@/mock/db'
import { loginAs, renderRoute } from '@/test/utils'

/** Role picker (12-Dec): one role's modules at a time; display only. */
describe('role picker', () => {
  beforeEach(() => localStorage.clear())

  const giveSecondRole = () => {
    const d = db()
    const user = d.users.find((u) => u.id === 'user-frontoffice')!
    const nurse = d.roles.find((r) => r.clinicId === user.clinicId && r.templateKey === 'nurse')!
    user.roleIds = [...user.roleIds, nurse.id]
    commit()
    return nurse
  }
  const menuLinks = () =>
    within(screen.getByRole('navigation', { name: 'Main menu' }))
      .getAllByRole('link')
      .map((a) => a.textContent)

  it('is hidden for a user with one role', async () => {
    await loginAs('frontOffice')
    renderRoute('/')
    await screen.findByRole('navigation', { name: 'Main menu' })
    expect(screen.queryByRole('combobox', { name: 'Working as' })).toBeNull()
  })

  it('shows only the chosen role’s modules, and All roles brings everything back', async () => {
    await loginAs('frontOffice')
    const nurse = giveSecondRole()
    renderRoute('/')
    const picker = await screen.findByRole('combobox', { name: 'Working as' })
    await waitFor(() => expect(menuLinks()).toContain('Patient Registration'))
    const all = menuLinks()

    await userEvent.click(picker)
    await userEvent.click(await screen.findByRole('option', { name: nurse.name }))
    await waitFor(() => expect(menuLinks()).not.toContain('Patient Registration'))
    const nurseOnly = menuLinks()
    expect(nurseOnly.length).toBeLessThan(all.length)
    expect(nurseOnly.length).toBeGreaterThan(1)

    await userEvent.click(picker)
    await userEvent.click(await screen.findByRole('option', { name: 'All roles' }))
    await waitFor(() => expect(menuLinks()).toEqual(all))
  })
})

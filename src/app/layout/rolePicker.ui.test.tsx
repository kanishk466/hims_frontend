import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { commit, db } from '@/mock/db'
import { loginAs, renderRoute } from '@/test/utils'

/** Role picker (12-Dec; popup with search 13-Dec): one role's modules at a time; display only. */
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
    expect(screen.queryByRole('button', { name: 'Working as' })).toBeNull()
  })

  it('shows only the chosen role’s modules, and All roles brings everything back', async () => {
    await loginAs('frontOffice')
    const nurse = giveSecondRole()
    renderRoute('/')
    const picker = await screen.findByRole('button', { name: 'Working as' })
    await waitFor(() => expect(menuLinks()).toContain('Patient Registration'))
    const all = menuLinks()

    await userEvent.click(picker)
    const dialog = await screen.findByRole('dialog', { name: 'Choose the role you are working as' })
    // Search narrows the cards.
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Search roles' }), nurse.name.slice(0, 4))
    expect(within(dialog).queryByRole('button', { name: 'All roles' })).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: nurse.name }))
    await waitFor(() => expect(menuLinks().length).toBeLessThan(all.length))
    const nurseOnly = menuLinks()
    expect(nurseOnly).toContain('Vitals')
    expect(nurseOnly.length).toBeLessThan(all.length)
    expect(nurseOnly.length).toBeGreaterThan(1)
    // The chosen role is shown in the header.
    expect(screen.getByRole('button', { name: 'Working as' })).toHaveTextContent(nurse.name)

    await userEvent.click(screen.getByRole('button', { name: 'Working as' }))
    await userEvent.click(await screen.findByRole('button', { name: 'All roles' }))
    await waitFor(() => expect(menuLinks()).toEqual(all))
  })
})

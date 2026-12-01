import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DEMO_PASSWORD } from '@/mock/password'
import { loginAs, renderRoute } from '@/test/utils'

describe('change password (UI)', () => {
  it('shows a field error for the wrong current password', async () => {
    await loginAs('nurse')
    renderRoute('/account/change-password')

    await userEvent.type(await screen.findByLabelText(/Current password/), 'wrong-password')
    await userEvent.type(screen.getByLabelText(/^New password/), 'brandnewpass1')
    await userEvent.type(screen.getByLabelText(/Confirm new password/), 'brandnewpass1')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('Your current password is incorrect.')).toBeInTheDocument()
  })

  it('catches a mismatched confirmation before it ever reaches the API', async () => {
    await loginAs('nurse')
    renderRoute('/account/change-password')

    await userEvent.type(await screen.findByLabelText(/Current password/), DEMO_PASSWORD)
    await userEvent.type(screen.getByLabelText(/^New password/), 'brandnewpass1')
    await userEvent.type(screen.getByLabelText(/Confirm new password/), 'somethingelse')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument()
  })

  it('changes the password and shows a success toast', async () => {
    await loginAs('nurse')
    renderRoute('/account/change-password')

    await userEvent.type(await screen.findByLabelText(/Current password/), DEMO_PASSWORD)
    await userEvent.type(screen.getByLabelText(/^New password/), 'brandnewpass1')
    await userEvent.type(screen.getByLabelText(/Confirm new password/), 'brandnewpass1')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText(/Password changed/)).toBeInTheDocument()
  })
})

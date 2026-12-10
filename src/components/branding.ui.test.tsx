import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSessionStore } from '@/auth/sessionStore'
import { loginAs, renderRoute } from '@/test/utils'

/** Company branding (10-Dec): Ojas1 Infotech logo and copyright on the login screens and in the app. */
describe('Ojas1 Infotech branding', () => {
  it('shows the logo, "Powered by" and the copyright on the login page', async () => {
    useSessionStore.getState().clear()
    renderRoute('/login')
    const footer = (await screen.findByTestId('auth-layout')).querySelector('footer')!
    expect(within(footer).getByRole('img', { name: 'Ojas1 Infotech logo' })).toBeInTheDocument()
    expect(footer).toHaveTextContent(/Powered by Ojas1\.com/)
    expect(footer).toHaveTextContent(new RegExp(`© ${new Date().getFullYear()} Ojas1 Infotech\\. All rights reserved\\.`))
    expect(footer).toHaveTextContent('Protected and copyrighted by Ojas1.')
  })

  it('shows the logo and copyright at the foot of the sidebar', async () => {
    await loginAs('admin')
    renderRoute('/')
    const brand = await screen.findByTestId('ojas1-brand')
    expect(within(brand).getByRole('img', { name: 'Ojas1 Infotech logo' })).toBeInTheDocument()
    expect(brand).toHaveTextContent('Protected and copyrighted by Ojas1.')
  })
})

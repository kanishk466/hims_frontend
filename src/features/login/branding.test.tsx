import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSessionStore } from '@/auth/sessionStore'
import { renderRoute } from '@/test/utils'

describe('login branding (client change request, 28-Nov)', () => {
  it('shows the Ojas1HIMS name, the hospital background and "Powered by Ojas1.com"', async () => {
    useSessionStore.getState().clear()
    renderRoute('/login')
    expect(await screen.findByRole('heading', { name: 'Ojas1HIMS' })).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Ojas1.com' })
    expect(link).toHaveAttribute('href', 'https://ojas1.com')
    expect(link.closest('footer')).toHaveTextContent('Powered by Ojas1.com')
    expect(screen.getByTestId('auth-layout').getAttribute('style')).toMatch(/background-image: url\(.+login-hospital/)
    expect(screen.getByLabelText('Username or mobile number')).toBeInTheDocument()
  })
})

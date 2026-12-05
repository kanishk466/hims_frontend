import { act, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { describe, expect, it } from 'vitest'
import { login } from '@/api/auth'
import { hasSessionToken } from '@/types/auth'
import { SEED_IDS } from '@/mock/seed'
import { loginAs, renderWithProviders } from '@/test/utils'
import { useSession } from './queries'
import { useSessionStore } from './sessionStore'

let mounts = 0
function Screen() {
  useEffect(() => {
    mounts++
  }, [])
  return <p>screen with an open drawer</p>
}
function Shell() {
  const { data, isPending } = useSession()
  if (isPending || !data) return <p>loading</p>
  return <Screen />
}

describe('BUG-076: a renewed token keeps the app mounted', () => {
  it('does not show the loader or remount screens when another tab renews the session', async () => {
    await loginAs('doctor')
    mounts = 0
    renderWithProviders(<Shell />)
    await screen.findByText('screen with an open drawer')
    const before = useSessionStore.getState().token
    // A second valid token for the same user, as a renewal would give.
    const renewed = await login(SEED_IDS.users.doctor)
    if (!hasSessionToken(renewed)) throw new Error('no token')
    const token = renewed.token
    expect(token).not.toBe(before)
    act(() => useSessionStore.setState({ token }))
    expect(screen.queryByText('loading')).toBeNull()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText('screen with an open drawer')).toBeInTheDocument()
    expect(mounts).toBe(1)
  })
})

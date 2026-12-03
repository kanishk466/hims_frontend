import { HttpResponse, http } from 'msw'
import { describe, expect, it, beforeEach } from 'vitest'
import { API_BASE_URL, request } from '@/api/client'
import { restoreSession, useSessionStore } from '@/auth/sessionStore'
import { mswServer } from '@/test/msw/server'

const ping = `${API_BASE_URL}/ping`
const refresh = `${API_BASE_URL}/auth/refresh`

describe('session renewal from the refresh cookie', () => {
  beforeEach(() => {
    useSessionStore.setState({ token: null, viewAsUserId: null })
  })

  it('renews an expired bearer token once and retries the request', async () => {
    useSessionStore.setState({ token: 'hims_stale' })
    let refreshCalls = 0
    mswServer.use(
      http.get(ping, ({ request }) => {
        if (request.headers.get('authorization') === 'Bearer hims_fresh') return HttpResponse.json({ ok: true })
        return HttpResponse.json({ code: 'unauthenticated', message: 'Your session has ended. Please log in again.' }, { status: 401 })
      }),
      http.post(refresh, () => {
        refreshCalls += 1
        return HttpResponse.json({ token: 'hims_fresh' })
      }),
    )

    await expect(request<{ ok: boolean }>('/ping')).resolves.toEqual({ ok: true })
    expect(refreshCalls).toBe(1)
    expect(useSessionStore.getState().token).toBe('hims_fresh')
  })

  it('does not renew for a 401 that is not about the session (a wrong PIN)', async () => {
    useSessionStore.setState({ token: 'hims_live' })
    let refreshCalls = 0
    mswServer.use(
      http.get(ping, () => HttpResponse.json({ code: 'invalid', message: 'Incorrect username or PIN.' }, { status: 401 })),
      http.post(refresh, () => {
        refreshCalls += 1
        return HttpResponse.json({ token: 'hims_fresh' })
      }),
    )

    await expect(request('/ping')).rejects.toMatchObject({ status: 401, code: 'invalid' })
    expect(refreshCalls).toBe(0)
    expect(useSessionStore.getState().token).toBe('hims_live')
  })

  it('signs out when the refresh cookie no longer holds a valid session', async () => {
    useSessionStore.setState({ token: 'hims_stale' })
    mswServer.use(
      http.get(ping, () => HttpResponse.json({ code: 'unauthenticated', message: 'Your session has ended.' }, { status: 401 })),
      http.post(refresh, () => HttpResponse.json({ code: 'unauthenticated', message: 'Your session has ended.' }, { status: 401 })),
    )

    await expect(request('/ping')).rejects.toMatchObject({ status: 401, code: 'unauthenticated' })
    expect(useSessionStore.getState().token).toBeNull()
  })

  it('restoreSession brings back the signed-in state on page load', async () => {
    mswServer.use(http.post(refresh, () => HttpResponse.json({ token: 'hims_restored' })))

    await restoreSession()
    expect(useSessionStore.getState().token).toBe('hims_restored')
  })

  it('restoreSession leaves the user signed out when there is no session, and never throws', async () => {
    mswServer.use(http.post(refresh, () => HttpResponse.json({ code: 'unauthenticated', message: 'Your session has ended.' }, { status: 401 })))

    await expect(restoreSession()).resolves.toBeUndefined()
    expect(useSessionStore.getState().token).toBeNull()
  })
})

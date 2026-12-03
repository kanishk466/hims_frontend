import { create } from 'zustand'
import { refreshSession } from '@/api/auth'
import { isApiError, setAuthToken, setSessionRefresher, setViewAs } from '@/api/client'

/**
 * Client-side session state. The bearer token is held in memory only: it is not written to
 * localStorage. A page reload restores it from the HttpOnly refresh cookie (restoreSession), and a
 * 401 renews it the same way (the refresher below). Who the user is and what they may do comes
 * from the API (useSession). "See as this user" is kept as the previewed user's id.
 */
interface SessionState {
  token: string | null
  viewAsUserId: string | null
  setToken: (token: string) => void
  setViewAsUser: (userId: string | null) => void
  clear: () => void
}

export const useSessionStore = create<SessionState>()((set) => ({
  token: null,
  viewAsUserId: null,
  setToken: (token) => set({ token, viewAsUserId: null }),
  setViewAsUser: (viewAsUserId) => set({ viewAsUserId }),
  clear: () => set({ token: null, viewAsUserId: null }),
}))

// Keep the API client's "headers" in sync with the store.
const sync = (s: Pick<SessionState, 'token' | 'viewAsUserId'>) => {
  setAuthToken(s.token)
  setViewAs(s.viewAsUserId)
}
sync(useSessionStore.getState())
useSessionStore.subscribe(sync)

/**
 * Asks the server for a new bearer token using the refresh cookie. Returns true when there is a
 * valid session. On "no valid session" it clears the in-memory token, so the app shows the login
 * page. Any other failure (network) keeps the current state.
 */
async function renew(): Promise<string | null> {
  try {
    const { token } = await refreshSession()
    useSessionStore.setState({ token })
    return token
  } catch (e) {
    if (isApiError(e) && e.status === 401) useSessionStore.getState().clear()
    return null
  }
}

setSessionRefresher(renew)

/** Called once before the app renders, so a reload lands on the same page signed in. */
export function restoreSession(): Promise<void> {
  return renew().then(() => undefined)
}

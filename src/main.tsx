import '@mantine/core/styles.css'
import '@mantine/dates/styles.css'
import '@mantine/notifications/styles.css'
import '@mantine/spotlight/styles.css'
import '@mantine/charts/styles.css'
import './styles.css'
import { restoreSession } from '@/auth/sessionStore'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { AppProviders } from '@/app/providers'
import { router } from '@/app/router'

// Restore the session from the refresh cookie before the first render, so a page reload stays
// signed in instead of flashing the login page. restoreSession never rejects: with no valid
// session it simply leaves the user signed out. The wait is capped, because a cold-starting
// backend can take a long time to answer; if it is slower, the app renders and the session is
// picked up as soon as the restore completes.
const RESTORE_WAIT_MS = 15_000
void Promise.race([restoreSession(), new Promise((resolve) => setTimeout(resolve, RESTORE_WAIT_MS))]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  )
})

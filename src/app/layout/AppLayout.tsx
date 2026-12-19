import { AppShell, Center, Loader } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSession } from '@/auth/queries'
import { Ojas1SidebarBrand } from '@/components/Ojas1Brand'
import { EmergencyHotkey } from '@/features/opd/EmergencyButton'
import { Tour } from '@/features/tour/Tour'
import { GlobalSearch } from './GlobalSearch'
import { PlanBanner } from './PlanBanner'
import { PreviewBanner } from './PreviewBanner'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/** Logged-in shell: top bar + permission-filtered sidebar. Redirects to /login without a session. */
export function AppLayout() {
  const { token, data, isPending, isError } = useSession()
  // Mobile drawer, and the desktop sidebar: ☰ shows/hides it; picking a menu hides it so the screen gets full width.
  const [opened, { toggle, close }] = useDisclosure()
  const [desktopOpened, { toggle: toggleDesktop, close: closeDesktop }] = useDisclosure(true)
  const location = useLocation()

  if (!token || isError) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (isPending || !data)
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    )

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 248, breakpoint: 'sm', collapsed: { mobile: !opened, desktop: !desktopOpened } }}
      padding="lg"
    >
      <AppShell.Header>
        <TopBar
          navOpened={opened}
          toggleNav={toggle}
          desktopNavOpened={desktopOpened}
          toggleDesktopNav={toggleDesktop}
        />
      </AppShell.Header>
      <AppShell.Navbar>
        <Sidebar
          onNavigate={() => {
            close()
            closeDesktop()
          }}
        />
        <Ojas1SidebarBrand />
      </AppShell.Navbar>
      <AppShell.Main bg="var(--app-page-bg)">
        <PreviewBanner />
        <PlanBanner />
        <Outlet />
      </AppShell.Main>
      <GlobalSearch />
      <Tour />
      <EmergencyHotkey />
    </AppShell>
  )
}

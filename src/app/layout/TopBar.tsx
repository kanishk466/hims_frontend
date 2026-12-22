import { Avatar, Burger, Group, Kbd, Menu, Text, UnstyledButton, useComputedColorScheme, useMantineTheme } from '@mantine/core'
import { spotlight } from '@mantine/spotlight'
import { IconChecklist, IconChevronDown, IconEyeOff, IconKey, IconLogout, IconMapRoute, IconPalette, IconSearch, IconShieldLock, IconSwitchHorizontal } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLogout, useSession, useStopPreview } from '@/auth/queries'
import { useActiveRole } from '@/auth/activeRole'
import { useCan } from '@/auth/useCan'
import { RolePicker } from './RolePicker'
import { CircularBell } from '@/features/ot/MessagingPages'
import { AppearanceModal } from '@/features/account/AppearanceModal'
import { MfaSettingsModal } from '@/features/account/MfaSettingsModal'
import { useShowGettingStarted } from '@/features/gettingStarted/queries'
import { useTourStore } from '@/features/tour/tourStore'
import { initials } from '@/lib/text'

interface TopBarProps {
  navOpened: boolean
  toggleNav: () => void
  desktopNavOpened: boolean
  toggleDesktopNav: () => void
}

export function TopBar({ navOpened, toggleNav, desktopNavOpened, toggleDesktopNav }: TopBarProps) {
  const { data: session } = useSession()
  const logout = useLogout()
  const stopPreview = useStopPreview()
  const navigate = useNavigate()
  const theme = useMantineTheme()
  const colorScheme = useComputedColorScheme('light')
  const startTour = useTourStore((s) => s.start)
  const canSetup = useCan('admin.setup.edit')
  const { active } = useActiveRole()
  const showGettingStarted = useShowGettingStarted()
  const [mfaOpen, setMfaOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  if (!session) return null

  // Explicit logout lands on the login page with no "return to" page, so the next user starts at their home.
  // The top bar unmounts as soon as the token is cleared, so await the promise rather than using
  // mutate callbacks. The login page then opens with no "return to" page and the next user starts at home.
  const leave = async (to: '/login' | '/login/demo') => {
    await logout.mutateAsync().catch(() => undefined)
    navigate(to, { replace: true, state: null })
  }

  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="sm" wrap="nowrap">
        <Burger opened={navOpened} onClick={toggleNav} hiddenFrom="sm" size="sm" aria-label="Toggle menu" />
        <Burger opened={desktopNavOpened} onClick={toggleDesktopNav} visibleFrom="sm" size="sm" aria-label={desktopNavOpened ? 'Hide menu' : 'Show menu'} aria-expanded={desktopNavOpened} />
        <Text fw={700} size="lg" c={`${theme.primaryColor}.${colorScheme === 'dark' ? 4 : 8}`}>
          {session.clinic?.name ?? 'HMS Platform'}
        </Text>
        {session.clinic && (
          <Text c="dimmed" size="sm" visibleFrom="md">
            {session.clinic.city}
          </Text>
        )}
      </Group>

      <UnstyledButton
        onClick={() => spotlight.open()}
        visibleFrom="sm"
        aria-label="Search (Ctrl+K)"
        data-tour="search"
        style={{
          border: '1px solid var(--mantine-color-default-border)',
          borderRadius: 'var(--mantine-radius-md)',
          padding: '6px 10px',
          minWidth: 280,
          background: 'var(--mantine-color-default-hover)',
        }}
      >
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Group gap={6} wrap="nowrap">
            <IconSearch size={16} color="var(--mantine-color-dimmed)" />
            <Text size="sm" c="dimmed">
              Search screens…
            </Text>
          </Group>
          <Group gap={2} wrap="nowrap">
            <Kbd size="xs">Ctrl</Kbd>
            <Kbd size="xs">K</Kbd>
          </Group>
        </Group>
      </UnstyledButton>

      <Group gap="md" wrap="nowrap">
        {session.clinic && <CircularBell />}
        <RolePicker />
        <Menu position="bottom-end" width={240} withinPortal>
          <Menu.Target>
            <UnstyledButton aria-label="User menu" data-tour="user-menu">
              <Group gap={8} wrap="nowrap">
                <Avatar color={theme.primaryColor} radius="xl" size={34}>
                  {initials(session.user.name)}
                </Avatar>
                <div style={{ lineHeight: 1.2 }}>
                  <Text size="sm" fw={600}>
                    {session.user.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {session.user.isSuperAdmin ? 'Super Admin' : session.roles.length === 1 ? session.roles[0]!.name : (active?.name ?? 'All roles')}
                  </Text>
                </div>
                <IconChevronDown size={14} />
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{session.user.designation}</Menu.Label>
            {session.preview && (
              <Menu.Item
                leftSection={<IconEyeOff size={16} />}
                color="orange"
                onClick={() => {
                  stopPreview()
                  navigate('/admin/users', { replace: true })
                }}
              >
                Back to {session.preview.realUser.name}
              </Menu.Item>
            )}
            <Menu.Item leftSection={<IconMapRoute size={16} />} onClick={startTour}>
              Show the tour
            </Menu.Item>
            {canSetup && !session.preview && (
              <Menu.Item
                leftSection={<IconChecklist size={16} />}
                onClick={async () => {
                  await showGettingStarted()
                  navigate('/dashboard')
                }}
              >
                Getting started
              </Menu.Item>
            )}
            <Menu.Item leftSection={<IconShieldLock size={16} />} onClick={() => setMfaOpen(true)}>
              Two-factor authentication
            </Menu.Item>
            <Menu.Item leftSection={<IconKey size={16} />} onClick={() => navigate('/account/change-password')}>
              Change password
            </Menu.Item>
            <Menu.Item leftSection={<IconPalette size={16} />} onClick={() => setAppearanceOpen(true)}>
              Appearance
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item leftSection={<IconSwitchHorizontal size={16} />} onClick={() => leave('/login/demo')}>
              Switch user
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item leftSection={<IconLogout size={16} />} color="red" onClick={() => leave('/login')}>
              Log out
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      {mfaOpen && <MfaSettingsModal onClose={() => setMfaOpen(false)} />}
      {appearanceOpen && <AppearanceModal onClose={() => setAppearanceOpen(false)} />}
    </Group>
  )
}

import { Anchor, Box, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconHeartbeat } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import hospitalBackground from '@/assets/login-hospital.svg'

const APP_NAME = 'Ojas1HIMS'
const POWERED_BY = { label: 'Ojas1.com', href: 'https://ojas1.com' }

/**
 * Sign-in screens: the Ojas1HIMS name and a hospital illustration in the background, the card on
 * the right (centred on phones), and "Powered by Ojas1.com" at the foot.
 */
export function AuthLayout({ subtitle, width = 400, children }: { subtitle: string; width?: number; children: ReactNode }) {
  return (
    <Box
      data-testid="auth-layout"
      mih="100vh"
      style={{
        backgroundImage: `url(${hospitalBackground})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Box style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'var(--auth-justify, center)', padding: 'var(--mantine-spacing-md)' }} className="auth-layout-main">
        <Stack w={width} maw="100%" gap="lg" mr={{ base: 0, md: '6vw' }}>
          <Group gap="sm" justify="center" wrap="nowrap" bg="rgba(255,255,255,0.82)" p="sm" style={{ borderRadius: 'var(--mantine-radius-md)', backdropFilter: 'blur(4px)' }}>
            <ThemeIcon size={44} radius="md" color="teal">
              <IconHeartbeat size={26} />
            </ThemeIcon>
            <div>
              <Title order={1} fz={26} lh={1.1}>
                {APP_NAME}
              </Title>
              <Text size="xs" c="dimmed">
                {subtitle}
              </Text>
            </div>
          </Group>
          {children}
        </Stack>
      </Box>
      <Text component="footer" size="sm" ta="center" py="sm" bg="rgba(255,255,255,0.75)">
        Powered by{' '}
        <Anchor href={POWERED_BY.href} target="_blank" rel="noopener noreferrer" fw={600}>
          {POWERED_BY.label}
        </Anchor>
      </Text>
    </Box>
  )
}

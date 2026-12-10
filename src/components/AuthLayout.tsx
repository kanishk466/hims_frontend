import { Anchor, Box, Group, Image, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconHeartbeat } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import hospitalBackground from '@/assets/login-hospital.svg'
import logo from '@/assets/ojas1-infotech-logo.png'
import { COMPANY } from '@/lib/company'
import { CopyrightLine } from './Ojas1Brand'

const APP_NAME = 'Ojas1HIMS'

/**
 * Sign-in screens: the Ojas1HIMS name and a hospital illustration in the background, the card on
 * the right (centred on phones), and at the foot the Ojas1 Infotech logo, "Powered by Ojas1.com"
 * and the copyright line.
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
      <Group component="footer" justify="center" gap="lg" py="xs" px="md" bg="rgba(255,255,255,0.85)" wrap="wrap">
        <Anchor href={COMPANY.site} target="_blank" rel="noopener noreferrer" aria-label={`${COMPANY.name} website`}>
          <Image src={logo} alt={`${COMPANY.name} logo`} h={40} w="auto" fit="contain" />
        </Anchor>
        <Stack gap={0} align="center">
          <Text size="sm">
            Powered by{' '}
            <Anchor href={COMPANY.site} target="_blank" rel="noopener noreferrer" fw={600}>
              {COMPANY.siteLabel}
            </Anchor>
          </Text>
          <CopyrightLine />
        </Stack>
      </Group>
    </Box>
  )
}

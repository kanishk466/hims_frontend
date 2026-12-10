import { Anchor, Image, Stack, Text } from '@mantine/core'
import logo from '@/assets/ojas1-infotech-logo.png'

import { COMPANY, COPYRIGHT_YEAR } from '@/lib/company'

/** "© <year> Ojas1 Infotech. All rights reserved." plus the protection line, one shared wording. */
export function CopyrightLine({ size = 'xs', narrow = false }: { size?: 'xs' | 'sm'; narrow?: boolean }) {
  return (
    <Text size={size} c="dimmed" ta="center" lh={1.4} fz={narrow ? 11 : undefined}>
      © {COPYRIGHT_YEAR} {COMPANY.name}.{narrow ? <br /> : ' '}All rights reserved.
      <br />
      Protected and copyrighted by Ojas1.
    </Text>
  )
}

/** Company logo and copyright, at the foot of the sidebar. */
export function Ojas1SidebarBrand() {
  return (
    <Stack gap={4} align="center" p="sm" style={{ borderTop: '1px solid var(--app-divider, var(--mantine-color-gray-3))' }} data-testid="ojas1-brand">
      <Anchor href={COMPANY.site} target="_blank" rel="noopener noreferrer" aria-label={`${COMPANY.name} website`}>
        <Image src={logo} alt={`${COMPANY.name} logo`} h={34} w="auto" fit="contain" />
      </Anchor>
      <CopyrightLine narrow />
    </Stack>
  )
}

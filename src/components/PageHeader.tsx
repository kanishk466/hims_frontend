import { Group, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  /** Short live figure shown beside the title (e.g. today's collection). Screens carry no help text under the title. */
  meta?: ReactNode
  /** Buttons on the right; wrap each in <Can>. */
  actions?: ReactNode
}

export function PageHeader({ title, meta, actions }: PageHeaderProps) {
  return (
    <Group justify="space-between" align="center" wrap="nowrap">
      <Group gap="md" align="baseline" wrap="wrap">
        <Title order={2} fz="h3">
          {title}
        </Title>
        {meta && (
          <Text c="dimmed" size="sm">
            {meta}
          </Text>
        )}
      </Group>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  )
}

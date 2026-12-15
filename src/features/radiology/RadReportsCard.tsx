import { Anchor, Card, Group, Stack, Text } from '@mantine/core'
import { IconScan } from '@tabler/icons-react'
import { formatDateTime } from '@/lib/dates'
import { usePatientRadReports } from './queries'

/** Radiology (15-Dec): a patient's approved radiology reports, newest first — opens the printable report. */
export function RadReportsCard({ patientId, title = 'Radiology reports', limit = 8 }: { patientId: string; title?: string; limit?: number }) {
  const { data } = usePatientRadReports(patientId)
  if (!data?.length) return null
  return (
    <Card withBorder radius="md" mt="md">
      <Text fw={600} mb="xs">
        {title}
      </Text>
      <Stack gap={6}>
        {data.slice(0, limit).map((r) => (
          <div key={r.id}>
            <Anchor size="sm" href={`/print/rad-report/${r.id}?back=${encodeURIComponent(window.location.pathname)}`} target="_blank">
              <Group gap={4} wrap="nowrap">
                <IconScan size={14} />
                {r.testName}
              </Group>
            </Anchor>
            <Text size="xs" c="dimmed">
              {formatDateTime(r.approvedAt)}
              {r.finding ? ` · ${r.finding}` : ''}
            </Text>
          </div>
        ))}
      </Stack>
    </Card>
  )
}

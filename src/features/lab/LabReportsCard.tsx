import { Anchor, Badge, Card, Group, Stack, Text } from '@mantine/core'
import { IconFileText } from '@tabler/icons-react'
import { formatDay } from '@/lib/dates'
import { usePatientLabReports } from './queries'

/** Laboratory (14-Dec): a patient's approved lab reports, newest first — opens the printable report. */
export function LabReportsCard({ patientId, title = 'Lab reports', limit = 8 }: { patientId: string; title?: string; limit?: number }) {
  const { data } = usePatientLabReports(patientId)
  if (!data?.length) return null
  return (
    <Card withBorder radius="md">
      <Text fw={600} mb="xs">
        {title}
      </Text>
      <Stack gap={6}>
        {data.slice(0, limit).map((r) => (
          <Group key={r.visitId} justify="space-between" wrap="nowrap" gap={4}>
            <div>
              <Anchor size="sm" href={`/print/lab-report/${r.visitId}?back=${encodeURIComponent(window.location.pathname)}`} target="_blank">
                <Group gap={4} wrap="nowrap">
                  <IconFileText size={14} />
                  {formatDay(r.date)}
                </Group>
              </Anchor>
              <Text size="xs" c="dimmed">
                {r.tests.join(', ')}
              </Text>
            </div>
            {r.abnormal > 0 && (
              <Badge size="xs" color="orange" variant="light">
                {r.abnormal} abnormal
              </Badge>
            )}
          </Group>
        ))}
      </Stack>
    </Card>
  )
}

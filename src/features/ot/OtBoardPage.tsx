import { Badge, Box, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { useEffect, useState } from 'react'
import { formatLongDate } from '@/lib/dates'
import { OT_STATUS_LABELS } from '@/types/ot'
import { hhmm } from './otLib'
import { useOtBoard } from './queries'

/**
 * OT status display (22-Dec) for relatives outside the theatre: each surgery's steps as they
 * happen. Patients appear by initials and the last digits of the UHID only.
 */
export function OtBoardPage() {
  const { data } = useOtBoard()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])
  return (
    <Box p="lg" bg="var(--mantine-color-dark-8)" mih="100vh" c="white">
      <Group justify="space-between" mb="lg">
        <Title order={1} c="white">
          Operation theatre status
        </Title>
        <Text size="xl">
          {formatLongDate(now)} · {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
        </Text>
      </Group>
      {!data?.items.length && (
        <Text size="xl" c="gray.4">
          No surgeries today.
        </Text>
      )}
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        {(data?.items ?? []).map((i) => {
          const reached = [...i.steps].reverse().find((s) => s.at)
          return (
            <Card key={i.id} radius="md" p="lg" bg="var(--mantine-color-dark-6)" c="white">
              <Group justify="space-between" mb="xs">
                <Stack gap={0}>
                  <Text size="xl" fw={700}>
                    {i.patient}{' '}
                    <Text span c="gray.4" size="md">
                      · UHID …{i.uhidTail}
                    </Text>
                  </Text>
                  <Text c="gray.3">
                    {i.theatre} · {i.startTime}–{i.endTime} · {i.surgeonName}
                  </Text>
                </Stack>
                <Badge size="xl" color={i.status === 'done' ? 'teal' : reached ? 'violet' : 'gray'}>
                  {i.status === 'done' ? OT_STATUS_LABELS.done : (reached?.label ?? 'Waiting')}
                </Badge>
              </Group>
              <Group gap={6} wrap="wrap">
                {i.steps.map((s) => (
                  <Badge key={s.key} size="lg" radius="sm" variant={s.at ? 'filled' : 'outline'} color={s.at ? 'green' : 'red'}>
                    {s.label}
                    {s.at ? ` ${hhmm(s.at)}` : ''}
                  </Badge>
                ))}
              </Group>
            </Card>
          )
        })}
      </SimpleGrid>
    </Box>
  )
}

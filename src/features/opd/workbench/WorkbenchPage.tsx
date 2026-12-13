import { Badge, Button, Card, ColorSwatch, Group, Stack, Table, Text, Title } from '@mantine/core'
import { IconSpeakerphone, IconStethoscope } from '@tabler/icons-react'
import { useDebouncedValue } from '@mantine/hooks'
import { useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { VisitSearch } from '@/api/visits'
import { formatTime } from '@/lib/dates'
import { formatDmy } from '@/lib/forms/render'
import { todayFilters } from '@/lib/opd/triage'
import { patientAgeSex } from '../format'
import { useCallNext, useCallVisit, useVisitSearch, useVisits } from '../queries'
import { TriageBadge, VisitFilters } from '../VisitFilters'
import { MlcBadge } from '../MlcBadge'
import { VisitStatusBadge } from '../VisitStatusBadge'
import { VISIT_STATUS_COLORS, type VisitStatus } from '@/types/opd'

/** OPD Spec screen 8: today's patients for the doctor, call next, open the consultation. */
export function WorkbenchPage() {
  const { data: session } = useSession()
  // App modifications (13-Dec): no doctor picker. A doctor login sees their own room and queue;
  // everyone else finds patients below (doctor is one of the filters).
  const doctorId = session?.user.doctorId ?? null
  const myDoctor = doctorId
  const { data: visits } = useVisits({ doctorId: doctorId ?? undefined }, 4000)
  const canCall = useCan('opd.queue.edit')
  const callNext = useCallNext()
  const call = useCallVisit()
  const navigate = useNavigate()
  const rows = doctorId ? (visits ?? []) : []
  const inside = rows.find((v) => v.status === 'inConsultation')
  // Review patients (back with their reports) wait with the others, marked in yellow.
  const waiting = rows.filter((v) => ['checkedIn', 'billed', 'vitalsDone', 'review'].includes(v.status))
  const done = rows.filter((v) => v.status === 'completed')

  return (
    <Stack gap="lg">
      <PageHeader title="Doctor workbench" actions={<StatusLegend />} />
      {doctorId && (
        <Card withBorder radius="md" bg={inside ? 'var(--mantine-color-orange-light)' : undefined}>
          <Group justify="space-between">
            {inside ? (
              <Group>
                <Title order={2}>{inside.token}</Title>
                <div>
                  <Text fw={700}>{inside.patient.name}</Text>
                  <Text size="sm" c="dimmed">
                    {patientAgeSex(inside.patient)} · {inside.visitTypeLabel} · in the room since {formatTime(inside.calledAt!)}
                  </Text>
                </div>
              </Group>
            ) : (
              <Text c="dimmed">No patient in the room.</Text>
            )}
            <Group>
              {inside && (
                <Button size="md" leftSection={<IconStethoscope size={18} />} onClick={() => navigate(`/opd/workbench/${inside.id}`)} autoFocus>
                  Open consultation
                </Button>
              )}
              {canCall && !inside && (
                <Button
                  size="md"
                  leftSection={<IconSpeakerphone size={18} />}
                  loading={callNext.isPending}
                  autoFocus
                  onClick={() =>
                    callNext.mutate(doctorId, {
                      onSuccess: (v) => (v ? navigate(`/opd/workbench/${v.id}`) : notifySaved('Nobody is waiting.')),
                      onError: (e) => showApiError(e),
                    })
                  }
                >
                  Call next patient
                </Button>
              )}
            </Group>
          </Group>
        </Card>
      )}
      {doctorId && (
        <Card withBorder radius="md" p={0}>
          <Text fw={600} p="sm">
            Waiting ({waiting.length})
          </Text>
          <Table verticalSpacing={8} highlightOnHover>
            <Table.Tbody>
              {waiting.length === 0 && (
                <Table.Tr>
                  <Table.Td>
                    <Text c="dimmed" ta="center" py="sm" size="sm">
                      No one waiting.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {waiting.map((v) => (
                <Table.Tr key={v.id} style={statusRowStyle(v.status)}>
                  <Table.Td w={50}>
                    <Text fw={700}>{v.token}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={6}>
                      <Text size="sm" fw={500}>
                        {v.patient.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {patientAgeSex(v.patient)}
                      </Text>
                      {v.patient.allergies.length > 0 && (
                        <Badge size="xs" color="red" variant="light">
                          allergy
                        </Badge>
                      )}
                      {v.priority && (
                        <Badge size="xs" color="blue">
                          appointment
                        </Badge>
                      )}
                    </Group>
                    <Text size="xs" c="dimmed">
                      {v.visitTypeLabel} · waiting {v.waitingMinutes} min
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={6}>
                      <VisitStatusBadge status={v.status} />
                      <MlcBadge mlc={v.mlc} size="xs" />
                      {!v.consultPaid && !v.waiveConsultation && (
                        <Badge size="xs" color="red" variant="light">
                          not paid
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td ta="right">
                    {canCall && !inside && (
                      <Button
                        size="compact-sm"
                        variant="light"
                        onClick={() =>
                          call.mutate(v.id, {
                            onSuccess: () => navigate(`/opd/workbench/${v.id}`),
                            onError: (e) => showApiError(e),
                          })
                        }
                      >
                        Call in
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      {doctorId && done.length > 0 && (
        <Card withBorder radius="md" p={0}>
          <Text fw={600} p="sm">
            Seen today ({done.length})
          </Text>
          <Table verticalSpacing={6} highlightOnHover>
            <Table.Tbody>
              {done.map((v) => (
                <Table.Tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/opd/workbench/${v.id}`)}>
                  <Table.Td w={50}>{v.token}</Table.Td>
                  <Table.Td>{v.patient.name}</Table.Td>
                  <Table.Td>{v.completedAt ? formatTime(v.completedAt) : ''}</Table.Td>
                  <Table.Td ta="right">
                    {v.pendingCharges > 0 && (
                      <Badge size="xs" color="orange" variant="light">
                        tests to be billed
                      </Badge>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <FindPatients myDoctor={myDoctor} />
    </Stack>
  )
}

/**
 * Client change request (28-Nov): find any visit by date range, department, doctor, patient
 * and consultation status (Pending, Completed, Review = follow-up visits). A row opens the
 * consultation.
 */
/** Colours a doctor reads at a glance (App modifications, 13-Dec). */
const LEGEND: { label: string; color: string }[] = [
  { label: 'Waiting', color: 'gray' },
  { label: 'Vitals done', color: VISIT_STATUS_COLORS.vitalsDone },
  { label: 'In consultation', color: VISIT_STATUS_COLORS.inConsultation },
  { label: 'Review', color: VISIT_STATUS_COLORS.review },
  { label: 'Completed', color: VISIT_STATUS_COLORS.completed },
  { label: 'No-show', color: VISIT_STATUS_COLORS.noShow },
]

const statusColor = (status: VisitStatus) => (status === 'checkedIn' || status === 'billed' ? 'gray' : VISIT_STATUS_COLORS[status])

function statusRowStyle(status: VisitStatus): CSSProperties {
  const c = statusColor(status)
  return { boxShadow: `inset 4px 0 0 var(--mantine-color-${c}-6)`, background: status === 'completed' || status === 'checkedIn' || status === 'billed' ? undefined : `var(--mantine-color-${c}-light)` }
}

function StatusLegend() {
  return (
    <Group gap="sm" wrap="wrap" aria-label="Status colours">
      {LEGEND.map((l) => (
        <Group key={l.label} gap={4} wrap="nowrap">
          <ColorSwatch color={`var(--mantine-color-${l.color}-6)`} size={12} withShadow={false} />
          <Text size="xs" c="dimmed">
            {l.label}
          </Text>
        </Group>
      ))}
    </Group>
  )
}

function FindPatients({ myDoctor }: { myDoctor: string | null }) {
  const navigate = useNavigate()
  const defaults = todayFilters(myDoctor ? { doctorId: myDoctor } : {})
  const [filters, setFilters] = useState<VisitSearch>(defaults)
  const [query] = useDebouncedValue(filters, 300)
  const { data, isFetching } = useVisitSearch(query)
  const rows = data?.rows ?? []
  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Text fw={600}>Find patients</Text>
        <Text size="xs" c="dimmed">
          {isFetching ? 'Searching…' : `${rows.length}${data?.truncated ? '+ (narrow the filters)' : ''} visit${rows.length === 1 ? '' : 's'}`}
        </Text>
      </Group>
      <VisitFilters mode="workbench" value={filters} onChange={setFilters} defaults={defaults} />
      <Card withBorder radius="md" p={0}>
        <Table.ScrollContainer minWidth={900}>
          <Table verticalSpacing={6} highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Token</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>UHID</Table.Th>
                <Table.Th>Contact</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Visit type</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={8}>
                    <Text c="dimmed" ta="center" py="sm" size="sm">
                      No visits match these filters.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {rows.map((v) => (
                <Table.Tr
                  key={v.id}
                  style={{ cursor: 'pointer', ...statusRowStyle(v.status) }}
                  onClick={() => navigate(`/opd/workbench/${v.id}`)}
                  aria-label={`Open ${v.patient.name}, ${formatDmy(v.date)}`}
                  data-status={v.status}
                >
                  <Table.Td>{formatDmy(v.date)}</Table.Td>
                  <Table.Td>{v.token}</Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm" fw={500}>
                        {v.patient.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {patientAgeSex(v.patient)}
                      </Text>
                      <TriageBadge triage={v.triage} />
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" ff="monospace">
                      {v.patient.uhid}
                    </Text>
                  </Table.Td>
                  <Table.Td>{v.patient.mobile}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{v.doctorName}</Text>
                    <Text size="xs" c="dimmed">
                      {v.departmentName}
                    </Text>
                  </Table.Td>
                  <Table.Td>{v.visitTypeLabel}</Table.Td>
                  <Table.Td>
                    <VisitStatusBadge status={v.status} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
    </Stack>
  )
}

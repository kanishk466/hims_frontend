import { Badge, Card, Group, SegmentedControl, Stack, Table, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { formatDateTime, todayIST } from '@/lib/dates'
import { LAB_STATUS_COLORS, LAB_STATUS_LABELS, type LabRequestStatus } from '@/types/lab'
import { useWorklist } from './queries'
import { LabFilters, LabStatusBadge, PatientCell, TatBadge } from './shared'

const LEGEND: LabRequestStatus[] = ['received', 'entered', 'approved']

/** Laboratory (14-Dec): Result entry worklist — received samples to fill in, results to approve. */
export function ResultsPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'pending' | 'entered' | 'approved' | 'all'>('pending')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const dated = mode === 'approved' || mode === 'all'
  const { data: rows, isFetching } = useWorklist({ status: mode, section: section ?? undefined, q: debounced || undefined, ...(dated ? range : {}) })

  return (
    <Stack gap="lg">
      <PageHeader
        title="Result entry"
        actions={
          <Group gap="sm" aria-label="Status colours">
            {LEGEND.map((s) => (
              <Badge key={s} variant="light" color={LAB_STATUS_COLORS[s]}>
                {LAB_STATUS_LABELS[s]}
              </Badge>
            ))}
          </Group>
        }
      />
      <Card withBorder radius="md">
        <LabFilters range={dated ? range : undefined} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Show
            </Text>
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as typeof mode)}
              data={[
                { value: 'pending', label: 'To enter' },
                { value: 'entered', label: 'To approve' },
                { value: 'approved', label: 'Approved' },
                { value: 'all', label: 'All' },
              ]}
            />
          </Stack>
        </LabFilters>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Sample no.</Table.Th>
              <Table.Th>Tests</Table.Th>
              <Table.Th>Received</Table.Th>
              <Table.Th>Doctor</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(rows ?? []).map((r) => {
              const received = r.requests
                .map((x) => x.receivedAt)
                .filter(Boolean)
                .sort()[0]
              return (
                <Table.Tr key={r.visitId} style={{ cursor: 'pointer' }} onClick={() => navigate(`/lab/results/${r.visitId}`)} aria-label={`Open ${r.patient.name}`}>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <PatientCell p={r.patient} />
                      {r.emergency && (
                        <Badge color="red" size="sm">
                          Emergency
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" ff="monospace">
                      {[...new Set(r.requests.map((x) => x.sampleNo).filter(Boolean))].join(', ')}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Stack gap={4}>
                      {r.requests.map((x) => (
                        <Group key={x.id} gap={6} wrap="nowrap">
                          <Text size="sm">{x.testName}</Text>
                          <LabStatusBadge status={x.status} hold={x.hold} />
                          {x.returnReason && x.status === 'received' && (
                            <Badge size="sm" color="pink" variant="light">
                              Sent back
                            </Badge>
                          )}
                          <TatBadge due={x.tatDue} done={x.approvedAt} />
                        </Group>
                      ))}
                    </Stack>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{received ? formatDateTime(received) : ''}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.doctorName ?? 'SELF'}</Text>
                  </Table.Td>
                </Table.Tr>
              )
            })}
            {!rows?.length && !isFetching && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text c="dimmed" ta="center" py="md" size="sm">
                    {mode === 'pending' ? 'No received samples waiting for results.' : mode === 'entered' ? 'Nothing waiting for approval.' : 'No tests in these dates.'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
    </Stack>
  )
}

import { Badge, Card, Group, SegmentedControl, Stack, Table, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { formatDateTime, todayIST } from '@/lib/dates'
import { useRadWorklist } from './queries'
import { PatientCell, RadFilters, RadStatusBadge, ReportBadge, SectionName, TatBadge } from './shared'

/** Radiology (15-Dec): Result entry — studies to report, drafts to finish, approved reports. */
export function RadResultsPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'pending' | 'draft' | 'approved' | 'all'>('pending')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const dated = mode === 'approved' || mode === 'all'
  const { data: rows, isFetching } = useRadWorklist({ status: mode, section: section ?? undefined, q: debounced || undefined, ...(dated ? range : {}) })
  const open = (id: string) => navigate(`/radiology/results/${id}?list=${encodeURIComponent((rows ?? []).map((r) => r.id).join(','))}`)

  return (
    <Stack gap="lg">
      <PageHeader title="Radiology result entry" meta={rows ? `${rows.length} stud${rows.length === 1 ? 'y' : 'ies'}` : undefined} />
      <Card withBorder radius="md">
        <RadFilters range={dated ? range : undefined} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Show
            </Text>
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as typeof mode)}
              data={[
                { value: 'pending', label: 'To report' },
                { value: 'draft', label: 'Drafts' },
                { value: 'approved', label: 'Approved' },
                { value: 'all', label: 'All' },
              ]}
            />
          </Stack>
        </RadFilters>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Accession no.</Table.Th>
              <Table.Th>Investigation</Table.Th>
              <Table.Th>Patient in</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>Doctor</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(rows ?? []).map((r) => (
              <Table.Tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => open(r.id)} aria-label={`Open ${r.patient.name} ${r.testName}`}>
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
                    {r.accessionNo}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{r.testName}</Text>
                  <Text size="xs" c="dimmed">
                    <SectionName code={r.section} />
                    {r.technicianName ? ` · ${r.technicianName}` : ''}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{r.inAt ? formatDateTime(r.inAt) : ''}</Text>
                </Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <RadStatusBadge status={r.status} portable={r.portable} />
                    <ReportBadge status={r.reportStatus} hold={r.hold} />
                    {r.returnReason && r.reportStatus === 'draft' && (
                      <Badge size="sm" color="pink" variant="light">
                        Unapproved
                      </Badge>
                    )}
                    <TatBadge due={r.tatDue} done={r.approvedAt} />
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{r.doctorName ?? 'SELF'}</Text>
                </Table.Td>
              </Table.Tr>
            ))}
            {!rows?.length && !isFetching && (
              <Table.Tr>
                <Table.Td colSpan={6}>
                  <Text c="dimmed" ta="center" py="md" size="sm">
                    {mode === 'pending' ? 'No studies waiting for a report.' : mode === 'draft' ? 'No drafts.' : 'No studies on these dates.'}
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

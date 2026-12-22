import { Badge, Button, Card, Group, SegmentedControl, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconBedFlat, IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { PageHeader } from '@/components/PageHeader'
import { formatDateTime } from '@/lib/dates'
import { ADMISSION_STATUS_COLORS } from '@/types/ipd'
import { useAdmissions, useIpdBeds } from './queries'

/** IPD patient list (22-Dec): search by UHID, IPD No., name or mobile; filter by ward and status; open the nursing frame. */
export function IpdPatientsPage() {
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const [status, setStatus] = useState('current')
  const [wardId, setWardId] = useState<string | null>(null)
  const { data: beds } = useIpdBeds()
  const { data } = useAdmissions({ status, q: debounced, ...(wardId ? { wardId } : {}) })
  const nav = useNavigate()
  const wards = [...new Map((beds ?? []).filter((b) => !b.casualtyWard).map((b) => [b.wardId, b.wardName])).entries()]
  return (
    <Stack gap="lg">
      <PageHeader
        title="IPD patients"
        actions={
          <Can permission="ipd.admission.create">
            <Button leftSection={<IconBedFlat size={16} />} onClick={() => nav('/ipd/admission')}>
              Admit a patient
            </Button>
          </Can>
        }
      />
      <Card withBorder radius="md" p={0}>
        <Group p="sm">
          <TextInput placeholder="UHID, IPD No., name or mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={300} aria-label="Find a patient" />
          <SegmentedControl
            value={status}
            onChange={setStatus}
            data={[
              { value: 'current', label: 'On the ward' },
              { value: 'dischargeAdvised', label: 'Discharge advised' },
              { value: 'discharged', label: 'Discharged' },
              { value: 'all', label: 'All' },
            ]}
            aria-label="Status"
          />
          <Select placeholder="All wards" data={wards.map(([value, label]) => ({ value, label }))} value={wardId} onChange={setWardId} clearable w={200} aria-label="Ward" />
        </Group>
        <Table.ScrollContainer minWidth={1000}>
          <Table highlightOnHover verticalSpacing={6} fz="sm" aria-label="IPD patients">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>IPD No.</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Ward / bed</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Payer</Table.Th>
                <Table.Th>Admitted</Table.Th>
                <Table.Th>Day</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!data?.length && (
                <Table.Tr>
                  <Table.Td colSpan={8}>
                    <Text c="dimmed" ta="center" py="md">
                      No patients.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.map((a) => (
                <Table.Tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/ipd/patients/${a.id}`)}>
                  <Table.Td ff="monospace">{a.ipdNo}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{a.patient.name}</Text>
                    <Text size="xs" c="dimmed">
                      {a.patient.uhid} · {a.patient.gender} · {a.patient.ageText}
                    </Text>
                  </Table.Td>
                  <Table.Td>{a.bed ? `${a.bed.wardName} / ${a.bed.roomNo} / ${a.bed.bedNo}` : '—'}</Table.Td>
                  <Table.Td>{a.doctorName}</Table.Td>
                  <Table.Td>{a.payerName}</Table.Td>
                  <Table.Td>{formatDateTime(a.admittedAt)}</Table.Td>
                  <Table.Td>{a.day}</Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={ADMISSION_STATUS_COLORS[a.status]}>
                      {a.statusLabel}
                    </Badge>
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

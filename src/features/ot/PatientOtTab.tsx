import { Badge, Button, Group, Stack, Table, Text } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import { useNavigate } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { formatDay } from '@/lib/dates'
import type { AdmissionView } from '@/types/ipd'
import { OT_STATUS_COLORS, OT_STATUS_LABELS } from '@/types/ot'
import { otCasePath } from './otLib'
import { useAdmissionBookings } from './queries'

/** The patient's surgeries, in the nursing frame (22-Dec: booked and run in the OT module). */
export function PatientOtTab({ a }: { a: AdmissionView }) {
  const { data } = useAdmissionBookings(a.id)
  const canBook = useCan('ot.booking.create')
  const canOpen = useCan(['ot.patients.view', 'ot.flowsheet.view', 'ot.notes.view', 'ot.anaesthesia.view'])
  const nav = useNavigate()
  const open = a.status === 'admitted' || a.status === 'dischargeAdvised'
  return (
    <Stack gap="sm">
      {canBook && open && (
        <Group>
          <Button leftSection={<IconPlus size={16} />} onClick={() => nav(`/ot/booking?admissionId=${a.id}`)}>
            Book OT
          </Button>
        </Group>
      )}
      {!data?.length && (
        <Text size="sm" c="dimmed">
          No surgery booked.
        </Text>
      )}
      {!!data?.length && (
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>OT No.</Table.Th>
              <Table.Th>Date</Table.Th>
              <Table.Th>OT</Table.Th>
              <Table.Th>Surgery</Table.Th>
              <Table.Th>Surgeon</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data.map((b) => (
              <Table.Tr key={b.id}>
                <Table.Td>{b.bookingNo}</Table.Td>
                <Table.Td>
                  {formatDay(b.date)} {b.startTime}–{b.endTime}
                </Table.Td>
                <Table.Td>{b.theatre}</Table.Td>
                <Table.Td>{b.procedure}</Table.Td>
                <Table.Td>{b.surgeonName}</Table.Td>
                <Table.Td>
                  <Badge color={OT_STATUS_COLORS[b.status]}>{OT_STATUS_LABELS[b.status]}</Badge>
                  {b.stage && b.status === 'received' && (
                    <Text size="xs" c="dimmed">
                      {b.stage.label}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  {canOpen && (b.status === 'received' || b.status === 'done') && (
                    <Button size="xs" variant="subtle" onClick={() => nav(otCasePath(b.id))}>
                      Open OT file
                    </Button>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}

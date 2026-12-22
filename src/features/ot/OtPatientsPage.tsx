import { Alert, Badge, Button, Card, Group, Modal, ScrollArea, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { receiveBooking } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { useAdmissions } from '@/features/ipd/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { OT_STATUS_LABELS, type OtView } from '@/types/ot'
import { otCasePath } from './otLib'
import { useOtBookings, useOtContext, useOtMutation } from './queries'

const ROW_COLOR = { notReceived: 'var(--mantine-color-violet-1)', received: 'var(--mantine-color-green-1)', unmapped: 'var(--mantine-color-pink-1)' }
const rowKind = (b: OtView) => (b.receivedAt ? 'received' : !b.admissionId ? 'unmapped' : 'notReceived')

/** OT patient search (22-Dec): the approved bookings; receive the patient (mapping the IPD admission) and open the OT file. */
export function OtPatientsPage() {
  const { data: ctx } = useOtContext()
  const [from, setFrom] = useState(todayIST())
  const [to, setTo] = useState(todayIST())
  const [q, setQ] = useState('')
  const [theatreId, setTheatreId] = useState<string | null>(null)
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [received, setReceived] = useState<'all' | 'yes' | 'no'>('all')
  const { data } = useOtBookings({ from, to, q, received, status: 'all', ...(theatreId ? { theatreId } : {}), ...(doctorId ? { doctorId } : {}) })
  const rows = (data ?? []).filter((b) => b.status === 'scheduled' || b.status === 'received' || b.status === 'done')
  const canReceive = useCan('ot.patients.edit')
  const [pick, setPick] = useState<OtView | null>(null)
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader title="OT patient search" />
      <Card withBorder radius="md" p="sm">
        <Group gap="sm" align="flex-end">
          <TextInput label="UHID / patient / OT No. / IPD No." value={q} onChange={(e) => setQ(e.currentTarget.value)} />
          <Select label="Doctor" data={(ctx?.surgeons ?? []).map((d) => ({ value: d.id, label: d.name }))} value={doctorId} onChange={setDoctorId} clearable searchable />
          <Select label="OT" data={(ctx?.theatres ?? []).map((t) => ({ value: t.id, label: t.name }))} value={theatreId} onChange={setTheatreId} clearable />
          <TextInput type="date" label="From date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
          <TextInput type="date" label="To date" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
          <Select
            label="Received"
            value={received}
            onChange={(v) => setReceived((v as 'all') ?? 'all')}
            data={[
              { value: 'all', label: 'All' },
              { value: 'no', label: 'Not received' },
              { value: 'yes', label: 'Received' },
            ]}
          />
        </Group>
      </Card>
      <Group gap="lg">
        {(
          [
            ['notReceived', 'Patient not received'],
            ['received', 'Patient received'],
            ['unmapped', 'IPD not mapped'],
          ] as const
        ).map(([k, label]) => (
          <Group key={k} gap={6}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: ROW_COLOR[k], border: '1px solid var(--mantine-color-gray-4)' }} />
            <Text size="sm">{label}</Text>
          </Group>
        ))}
      </Group>
      <Card withBorder radius="md" p={0}>
        <ScrollArea>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>UHID</Table.Th>
                <Table.Th>IPD No.</Table.Th>
                <Table.Th>Patient name</Table.Th>
                <Table.Th>OT booking no.</Table.Th>
                <Table.Th>OT name</Table.Th>
                <Table.Th>Doctor name</Table.Th>
                <Table.Th>OT date</Table.Th>
                <Table.Th>OT timing</Table.Th>
                <Table.Th>Confirmed</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((b) => (
                <Table.Tr key={b.id} style={{ background: ROW_COLOR[rowKind(b)] }}>
                  <Table.Td>{b.patient.uhid}</Table.Td>
                  <Table.Td>{b.ipdNo}</Table.Td>
                  <Table.Td>{b.patient.name}</Table.Td>
                  <Table.Td>{b.bookingNo}</Table.Td>
                  <Table.Td>{b.theatre}</Table.Td>
                  <Table.Td>{b.surgeonName}</Table.Td>
                  <Table.Td>{formatDay(b.date)}</Table.Td>
                  <Table.Td>
                    {b.startTime}–{b.endTime}
                  </Table.Td>
                  <Table.Td>{b.approvedAt ? formatDateTime(b.approvedAt) : ''}</Table.Td>
                  <Table.Td>
                    {b.receivedAt ? (
                      <Button size="xs" variant="light" onClick={() => nav(otCasePath(b.id))}>
                        Open
                      </Button>
                    ) : canReceive ? (
                      <Button size="xs" onClick={() => setPick(b)}>
                        Select
                      </Button>
                    ) : (
                      <Badge color="violet">{OT_STATUS_LABELS[b.status]}</Badge>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
        {!rows.length && (
          <Text c="dimmed" size="sm" p="md">
            No confirmed bookings in these dates.
          </Text>
        )}
      </Card>
      {pick && <ReceiveModal b={pick} onClose={() => setPick(null)} onReceived={(id) => nav(otCasePath(id))} />}
    </Stack>
  )
}

/** Booking confirmation details: map the IPD patient (if booked without one), then receive. */
function ReceiveModal({ b, onClose, onReceived }: { b: OtView; onClose: () => void; onReceived: (id: string) => void }) {
  const { data: current } = useAdmissions({ status: 'current' })
  const mine = (current ?? []).filter((a) => !b.patient.id || a.patient.id === b.patient.id)
  const [admissionId, setAdmissionId] = useState<string | null>(b.admissionId)
  const [confirm, setConfirm] = useState(false)
  const m = useOtMutation(() => receiveBooking(b.id, admissionId ?? undefined))
  const a = current?.find((x) => x.id === admissionId)
  return (
    <Modal opened onClose={onClose} title="Booking confirmation details" size="lg">
      <Stack gap="sm">
        <Group grow align="flex-start">
          <Stack gap={2}>
            <Text size="sm">
              <b>OT number:</b> {b.bookingNo}
            </Text>
            <Text size="sm">
              <b>Patient name:</b> {b.patient.name}
            </Text>
            <Text size="sm">
              <b>Doctor:</b> {b.surgeonName}
            </Text>
            <Text size="sm">
              <b>Ward / room:</b> {a?.bed?.label ?? b.bed}
            </Text>
            <Text size="sm">
              <b>Address:</b> {b.patient.address}
            </Text>
          </Stack>
          <Stack gap={2}>
            <Select
              label="Map IPD patient"
              withAsterisk
              data={mine.map((x) => ({ value: x.id, label: `${x.patient.name} · ${x.ipdNo} · ${x.bed?.wardName ?? ''}` }))}
              value={admissionId}
              onChange={setAdmissionId}
              searchable
              disabled={!!b.admissionId}
            />
            <Text size="sm">
              <b>Age / gender:</b> {a ? `${a.patient.ageText} / ${a.patient.gender}` : `${b.patient.ageText} / ${b.patient.gender}`}
            </Text>
            <Text size="sm">
              <b>Contact:</b> {b.patient.mobile}
            </Text>
          </Stack>
        </Group>
        {!mine.length && !b.admissionId && <Alert color="yellow">The patient is not admitted. Admit them first (Patient admission), then map the admission here.</Alert>}
        {confirm ? (
          <Alert color="blue" title="Do you want to receive the patient?">
            <Group justify="flex-end" mt="xs">
              <Button variant="default" onClick={() => setConfirm(false)}>
                No
              </Button>
              <Button
                loading={m.isPending}
                onClick={() =>
                  m.mutate(undefined, {
                    onSuccess: (x) => {
                      notifySaved(`${x.patient.name} received in ${x.theatre}.`)
                      onReceived(x.id)
                    },
                    onError: (e) => showApiError(e),
                  })
                }
              >
                Yes
              </Button>
            </Group>
          </Alert>
        ) : (
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Close
            </Button>
            <Button disabled={!admissionId} onClick={() => setConfirm(true)}>
              Save
            </Button>
          </Group>
        )}
      </Stack>
    </Modal>
  )
}

import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  ScrollArea,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Tooltip,
  UnstyledButton,
  Autocomplete,
} from '@mantine/core'
import { IconCalendarSearch, IconCheck, IconPencil, IconX } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { approveBooking, cancelBooking, createBooking, rescheduleBooking } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { useAdmission } from '@/features/ipd/queries'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { addDays, formatDay, todayIST } from '@/lib/dates'
import type { PatientBrief } from '@/types/opd'
import { OT_STATUS_COLORS, OT_STATUS_LABELS, type BookedPatient, type BookingInput, type OtView, type SlotCell, type SlotState } from '@/types/ot'
import { ANAESTHESIA_TYPES, otCasePath } from './otLib'
import { useOtBookings, useOtContext, useOtMutation, useOtSlots } from './queries'

const SLOT_COLORS: Record<SlotState | 'selected', string> = {
  available: 'var(--mantine-color-green-6)',
  booked: 'var(--mantine-color-yellow-3)',
  approved: 'var(--mantine-color-violet-3)',
  reserved: 'var(--mantine-color-blue-1)',
  expired: 'var(--mantine-color-gray-4)',
  selected: 'var(--mantine-color-pink-6)',
}
const SLOT_LABELS: Record<SlotState | 'selected', string> = { available: 'Available', booked: 'Booked', approved: 'Approved', reserved: 'Kept for a surgeon', expired: 'Expired', selected: 'Selected' }

export interface PickedSlot {
  theatreId: string
  theatre: string
  date: string
  startTime: string
  endTime: string
}

/** The day's slots, theatre by theatre; pick one slot or a run of slots in one theatre. */
export function SlotPicker({ date, doctorId, ignoreBookingNo, onPick, onClose }: { date: string; doctorId?: string; ignoreBookingNo?: string; onPick: (s: PickedSlot) => void; onClose: () => void }) {
  const [day, setDay] = useState(date)
  const { data, isFetching } = useOtSlots(day, doctorId)
  const [sel, setSel] = useState<{ theatreId: string; from: number; to: number } | null>(null)
  const free = (c: SlotCell) => c.state === 'available' || (!!ignoreBookingNo && c.bookingNo === ignoreBookingNo)
  const click = (theatreId: string, i: number) => {
    const t = data?.theatres.find((x) => x.id === theatreId)
    if (!t || !free(t.slots[i]!)) return
    if (sel && sel.theatreId === theatreId && (i === sel.to + 1 || i === sel.from - 1)) setSel({ theatreId, from: Math.min(sel.from, i), to: Math.max(sel.to, i) })
    else if (sel && sel.theatreId === theatreId && i >= sel.from && i <= sel.to)
      setSel(i === sel.to && sel.to > sel.from ? { ...sel, to: i - 1 } : i === sel.from && sel.to > sel.from ? { ...sel, from: i + 1 } : null)
    else setSel({ theatreId, from: i, to: i })
  }
  const t = sel ? data?.theatres.find((x) => x.id === sel.theatreId) : undefined
  return (
    <Modal opened onClose={onClose} title="Available OT slots" size="xl">
      <Stack gap="sm">
        <Group>
          <TextInput type="date" label="OT date" value={day} min={todayIST()} onChange={(e) => (setDay(e.currentTarget.value), setSel(null))} />
          {isFetching && <Text size="sm">Loading…</Text>}
        </Group>
        {!data?.theatres.length && !isFetching && <Alert color="yellow">No OT is set up. Add theatres in OT master.</Alert>}
        <ScrollArea h={420}>
          <SimpleGrid cols={Math.max(1, data?.theatres.length ?? 1)} spacing="xs">
            {(data?.theatres ?? []).map((th) => (
              <Stack key={th.id} gap={4}>
                <Text fw={700} ta="center">
                  {th.name}
                </Text>
                {th.slots.map((c, i) => {
                  const selected = !!sel && sel.theatreId === th.id && i >= sel.from && i <= sel.to
                  const state: SlotState | 'selected' = selected ? 'selected' : free(c) ? 'available' : c.state
                  const tip = c.label ?? (c.reservedFor ? `Kept for ${c.reservedFor}` : SLOT_LABELS[state])
                  return (
                    <Tooltip key={c.start} label={tip} withArrow openDelay={300}>
                      <UnstyledButton
                        onClick={() => click(th.id, i)}
                        aria-label={`${th.name} ${c.start} ${SLOT_LABELS[state]}`}
                        style={{
                          background: SLOT_COLORS[state],
                          color: state === 'available' || state === 'selected' ? 'white' : 'var(--mantine-color-dark-6)',
                          borderRadius: 4,
                          padding: '2px 4px',
                          textAlign: 'center',
                          fontSize: 12,
                          cursor: free(c) ? 'pointer' : 'not-allowed',
                        }}
                      >
                        {c.start}–{c.end}
                      </UnstyledButton>
                    </Tooltip>
                  )
                })}
              </Stack>
            ))}
          </SimpleGrid>
        </ScrollArea>
        <Group gap="md">
          {(Object.keys(SLOT_LABELS) as (SlotState | 'selected')[]).map((k) => (
            <Group key={k} gap={4}>
              <div style={{ width: 14, height: 14, borderRadius: 3, background: SLOT_COLORS[k] }} />
              <Text size="xs">{SLOT_LABELS[k]}</Text>
            </Group>
          ))}
        </Group>
        <Group justify="space-between">
          <Text size="sm">{sel && t ? `${t.name}: ${t.slots[sel.from]!.start}–${t.slots[sel.to]!.end} on ${formatDay(day)}` : 'Click a green slot; click the next one to make it longer.'}</Text>
          <Group>
            <Button variant="default" onClick={onClose}>
              Close
            </Button>
            <Button disabled={!sel || !t} onClick={() => sel && t && onPick({ theatreId: t.id, theatre: t.name, date: day, startTime: t.slots[sel.from]!.start, endTime: t.slots[sel.to]!.end })}>
              Select
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  )
}

type PatientMode = 'registered' | 'new'
const blankPatient: BookedPatient = { name: '', ageText: '', gender: 'male', mobile: '', address: '' }

/** OT booking / request (22-Dec): patient, surgeon, surgery and the OT slot; then the list to approve, reschedule or cancel. */
export function OtBookingPage() {
  const [params, setParams] = useSearchParams()
  const admissionId = params.get('admissionId') ?? undefined
  const { data: adm } = useAdmission(admissionId)
  const { data: ctx } = useOtContext()
  const canCreate = useCan('ot.booking.create')
  const [mode, setMode] = useState<PatientMode>('registered')
  const [patient, setPatient] = useState<PatientBrief | null>(null)
  const [booked, setBooked] = useState<BookedPatient>(blankPatient)
  const [surgeonId, setSurgeonId] = useState<string | null>(null)
  const [serviceId, setServiceId] = useState<string | null>(null)
  const [procedure, setProcedure] = useState('')
  const [anaesthetist, setAnaesthetist] = useState('')
  const [anaesthesia, setAnaesthesia] = useState('General')
  const [remarks, setRemarks] = useState('')
  const [date, setDate] = useState(addDays(todayIST(), 1))
  const [slot, setSlot] = useState<PickedSlot | null>(null)
  const [picking, setPicking] = useState(false)
  const m = useOtMutation(createBooking)
  const surgeon = surgeonId ?? adm?.doctorId ?? null
  const patientOk = admissionId ? !!adm : mode === 'registered' ? !!patient : booked.name.trim().length >= 2 && !!booked.ageText.trim() && /^\d{10}$/.test(booked.mobile)
  const ok = canCreate && patientOk && !!surgeon && procedure.trim().length >= 2 && !!slot
  const reset = () => {
    setPatient(null)
    setBooked(blankPatient)
    setServiceId(null)
    setProcedure('')
    setRemarks('')
    setSlot(null)
    if (admissionId) setParams(new URLSearchParams(), { replace: true })
  }
  const save = () => {
    const body: BookingInput = {
      ...(admissionId ? { admissionId } : mode === 'registered' ? { patientId: patient!.id } : { bookedPatient: { ...booked, name: booked.name.trim() } }),
      theatreId: slot!.theatreId,
      date: slot!.date,
      startTime: slot!.startTime,
      endTime: slot!.endTime,
      serviceId,
      procedure: procedure.trim(),
      surgeonId: surgeon!,
      anaesthetist,
      anaesthesia,
      remarks,
    }
    m.mutate(body, {
      onSuccess: (b) => {
        notifySaved(`${b.bookingNo}: ${b.theatre} ${formatDay(b.date)} ${b.startTime}–${b.endTime} requested. The OT manager approves it.`)
        reset()
      },
      onError: (e) => showApiError(e),
    })
  }
  return (
    <Stack gap="lg">
      <PageHeader title="OT booking" />
      {canCreate && (
        <Card withBorder radius="md">
          <Stack gap="sm">
            <Text fw={600}>Patient details</Text>
            {admissionId ? (
              <Text size="sm">{adm ? `${adm.patient.name} · ${adm.patient.uhid} · IPD ${adm.ipdNo} · ${adm.bed?.label ?? ''}` : 'Loading the admission…'}</Text>
            ) : (
              <>
                <SegmentedControl
                  value={mode}
                  onChange={(v) => setMode(v as PatientMode)}
                  data={[
                    { value: 'registered', label: 'Registered patient (UHID)' },
                    { value: 'new', label: 'Not registered yet' },
                  ]}
                  w="fit-content"
                />
                {mode === 'registered' &&
                  (patient ? (
                    <Group>
                      <Text size="sm" fw={600}>
                        {patient.name} · {patient.uhid} · {patient.mobile}
                      </Text>
                      <Button size="xs" variant="subtle" onClick={() => setPatient(null)}>
                        Change
                      </Button>
                    </Group>
                  ) : (
                    <PatientPicker onPick={setPatient} />
                  ))}
                {mode === 'new' && (
                  <SimpleGrid cols={{ base: 1, sm: 3 }}>
                    <TextInput label="Patient name" withAsterisk value={booked.name} onChange={(e) => setBooked({ ...booked, name: e.currentTarget.value })} />
                    <TextInput label="Age" withAsterisk placeholder="e.g. 45 Y" value={booked.ageText} onChange={(e) => setBooked({ ...booked, ageText: e.currentTarget.value })} />
                    <Select
                      label="Gender"
                      data={[
                        { value: 'male', label: 'Male' },
                        { value: 'female', label: 'Female' },
                        { value: 'other', label: 'Others' },
                      ]}
                      value={booked.gender}
                      onChange={(v) => setBooked({ ...booked, gender: (v as BookedPatient['gender']) ?? 'male' })}
                    />
                    <TextInput label="Contact no." withAsterisk value={booked.mobile} onChange={(e) => setBooked({ ...booked, mobile: e.currentTarget.value.replace(/\D/g, '').slice(0, 10) })} />
                    <TextInput label="Address" value={booked.address} onChange={(e) => setBooked({ ...booked, address: e.currentTarget.value })} />
                  </SimpleGrid>
                )}
              </>
            )}
            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              <Select
                label="Doctor (surgeon)"
                withAsterisk
                data={(ctx?.surgeons ?? []).map((d) => ({ value: d.id, label: d.name }))}
                value={surgeon}
                onChange={(v) => (setSurgeonId(v), setSlot(null))}
                searchable
              />
              <Select
                label="Surgery (charge)"
                data={(ctx?.services ?? []).map((s) => ({ value: s.id, label: s.name }))}
                value={serviceId}
                onChange={(v) => {
                  setServiceId(v)
                  const s = ctx?.services.find((x) => x.id === v)
                  if (s && !procedure.trim()) setProcedure(s.name)
                }}
                searchable
                clearable
                placeholder="No charge"
              />
              <TextInput label="Surgery / procedure" withAsterisk value={procedure} onChange={(e) => setProcedure(e.currentTarget.value)} />
              <TextInput label="Anaesthetist" value={anaesthetist} onChange={(e) => setAnaesthetist(e.currentTarget.value)} />
              <Autocomplete label="Anaesthesia" data={ANAESTHESIA_TYPES} value={anaesthesia} onChange={setAnaesthesia} />
              <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
            </SimpleGrid>
            <Group align="flex-end">
              <TextInput type="date" label="Slot date" value={date} min={todayIST()} onChange={(e) => (setDate(e.currentTarget.value), setSlot(null))} />
              <Button variant="light" leftSection={<IconCalendarSearch size={16} />} disabled={!surgeon} onClick={() => setPicking(true)}>
                Get available OT slots
              </Button>
              {slot && (
                <Badge size="lg" color="pink" variant="light" rightSection={<IconX size={12} style={{ cursor: 'pointer' }} onClick={() => setSlot(null)} />}>
                  {slot.theatre}: {slot.startTime}–{slot.endTime} on {formatDay(slot.date)}
                </Badge>
              )}
            </Group>
            <Group justify="flex-end">
              <Button disabled={!ok} loading={m.isPending} onClick={save}>
                Save
              </Button>
            </Group>
          </Stack>
        </Card>
      )}
      <BookingList />
      {picking && surgeon && (
        <SlotPicker
          date={date}
          doctorId={surgeon}
          onPick={(s) => {
            setSlot(s)
            setDate(s.date)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </Stack>
  )
}

/** The bookings: confirmed, cancelled, rescheduled, waiting approval. */
function BookingList() {
  const [from, setFrom] = useState(todayIST())
  const [to, setTo] = useState(addDays(todayIST(), 6))
  const [status, setStatus] = useState<string>('all')
  const [q, setQ] = useState('')
  const { data } = useOtBookings({ from, to, status: status as 'all', q })
  const can = {
    edit: useCan('ot.booking.edit'),
    approve: useCan('ot.booking.approve'),
    cancel: useCan('ot.booking.cancel'),
    open: useCan(['ot.patients.view', 'ot.flowsheet.view', 'ot.notes.view', 'ot.anaesthesia.view']),
  }
  const [edit, setEdit] = useState<OtView | null>(null)
  const [cancel, setCancel] = useState<OtView | null>(null)
  const approve = useOtMutation((id: string) => approveBooking(id))
  const nav = useNavigate()
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" gap="sm" align="flex-end">
        <TextInput label="Search" placeholder="OT No., patient, UHID, IPD No." value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        <TextInput type="date" label="From date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <TextInput type="date" label="To date" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        <Select
          label="Status"
          value={status}
          onChange={(v) => setStatus(v ?? 'all')}
          data={[
            { value: 'all', label: 'All' },
            { value: 'requested', label: 'Waiting approval' },
            { value: 'scheduled', label: 'Confirmed' },
            { value: 'received', label: 'Received' },
            { value: 'done', label: 'Done' },
            { value: 'cancelled', label: 'Cancelled' },
          ]}
        />
      </Group>
      <ScrollArea>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>OT No.</Table.Th>
              <Table.Th>OT</Table.Th>
              <Table.Th>Surgery date</Table.Th>
              <Table.Th>Time</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Doctor</Table.Th>
              <Table.Th>Surgery</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((b) => (
              <Table.Tr key={b.id}>
                <Table.Td>{b.bookingNo}</Table.Td>
                <Table.Td>{b.theatre}</Table.Td>
                <Table.Td>{formatDay(b.date)}</Table.Td>
                <Table.Td>
                  {b.startTime}–{b.endTime}
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{b.patient.name}</Text>
                  <Text size="xs" c="dimmed">
                    {[b.patient.uhid || 'No UHID yet', b.ipdNo].filter(Boolean).join(' · ')}
                  </Text>
                </Table.Td>
                <Table.Td>{b.surgeonName}</Table.Td>
                <Table.Td>{b.procedure}</Table.Td>
                <Table.Td>
                  <Badge color={OT_STATUS_COLORS[b.status]}>{OT_STATUS_LABELS[b.status]}</Badge>
                  {b.rescheduleCount > 0 && b.status !== 'cancelled' && (
                    <Badge color="yellow" variant="outline" ml={4}>
                      Rescheduled
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    {can.edit && (b.status === 'requested' || b.status === 'scheduled') && (
                      <Button size="xs" variant="subtle" leftSection={<IconPencil size={14} />} onClick={() => setEdit(b)}>
                        Edit
                      </Button>
                    )}
                    {can.approve && b.status === 'requested' && (
                      <Button
                        size="xs"
                        variant="light"
                        color="teal"
                        leftSection={<IconCheck size={14} />}
                        loading={approve.isPending && approve.variables === b.id}
                        onClick={() => approve.mutate(b.id, { onSuccess: (x) => notifySaved(`${x.bookingNo} approved.`), onError: (e) => showApiError(e) })}
                      >
                        Approve
                      </Button>
                    )}
                    {can.cancel && ['requested', 'scheduled', 'received'].includes(b.status) && (
                      <Button size="xs" variant="subtle" color="red" onClick={() => setCancel(b)}>
                        Cancel
                      </Button>
                    )}
                    {can.open && (b.status === 'received' || b.status === 'done') && (
                      <Button size="xs" variant="subtle" onClick={() => nav(otCasePath(b.id))}>
                        Open
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      {!data?.length && (
        <Text c="dimmed" size="sm" p="md">
          No bookings in these dates.
        </Text>
      )}
      {edit && <RescheduleModal b={edit} onClose={() => setEdit(null)} />}
      {cancel && <CancelBookingModal b={cancel} onClose={() => setCancel(null)} />}
    </Card>
  )
}

/** Edit (reschedule): the OT manager moves the slot or changes the surgery details. */
export function RescheduleModal({ b, onClose }: { b: OtView; onClose: () => void }) {
  const { data: ctx } = useOtContext()
  const [f, setF] = useState({ surgeonId: b.surgeonId ?? '', serviceId: b.serviceId, procedure: b.procedure, anaesthetist: b.anaesthetist, anaesthesia: b.anaesthesia, remarks: b.remarks, reason: '' })
  const [slot, setSlot] = useState<PickedSlot>({ theatreId: b.theatreId ?? '', theatre: b.theatre, date: b.date, startTime: b.startTime, endTime: b.endTime })
  const [picking, setPicking] = useState(false)
  const m = useOtMutation(() => rescheduleBooking(b.id, { ...f, theatreId: slot.theatreId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime }))
  const moved = useMemo(() => slot.date !== b.date || slot.startTime !== b.startTime || slot.theatreId !== b.theatreId, [slot, b])
  return (
    <Modal opened onClose={onClose} title={`Edit / reschedule ${b.bookingNo}: ${b.patient.name}`} size="lg">
      <Stack gap="sm">
        <Group>
          <Badge size="lg" variant="light" color={moved ? 'pink' : 'gray'}>
            {slot.theatre}: {slot.startTime}–{slot.endTime} on {formatDay(slot.date)}
          </Badge>
          <Button size="xs" variant="light" leftSection={<IconCalendarSearch size={14} />} onClick={() => setPicking(true)}>
            Change slot
          </Button>
        </Group>
        <Group grow>
          <Select
            label="Doctor (surgeon)"
            data={(ctx?.surgeons ?? []).map((d) => ({ value: d.id, label: d.name }))}
            value={f.surgeonId || null}
            onChange={(v) => setF({ ...f, surgeonId: v ?? '' })}
            searchable
          />
          <Select
            label="Surgery (charge)"
            data={(ctx?.services ?? []).map((s) => ({ value: s.id, label: s.name }))}
            value={f.serviceId}
            onChange={(v) => setF({ ...f, serviceId: v })}
            searchable
            clearable
          />
        </Group>
        <TextInput label="Surgery / procedure" value={f.procedure} onChange={(e) => setF({ ...f, procedure: e.currentTarget.value })} />
        <Group grow>
          <TextInput label="Anaesthetist" value={f.anaesthetist} onChange={(e) => setF({ ...f, anaesthetist: e.currentTarget.value })} />
          <Autocomplete label="Anaesthesia" data={ANAESTHESIA_TYPES} value={f.anaesthesia} onChange={(v) => setF({ ...f, anaesthesia: v })} />
        </Group>
        <TextInput label="Remarks" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
        {moved && <TextInput label="Reason for rescheduling" value={f.reason} onChange={(e) => setF({ ...f, reason: e.currentTarget.value })} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={!f.surgeonId || f.procedure.trim().length < 2}
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: (x) => {
                  notifySaved(`${x.bookingNo} saved.`)
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
      {picking && (
        <SlotPicker
          date={slot.date}
          doctorId={f.surgeonId}
          ignoreBookingNo={b.bookingNo}
          onPick={(s) => {
            setSlot(s)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </Modal>
  )
}

export function CancelBookingModal({ b, onClose }: { b: OtView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useOtMutation((r: string) => cancelBooking(b.id, r))
  return (
    <Modal opened onClose={onClose} title={`Cancel ${b.bookingNo}`}>
      <Stack gap="sm">
        <Text size="sm">
          {b.patient.name}: {b.procedure}, {b.theatre} {formatDay(b.date)} {b.startTime}–{b.endTime}
        </Text>
        <Textarea label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(reason.trim(), {
                onSuccess: () => {
                  notifySaved(`${b.bookingNo} cancelled.`)
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Cancel booking
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

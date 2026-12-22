import { Alert, Badge, Button, Card, Grid, Group, Modal, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconBedFlat, IconPrinter, IconTicket } from '@tabler/icons-react'
import { useState, type CSSProperties } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { cancelRoomBooking, createRoomBooking, editAdmissionDates, issueVisitPass, rescheduleRoomBooking, returnVisitPass } from '@/api/hospital'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { useAdmissions, useIpdContext } from '@/features/ipd/queries'
import { PatientBadge } from '@/features/opd/PatientBadge'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { addDays, formatDate, formatDateTime, formatDay, todayIST } from '@/lib/dates'
import type { RoomBookingView } from '@/types/hospital'
import { BOOKING_STATUS, bookingSlipPath, visitPassPath } from './hospitalLib'
import { ADMISSION_TYPE_LABELS, type AdmissionType, type AdmissionView } from '@/types/ipd'
import type { PatientBrief } from '@/types/opd'
import { useAdmissionOrders, useHsMutation, useRoomBooking, useRoomBookings, useTracker, useVisitPass, useVisitPasses } from './queries'

const openPrint = (path: string) => window.open(`${path}?autoprint=1`, '_blank', 'noopener')

/** Wards (not casualty) from the IPD context's beds. */
function useWards() {
  const { data: ctx } = useIpdContext()
  const beds = (ctx?.beds ?? []).filter((b) => !b.casualtyWard)
  const wards = [...new Map(beds.map((b) => [b.wardId, b.wardName])).entries()].map(([value, label]) => ({ value, label }))
  return { ctx, beds, wards }
}

// ---------------------------------------------------------------- advance room booking

/** Advance room booking (billing manual): book a ward / bed for a planned admission; admit from the booking on the day. */
export function RoomBookingPage() {
  const canCreate = useCan('ipd.roomBooking.create')
  const canCancel = useCan('ipd.roomBooking.cancel')
  const canAdmit = useCan('ipd.admission.create')
  const [status, setStatus] = useState<'booked' | 'all' | 'expired' | 'admitted' | 'cancelled'>('booked')
  const [from, setFrom] = useState(addDays(todayIST(), -7))
  const [to, setTo] = useState(addDays(todayIST(), 60))
  const [q, setQ] = useState('')
  const { data } = useRoomBookings({ status, from, to, q })
  const [modal, setModal] = useState<{ kind: 'new' } | { kind: 'move' | 'cancel'; b: RoomBookingView } | null>(null)
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader
        title="Advance room booking"
        actions={
          canCreate ? (
            <Button leftSection={<IconBedFlat size={16} />} onClick={() => setModal({ kind: 'new' })}>
              Book a room
            </Button>
          ) : undefined
        }
      />
      <Group align="flex-end">
        <SegmentedControl
          value={status}
          onChange={(v) => setStatus(v as typeof status)}
          data={[
            { value: 'booked', label: 'Confirmed' },
            { value: 'expired', label: 'Expired' },
            { value: 'admitted', label: 'Admitted' },
            { value: 'cancelled', label: 'Cancelled' },
            { value: 'all', label: 'All' },
          ]}
          aria-label="Booking status"
        />
        <TextInput type="date" label="From" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <TextInput type="date" label="To" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        <TextInput label="Search" placeholder="Booking No., UHID, name, mobile" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Booking</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Admission</Table.Th>
              <Table.Th>Ward / bed</Table.Th>
              <Table.Th>Doctor</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((b) => (
              <Table.Tr key={b.id}>
                <Table.Td>
                  <Text ff="monospace" size="sm">
                    {b.bookingNo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {b.createdByName}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{b.patient.name}</Text>
                  <Text size="xs" c="dimmed">
                    {b.patient.uhid} · {b.patient.mobile}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {formatDay(b.admissionDate)} {b.admissionTime}
                  <Text size="xs" c="dimmed">
                    {ADMISSION_TYPE_LABELS[b.admissionType]}
                    {b.rescheduleCount ? ` · rescheduled ${b.rescheduleCount}×` : ''}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {b.wardName}
                  {b.bedNo ? ` / Bed ${b.bedNo}` : ''}
                </Table.Td>
                <Table.Td>{b.doctorName}</Table.Td>
                <Table.Td>
                  <Badge color={BOOKING_STATUS[b.status].color}>{BOOKING_STATUS[b.status].label}</Badge>
                </Table.Td>
                <Table.Td>
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    <Button size="xs" variant="subtle" leftSection={<IconPrinter size={14} />} onClick={() => openPrint(bookingSlipPath(b.id))}>
                      Slip
                    </Button>
                    {(b.status === 'booked' || b.status === 'expired') && canAdmit && (
                      <Button size="xs" variant="light" onClick={() => nav(`/ipd/admission?booking=${b.id}`)}>
                        Admit
                      </Button>
                    )}
                    {(b.status === 'booked' || b.status === 'expired') && canCreate && (
                      <Button size="xs" variant="subtle" onClick={() => setModal({ kind: 'move', b })}>
                        Reschedule
                      </Button>
                    )}
                    {(b.status === 'booked' || b.status === 'expired') && canCancel && (
                      <Button size="xs" variant="subtle" color="red" onClick={() => setModal({ kind: 'cancel', b })}>
                        Cancel
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No bookings.
          </Text>
        )}
      </Card>
      {modal?.kind === 'new' && <BookingModal onClose={() => setModal(null)} />}
      {modal?.kind === 'move' && <BookingModal b={modal.b} onClose={() => setModal(null)} />}
      {modal?.kind === 'cancel' && <CancelBooking b={modal.b} onClose={() => setModal(null)} />}
    </Stack>
  )
}

function BookingModal({ b, onClose }: { b?: RoomBookingView; onClose: () => void }) {
  const { ctx, beds, wards } = useWards()
  const [patient, setPatient] = useState<PatientBrief | null>(null)
  const [f, setF] = useState({
    admissionDate: b?.admissionDate ?? addDays(todayIST(), 1),
    admissionTime: b?.admissionTime ?? '10:00',
    admissionType: (b?.admissionType ?? 'planned') as AdmissionType,
    wardId: b?.wardId ?? (null as string | null),
    bedId: b?.bedId ?? (null as string | null),
    doctorId: b?.doctorId ?? (null as string | null),
    payerId: b?.payerId ?? 'cash',
    referredSource: b?.referredSource ?? '',
    reason: b?.reason ?? '',
    moveReason: '',
  })
  const create = useHsMutation(createRoomBooking)
  const move = useHsMutation((v: Parameters<typeof rescheduleRoomBooking>[1]) => rescheduleRoomBooking(b!.id, v))
  const ok = (b || patient) && f.wardId && f.admissionDate && f.admissionTime
  const save = () => {
    const done = {
      onSuccess: (r: RoomBookingView) => (notifySaved(`${r.bookingNo}: ${r.patient.name}, ${formatDay(r.admissionDate)} ${r.admissionTime}.`), onClose()),
      onError: (e: unknown) => showApiError(e),
    }
    if (b) move.mutate({ admissionDate: f.admissionDate, admissionTime: f.admissionTime, wardId: f.wardId!, bedId: f.bedId, reason: f.moveReason }, done)
    else
      create.mutate(
        {
          patientId: patient!.id,
          admissionDate: f.admissionDate,
          admissionTime: f.admissionTime,
          admissionType: f.admissionType,
          wardId: f.wardId!,
          bedId: f.bedId,
          doctorId: f.doctorId,
          payerId: f.payerId,
          referredSource: f.referredSource,
          reason: f.reason,
        },
        done,
      )
  }
  const wardBeds = beds.filter((x) => x.wardId === f.wardId).map((x) => ({ value: x.id, label: `${x.roomName} ${x.roomNo} · Bed ${x.bedNo}${x.occupant ? ' (occupied now)' : ''}` }))
  return (
    <Modal opened onClose={onClose} title={b ? `Reschedule ${b.bookingNo}: ${b.patient.name}` : 'Advance room booking'} size="lg">
      <Stack gap="sm">
        {!b &&
          (patient ? (
            <Group justify="space-between">
              <PatientBadge patient={patient} />
              <Button size="xs" variant="subtle" onClick={() => setPatient(null)}>
                Change
              </Button>
            </Group>
          ) : (
            <PatientPicker onPick={setPatient} autoFocus placeholder="Search the patient: UHID, mobile or name" />
          ))}
        <Grid gap="sm">
          <Grid.Col span={4}>
            <TextInput type="date" label="Admission date" withAsterisk min={todayIST()} value={f.admissionDate} onChange={(e) => setF({ ...f, admissionDate: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={4}>
            <TextInput type="time" label="Time" withAsterisk value={f.admissionTime} onChange={(e) => setF({ ...f, admissionTime: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Select
              label="Admission type"
              disabled={!!b}
              data={(['planned', 'emergency', 'daycare'] as const).map((v) => ({ value: v, label: ADMISSION_TYPE_LABELS[v] }))}
              value={f.admissionType}
              onChange={(v) => setF({ ...f, admissionType: (v ?? 'planned') as AdmissionType })}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={6}>
            <Select label="Ward" withAsterisk data={wards} value={f.wardId} onChange={(v) => setF({ ...f, wardId: v, bedId: null })} />
          </Grid.Col>
          <Grid.Col span={6}>
            <Select label="Bed (optional)" data={wardBeds} value={f.bedId} onChange={(v) => setF({ ...f, bedId: v })} clearable searchable disabled={!f.wardId} />
          </Grid.Col>
          {!b && (
            <>
              <Grid.Col span={6}>
                <Select label="Doctor" data={(ctx?.doctors ?? []).map((d) => ({ value: d.id, label: d.name }))} value={f.doctorId} onChange={(v) => setF({ ...f, doctorId: v })} clearable searchable />
              </Grid.Col>
              <Grid.Col span={6}>
                <Select
                  label="Billing category / panel"
                  data={[{ value: 'cash', label: 'Cash (self-pay)' }, ...(ctx?.panels ?? []).map((p) => ({ value: p.id, label: p.name }))]}
                  value={f.payerId}
                  onChange={(v) => setF({ ...f, payerId: v ?? 'cash' })}
                  allowDeselect={false}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <TextInput label="Referred source" value={f.referredSource} onChange={(e) => setF({ ...f, referredSource: e.currentTarget.value })} />
              </Grid.Col>
              <Grid.Col span={6}>
                <TextInput label="Reason for admission" value={f.reason} onChange={(e) => setF({ ...f, reason: e.currentTarget.value })} />
              </Grid.Col>
            </>
          )}
          {b && (
            <Grid.Col span={12}>
              <TextInput label="Reason for the change" value={f.moveReason} onChange={(e) => setF({ ...f, moveReason: e.currentTarget.value })} />
            </Grid.Col>
          )}
        </Grid>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button disabled={!ok} loading={create.isPending || move.isPending} onClick={save}>
            {b ? 'Reschedule' : 'Book'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function CancelBooking({ b, onClose }: { b: RoomBookingView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useHsMutation(() => cancelRoomBooking(b.id, reason))
  return (
    <Modal opened onClose={onClose} title={`Cancel ${b.bookingNo}`}>
      <Stack gap="sm">
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
        <Group justify="flex-end">
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={m.isPending}
            onClick={() => m.mutate(undefined, { onSuccess: () => (notifySaved('Booking cancelled.'), onClose()), onError: (e) => showApiError(e) })}
          >
            Cancel booking
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** The booking an admission is made from (admit page, ?booking=). */
export function BookingNote({ id }: { id: string }) {
  const { data: b } = useRoomBooking(id)
  if (!b) return null
  return (
    <Alert color="blue" p="xs">
      Admitting from booking {b.bookingNo}: {formatDay(b.admissionDate)} {b.admissionTime}, {b.wardName}
      {b.bedNo ? ` bed ${b.bedNo}` : ''}
      {b.reason ? ` · ${b.reason}` : ''}.
    </Alert>
  )
}

// ---------------------------------------------------------------- visit pass

/** IPD visit pass (billing manual): a pass for an attendant, printed for the gate; taken back when they leave. */
export function VisitPassTab({ a }: { a: AdmissionView }) {
  const canCreate = useCan('ipd.visitPass.create')
  const { data } = useVisitPasses(a.id)
  const [f, setF] = useState({ visitorName: '', relation: '', mobile: '' })
  const issue = useHsMutation(() => issueVisitPass(a.id, f))
  const back = useHsMutation((id: string) => returnVisitPass(id))
  const open = a.status === 'admitted' || a.status === 'dischargeAdvised'
  const out = (data ?? []).filter((p) => !p.returnedAt).length
  return (
    <Stack gap="md">
      {canCreate && open && (
        <Group align="flex-end">
          <TextInput label="Visitor name" withAsterisk value={f.visitorName} onChange={(e) => setF({ ...f, visitorName: e.currentTarget.value })} />
          <TextInput label="Relation" value={f.relation} onChange={(e) => setF({ ...f, relation: e.currentTarget.value })} />
          <TextInput label="Mobile" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.currentTarget.value.replace(/\D/g, '').slice(0, 10) })} />
          <Button
            leftSection={<IconTicket size={16} />}
            disabled={f.visitorName.trim().length < 2 || out >= 2}
            loading={issue.isPending}
            onClick={() =>
              issue.mutate(undefined, {
                onSuccess: (p) => {
                  notifySaved(`Visit pass ${p.passNo} for ${p.visitorName}.`)
                  setF({ visitorName: '', relation: '', mobile: '' })
                  openPrint(visitPassPath(p.id))
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Issue pass
          </Button>
          <Text size="xs" c="dimmed">
            {out} of 2 passes out
          </Text>
        </Group>
      )}
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Pass</Table.Th>
            <Table.Th>Visitor</Table.Th>
            <Table.Th>Issued</Table.Th>
            <Table.Th>Returned</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(data ?? []).map((p) => (
            <Table.Tr key={p.id}>
              <Table.Td ff="monospace">{p.passNo}</Table.Td>
              <Table.Td>
                {p.visitorName}
                {p.relation ? ` (${p.relation})` : ''} {p.mobile}
              </Table.Td>
              <Table.Td>
                {formatDateTime(p.issuedAt)} · {p.issuedByName}
              </Table.Td>
              <Table.Td>{p.returnedAt ? `${formatDateTime(p.returnedAt)} · ${p.returnedByName ?? ''}` : <Badge color="orange">Out</Badge>}</Table.Td>
              <Table.Td>
                <Group gap={4} justify="flex-end">
                  <Button size="xs" variant="subtle" onClick={() => openPrint(visitPassPath(p.id))}>
                    Print
                  </Button>
                  {!p.returnedAt && canCreate && (
                    <Button size="xs" variant="light" loading={back.isPending} onClick={() => back.mutate(p.id, { onError: (e) => showApiError(e) })}>
                      Returned
                    </Button>
                  )}
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!data?.length && (
        <Text size="sm" c="dimmed">
          No visit passes.
        </Text>
      )}
    </Stack>
  )
}

// ---------------------------------------------------------------- tools: admit / discharge dates

const DISCHARGE_TYPES = [
  { value: 'normal', label: 'Discharged (normal)' },
  { value: 'lama', label: 'LAMA' },
  { value: 'referred', label: 'Referred' },
  { value: 'absconded', label: 'Absconded' },
  { value: 'expired', label: 'Expired' },
]
const localOf = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16) : '')

/** Tools (billing manual): correct an admission's admit / discharge time or discharge type, with the reason. */
export function IpdToolsPage() {
  const [q, setQ] = useState('')
  const { data } = useAdmissions({ status: 'all', q })
  const [pick, setPick] = useState<string | null>(null)
  const row = data?.find((a) => a.id === pick)
  return (
    <Stack gap="lg">
      <PageHeader title="IPD tools: admit / discharge date" />
      <Card withBorder radius="md">
        <Stack gap="sm">
          <TextInput label="Find the admission" placeholder="IPD No., UHID or name" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
          <Select
            label="Admission"
            searchable
            data={(data ?? []).map((a) => ({ value: a.id, label: `${a.ipdNo} · ${a.patient.name} (${a.patient.uhid}) · ${a.statusLabel}` }))}
            value={pick}
            onChange={setPick}
          />
        </Stack>
      </Card>
      {row && <DatesCard key={row.id} id={row.id} admittedAt={row.admittedAt} dischargedAt={row.dischargedAt} status={row.status} />}
    </Stack>
  )
}

function DatesCard({ id, admittedAt, dischargedAt, status }: { id: string; admittedAt: string; dischargedAt: string | null; status: string }) {
  const [f, setF] = useState({ admittedAt: localOf(admittedAt), dischargedAt: localOf(dischargedAt), dischargeType: null as string | null, reason: '' })
  const m = useHsMutation(() =>
    editAdmissionDates(id, {
      ...(f.admittedAt !== localOf(admittedAt) ? { admittedAt: `${f.admittedAt}:00+05:30` } : {}),
      ...(dischargedAt && f.dischargedAt !== localOf(dischargedAt) ? { dischargedAt: `${f.dischargedAt}:00+05:30` } : {}),
      ...(f.dischargeType ? { dischargeType: f.dischargeType } : {}),
      reason: f.reason,
    }),
  )
  return (
    <Card withBorder radius="md">
      <Grid gap="sm">
        <Grid.Col span={4}>
          <TextInput type="datetime-local" label="Admitted at" value={f.admittedAt} onChange={(e) => setF({ ...f, admittedAt: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={4}>
          <TextInput type="datetime-local" label="Discharged at" disabled={status !== 'discharged'} value={f.dischargedAt} onChange={(e) => setF({ ...f, dischargedAt: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={4}>
          <Select label="Discharge type" placeholder="Unchanged" data={DISCHARGE_TYPES} value={f.dischargeType} onChange={(v) => setF({ ...f, dischargeType: v })} clearable />
        </Grid.Col>
        <Grid.Col span={12}>
          <Textarea label="Reason for the correction" withAsterisk value={f.reason} onChange={(e) => setF({ ...f, reason: e.currentTarget.value })} />
        </Grid.Col>
      </Grid>
      <Text size="xs" c="dimmed" mt="xs">
        The admission time cannot change once the final bill is made (the bed days would change). Every correction is kept in the admission history.
      </Text>
      <Group justify="flex-end" mt="sm">
        <Button disabled={f.reason.trim().length < 3} loading={m.isPending} onClick={() => m.mutate(undefined, { onSuccess: () => notifySaved('Dates corrected.'), onError: (e) => showApiError(e) })}>
          Save correction
        </Button>
      </Group>
    </Card>
  )
}

// ---------------------------------------------------------------- discharge tracker

const hm = (min: number) => `${Math.floor(min / 60)}h ${min % 60}m`
const Tick = ({ ok, text }: { ok: boolean; text?: string | null }) => (
  <Badge size="sm" color={ok ? 'teal' : 'gray'} variant={ok ? 'filled' : 'light'}>
    {ok ? (text ?? 'Done') : 'Pending'}
  </Badge>
)

/** Discharge tracker (billing manual): every advised discharge, step by step, with the time taken. */
export function DischargeTrackerPage() {
  const [status, setStatus] = useState<'open' | 'all'>('open')
  const [from, setFrom] = useState(addDays(todayIST(), -7))
  const [to, setTo] = useState(todayIST())
  const { data } = useTracker(status === 'open' ? { status } : { status, from, to })
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader title="Discharge tracker" />
      <Group align="flex-end">
        <SegmentedControl
          value={status}
          onChange={(v) => setStatus(v as 'open' | 'all')}
          data={[
            { value: 'open', label: 'In process' },
            { value: 'all', label: 'All (by advice date)' },
          ]}
          aria-label="Tracker filter"
        />
        {status === 'all' && (
          <>
            <TextInput type="date" label="From" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
            <TextInput type="date" label="To" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
          </>
        )}
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Intimation</Table.Th>
              <Table.Th>Pharmacy clearance</Table.Th>
              <Table.Th>Bill generated</Table.Th>
              <Table.Th>Bill paid</Table.Th>
              <Table.Th>Discharged</Table.Th>
              <Table.Th>TAT</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((r) => (
              <Table.Tr key={r.admissionId} style={{ cursor: 'pointer' }} onClick={() => nav(`/ipd/patients/${r.admissionId}`)}>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {r.patient.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {r.ipdNo} · {r.patient.uhid} · {r.bed}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{formatDateTime(r.advisedAt)}</Text>
                  <Text size="xs" c="dimmed">
                    {r.dischargeType} · {r.doctorName}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Tick ok={r.pharmacyClear} text="Clear" />
                </Table.Td>
                <Table.Td>
                  <Tick ok={!!r.billGeneratedAt} text={r.billNo} />
                </Table.Td>
                <Table.Td>
                  <Tick ok={r.billPaid} text="Paid" />
                </Table.Td>
                <Table.Td>{r.dischargedAt ? formatDateTime(r.dischargedAt) : <Tick ok={false} />}</Table.Td>
                <Table.Td>
                  <Text size="sm" c={r.delayed ? 'red' : undefined} fw={r.delayed ? 600 : undefined}>
                    {hm(r.tatMinutes)}
                    {r.delayed ? ' · delayed' : ''}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No discharges in process.
          </Text>
        )}
      </Card>
    </Stack>
  )
}

// ---------------------------------------------------------------- admission orders

/** Admission order list (billing manual): admissions in the period with what was ordered for each. */
export function AdmissionOrdersPage() {
  const [from, setFrom] = useState(addDays(todayIST(), -2))
  const [to, setTo] = useState(todayIST())
  const [q, setQ] = useState('')
  const { data } = useAdmissionOrders({ from, to, q })
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader title="Admission orders" />
      <Group align="flex-end">
        <TextInput type="date" label="From" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <TextInput type="date" label="To" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        <TextInput label="Search" placeholder="IPD No., UHID or name" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>IPD No.</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Doctor</Table.Th>
              <Table.Th>Admitted</Table.Th>
              <Table.Th>Investigations</Table.Th>
              <Table.Th>Medication orders</Table.Th>
              <Table.Th>Services</Table.Th>
              <Table.Th>Surgeries</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((r) => (
              <Table.Tr key={r.admissionId} style={{ cursor: 'pointer' }} onClick={() => nav(`/ipd/patients/${r.admissionId}`)}>
                <Table.Td ff="monospace">
                  {r.ipdNo}{' '}
                  {!r.open && (
                    <Badge size="xs" color="gray">
                      Closed
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  {r.patient.name}
                  <Text size="xs" c="dimmed">
                    {r.patient.uhid} · {r.patient.ageText} {r.patient.gender}
                  </Text>
                </Table.Td>
                <Table.Td>{r.doctorName}</Table.Td>
                <Table.Td>{formatDateTime(r.admittedAt)}</Table.Td>
                <Table.Td>{r.investigations}</Table.Td>
                <Table.Td>{r.medicationOrders}</Table.Td>
                <Table.Td>{r.services}</Table.Td>
                <Table.Td>{r.surgeries}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No admissions in the period.
          </Text>
        )}
      </Card>
    </Stack>
  )
}

// ---------------------------------------------------------------- prints

const cell: CSSProperties = { border: '1px solid #555', padding: '4px 6px', verticalAlign: 'top' }
const head: CSSProperties = { ...cell, fontWeight: 700, background: '#f1f3f5', width: '22%' }

/** Advance room booking slip, for the patient. */
export function RoomBookingSlip() {
  const { id } = useParams()
  const { data: b, error } = useRoomBooking(id)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={b ? `Room booking ${b.bookingNo}` : 'Room booking'} size="a5" ready={!!(b && lh)} error={isApiError(error) ? error.message : undefined}>
      {b && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ textAlign: 'center', fontSize: 15, fontWeight: 700, margin: '6px 0' }}>Advance room booking</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <td style={head}>Booking No.</td>
                <td style={cell}>{b.bookingNo}</td>
                <td style={head}>Booked on</td>
                <td style={cell}>{formatDateTime(b.createdAt)}</td>
              </tr>
              <tr>
                <td style={head}>Patient</td>
                <td style={cell} colSpan={3}>
                  {b.patient.name} ({b.patient.uhid}) · {b.patient.ageText} {b.patient.gender} · {b.patient.mobile}
                </td>
              </tr>
              <tr>
                <td style={head}>Address</td>
                <td style={cell} colSpan={3}>
                  {b.patient.address}
                </td>
              </tr>
              <tr>
                <td style={head}>Admission</td>
                <td style={cell}>
                  {formatDate(b.admissionDate)} {b.admissionTime}
                </td>
                <td style={head}>Type</td>
                <td style={cell}>{ADMISSION_TYPE_LABELS[b.admissionType]}</td>
              </tr>
              <tr>
                <td style={head}>Ward / bed</td>
                <td style={cell}>
                  {b.wardName}
                  {b.bedNo ? ` / Bed ${b.bedNo}` : ''}
                </td>
                <td style={head}>Billing</td>
                <td style={cell}>{b.payerName}</td>
              </tr>
              <tr>
                <td style={head}>Doctor</td>
                <td style={cell}>{b.doctorName}</td>
                <td style={head}>Status</td>
                <td style={cell}>{BOOKING_STATUS[b.status].label}</td>
              </tr>
              {b.reason && (
                <tr>
                  <td style={head}>Reason</td>
                  <td style={cell} colSpan={3}>
                    {b.reason}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div style={{ marginTop: 10, fontSize: 11 }}>Please come to the admission desk at the time above with this slip. The bed is held for the booked day only.</div>
          <div style={{ marginTop: 28, textAlign: 'right', fontSize: 11 }}>Booked by {b.createdByName}</div>
        </>
      )}
    </PrintSheet>
  )
}

/** IPD visit pass, for the gate. */
export function VisitPassPrint() {
  const { id } = useParams()
  const { data: p, error } = useVisitPass(id)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={p ? `Visit pass ${p.passNo}` : 'Visit pass'} size="a5" ready={!!(p && lh)} error={isApiError(error) ? error.message : undefined}>
      {p && lh && (
        <div style={{ border: '2px solid #333', padding: 8 }}>
          <div style={{ textAlign: 'center', fontWeight: 700 }}>{lh.name}</div>
          <div style={{ textAlign: 'center', fontSize: 15, fontWeight: 700, margin: '4px 0' }}>VISITOR PASS</div>
          <div style={{ fontSize: 12, lineHeight: 1.6 }}>
            <div>
              <b>Pass No.:</b> {p.passNo}
            </div>
            <div>
              <b>Visitor:</b> {p.visitorName}
              {p.relation ? ` (${p.relation})` : ''}
            </div>
            {p.mobile && (
              <div>
                <b>Mobile:</b> {p.mobile}
              </div>
            )}
            <div>
              <b>Patient:</b> {p.patient.name} ({p.patient.uhid})
            </div>
            <div>
              <b>IPD No.:</b> {p.ipdNo}
            </div>
            <div>
              <b>Ward / bed:</b> {p.ward}
            </div>
            <div>
              <b>Issued:</b> {formatDateTime(p.issuedAt)}
            </div>
          </div>
          <div style={{ fontSize: 10, marginTop: 6 }}>Show at the gate and the ward. Return this pass when you leave.</div>
        </div>
      )}
    </PrintSheet>
  )
}

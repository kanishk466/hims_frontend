import { ActionIcon, Alert, Badge, Button, Card, Group, Menu, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, TextInput, Timeline, UnstyledButton } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconCalendarOff, IconChevronLeft, IconChevronRight, IconHistory, IconUserCheck, IconX, IconArrowsExchange } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { addDays, formatDateTime, formatLongDate, todayIST } from '@/lib/dates'
import { formatClock } from '@/lib/india'
import { isApiError } from '@/api/client'
import { checkInPathFor } from '@/lib/opd/guest'
import { appointmentGuestSchema, type Appointment, type AppointmentInput, type DaySlots, type PatientBrief, type Slot } from '@/types/opd'
import { useDepartments, useDoctors } from '../masters/queries'
import { patientAgeSex } from './format'
import { GuestArrivalModal } from './GuestArrivalModal'
import { PatientBadge } from './PatientBadge'
import { PatientPicker } from './PatientPicker'
import { useAppointments, useBookAppointment, useCancelAppointment, useDaySlots, usePatient, useRescheduleAppointment } from './queries'

const toYmd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : todayIST()

/** OPD-03: slots per doctor per day from the schedule; book, reschedule, cancel. */
export function AppointmentsPage() {
  const [params, setParams] = useSearchParams()
  const { data: allDoctors } = useDoctors()
  const { data: departments } = useDepartments()
  // Casualty takes no appointments: emergency patients just arrive.
  const opdDoctors = allDoctors?.filter((d) => !departments?.find((x) => x.id === d.departmentId)?.casualty)
  // Client change (28-Nov): pick a department first; the doctor list shows only its doctors.
  const departmentId = params.get('dept')
  const opdDepartments = (departments ?? []).filter((x) => !x.casualty && opdDoctors?.some((d) => d.departmentId === x.id))
  const doctors = departmentId ? opdDoctors?.filter((d) => d.departmentId === departmentId) : opdDoctors
  const requestedDoctor = params.get('doctor')
  const doctorId = (requestedDoctor && doctors?.some((d) => d.id === requestedDoctor) ? requestedDoctor : null) ?? doctors?.[0]?.id ?? null
  const slotFilter = (params.get('slots') as SlotFilter | null) ?? 'all'
  const date = params.get('date') ?? todayIST()
  const presetPatientId = params.get('patient')
  const { data: presetPatient } = usePatient(presetPatientId)
  const { data: day } = useDaySlots(doctorId, date)
  const [booking, setBooking] = useState<Slot | null>(null)
  // A guest booking being confirmed: registration opens first (client change, 09-Dec).
  const [confirming, setConfirming] = useState<Booking | null>(null)
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next)
  }

  return (
    <Stack gap="lg">
      <PageHeader title="Appointments" />
      {presetPatient && (
        <Alert variant="light" color="teal" withCloseButton onClose={() => set('patient', null)}>
          Booking for <b>{presetPatient.name}</b> ({presetPatient.uhid}). Pick a free slot.
        </Alert>
      )}
      <Group gap="sm" align="flex-end">
        <Select
          label="Department"
          placeholder="All departments"
          data={opdDepartments.map((x) => ({ value: x.id, label: x.name }))}
          value={departmentId}
          onChange={(v) => {
            const next = new URLSearchParams(params)
            if (v) next.set('dept', v)
            else next.delete('dept')
            next.delete('doctor')
            setParams(next)
          }}
          clearable
          searchable
          w={220}
        />
        <Select
          label="Doctor"
          data={(doctors ?? []).map((d) => ({ value: d.id, label: d.name }))}
          value={doctorId}
          onChange={(v) => set('doctor', v)}
          searchable
          allowDeselect={false}
          w={260}
          nothingFoundMessage="No doctor in this department"
          placeholder={doctors?.length === 0 ? 'No doctor in this department' : undefined}
        />
        <Group gap={4} align="flex-end">
          <ActionIcon variant="default" size="lg" onClick={() => set('date', addDays(date, -1))} aria-label="Previous day">
            <IconChevronLeft size={16} />
          </ActionIcon>
          <DatePickerInput label="Day" valueFormat="DD-MM-YYYY" value={date} onChange={(d) => set('date', toYmd(d))} w={150} />
          <ActionIcon variant="default" size="lg" onClick={() => set('date', addDays(date, 1))} aria-label="Next day">
            <IconChevronRight size={16} />
          </ActionIcon>
          <Button variant="subtle" onClick={() => set('date', null)}>
            Today
          </Button>
        </Group>
      </Group>
      {day && doctorId && (
        <Group gap="sm">
          <Text size="sm" fw={500}>
            Slots
          </Text>
          <SegmentedControl
            size="xs"
            aria-label="Slot status"
            value={slotFilter}
            onChange={(v) => set('slots', v === 'all' ? null : v)}
            data={SLOT_FILTERS.map((f) => ({ value: f, label: `${SLOT_FILTER_LABEL[f]} (${countSlots(day, f)})` }))}
          />
          <SlotLegend />
        </Group>
      )}
      {day && doctorId && <DayView day={day} filter={slotFilter} onBook={setBooking} onConfirm={setConfirming} />}
      {doctorId && <BookingsList date={date} doctorId={doctorId} onConfirm={setConfirming} />}
      {confirming && <GuestArrivalModal booking={confirming} onClose={() => setConfirming(null)} />}
      {booking && day && (
        <BookModal
          slot={booking}
          day={day}
          presetPatient={presetPatient ?? null}
          onClose={() => setBooking(null)}
          onBooked={() => {
            setBooking(null)
            set('patient', null)
          }}
        />
      )}
    </Stack>
  )
}

type SlotFilter = 'all' | 'available' | 'booked' | 'expired'
const SLOT_FILTERS: SlotFilter[] = ['all', 'available', 'booked', 'expired']
const SLOT_FILTER_LABEL: Record<SlotFilter, string> = { all: 'All', available: 'Available', booked: 'Booked', expired: 'Expired' }

/** A slot's status: Booked (has an appointment), Expired (time passed, never booked) or Available. */
function slotStatus(slot: Slot): Exclude<SlotFilter, 'all'> {
  if (slot.appointment) return 'booked'
  return slot.past ? 'expired' : 'available'
}
const countSlots = (day: DaySlots, f: SlotFilter) => day.sessions.reduce((n, s) => n + s.slots.filter((x) => f === 'all' || slotStatus(x) === f).length, 0)

type Booking = Pick<Appointment, 'id' | 'doctorId' | 'patientId' | 'guest'> & { patient: PatientBrief }

/** Client change (09-Dec): one colour per slot status, shown in a legend. */
const SLOT_COLOR: Record<Exclude<SlotFilter, 'all'>, string> = { available: 'green', booked: 'blue', expired: 'gray' }

function SlotLegend() {
  return (
    <Group gap="md" aria-label="Slot colours">
      {(['available', 'booked', 'expired'] as const).map((k) => (
        <Group key={k} gap={6}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 3,
              display: 'inline-block',
              background: `var(--mantine-color-${SLOT_COLOR[k]}-light)`,
              border: `1px solid var(--mantine-color-${SLOT_COLOR[k]}-filled)`,
            }}
          />
          <Text size="xs">{SLOT_FILTER_LABEL[k]}</Text>
        </Group>
      ))}
    </Group>
  )
}

function DayView({ day, filter, onBook, onConfirm }: { day: DaySlots; filter: SlotFilter; onBook: (s: Slot) => void; onConfirm: (b: Booking) => void }) {
  const canBook = useCan('opd.appointments.create')
  if (day.onLeave)
    return (
      <Alert color="red" icon={<IconCalendarOff />} title={formatLongDate(`${day.date}T06:00:00Z`)}>
        {day.onLeave}. No appointments can be booked.
      </Alert>
    )
  if (!day.sessions.length)
    return (
      <Card withBorder radius="md" py="xl">
        <Text c="dimmed" ta="center">
          No OPD session on {formatLongDate(`${day.date}T06:00:00Z`)}. Timings are set in Masters → Schedules.
        </Text>
      </Card>
    )
  return (
    <Stack>
      {day.sessions.map((s) => (
        <Card key={s.scheduleId} withBorder radius="md">
          <Group justify="space-between" mb="sm">
            <Text fw={600}>
              {formatClock(s.start)} – {formatClock(s.end)}
              {s.room ? ` · ${s.room}` : ''}
            </Text>
            <Text size="sm" c="dimmed">
              {s.booked} booked of {s.slots.length} slots{s.walkInQuota ? ` · ${s.walkInQuota} kept for walk-ins` : ''}
            </Text>
          </Group>
          {filter !== 'all' && !s.slots.some((x) => slotStatus(x) === filter) && (
            <Text size="sm" c="dimmed">
              No {SLOT_FILTER_LABEL[filter].toLowerCase()} slots in this session.
            </Text>
          )}
          <SimpleGrid cols={{ base: 2, sm: 4, md: 6, lg: 8 }} spacing={8}>
            {s.slots
              .filter((x) => filter === 'all' || slotStatus(x) === filter)
              .map((slot) =>
                slot.appointment ? (
                  <BookedSlot key={slot.time} slot={slot} onConfirm={onConfirm} />
                ) : (
                  <UnstyledButton
                    key={slot.time}
                    disabled={slot.past || !canBook}
                    onClick={() => onBook(slot)}
                    aria-label={`Book ${slot.time}`}
                    p={8}
                    data-status={slot.past ? 'expired' : 'available'}
                    style={{
                      border: `1px solid var(--mantine-color-${slot.past ? SLOT_COLOR.expired : SLOT_COLOR.available}-filled)`,
                      background: `var(--mantine-color-${slot.past ? SLOT_COLOR.expired : SLOT_COLOR.available}-light)`,
                      borderRadius: 8,
                      opacity: slot.past ? 0.7 : 1,
                      cursor: slot.past || !canBook ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <Text size="sm" fw={600}>
                      {formatClock(slot.time)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {slot.past ? 'Expired' : 'Available'}
                    </Text>
                  </UnstyledButton>
                ),
              )}
          </SimpleGrid>
        </Card>
      ))}
    </Stack>
  )
}

const APPT_COLOR = { booked: 'blue', arrived: 'teal', noShow: 'red', cancelled: 'gray' } as const

function BookedSlot({ slot, onConfirm }: { slot: Slot; onConfirm: (b: Booking) => void }) {
  const a = slot.appointment!
  const navigate = useNavigate()
  const canCheckIn = useCan('opd.checkin.create')
  const canEdit = useCan('opd.appointments.edit')
  const canCancel = useCan('opd.appointments.cancel')
  const [dialog, setDialog] = useState<'cancel' | 'move' | 'history' | null>(null)
  return (
    <>
      <Menu position="bottom-start" withinPortal>
        <Menu.Target>
          <UnstyledButton
            p={8}
            data-status="booked"
            style={{ borderRadius: 8, background: `var(--mantine-color-${APPT_COLOR[a.status]}-light)`, border: `1px solid var(--mantine-color-${APPT_COLOR[a.status]}-filled)` }}
            aria-label={`${slot.time} ${a.patient.name}`}
          >
            <Group gap={4} justify="space-between" wrap="nowrap">
              <Text size="sm" fw={600}>
                {formatClock(slot.time)}
              </Text>
              {a.status !== 'booked' && (
                <Badge size="xs" color={APPT_COLOR[a.status]}>
                  {a.status === 'noShow' ? 'no-show' : a.status}
                </Badge>
              )}
            </Group>
            <Text size="xs" truncate>
              {a.patient.name}
            </Text>
            {!a.patientId && (
              <Text size="xs" c="dimmed">
                Not registered
              </Text>
            )}
          </UnstyledButton>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>
            {a.patient.name} · {a.patient.uhid || 'not registered'} · {a.patient.mobile}
          </Menu.Label>
          {a.status === 'booked' && canCheckIn && (
            <Menu.Item leftSection={<IconUserCheck size={16} />} onClick={() => (a.patientId ? navigate(checkInPathFor(a.patientId, a)) : onConfirm(a))}>
              {a.patientId ? 'Confirm: check in and take payment' : 'Confirm: register, check in and take payment'}
            </Menu.Item>
          )}
          {a.status === 'booked' && canEdit && (
            <Menu.Item leftSection={<IconArrowsExchange size={16} />} onClick={() => setDialog('move')}>
              Reschedule
            </Menu.Item>
          )}
          {a.status === 'booked' && canCancel && (
            <Menu.Item leftSection={<IconX size={16} />} color="red" onClick={() => setDialog('cancel')}>
              Cancel appointment
            </Menu.Item>
          )}
          <Menu.Item leftSection={<IconHistory size={16} />} onClick={() => setDialog('history')}>
            History
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {dialog === 'cancel' && <CancelModal id={a.id} name={a.patient.name} onClose={() => setDialog(null)} />}
      {dialog === 'move' && <MoveModal id={a.id} doctorId={a.doctorId} date={a.date} onClose={() => setDialog(null)} />}
      {dialog === 'history' && (
        <Modal opened onClose={() => setDialog(null)} title={`Appointment history · ${a.patient.name}`}>
          <Timeline bulletSize={12}>
            {a.history.map((h, i) => (
              <Timeline.Item key={i} title={h.action}>
                <Text size="xs" c="dimmed">
                  {formatDateTime(h.at)} · {h.by}
                </Text>
              </Timeline.Item>
            ))}
          </Timeline>
        </Modal>
      )}
    </>
  )
}

function BookModal({ slot, day, presetPatient, onClose, onBooked }: { slot: Slot; day: DaySlots; presetPatient: PatientBrief | null; onClose: () => void; onBooked: () => void }) {
  // Client change (09-Dec): the basic details form comes first; a registered patient can be searched instead.
  const [mode, setMode] = useState<'new' | 'registered'>(presetPatient ? 'registered' : 'new')
  const [patient, setPatient] = useState<PatientBrief | null>(presetPatient)
  const [guest, setGuest] = useState<{ name: string; gender: '' | 'M' | 'F' | 'O'; age: number | ''; mobile: string }>({ name: '', gender: '', age: '', mobile: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const book = useBookAppointment()
  const submit = () => {
    let input: AppointmentInput
    if (mode === 'registered') {
      if (!patient) return
      input = { patientId: patient.id, doctorId: day.doctorId, date: day.date, slot: slot.time }
    } else {
      const parsed = appointmentGuestSchema.safeParse({ name: guest.name, gender: guest.gender || undefined, ageYears: guest.age === '' ? null : guest.age, mobile: guest.mobile })
      if (!parsed.success) {
        setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])))
        return
      }
      setErrors({})
      input = { guest: parsed.data, doctorId: day.doctorId, date: day.date, slot: slot.time }
    }
    const name = mode === 'registered' ? patient!.name : guest.name
    book.mutate(input, {
      onSuccess: () => {
        notifySaved(`Booked ${name} at ${formatClock(slot.time)}. Confirmation SMS goes out with the SMS integration.`)
        onBooked()
      },
      onError: (e) => (isApiError(e) && e.fieldErrors ? setErrors(e.fieldErrors) : showApiError(e)),
    })
  }
  return (
    <Modal opened onClose={onClose} title={`Book ${formatClock(slot.time)} · ${formatLongDate(`${day.date}T06:00:00Z`)}`} size="lg">
      <Stack>
        <SegmentedControl
          aria-label="Who is booking"
          value={mode}
          onChange={(v) => setMode(v as 'new' | 'registered')}
          data={[
            { value: 'new', label: 'New patient: basic details' },
            { value: 'registered', label: 'Search registered patient' },
          ]}
        />
        {mode === 'new' ? (
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label="Name"
              withAsterisk
              data-autofocus
              value={guest.name}
              onChange={(e) => {
                const name = e.currentTarget.value
                setGuest((g) => ({ ...g, name }))
              }}
              error={errors.name}
            />
            <TextInput
              label="Mobile"
              withAsterisk
              inputMode="numeric"
              maxLength={10}
              value={guest.mobile}
              onChange={(e) => {
                const mobile = e.currentTarget.value.replace(/\D/g, '')
                setGuest((g) => ({ ...g, mobile }))
              }}
              error={errors.mobile}
            />
            <div>
              <Text size="sm" fw={500} mb={4}>
                Gender <span style={{ color: 'var(--mantine-color-error)' }}>*</span>
              </Text>
              <SegmentedControl
                aria-label="Gender"
                fullWidth
                value={guest.gender}
                onChange={(v) => setGuest((g) => ({ ...g, gender: v as 'M' | 'F' | 'O' }))}
                data={[
                  { value: 'M', label: 'Male' },
                  { value: 'F', label: 'Female' },
                  { value: 'O', label: 'Other' },
                ]}
              />
              {errors.gender && (
                <Text size="xs" c="red" mt={4}>
                  {errors.gender}
                </Text>
              )}
            </div>
            <NumberInput
              label="Age (years)"
              min={0}
              max={120}
              allowDecimal={false}
              value={guest.age}
              onChange={(v) => setGuest((g) => ({ ...g, age: typeof v === 'number' ? v : '' }))}
              error={errors.ageYears}
            />
            <Text size="xs" c="dimmed" style={{ gridColumn: '1 / -1' }}>
              The patient is registered when they arrive and you confirm the booking.
            </Text>
          </SimpleGrid>
        ) : patient ? (
          <Group justify="space-between">
            <PatientBadge patient={patient} />
            <Button variant="subtle" size="xs" onClick={() => setPatient(null)}>
              Change
            </Button>
          </Group>
        ) : (
          <PatientPicker autoFocus onPick={setPatient} />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={mode === 'registered' && !patient} loading={book.isPending}>
            Book appointment
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Client change (09-Dec): the day's bookings with their details; Confirm sends a registered
 *  patient to check-in (then payment), and registers a guest first. */
function BookingsList({ date, doctorId, onConfirm }: { date: string; doctorId: string; onConfirm: (b: Booking) => void }) {
  const { data } = useAppointments(date, doctorId)
  const navigate = useNavigate()
  const canCheckIn = useCan('opd.checkin.create')
  const canCancel = useCan('opd.appointments.cancel')
  const [cancelling, setCancelling] = useState<{ id: string; name: string } | null>(null)
  const rows = data ?? []
  return (
    <Card withBorder radius="md" p={0}>
      <Text fw={600} p="sm">
        Bookings ({rows.filter((a) => a.status !== 'cancelled').length})
      </Text>
      <Table.ScrollContainer minWidth={800}>
        <Table verticalSpacing={6} aria-label="Bookings">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Time</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th>UHID</Table.Th>
              <Table.Th>Mobile</Table.Th>
              <Table.Th>Age / sex</Table.Th>
              <Table.Th>Doctor</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={8}>
                  <Text c="dimmed" ta="center" size="sm" py="sm">
                    No bookings for this doctor on this day.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {rows.map((a) => (
              <Table.Tr key={a.id}>
                <Table.Td>{formatClock(a.slot)}</Table.Td>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {a.patient.name}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {a.patientId ? (
                    <Text size="sm" ff="monospace">
                      {a.patient.uhid}
                    </Text>
                  ) : (
                    <Badge size="xs" variant="light" color="orange">
                      Not registered
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>{a.patient.mobile}</Table.Td>
                <Table.Td>{a.patientId ? patientAgeSex(a.patient) : `${a.guest?.ageYears != null ? `${a.guest.ageYears} Y` : '—'} / ${a.guest?.gender ?? ''}`}</Table.Td>
                <Table.Td>{a.doctorName}</Table.Td>
                <Table.Td>
                  <Badge size="xs" variant="light" color={APPT_COLOR[a.status]}>
                    {a.status === 'noShow' ? 'no-show' : a.status}
                  </Badge>
                </Table.Td>
                <Table.Td>
                  {a.status === 'booked' && (
                    <Group gap={6} justify="flex-end" wrap="nowrap">
                      {canCheckIn && (
                        <Button size="compact-xs" onClick={() => (a.patientId ? navigate(checkInPathFor(a.patientId, a)) : onConfirm(a))}>
                          Confirm
                        </Button>
                      )}
                      {canCancel && (
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => setCancelling({ id: a.id, name: a.patient.name })}>
                          Cancel
                        </Button>
                      )}
                    </Group>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {cancelling && <CancelModal id={cancelling.id} name={cancelling.name} onClose={() => setCancelling(null)} />}
    </Card>
  )
}

function CancelModal({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const cancel = useCancelAppointment()
  const [reason, setReason] = useState('')
  return (
    <Modal opened onClose={onClose} title={`Cancel ${name}'s appointment?`}>
      <Stack>
        <TextInput label="Reason" withAsterisk data-autofocus value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Patient called to cancel" />
        <Text size="xs" c="dimmed">
          The slot becomes free again. The appointment stays in the history.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Keep
          </Button>
          <Button
            color="red"
            disabled={!reason.trim()}
            loading={cancel.isPending}
            onClick={() =>
              cancel.mutate(
                { id, reason },
                {
                  onSuccess: () => {
                    notifySaved('Appointment cancelled.')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Cancel appointment
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function MoveModal({ id, doctorId, date: from, onClose }: { id: string; doctorId: string; date: string; onClose: () => void }) {
  const [date, setDate] = useState(from)
  const { data: day } = useDaySlots(doctorId, date)
  const move = useRescheduleAppointment()
  const free = (day?.sessions ?? []).flatMap((s) => s.slots).filter((s) => !s.appointment && !s.past)
  return (
    <Modal opened onClose={onClose} title="Reschedule appointment" size="lg">
      <Stack>
        <DatePickerInput label="New day" valueFormat="DD-MM-YYYY" value={date} onChange={(d) => setDate(toYmd(d))} minDate={todayIST()} w={180} />
        {day?.onLeave && <Alert color="red">{day.onLeave}</Alert>}
        <SimpleGrid cols={{ base: 3, sm: 6 }} spacing={6}>
          {free.map((s) => (
            <Button
              key={s.time}
              variant="default"
              size="xs"
              onClick={() =>
                move.mutate(
                  { id, to: { doctorId, date, slot: s.time } },
                  {
                    onSuccess: () => {
                      notifySaved('Appointment moved.')
                      onClose()
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              {formatClock(s.time)}
            </Button>
          ))}
        </SimpleGrid>
        {free.length === 0 && !day?.onLeave && (
          <Text size="sm" c="dimmed">
            No free slots that day.
          </Text>
        )}
      </Stack>
    </Modal>
  )
}

import { Badge, Button, Card, Grid, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Switch, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconAmbulance, IconPlus } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { cancelTransport, completeTransport, createTransport, dispatchTransport, payTransport, saveVehicle } from '@/api/hospital'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { PatientBadge } from '@/features/opd/PatientBadge'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { formatINR, rupeesToPaise } from '@/lib/money'
import type { TransportStatus, TransportView, Vehicle, VehicleInput, VehicleType } from '@/types/hospital'
import type { PatientBrief } from '@/types/opd'
import { useHsMutation, useTransportContext, useTransportQuote, useTransportRequests, useVehicles } from './queries'

const COLORS: Record<TransportStatus, string> = { pending: 'yellow', out: 'blue', complete: 'teal', cancelled: 'gray' }
const TYPE: Record<VehicleType, string> = { normal: 'Normal vehicle', ambulance: 'Ambulance' }
const nowLocal = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 16)

function RequestTable({ list, actions }: { list: TransportView[]; actions?: (r: TransportView) => ReactNode }) {
  return (
    <Card withBorder radius="md" p={0}>
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Request</Table.Th>
            <Table.Th>For</Table.Th>
            <Table.Th>Travel</Table.Th>
            <Table.Th>Vehicle</Table.Th>
            <Table.Th>Trip</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {list.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td>
                <Text ff="monospace" size="sm">
                  {r.requestNo}
                </Text>
                <Text size="xs" c="dimmed">
                  {r.fromRoleName || r.createdByName}
                </Text>
              </Table.Td>
              <Table.Td>
                {r.patient ? (
                  <>
                    <Text size="sm">{r.patient.name}</Text>
                    <Text size="xs" c="dimmed">
                      {r.patient.uhid} · {r.address}
                    </Text>
                  </>
                ) : (
                  <Text size="sm">Department</Text>
                )}
                <Text size="xs" c="dimmed">
                  {r.purpose}
                </Text>
              </Table.Td>
              <Table.Td>
                {formatDateTime(r.travelAt)}
                <Text size="xs" c="dimmed">
                  {TYPE[r.vehicleType]}
                </Text>
              </Table.Td>
              <Table.Td>
                {r.vehicle ? `${r.vehicle.name} (${r.vehicle.vehicleNo})` : '—'}
                {r.driverName && (
                  <Text size="xs" c="dimmed">
                    {r.driverName}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                {r.km != null ? `${r.km} km` : r.departedAt ? `Out ${formatDateTime(r.departedAt)}` : '—'}
                {r.placeVisited && (
                  <Text size="xs" c="dimmed">
                    {r.placeVisited}
                  </Text>
                )}
                {r.amountPaise != null && (
                  <Text size="xs" c="teal">
                    {formatINR(r.amountPaise)} {r.billNo ? `· ${r.billNo}` : '· IPD bill'}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                <Badge color={COLORS[r.status]}>{r.statusLabel}</Badge>
              </Table.Td>
              <Table.Td>
                <Group gap={4} justify="flex-end" wrap="nowrap">
                  {actions?.(r)}
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!list.length && (
        <Text c="dimmed" size="sm" p="md">
          No requests.
        </Text>
      )}
    </Card>
  )
}

const FILTER = [
  { value: 'open', label: 'Pending / out' },
  { value: 'complete', label: 'Complete' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
]

/** Transport requests (billing manual): a department or a patient asks for a vehicle or an ambulance. */
export function TransportRequestsPage() {
  const canCreate = useCan('transport.requests.create')
  const canCancel = useCan('transport.requests.cancel')
  const { data: ctx } = useTransportContext()
  const [status, setStatus] = useState('open')
  const { data } = useTransportRequests({ status })
  const [kind, setKind] = useState<'department' | 'patient' | null>(null)
  const cancel = useHsMutation((id: string) => cancelTransport(id, 'Not needed'))
  return (
    <Stack gap="lg">
      <PageHeader
        title="Transport requests"
        actions={
          canCreate ? (
            <>
              <Button variant="light" leftSection={<IconPlus size={16} />} onClick={() => setKind('department')}>
                Department request
              </Button>
              <Button leftSection={<IconAmbulance size={16} />} onClick={() => setKind('patient')}>
                Patient request
              </Button>
            </>
          ) : undefined
        }
      />
      {ctx && (
        <Group gap="md">
          {(['normal', 'ambulance'] as const).map((t) => (
            <Card key={t} withBorder p="xs">
              <Text size="xs" c="dimmed">
                {TYPE[t]}
              </Text>
              <Text fw={600}>
                {ctx.vehicles[t].available} of {ctx.vehicles[t].total} available
              </Text>
            </Card>
          ))}
        </Group>
      )}
      <SegmentedControl value={status} onChange={setStatus} data={FILTER} w="fit-content" aria-label="Request status" />
      <RequestTable
        list={data ?? []}
        actions={(r) =>
          canCancel && r.status === 'pending' ? (
            <Button loading={cancel.isPending} size="xs" variant="subtle" color="red" onClick={() => cancel.mutate(r.id, { onError: (e) => showApiError(e) })}>
              Cancel
            </Button>
          ) : null
        }
      />
      {kind && <RequestModal kind={kind} onClose={() => setKind(null)} />}
    </Stack>
  )
}

function RequestModal({ kind, onClose }: { kind: 'department' | 'patient'; onClose: () => void }) {
  const { data: ctx } = useTransportContext()
  const [patient, setPatient] = useState<PatientBrief | null>(null)
  const [f, setF] = useState({
    fromRoleId: null as string | null,
    vehicleType: (kind === 'patient' ? 'ambulance' : 'normal') as VehicleType,
    travelAt: nowLocal(),
    purpose: '',
    address: '',
    comment: '',
  })
  const m = useHsMutation(createTransport)
  const ok = (kind === 'department' || patient) && f.travelAt
  return (
    <Modal opened onClose={onClose} title={kind === 'patient' ? 'Patient transport request' : 'Department transport request'} size="lg">
      <Stack gap="sm">
        {kind === 'patient' &&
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
          <Grid.Col span={6}>
            <Select
              label="Requesting department"
              data={(ctx?.myDepartments ?? []).map((d) => ({ value: d.id, label: d.name }))}
              value={f.fromRoleId ?? ctx?.myDepartments[0]?.id ?? null}
              onChange={(v) => setF({ ...f, fromRoleId: v })}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={6}>
            <Select
              label="Vehicle type"
              data={(['normal', 'ambulance'] as const).map((t) => ({ value: t, label: `${TYPE[t]}${ctx ? ` (${ctx.vehicles[t].available} available)` : ''}` }))}
              value={f.vehicleType}
              onChange={(v) => setF({ ...f, vehicleType: (v ?? 'normal') as VehicleType })}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={6}>
            <TextInput type="datetime-local" label="Travel date and time" withAsterisk value={f.travelAt} onChange={(e) => setF({ ...f, travelAt: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={6}>
            <TextInput label="Purpose" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.currentTarget.value })} />
          </Grid.Col>
          {kind === 'patient' && (
            <Grid.Col span={12}>
              <TextInput label="Pick-up / drop address" placeholder="Blank: the patient's address" value={f.address} onChange={(e) => setF({ ...f, address: e.currentTarget.value })} />
            </Grid.Col>
          )}
          <Grid.Col span={12}>
            <Textarea label="Comment" value={f.comment} onChange={(e) => setF({ ...f, comment: e.currentTarget.value })} />
          </Grid.Col>
        </Grid>
        <Group justify="flex-end">
          <Button
            disabled={!ok}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                {
                  kind,
                  patientId: patient?.id ?? null,
                  fromRoleId: f.fromRoleId ?? ctx?.myDepartments[0]?.id ?? null,
                  vehicleType: f.vehicleType,
                  travelAt: `${f.travelAt}:00+05:30`,
                  purpose: f.purpose,
                  address: f.address,
                  comment: f.comment,
                },
                { onSuccess: (r) => (notifySaved(`Request ${r.requestNo} sent to the transport desk.`), onClose()), onError: (e) => showApiError(e) },
              )
            }
          >
            Send request
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Transport desk: send a vehicle out, record the trip when it is back. */
export function TransportDeskPage() {
  const canEdit = useCan('transport.desk.edit')
  const [status, setStatus] = useState('open')
  const { data } = useTransportRequests({ status })
  const [modal, setModal] = useState<{ kind: 'dispatch' | 'complete' | 'cancel'; r: TransportView } | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="Transport desk" />
      <SegmentedControl value={status} onChange={setStatus} data={FILTER} w="fit-content" aria-label="Request status" />
      <RequestTable
        list={data ?? []}
        actions={(r) =>
          canEdit ? (
            <>
              {r.status === 'pending' && (
                <>
                  <Button size="xs" onClick={() => setModal({ kind: 'dispatch', r })}>
                    Send vehicle
                  </Button>
                  <Button size="xs" variant="subtle" color="red" onClick={() => setModal({ kind: 'cancel', r })}>
                    Cancel
                  </Button>
                </>
              )}
              {r.status === 'out' && (
                <Button size="xs" color="teal" onClick={() => setModal({ kind: 'complete', r })}>
                  Back / complete
                </Button>
              )}
            </>
          ) : null
        }
      />
      {modal?.kind === 'dispatch' && <DispatchModal r={modal.r} onClose={() => setModal(null)} />}
      {modal?.kind === 'complete' && <CompleteModal r={modal.r} onClose={() => setModal(null)} />}
      {modal?.kind === 'cancel' && <CancelModal r={modal.r} onClose={() => setModal(null)} />}
    </Stack>
  )
}

function DispatchModal({ r, onClose }: { r: TransportView; onClose: () => void }) {
  const { data: list } = useVehicles()
  const [vehicleId, setVehicleId] = useState<string | null>(null)
  const v = list?.find((x) => x.id === vehicleId)
  const [driver, setDriver] = useState('')
  const [startKm, setStartKm] = useState<number | string>('')
  const m = useHsMutation(() => dispatchTransport(r.id, { vehicleId: vehicleId!, driverName: driver, startKm: startKm === '' ? null : Number(startKm) }))
  return (
    <Modal opened onClose={onClose} title={`Send a vehicle: ${r.requestNo}`}>
      <Stack gap="sm">
        <Select
          label="Vehicle"
          withAsterisk
          data={(list ?? []).map((x) => ({
            value: x.id,
            label: `${x.name} (${x.vehicleNo}) · ${TYPE[x.type]}${x.out ? ' · out' : ''}`,
            disabled: x.out || (r.vehicleType === 'ambulance' && x.type !== 'ambulance'),
          }))}
          value={vehicleId}
          onChange={(id) => {
            setVehicleId(id)
            const x = list?.find((y) => y.id === id)
            setDriver(x?.driverName ?? '')
            setStartKm(x?.lastKm ?? '')
          }}
        />
        <TextInput label="Driver" value={driver} onChange={(e) => setDriver(e.currentTarget.value)} />
        <NumberInput label="Opening KM reading" min={0} value={startKm} onChange={setStartKm} description={v ? `Last reading ${v.lastKm}` : undefined} />
        <Group justify="flex-end">
          <Button disabled={!vehicleId} loading={m.isPending} onClick={() => m.mutate(undefined, { onSuccess: () => (notifySaved('Vehicle sent out.'), onClose()), onError: (e) => showApiError(e) })}>
            Send out
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function CompleteModal({ r, onClose }: { r: TransportView; onClose: () => void }) {
  const [endKm, setEndKm] = useState<number | string>('')
  const [place, setPlace] = useState('')
  const m = useHsMutation(() => completeTransport(r.id, { endKm: endKm === '' ? null : Number(endKm), km: null, placeVisited: place }))
  return (
    <Modal opened onClose={onClose} title={`Trip complete: ${r.requestNo}`}>
      <Stack gap="sm">
        <NumberInput
          label="Closing KM reading"
          withAsterisk
          min={r.startKm ?? 0}
          value={endKm}
          onChange={setEndKm}
          description={`Opening reading ${r.startKm ?? 0}${endKm !== '' ? ` · ${Number(endKm) - (r.startKm ?? 0)} km` : ''}`}
        />
        <TextInput label="Place visited" value={place} onChange={(e) => setPlace(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button disabled={endKm === ''} loading={m.isPending} onClick={() => m.mutate(undefined, { onSuccess: () => (notifySaved('Trip recorded.'), onClose()), onError: (e) => showApiError(e) })}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function CancelModal({ r, onClose }: { r: TransportView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useHsMutation(() => cancelTransport(r.id, reason))
  return (
    <Modal opened onClose={onClose} title={`Cancel ${r.requestNo}`}>
      <Stack gap="sm">
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button color="red" disabled={reason.trim().length < 2} loading={m.isPending} onClick={() => m.mutate(undefined, { onSuccess: () => onClose(), onError: (e) => showApiError(e) })}>
            Cancel request
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Transport payment: bill a completed patient trip (base fare + KM × rate). */
export function TransportPaymentPage() {
  const canPay = useCan('transport.payment.create')
  const [status, setStatus] = useState('unbilled')
  const { data } = useTransportRequests({ status, kind: 'patient' })
  const [pick, setPick] = useState<TransportView | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="Transport payment" />
      <SegmentedControl
        value={status}
        onChange={setStatus}
        data={[
          { value: 'unbilled', label: 'To bill' },
          { value: 'complete', label: 'All complete' },
        ]}
        w="fit-content"
        aria-label="Payment filter"
      />
      <RequestTable
        list={data ?? []}
        actions={(r) =>
          canPay && r.status === 'complete' && r.amountPaise == null ? (
            <Button size="xs" onClick={() => setPick(r)}>
              Bill trip
            </Button>
          ) : null
        }
      />
      {pick && <PayModal r={pick} onClose={() => setPick(null)} />}
    </Stack>
  )
}

function PayModal({ r, onClose }: { r: TransportView; onClose: () => void }) {
  const [disc, setDisc] = useState('')
  const discountPaise = rupeesToPaise(disc || '0') ?? 0
  const { data: q, error } = useTransportQuote(r.id, discountPaise)
  const m = useHsMutation(() => payTransport(r.id, discountPaise))
  return (
    <Modal opened onClose={onClose} title={`Bill ${r.requestNo}: ${r.patient?.name ?? ''}`}>
      <Stack gap="xs">
        <Text size="sm">
          {r.vehicle?.name} ({r.vehicle?.vehicleNo}) · {q?.km ?? r.km ?? 0} km
        </Text>
        {q && (
          <>
            <Text size="sm">
              Base fare {formatINR(q.baseFarePaise)} + {q.km} km × {formatINR(q.ratePerKmPaise)} = <b>{formatINR(q.grossPaise)}</b>
            </Text>
            <TextInput label="Discount (₹)" value={disc} onChange={(e) => setDisc(e.currentTarget.value)} />
            <Text fw={700}>Amount: {formatINR(q.amountPaise)}</Text>
            <Text size="xs" c="dimmed">
              {q.admission ? `The patient is admitted (${q.admission.ipdNo}): the trip goes on the running IPD bill.` : 'A bill is made for the patient; collect it at the billing counter.'}
            </Text>
          </>
        )}
        {error && (
          <Text size="sm" c="red">
            {(error as Error).message}
          </Text>
        )}
        <Group justify="flex-end">
          <Button
            disabled={!q || q.amountPaise <= 0}
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: (x) => (notifySaved(x.billNo ? `Bill ${x.billNo} made: ${formatINR(x.amountPaise ?? 0)}.` : `Charged ${formatINR(x.amountPaise ?? 0)} to the IPD bill.`), onClose()),
                onError: (e) => showApiError(e),
              })
            }
          >
            {q?.admission ? 'Charge to IPD' : 'Make bill'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Vehicle master: type, driver and the rate per KM. */
export function VehiclesPage() {
  const canEdit = useCan('transport.vehicles.edit')
  const { data } = useVehicles(true)
  const [edit, setEdit] = useState<Vehicle | 'new' | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader
        title="Vehicles"
        actions={
          canEdit ? (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
              Add vehicle
            </Button>
          ) : undefined
        }
      />
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Vehicle</Table.Th>
              <Table.Th>Number</Table.Th>
              <Table.Th>Type</Table.Th>
              <Table.Th>Driver</Table.Th>
              <Table.Th>Base fare</Table.Th>
              <Table.Th>Per KM</Table.Th>
              <Table.Th>Odometer</Table.Th>
              <Table.Th>Status</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((v) => (
              <Table.Tr key={v.id} style={{ cursor: canEdit ? 'pointer' : undefined }} onClick={() => canEdit && setEdit(v)}>
                <Table.Td>
                  {v.name}
                  <Text size="xs" c="dimmed">
                    {v.model}
                  </Text>
                </Table.Td>
                <Table.Td ff="monospace">{v.vehicleNo}</Table.Td>
                <Table.Td>{TYPE[v.type]}</Table.Td>
                <Table.Td>{v.driverName}</Table.Td>
                <Table.Td>{formatINR(v.baseFarePaise)}</Table.Td>
                <Table.Td>{formatINR(v.ratePerKmPaise)}</Table.Td>
                <Table.Td>{v.lastKm}</Table.Td>
                <Table.Td>{!v.active ? <Badge color="gray">Inactive</Badge> : v.out ? <Badge color="blue">Out</Badge> : <Badge color="teal">Available</Badge>}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {edit && <VehicleModal v={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Stack>
  )
}

function VehicleModal({ v, onClose }: { v: Vehicle | null; onClose: () => void }) {
  const [f, setF] = useState({
    name: v?.name ?? '',
    model: v?.model ?? '',
    vehicleNo: v?.vehicleNo ?? '',
    type: (v?.type ?? 'normal') as VehicleType,
    driverName: v?.driverName ?? '',
    base: v ? String(v.baseFarePaise / 100) : '0',
    perKm: v ? String(v.ratePerKmPaise / 100) : '',
    active: v?.active ?? true,
  })
  const m = useHsMutation((body: VehicleInput) => saveVehicle(v?.id ?? null, body))
  const perKm = rupeesToPaise(f.perKm)
  return (
    <Modal opened onClose={onClose} title={v ? `Vehicle: ${v.name}` : 'Add vehicle'}>
      <Stack gap="sm">
        <TextInput label="Name" withAsterisk value={f.name} onChange={(e) => setF({ ...f, name: e.currentTarget.value })} />
        <TextInput label="Model" value={f.model} onChange={(e) => setF({ ...f, model: e.currentTarget.value })} />
        <TextInput label="Vehicle number" withAsterisk value={f.vehicleNo} onChange={(e) => setF({ ...f, vehicleNo: e.currentTarget.value.toUpperCase() })} />
        <Select
          label="Type"
          data={(['normal', 'ambulance'] as const).map((t) => ({ value: t, label: TYPE[t] }))}
          value={f.type}
          onChange={(x) => setF({ ...f, type: (x ?? 'normal') as VehicleType })}
          allowDeselect={false}
        />
        <TextInput label="Driver" value={f.driverName} onChange={(e) => setF({ ...f, driverName: e.currentTarget.value })} />
        <Group grow>
          <TextInput label="Base fare (₹)" value={f.base} onChange={(e) => setF({ ...f, base: e.currentTarget.value })} />
          <TextInput label="Rate per KM (₹)" withAsterisk value={f.perKm} onChange={(e) => setF({ ...f, perKm: e.currentTarget.value })} />
        </Group>
        <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />
        <Group justify="flex-end">
          <Button
            disabled={f.name.trim().length < 2 || f.vehicleNo.trim().length < 4 || perKm === null}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                {
                  name: f.name,
                  model: f.model,
                  vehicleNo: f.vehicleNo,
                  type: f.type,
                  driverName: f.driverName,
                  baseFarePaise: rupeesToPaise(f.base || '0') ?? 0,
                  ratePerKmPaise: perKm!,
                  active: f.active,
                },
                { onSuccess: () => (notifySaved('Vehicle saved.'), onClose()), onError: (e) => showApiError(e) },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

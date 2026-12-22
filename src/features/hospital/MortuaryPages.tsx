import { Alert, Badge, Button, Card, Grid, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, Text, TextInput, Textarea, Timeline } from '@mantine/core'
import { IconArrowLeft, IconPlus } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { addMortuaryCharge, cancelMortuaryCharge, depositCorpse, outsideCorpse, receiveCorpse, releaseCorpse, saveFreezer, setPostmortem, settleCorpse } from '@/api/hospital'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { formatINR, rupeesToPaise } from '@/lib/money'
import type { CorpseStatus, ExpiredRow, Freezer, OutsideCorpseInput, PostmortemStatus } from '@/types/hospital'
import { useCorpse, useCorpses, useExpired, useFreezers, useHsMutation, useMortuaryServices } from './queries'

const COLORS: Record<CorpseStatus, string> = { received: 'yellow', deposited: 'blue', released: 'gray' }
const PM: Record<PostmortemStatus, string> = { none: 'Not needed', requested: 'Requested', sent: 'Sent', completed: 'Completed' }
const nowLocal = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 16)

/** Mortuary (billing manual): bodies inside, hospital deaths to receive, outside deposits. */
export function MortuaryPage() {
  const canCreate = useCan('mortuary.corpses.create')
  const [status, setStatus] = useState('inside')
  const [q, setQ] = useState('')
  const { data } = useCorpses({ status, q })
  const { data: expired } = useExpired(canCreate)
  const { data: fz } = useFreezers()
  const [receive, setReceive] = useState<ExpiredRow | null>(null)
  const [outside, setOutside] = useState(false)
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader
        title="Mortuary"
        actions={
          canCreate ? (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setOutside(true)}>
              Outside body deposit
            </Button>
          ) : undefined
        }
      />
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        {(fz ?? []).map((f) => (
          <Card key={f.id} withBorder p="xs">
            <Text size="xs" c="dimmed">
              {f.name} · {formatINR(f.ratePerDayPaise)}/day
            </Text>
            <Text fw={600}>
              {f.occupied} / {f.capacity} occupied
            </Text>
          </Card>
        ))}
      </SimpleGrid>
      {canCreate && !!expired?.length && (
        <Card withBorder radius="md">
          <Text fw={600} mb="xs">
            Hospital deaths to receive
          </Text>
          {expired.map((x) => (
            <Group key={x.admissionId} justify="space-between" py={4} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
              <Text size="sm">
                {x.patient.name} ({x.patient.uhid}) · {x.ipdNo} · {x.ward} · died {formatDateTime(x.diedAt)}
              </Text>
              <Button size="xs" onClick={() => setReceive(x)}>
                Receive body
              </Button>
            </Group>
          ))}
        </Card>
      )}
      <Group align="flex-end">
        <SegmentedControl
          value={status}
          onChange={setStatus}
          data={[
            { value: 'inside', label: 'In the mortuary' },
            { value: 'released', label: 'Released' },
            { value: 'all', label: 'All' },
          ]}
          aria-label="Mortuary filter"
        />
        <TextInput placeholder="Corpse No., name or UHID" value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search" />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Corpse No.</Table.Th>
              <Table.Th>Name</Table.Th>
              <Table.Th>Source</Table.Th>
              <Table.Th>Died</Table.Th>
              <Table.Th>Freezer / rack</Table.Th>
              <Table.Th>Post-mortem</Table.Th>
              <Table.Th>Bill</Table.Th>
              <Table.Th>Status</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((c) => (
              <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/mortuary/${c.id}`)}>
                <Table.Td ff="monospace">{c.corpseNo}</Table.Td>
                <Table.Td>
                  {c.patient.name}
                  <Text size="xs" c="dimmed">
                    {c.patient.uhid} · {c.patient.ageText} {c.patient.gender}
                  </Text>
                </Table.Td>
                <Table.Td>{c.source === 'hospital' ? `Hospital (${c.ipdNo})` : 'Outside'}</Table.Td>
                <Table.Td>{formatDateTime(c.diedAt)}</Table.Td>
                <Table.Td>
                  {c.freezerName ? `${c.freezerName}${c.rack ? ` / ${c.rack}` : ''}` : '—'}
                  {c.depositedAt && (
                    <Text size="xs" c="dimmed">
                      {c.freezerDays} day{c.freezerDays === 1 ? '' : 's'}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{PM[c.postmortem]}</Table.Td>
                <Table.Td>{c.billNo ? `${c.billNo}${c.billDuePaise ? ` · due ${formatINR(c.billDuePaise)}` : ' · paid'}` : '—'}</Table.Td>
                <Table.Td>
                  <Badge color={COLORS[c.status]}>{c.statusLabel}</Badge>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No bodies.
          </Text>
        )}
      </Card>
      {receive && <ReceiveModal x={receive} onClose={() => setReceive(null)} />}
      {outside && <OutsideModal onClose={() => setOutside(false)} />}
    </Stack>
  )
}

function ReceiveModal({ x, onClose }: { x: ExpiredRow; onClose: () => void }) {
  const [f, setF] = useState({ broughtBy: '', medicName: '', remarks: '', kinName: '', kinRelation: '', kinContact: '' })
  const m = useHsMutation(receiveCorpse)
  const nav = useNavigate()
  return (
    <Modal opened onClose={onClose} title={`Receive the body: ${x.patient.name}`}>
      <Stack gap="sm">
        <Text size="sm">
          {x.ipdNo} · {x.ward} · died {formatDateTime(x.diedAt)}
        </Text>
        <TextInput label="Brought by" value={f.broughtBy} onChange={(e) => setF({ ...f, broughtBy: e.currentTarget.value })} />
        <TextInput label="Medical officer" value={f.medicName} onChange={(e) => setF({ ...f, medicName: e.currentTarget.value })} />
        <Group grow>
          <TextInput label="Next of kin" placeholder="Blank: the attendant" value={f.kinName} onChange={(e) => setF({ ...f, kinName: e.currentTarget.value })} />
          <TextInput label="Relation" value={f.kinRelation} onChange={(e) => setF({ ...f, kinRelation: e.currentTarget.value })} />
          <TextInput label="Contact" value={f.kinContact} onChange={(e) => setF({ ...f, kinContact: e.currentTarget.value })} />
        </Group>
        <Textarea label="Remarks" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
        <Group justify="flex-end">
          <Button
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                {
                  admissionId: x.admissionId,
                  broughtBy: f.broughtBy,
                  medicName: f.medicName,
                  remarks: f.remarks,
                  kin: f.kinName ? { name: f.kinName, relation: f.kinRelation, contact: f.kinContact } : {},
                },
                { onSuccess: (c) => (notifySaved(`${c.corpseNo}: body received.`), nav(`/mortuary/${c.id}`)), onError: (e) => showApiError(e) },
              )
            }
          >
            Receive
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function OutsideModal({ onClose }: { onClose: () => void }) {
  const { data: fz } = useFreezers()
  const [f, setF] = useState<OutsideCorpseInput>({
    name: '',
    gender: 'M',
    approxAge: 0,
    diedAt: nowLocal(),
    religion: '',
    nationality: 'Indian',
    address: '',
    mobile: '',
    permitNo: '',
    nationalId: '',
    kin: {},
    placeOfDeath: '',
    causeOfDeath: '',
    broughtBy: '',
    broughtFrom: '',
    medicName: '',
    infectiousRemark: '',
    remarks: '',
    freezerId: null,
    rack: '',
  })
  const set = (p: Partial<OutsideCorpseInput>) => setF({ ...f, ...p })
  const m = useHsMutation(outsideCorpse)
  const nav = useNavigate()
  const t = (label: string, k: keyof OutsideCorpseInput, span = 4) => (
    <Grid.Col span={span}>
      <TextInput label={label} value={String(f[k] ?? '')} onChange={(e) => set({ [k]: e.currentTarget.value } as Partial<OutsideCorpseInput>)} />
    </Grid.Col>
  )
  return (
    <Modal opened onClose={onClose} title="Outside body deposit" size="xl">
      <Grid gap="sm">
        <Grid.Col span={4}>
          <TextInput label="Name" withAsterisk placeholder="Unknown male / female" value={f.name} onChange={(e) => set({ name: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={2}>
          <Select
            label="Sex"
            data={[
              { value: 'M', label: 'Male' },
              { value: 'F', label: 'Female' },
              { value: 'O', label: 'Other' },
            ]}
            value={f.gender}
            onChange={(v) => set({ gender: (v ?? 'M') as 'M' })}
            allowDeselect={false}
          />
        </Grid.Col>
        <Grid.Col span={2}>
          <NumberInput label="Age (years)" min={0} max={120} value={f.approxAge} onChange={(v) => set({ approxAge: Number(v) || 0 })} />
        </Grid.Col>
        <Grid.Col span={4}>
          <TextInput type="datetime-local" label="Date / time of death" withAsterisk value={f.diedAt} onChange={(e) => set({ diedAt: e.currentTarget.value })} />
        </Grid.Col>
        {t('Religion', 'religion')}
        {t('Nationality', 'nationality')}
        {t('Mobile', 'mobile')}
        {t('Address', 'address', 8)}
        {t('Permit No.', 'permitNo')}
        {t('National ID (Aadhaar)', 'nationalId')}
        {t('Place of death', 'placeOfDeath')}
        {t('Cause of death', 'causeOfDeath')}
        {t('Brought by', 'broughtBy')}
        {t('Brought from', 'broughtFrom')}
        {t('Medical officer', 'medicName')}
        <Grid.Col span={4}>
          <TextInput label="Next of kin" value={f.kin.name ?? ''} onChange={(e) => set({ kin: { ...f.kin, name: e.currentTarget.value } })} />
        </Grid.Col>
        <Grid.Col span={4}>
          <TextInput label="Kin relation" value={f.kin.relation ?? ''} onChange={(e) => set({ kin: { ...f.kin, relation: e.currentTarget.value } })} />
        </Grid.Col>
        <Grid.Col span={4}>
          <TextInput label="Kin contact" value={f.kin.contact ?? ''} onChange={(e) => set({ kin: { ...f.kin, contact: e.currentTarget.value } })} />
        </Grid.Col>
        <Grid.Col span={6}>
          <Select
            label="Freezer"
            clearable
            data={(fz ?? []).map((x) => ({ value: x.id, label: `${x.name} (${x.free} free)`, disabled: x.free <= 0 }))}
            value={f.freezerId ?? null}
            onChange={(v) => set({ freezerId: v })}
          />
        </Grid.Col>
        {t('Rack', 'rack', 2)}
        {t('Infectious remark', 'infectiousRemark')}
        <Grid.Col span={12}>
          <Textarea label="Remarks" value={f.remarks} onChange={(e) => set({ remarks: e.currentTarget.value })} />
        </Grid.Col>
      </Grid>
      <Group justify="flex-end" mt="md">
        <Button
          disabled={f.name.trim().length < 2 || !f.diedAt}
          loading={m.isPending}
          onClick={() =>
            m.mutate(
              { ...f, diedAt: `${f.diedAt}:00+05:30` },
              { onSuccess: (c) => (notifySaved(`${c.corpseNo}: ${c.patient.name} (${c.patient.uhid}) registered.`), nav(`/mortuary/${c.id}`)), onError: (e) => showApiError(e) },
            )
          }
        >
          Register
        </Button>
      </Group>
    </Modal>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div">
        {children || '—'}
      </Text>
    </Stack>
  )
}

/** One body: freezer, post-mortem, services, settlement and release. */
export function CorpsePage() {
  const { id } = useParams()
  const { data: c } = useCorpse(id)
  const { data: fz } = useFreezers()
  const { data: services } = useMortuaryServices()
  const canEdit = useCan('mortuary.corpses.edit')
  const canCharge = useCan('mortuary.charges.create')
  const canCancel = useCan('mortuary.charges.cancel')
  const [freezerId, setFreezerId] = useState<string | null>(null)
  const [rack, setRack] = useState('')
  const [svc, setSvc] = useState<string | null>(null)
  const [qty, setQty] = useState<number | string>(1)
  const [collectedBy, setCollectedBy] = useState('')
  const m = useHsMutation((fn: () => Promise<unknown>) => fn())
  const nav = useNavigate()
  if (!c) return null
  const run = (fn: () => Promise<unknown>, done: string) => m.mutate(fn, { onSuccess: () => notifySaved(done), onError: (e) => showApiError(e) })
  const live = c.status !== 'released'
  return (
    <Stack gap="lg">
      <PageHeader
        title={`${c.corpseNo}: ${c.patient.name}`}
        actions={
          <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={() => nav('/mortuary')}>
            Mortuary
          </Button>
        }
      />
      <Card withBorder radius="md">
        <Group gap="xs" mb="sm">
          <Badge color={COLORS[c.status]}>{c.statusLabel}</Badge>
          <Badge variant="light">{c.source === 'hospital' ? `Hospital death · ${c.ipdNo}` : 'Outside body'}</Badge>
          {c.infectiousRemark && <Badge color="red">{c.infectiousRemark}</Badge>}
        </Group>
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <Field label="UHID / age / sex">{`${c.patient.uhid} · ${c.patient.ageText} ${c.patient.gender}`}</Field>
          <Field label="Died">{formatDateTime(c.diedAt)}</Field>
          <Field label="Place / cause">{[c.placeOfDeath, c.causeOfDeath].filter(Boolean).join(' · ')}</Field>
          <Field label="Received">{`${formatDateTime(c.receivedAt)} · ${c.receivedByName}`}</Field>
          <Field label="Brought by / from">{[c.broughtBy, c.broughtFrom].filter(Boolean).join(' · ')}</Field>
          <Field label="Next of kin">{[c.kin.name, c.kin.relation, c.kin.contact].filter(Boolean).join(', ')}</Field>
          <Field label="Permit / national ID">{[c.permitNo, c.nationalId].filter(Boolean).join(' · ')}</Field>
          <Field label="Religion / nationality">{[c.religion, c.nationality].filter(Boolean).join(' · ')}</Field>
        </SimpleGrid>
      </Card>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder radius="md">
          <Text fw={600} mb="xs">
            Freezer and post-mortem
          </Text>
          <Text size="sm" mb="xs">
            {c.freezerName
              ? `${c.freezerName}${c.rack ? `, rack ${c.rack}` : ''} since ${formatDateTime(c.depositedAt!)} (${c.freezerDays} day${c.freezerDays === 1 ? '' : 's'})`
              : 'Not in a freezer yet.'}
          </Text>
          {canEdit && live && (
            <Group align="flex-end" mb="sm">
              <Select
                label={c.freezerId ? 'Move to' : 'Freezer'}
                data={(fz ?? []).map((x) => ({ value: x.id, label: `${x.name} (${x.free} free)`, disabled: x.free <= 0 && x.id !== c.freezerId }))}
                value={freezerId}
                onChange={setFreezerId}
                w={200}
              />
              <TextInput label="Rack" value={rack} onChange={(e) => setRack(e.currentTarget.value)} w={100} />
              <Button size="xs" disabled={!freezerId} loading={m.isPending} onClick={() => run(() => depositCorpse(c.id, { freezerId: freezerId!, rack }), 'Freezer saved.')}>
                Deposit
              </Button>
            </Group>
          )}
          <Select
            label="Post-mortem"
            disabled={!canEdit || !live}
            data={(Object.keys(PM) as PostmortemStatus[]).map((k) => ({ value: k, label: PM[k] }))}
            value={c.postmortem}
            onChange={(v) => v && run(() => setPostmortem(c.id, v as PostmortemStatus), 'Post-mortem status saved.')}
            allowDeselect={false}
            w={200}
          />
        </Card>
        <Card withBorder radius="md">
          <Text fw={600} mb="xs">
            Charges
          </Text>
          <Table>
            <Table.Tbody>
              {c.bill.freezer && (
                <Table.Tr>
                  <Table.Td>
                    Freezer ({c.bill.freezer.freezerName}) × {c.bill.freezer.days} day{c.bill.freezer.days === 1 ? '' : 's'}
                  </Table.Td>
                  <Table.Td ta="right">{formatINR(c.bill.freezer.amountPaise)}</Table.Td>
                  <Table.Td />
                </Table.Tr>
              )}
              {c.charges.map((ch) => (
                <Table.Tr key={ch.id} style={{ textDecoration: ch.status === 'cancelled' ? 'line-through' : undefined, opacity: ch.status === 'cancelled' ? 0.5 : 1 }}>
                  <Table.Td>
                    {ch.name} × {ch.qty}
                  </Table.Td>
                  <Table.Td ta="right">{formatINR(ch.qty * ch.ratePaise)}</Table.Td>
                  <Table.Td>
                    {canCancel && ch.status === 'active' && !c.billId && (
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => run(() => cancelMortuaryCharge(ch.id), 'Service cancelled.')}>
                        Cancel
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
              <Table.Tr>
                <Table.Td fw={700}>Total</Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(c.bill.totalPaise)}
                </Table.Td>
                <Table.Td />
              </Table.Tr>
            </Table.Tbody>
          </Table>
          {canCharge && live && !c.billId && (
            <Group align="flex-end" mt="xs">
              <Select label="Service" data={(services ?? []).map((s) => ({ value: s.id, label: `${s.name} · ${formatINR(s.ratePaise)}` }))} value={svc} onChange={setSvc} searchable w={260} />
              <NumberInput label="Qty" min={1} max={100} value={qty} onChange={setQty} w={80} />
              <Button size="xs" disabled={!svc} loading={m.isPending} onClick={() => run(() => addMortuaryCharge(c.id, { serviceId: svc!, qty: Number(qty) || 1 }), 'Service added.')}>
                Add
              </Button>
            </Group>
          )}
          {c.billNo ? (
            <Alert color={c.billDuePaise ? 'orange' : 'teal'} p="xs" mt="sm">
              Bill {c.billNo}: {c.billDuePaise ? `${formatINR(c.billDuePaise)} due at the billing counter (an advance can be used).` : 'paid.'}
            </Alert>
          ) : (
            canCharge &&
            live && (
              <Button mt="sm" variant="light" disabled={!c.bill.totalPaise} loading={m.isPending} onClick={() => run(() => settleCorpse(c.id), 'Mortuary bill made.')}>
                Settle: make the bill (freezer days till now)
              </Button>
            )
          )}
        </Card>
      </SimpleGrid>
      {canEdit && live && (
        <Card withBorder radius="md">
          <Group align="flex-end">
            <TextInput label="Collected by (name, relation)" value={collectedBy} onChange={(e) => setCollectedBy(e.currentTarget.value)} w={320} />
            <Button color="dark" disabled={collectedBy.trim().length < 2} loading={m.isPending} onClick={() => run(() => releaseCorpse(c.id, { collectedBy, remarks: '' }), 'Body released.')}>
              Release the body
            </Button>
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            The bill must be made and paid before the release.
          </Text>
        </Card>
      )}
      {c.status === 'released' && (
        <Alert color="gray">
          Released {formatDateTime(c.releasedAt!)} to {c.collectedBy} by {c.releasedByName}.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Timeline bulletSize={10} lineWidth={2} active={c.history.length - 1}>
          {c.history.map((h, i) => (
            <Timeline.Item key={i} title={h.action}>
              <Text size="xs" c="dimmed">
                {formatDateTime(h.at)} · {h.by}
              </Text>
            </Timeline.Item>
          ))}
        </Timeline>
      </Card>
    </Stack>
  )
}

/** Freezer master: capacity and the daily rate. */
export function FreezersPage() {
  const canEdit = useCan('mortuary.freezers.edit')
  const { data } = useFreezers(true)
  const [edit, setEdit] = useState<Freezer | 'new' | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader
        title="Freezers"
        actions={
          canEdit ? (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
              Add freezer
            </Button>
          ) : undefined
        }
      />
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Freezer</Table.Th>
              <Table.Th>Capacity</Table.Th>
              <Table.Th>Occupied</Table.Th>
              <Table.Th>Rate per day</Table.Th>
              <Table.Th>Status</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((f) => (
              <Table.Tr key={f.id} style={{ cursor: canEdit ? 'pointer' : undefined }} onClick={() => canEdit && setEdit(f)}>
                <Table.Td>{f.name}</Table.Td>
                <Table.Td>{f.capacity}</Table.Td>
                <Table.Td>{f.occupied}</Table.Td>
                <Table.Td>{formatINR(f.ratePerDayPaise)}</Table.Td>
                <Table.Td>{f.active ? <Badge color="teal">Active</Badge> : <Badge color="gray">Inactive</Badge>}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {edit && <FreezerModal f={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Stack>
  )
}

function FreezerModal({ f, onClose }: { f: Freezer | null; onClose: () => void }) {
  const [name, setName] = useState(f?.name ?? '')
  const [capacity, setCapacity] = useState<number | string>(f?.capacity ?? 2)
  const [rate, setRate] = useState(f ? String(f.ratePerDayPaise / 100) : '')
  const [active, setActive] = useState(f?.active ?? true)
  const m = useHsMutation(() => saveFreezer(f?.id ?? null, { name, capacity: Number(capacity) || 1, ratePerDayPaise: rupeesToPaise(rate || '0') ?? 0, active }))
  return (
    <Modal opened onClose={onClose} title={f ? `Freezer: ${f.name}` : 'Add freezer'}>
      <Stack gap="sm">
        <TextInput label="Name" withAsterisk value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <NumberInput label="Capacity (bodies)" min={1} max={50} value={capacity} onChange={setCapacity} />
        <TextInput label="Rate per day (₹)" value={rate} onChange={(e) => setRate(e.currentTarget.value)} />
        <Switch label="Active" checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button disabled={!name.trim()} loading={m.isPending} onClick={() => m.mutate(undefined, { onSuccess: () => (notifySaved('Freezer saved.'), onClose()), onError: (e) => showApiError(e) })}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

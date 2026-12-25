import { Badge, Button, Card, Group, Modal, NumberInput, ScrollArea, Select, Stack, Switch, Table, Tabs, Text, TextInput, Textarea } from '@mantine/core'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { cssdCancel, cssdCountSheet, cssdIssue, cssdReceive, cssdReject, cssdSendBack, cssdSterilise, cssdUsage, createCssdRequest, saveCssdSet, type CssdCounts, type CssdSetInput } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { addDays, formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { CSSD_STATUS_COLORS, CSSD_STATUS_LABELS, type CssdRequestView, type CssdSet } from '@/types/ot'
import { useCssdRequests, useCssdSets, useOtBookings, useOtMutation } from './queries'

function StatusBadge({ r }: { r: CssdRequestView }) {
  return <Badge color={CSSD_STATUS_COLORS[r.status]}>{CSSD_STATUS_LABELS[r.status]}</Badge>
}

function Lines({ r }: { r: CssdRequestView }) {
  return (
    <Stack gap={0}>
      {r.lines.map((l) => (
        <Text size="sm" key={l.setId}>
          {l.name} × {l.qty}
        </Text>
      ))}
      {r.shortfall.length > 0 && (
        <Text size="xs" c="red">
          Short: {r.shortfall.map((s) => `${s.name} × ${s.missing}`).join(', ')}
        </Text>
      )}
    </Stack>
  )
}

/** Counts per instrument (use on the patient, or what goes back). */
function CountsModal({ r, mode, onClose }: { r: CssdRequestView; mode: 'usage' | 'return'; onClose: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>(
    Object.fromEntries(r.lines.flatMap((l) => l.items.map((i) => [`${l.setId}|${i.name}`, mode === 'usage' ? i.used : (i.returned ?? i.qty)]))),
  )
  const [remarks, setRemarks] = useState('')
  const body = (): CssdCounts => r.lines.map((l) => ({ setId: l.setId, items: l.items.map((i) => ({ name: i.name, count: counts[`${l.setId}|${i.name}`] ?? 0 })) }))
  const m = useOtMutation(() => (mode === 'usage' ? cssdUsage(r.id, body()) : cssdSendBack(r.id, body(), remarks)))
  return (
    <Modal opened onClose={onClose} title={mode === 'usage' ? `Count sheet: ${r.reqNo}` : `Return to CSSD: ${r.reqNo}`} size="lg">
      <Stack gap="sm">
        <Text size="sm">
          {r.patient.name} {r.bookingNo && `· ${r.bookingNo} ${r.procedure}`}
        </Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Set</Table.Th>
              <Table.Th>Instrument</Table.Th>
              <Table.Th>Issued</Table.Th>
              <Table.Th>{mode === 'usage' ? 'Used' : 'Returned'}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {r.lines.flatMap((l) =>
              l.items.map((i) => {
                const k = `${l.setId}|${i.name}`
                return (
                  <Table.Tr key={k} bg={mode === 'return' && (counts[k] ?? 0) < i.qty ? 'var(--mantine-color-red-0)' : undefined}>
                    <Table.Td>{l.name}</Table.Td>
                    <Table.Td>{i.name}</Table.Td>
                    <Table.Td>{i.qty}</Table.Td>
                    <Table.Td>
                      <NumberInput size="xs" w={80} min={0} max={i.qty} value={counts[k] ?? 0} onChange={(v) => setCounts({ ...counts, [k]: Number(v) || 0 })} aria-label={`${i.name} ${mode}`} />
                    </Table.Td>
                  </Table.Tr>
                )
              }),
            )}
          </Table.Tbody>
        </Table>
        {mode === 'return' && <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: () => {
                  notifySaved(mode === 'usage' ? 'Use counted.' : 'Sent back to the CSSD.')
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            {mode === 'usage' ? 'Save' : 'Return'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function RequestModal({ onClose }: { onClose: () => void }) {
  const { data: sets } = useCssdSets()
  const { data: bookings } = useOtBookings({ from: addDays(todayIST(), -1), to: addDays(todayIST(), 14), status: 'open' })
  const [bookingId, setBookingId] = useState<string | null>(null)
  const [lines, setLines] = useState<{ setId: string; qty: number }[]>([{ setId: '', qty: 1 }])
  const [remarks, setRemarks] = useState('')
  const m = useOtMutation(() => createCssdRequest({ ...(bookingId ? { bookingId } : {}), lines: lines.filter((l) => l.setId), remarks }))
  return (
    <Modal opened onClose={onClose} title="Send CSSD requisition" size="lg">
      <Stack gap="sm">
        <Select
          label="For the surgery (optional)"
          data={(bookings ?? []).map((b) => ({ value: b.id, label: `${b.bookingNo} · ${b.patient.name} · ${b.procedure} · ${formatDay(b.date)} ${b.startTime}` }))}
          value={bookingId}
          onChange={setBookingId}
          searchable
          clearable
        />
        {lines.map((l, i) => (
          <Group key={i} align="flex-end">
            <Select
              label="Set list"
              data={(sets ?? []).map((s) => ({ value: s.id, label: `${s.code} ${s.name} (${s.available} available)` }))}
              value={l.setId || null}
              onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, setId: v ?? '' } : x)))}
              w={320}
              searchable
            />
            <NumberInput label="Copies" min={1} max={20} w={90} value={l.qty} onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(v) || 1 } : x)))} />
            {lines.length > 1 && (
              <Button variant="subtle" color="red" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove set">
                <IconTrash size={16} />
              </Button>
            )}
          </Group>
        ))}
        <Button size="xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setLines([...lines, { setId: '', qty: 1 }])} w="fit-content">
          Add items
        </Button>
        <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={!lines.some((l) => l.setId)}
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: (r) => {
                  notifySaved(`${r.reqNo} sent to the CSSD.`)
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Send
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** CSSD request / return, status and use, and the patient count sheet (the OT's side). */
export function CssdRequestsPage() {
  const canCreate = useCan('cssd.requests.create')
  const canCancel = useCan('cssd.requests.cancel')
  const [status, setStatus] = useState('open')
  const [from, setFrom] = useState(addDays(todayIST(), -7))
  const [to, setTo] = useState(todayIST())
  const [q, setQ] = useState('')
  const { data } = useCssdRequests({ status, from, to, q })
  const [creating, setCreating] = useState(false)
  const [counts, setCounts] = useState<{ r: CssdRequestView; mode: 'usage' | 'return' } | null>(null)
  const cancel = useOtMutation((id: string) => cssdCancel(id))
  return (
    <Stack gap="lg">
      <PageHeader
        title="CSSD request / return"
        actions={
          canCreate && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
              New request
            </Button>
          )
        }
      />
      <Tabs defaultValue="status" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="status">Requisition status and use</Tabs.Tab>
          <Tabs.Tab value="count">Patient count sheet</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="status" pt="md">
          <Card withBorder radius="md" p={0}>
            <Group p="sm" align="flex-end">
              <TextInput label="Request / OT No. / patient" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
              <TextInput type="date" label="From date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
              <TextInput type="date" label="To date" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
              <Select
                label="Status"
                value={status}
                onChange={(v) => setStatus(v ?? 'open')}
                data={[{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }, ...Object.entries(CSSD_STATUS_LABELS).map(([value, label]) => ({ value, label }))]}
              />
            </Group>
            <RequestTable
              rows={data ?? []}
              actions={(r) => (
                <Group gap={4} wrap="nowrap">
                  {canCreate && (r.status === 'issued' || r.status === 'returnRequested') && (
                    <Button size="xs" variant="light" onClick={() => setCounts({ r, mode: 'usage' })}>
                      Count use
                    </Button>
                  )}
                  {canCreate && r.status === 'issued' && (
                    <Button size="xs" variant="light" color="orange" onClick={() => setCounts({ r, mode: 'return' })}>
                      Return
                    </Button>
                  )}
                  {canCancel && r.status === 'requested' && (
                    <Button loading={cancel.isPending} size="xs" variant="subtle" color="red" onClick={() => cancel.mutate(r.id, { onError: (e) => showApiError(e) })}>
                      Cancel
                    </Button>
                  )}
                </Group>
              )}
            />
          </Card>
        </Tabs.Panel>
        <Tabs.Panel value="count" pt="md">
          <CountSheet onCount={(r) => setCounts({ r, mode: 'usage' })} canCount={canCreate} />
        </Tabs.Panel>
      </Tabs>
      {creating && <RequestModal onClose={() => setCreating(false)} />}
      {counts && <CountsModal r={counts.r} mode={counts.mode} onClose={() => setCounts(null)} />}
    </Stack>
  )
}

function CountSheet({ onCount, canCount }: { onCount: (r: CssdRequestView) => void; canCount: boolean }) {
  const [uhid, setUhid] = useState('')
  const [rows, setRows] = useState<CssdRequestView[] | null>(null)
  const [busy, setBusy] = useState(false)
  const search = async () => {
    setBusy(true)
    try {
      setRows(await cssdCountSheet(uhid.trim()))
    } catch (e) {
      showApiError(e)
    }
    setBusy(false)
  }
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" align="flex-end">
        <TextInput label="UHID" value={uhid} onChange={(e) => setUhid(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && void search()} />
        <Button loading={busy} disabled={!uhid.trim()} onClick={() => void search()}>
          Search
        </Button>
      </Group>
      {rows && (
        <RequestTable
          rows={rows}
          actions={(r) =>
            canCount && (
              <Button size="xs" variant="light" onClick={() => onCount(r)}>
                Count use
              </Button>
            )
          }
        />
      )}
      {rows && !rows.length && (
        <Text size="sm" c="dimmed" p="sm">
          No CSSD sets are out for this patient.
        </Text>
      )}
    </Card>
  )
}

function RequestTable({ rows, actions }: { rows: CssdRequestView[]; actions: (r: CssdRequestView) => ReactNode }) {
  return (
    <ScrollArea>
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Request</Table.Th>
            <Table.Th>Patient / surgery</Table.Th>
            <Table.Th>Sets</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th>Requested</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td>{r.reqNo}</Table.Td>
              <Table.Td>
                <Text size="sm">{r.patient.name || '—'}</Text>
                <Text size="xs" c="dimmed">
                  {[r.patient.uhid, r.bookingNo, r.procedure].filter(Boolean).join(' · ')}
                </Text>
              </Table.Td>
              <Table.Td>
                <Lines r={r} />
              </Table.Td>
              <Table.Td>
                <StatusBadge r={r} />
                {r.sterilisationLoad && (
                  <Text size="xs" c="dimmed">
                    Load {r.sterilisationLoad}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                <Text size="xs">
                  {formatDateTime(r.createdAt)} · {r.createdByName}
                </Text>
              </Table.Td>
              <Table.Td>{actions(r)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </ScrollArea>
  )
}

/** CSSD desk: issue requested sets, take them back (with the count) and sterilise them. */
export function CssdDeskPage() {
  const can = useCan('cssd.desk.edit')
  const [status, setStatus] = useState('open')
  const { data } = useCssdRequests({ status })
  const issue = useOtMutation((id: string) => cssdIssue(id))
  const [modal, setModal] = useState<{ r: CssdRequestView; kind: 'reject' | 'receive' | 'sterilise' } | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="CSSD desk" />
      <SetsAvailability />
      <Card withBorder radius="md" p={0}>
        <Group p="sm">
          <Select
            label="Status"
            value={status}
            onChange={(v) => setStatus(v ?? 'open')}
            data={[{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }, ...Object.entries(CSSD_STATUS_LABELS).map(([value, label]) => ({ value, label }))]}
          />
        </Group>
        <RequestTable
          rows={data ?? []}
          actions={(r) =>
            can && (
              <Group gap={4} wrap="nowrap">
                {r.status === 'requested' && (
                  <>
                    <Button
                      size="xs"
                      loading={issue.isPending && issue.variables === r.id}
                      onClick={() => issue.mutate(r.id, { onSuccess: (x) => notifySaved(`${x.reqNo} issued.`), onError: (e) => showApiError(e) })}
                    >
                      Issue
                    </Button>
                    <Button size="xs" variant="subtle" color="red" onClick={() => setModal({ r, kind: 'reject' })}>
                      Reject
                    </Button>
                  </>
                )}
                {r.status === 'returnRequested' && (
                  <Button size="xs" variant="light" onClick={() => setModal({ r, kind: 'receive' })}>
                    Receive back
                  </Button>
                )}
                {r.status === 'returned' && (
                  <Button size="xs" variant="light" color="teal" onClick={() => setModal({ r, kind: 'sterilise' })}>
                    Sterilised
                  </Button>
                )}
              </Group>
            )
          }
        />
      </Card>
      {modal && <DeskModal {...modal} onClose={() => setModal(null)} />}
    </Stack>
  )
}

function DeskModal({ r, kind, onClose }: { r: CssdRequestView; kind: 'reject' | 'receive' | 'sterilise'; onClose: () => void }) {
  const [text, setText] = useState('')
  const [remarks, setRemarks] = useState('')
  const m = useOtMutation(() => (kind === 'reject' ? cssdReject(r.id, text) : kind === 'receive' ? cssdReceive(r.id, remarks) : cssdSterilise(r.id, text, remarks)))
  const title = { reject: `Reject ${r.reqNo}`, receive: `Receive back ${r.reqNo}`, sterilise: `Sterilised: ${r.reqNo}` }[kind]
  return (
    <Modal opened onClose={onClose} title={title}>
      <Stack gap="sm">
        <Lines r={r} />
        {kind === 'receive' && (
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Instrument</Table.Th>
                <Table.Th>Issued</Table.Th>
                <Table.Th>Returned</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {r.lines.flatMap((l) =>
                l.items.map((i) => (
                  <Table.Tr key={`${l.setId}${i.name}`} bg={(i.returned ?? i.qty) < i.qty ? 'var(--mantine-color-red-0)' : undefined}>
                    <Table.Td>
                      {l.name}: {i.name}
                    </Table.Td>
                    <Table.Td>{i.qty}</Table.Td>
                    <Table.Td>{i.returned ?? i.qty}</Table.Td>
                  </Table.Tr>
                )),
              )}
            </Table.Tbody>
          </Table>
        )}
        {kind === 'reject' && <Textarea label="Reason" withAsterisk value={text} onChange={(e) => setText(e.currentTarget.value)} />}
        {kind === 'sterilise' && <TextInput label="Steriliser load / batch no." withAsterisk value={text} onChange={(e) => setText(e.currentTarget.value)} />}
        {kind !== 'reject' && <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            color={kind === 'reject' ? 'red' : undefined}
            disabled={(kind === 'reject' && text.trim().length < 3) || (kind === 'sterilise' && !text.trim())}
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: () => {
                  notifySaved('Saved.')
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
    </Modal>
  )
}

function SetsAvailability() {
  const { data } = useCssdSets()
  return (
    <Group gap="sm">
      {(data ?? []).map((s) => (
        <Badge key={s.id} size="lg" variant="light" color={s.available ? 'teal' : 'red'}>
          {s.name}: {s.available} of {s.copies} sterile
        </Badge>
      ))}
    </Group>
  )
}

/** CSSD set master: what each instrument set holds and how many copies the CSSD keeps. */
export function CssdSetsPage() {
  const { data } = useCssdSets(true)
  const can = { create: useCan('cssd.sets.create'), edit: useCan('cssd.sets.edit') }
  const [edit, setEdit] = useState<CssdSet | 'new' | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader
        title="CSSD sets"
        actions={
          can.create && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
              New set
            </Button>
          )
        }
      />
      <Card withBorder radius="md" p={0}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Code</Table.Th>
              <Table.Th>Set</Table.Th>
              <Table.Th>Instruments</Table.Th>
              <Table.Th>Copies</Table.Th>
              <Table.Th>Available</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((s) => (
              <Table.Tr key={s.id} opacity={s.active ? 1 : 0.5}>
                <Table.Td>{s.code}</Table.Td>
                <Table.Td fw={600}>{s.name}</Table.Td>
                <Table.Td>
                  <Text size="sm" lineClamp={2}>
                    {s.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
                  </Text>
                </Table.Td>
                <Table.Td>{s.copies}</Table.Td>
                <Table.Td>{s.available}</Table.Td>
                <Table.Td>
                  {can.edit && (
                    <Button size="xs" variant="subtle" onClick={() => setEdit(s)}>
                      Edit
                    </Button>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {edit && <SetModal s={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Stack>
  )
}

function SetModal({ s, onClose }: { s: CssdSet | null; onClose: () => void }) {
  const [f, setF] = useState<CssdSetInput>({ code: s?.code ?? '', name: s?.name ?? '', copies: s?.copies ?? 1, items: s?.items ?? [{ name: '', qty: 1 }], active: s?.active ?? true })
  const m = useOtMutation((v: CssdSetInput) => saveCssdSet(s?.id ?? null, v))
  const items = f.items.filter((i) => i.name.trim())
  return (
    <Modal opened onClose={onClose} title={s ? `Edit ${s.name}` : 'New CSSD set'} size="lg">
      <Stack gap="sm">
        <Group grow>
          <TextInput label="Code" withAsterisk value={f.code} onChange={(e) => setF({ ...f, code: e.currentTarget.value })} />
          <TextInput label="Set name" withAsterisk value={f.name} onChange={(e) => setF({ ...f, name: e.currentTarget.value })} />
          <NumberInput label="Copies held" min={1} max={500} value={f.copies} onChange={(v) => setF({ ...f, copies: Number(v) || 1 })} />
        </Group>
        <Text size="sm" fw={500}>
          Instruments in one copy
        </Text>
        {f.items.map((i, k) => (
          <Group key={k} gap="xs">
            <TextInput
              placeholder="Instrument"
              value={i.name}
              onChange={(e) => setF({ ...f, items: f.items.map((x, j) => (j === k ? { ...x, name: e.currentTarget.value } : x)) })}
              w={300}
              aria-label={`Instrument ${k + 1}`}
            />
            <NumberInput
              min={1}
              max={999}
              w={90}
              value={i.qty}
              onChange={(v) => setF({ ...f, items: f.items.map((x, j) => (j === k ? { ...x, qty: Number(v) || 1 } : x)) })}
              aria-label={`Quantity ${k + 1}`}
            />
            {f.items.length > 1 && (
              <Button variant="subtle" color="red" onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== k) })} aria-label="Remove instrument">
                <IconTrash size={16} />
              </Button>
            )}
          </Group>
        ))}
        <Button size="xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setF({ ...f, items: [...f.items, { name: '', qty: 1 }] })} w="fit-content">
          Add instrument
        </Button>
        {s && <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={!f.code.trim() || f.name.trim().length < 2 || !items.length}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                { ...f, items },
                {
                  onSuccess: () => {
                    notifySaved('Set saved.')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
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

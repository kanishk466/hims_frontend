import { Alert, Badge, Button, Card, Checkbox, Group, NumberInput, Radio, ScrollArea, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { addEntry, addSurgery, saveForm, strikeRecord } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import type { Answers, CountRow, CountSheetData, OtEntryKind, OtFormKind, OtRecord, OtView, TatData } from '@/types/ot'
import { PRE_OP_CHECKLIST, type FieldSpec, type SectionSpec } from './otFormSpecs'
import { COUNT_ITEMS, STAFF_TYPES, fromLocalInput, localInput, nowLocal, writable } from './otLib'
import { useOtContext, useOtMutation, useOtRecords } from './queries'

function SavedBy({ r }: { r: Pick<OtRecord, 'byName' | 'updatedAt'> | undefined }) {
  return r ? (
    <Text size="xs" c="dimmed">
      Last updated by {r.byName}, {formatDateTime(r.updatedAt)}
    </Text>
  ) : null
}

/** Loads a one-per-booking form and renders it once the saved answers are known. */
function FormLoader<T>({ b, kind, children }: { b: OtView; kind: OtFormKind; children: (saved: OtRecord<T> | undefined) => ReactNode }) {
  const { data, isPending } = useOtRecords<T>(b.id, [kind])
  if (isPending) return null
  const saved = (data ?? []).find((r) => r.kind === kind && r.status === 'active')
  return <>{children(saved)}</>
}

function useSaveForm(b: OtView, kind: OtFormKind, label: string) {
  const m = useOtMutation((body: unknown) => saveForm(b.id, kind, body))
  return { m, save: (body: unknown) => m.mutate(body, { onSuccess: () => notifySaved(`${label} saved.`), onError: (e) => showApiError(e) }) }
}

// ------------------------------------------------------------------ generic answers form

function FieldInput({ f, value, onChange, ro }: { f: FieldSpec; value: Answers[string] | undefined; onChange: (v: string | boolean) => void; ro: boolean }) {
  switch (f.type) {
    case 'check':
      return <Checkbox label={f.label} checked={value === true} onChange={(e) => onChange(e.currentTarget.checked)} disabled={ro} mt="md" />
    case 'yesno':
      return (
        <Radio.Group label={f.label} value={typeof value === 'string' ? value : ''} onChange={onChange}>
          <Group gap="sm" mt={4}>
            <Radio value="yes" label="Yes" disabled={ro} />
            <Radio value="no" label="No" disabled={ro} />
          </Group>
        </Radio.Group>
      )
    case 'choice':
      return (
        <Radio.Group label={f.label} value={typeof value === 'string' ? value : ''} onChange={onChange}>
          <Group gap="sm" mt={4}>
            {(f.options ?? []).map((o) => (
              <Radio key={o.value} value={o.value} label={o.label} disabled={ro} />
            ))}
          </Group>
        </Radio.Group>
      )
    case 'time':
      return <TextInput type="time" label={f.label} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.currentTarget.value)} readOnly={ro} />
    case 'textarea':
      return <Textarea label={f.label} autosize minRows={2} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.currentTarget.value)} readOnly={ro} />
    default:
      return <TextInput label={f.label} value={typeof value === 'string' ? value : value === undefined ? '' : String(value)} onChange={(e) => onChange(e.currentTarget.value)} readOnly={ro} />
  }
}

/** A form of sections of questions; the answers are saved together (and saved over). */
export function AnswerForm({
  b,
  kind,
  title,
  sections,
  editPermission,
}: {
  b: OtView
  kind: OtFormKind
  title: string
  sections: SectionSpec[]
  editPermission: 'ot.flowsheet.edit' | 'ot.anaesthesia.edit'
}) {
  const can = useCan(editPermission) && writable(b)
  return (
    <FormLoader<{ answers: Answers }> b={b} kind={kind}>
      {(saved) => <AnswerFormInner b={b} kind={kind} title={title} sections={sections} ro={!can} saved={saved} />}
    </FormLoader>
  )
}

function AnswerFormInner({
  b,
  kind,
  title,
  sections,
  ro,
  saved,
}: {
  b: OtView
  kind: OtFormKind
  title: string
  sections: SectionSpec[]
  ro: boolean
  saved: OtRecord<{ answers: Answers }> | undefined
}) {
  const [a, setA] = useState<Answers>(saved?.data.answers ?? {})
  const { m, save } = useSaveForm(b, kind, title)
  const clean = () => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v !== false))
  return (
    <Stack gap="md">
      {sections.map((s) => (
        <Card key={s.title} withBorder radius="md">
          <Text fw={700} mb="xs">
            {s.title}
          </Text>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm" verticalSpacing="xs">
            {s.fields
              .filter((f) => !f.showIf || a[f.showIf.key] === f.showIf.value)
              .map((f) => (
                <div key={f.key} style={f.span ? { gridColumn: `span ${f.span}` } : undefined}>
                  <FieldInput f={f} value={a[f.key]} onChange={(v) => setA({ ...a, [f.key]: v })} ro={ro} />
                </div>
              ))}
          </SimpleGrid>
        </Card>
      ))}
      <Group justify="space-between">
        <SavedBy r={saved} />
        {!ro && (
          <Button loading={m.isPending} onClick={() => save({ answers: clean() })}>
            Save
          </Button>
        )}
      </Group>
    </Stack>
  )
}

// ------------------------------------------------------------------ pre-operative checklist

export function PreOpChecklistForm({ b }: { b: OtView }) {
  const can = useCan('ot.flowsheet.edit') && writable(b)
  return (
    <FormLoader<{ answers: Answers }> b={b} kind="preOpChecklist">
      {(saved) => <PreOpInner b={b} ro={!can} saved={saved} />}
    </FormLoader>
  )
}

function PreOpInner({ b, ro, saved }: { b: OtView; ro: boolean; saved: OtRecord<{ answers: Answers }> | undefined }) {
  const [a, setA] = useState<Answers>(saved?.data.answers ?? {})
  const { m, save } = useSaveForm(b, 'preOpChecklist', 'Pre-operative checklist')
  const str = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : '')
  const yesNo = (k: string) => (
    <Radio.Group value={str(k)} onChange={(v) => setA({ ...a, [k]: v })} aria-label={k}>
      <Group gap={6} wrap="nowrap">
        <Radio size="xs" value="yes" label="Yes" disabled={ro} />
        <Radio size="xs" value="no" label="No" disabled={ro} />
      </Group>
    </Radio.Group>
  )
  return (
    <Stack gap="sm">
      <Card withBorder radius="md" p={0}>
        <ScrollArea>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th>Value</Table.Th>
                <Table.Th>Ward</Table.Th>
                <Table.Th>Comment ward</Table.Th>
                <Table.Th>OT</Table.Th>
                <Table.Th>Comment OT</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {PRE_OP_CHECKLIST.map((sec) => [
                <Table.Tr key={sec.title}>
                  <Table.Td colSpan={6} fw={700} bg="var(--mantine-color-gray-0)">
                    {sec.title}
                  </Table.Td>
                </Table.Tr>,
                ...sec.items.map((it) => (
                  <Table.Tr key={it.key}>
                    <Table.Td>{it.label}</Table.Td>
                    <Table.Td>
                      {it.valueField && <TextInput size="xs" value={str(it.key)} onChange={(e) => setA({ ...a, [it.key]: e.currentTarget.value })} readOnly={ro} aria-label={it.label} />}
                    </Table.Td>
                    <Table.Td>{yesNo(`${it.key}_ward`)}</Table.Td>
                    <Table.Td>
                      <TextInput
                        size="xs"
                        value={str(`${it.key}_wardNote`)}
                        onChange={(e) => setA({ ...a, [`${it.key}_wardNote`]: e.currentTarget.value })}
                        readOnly={ro}
                        aria-label={`${it.label} ward comment`}
                      />
                    </Table.Td>
                    <Table.Td>{yesNo(`${it.key}_ot`)}</Table.Td>
                    <Table.Td>
                      <TextInput
                        size="xs"
                        value={str(`${it.key}_otNote`)}
                        onChange={(e) => setA({ ...a, [`${it.key}_otNote`]: e.currentTarget.value })}
                        readOnly={ro}
                        aria-label={`${it.label} OT comment`}
                      />
                    </Table.Td>
                  </Table.Tr>
                )),
              ])}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
      <Group justify="space-between">
        <SavedBy r={saved} />
        {!ro && (
          <Button loading={m.isPending} onClick={() => save({ answers: Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '')) })}>
            Save
          </Button>
        )}
      </Group>
    </Stack>
  )
}

// ------------------------------------------------------------------ OT TAT

/** OT TAT: the time of each step (the kin display reads it), the staff in and out, more surgeries in the same sitting. */
export function TatForm({ b }: { b: OtView }) {
  const can = useCan('ot.flowsheet.edit') && writable(b)
  return (
    <Stack gap="md">
      <FormLoader<TatData> b={b} kind="tat">
        {(saved) => <TatInner b={b} ro={!can} saved={saved} />}
      </FormLoader>
      <ExtraSurgeries b={b} />
    </Stack>
  )
}

function TatInner({ b, ro, saved }: { b: OtView; ro: boolean; saved: OtRecord<TatData> | undefined }) {
  const { data: ctx } = useOtContext()
  const [steps, setSteps] = useState<Record<string, string>>(Object.fromEntries(Object.entries(saved?.data.steps ?? {}).map(([k, v]) => [k, localInput(v)])))
  const [staff, setStaff] = useState<TatData['staff']>(saved?.data.staff ?? [])
  const [draft, setDraft] = useState({ type: '', name: '', in: '', out: '' })
  const { m, save } = useSaveForm(b, 'tat', 'OT TAT')
  return (
    <Card withBorder radius="md">
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Step</Table.Th>
              <Table.Th>Date and time</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(ctx?.tatSteps ?? []).map((s) => (
              <Table.Tr key={s.key}>
                <Table.Td>{s.label}</Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <TextInput size="xs" type="datetime-local" value={steps[s.key] ?? ''} onChange={(e) => setSteps({ ...steps, [s.key]: e.currentTarget.value })} readOnly={ro} aria-label={s.label} />
                    {!ro && !steps[s.key] && (
                      <Button size="compact-xs" variant="light" onClick={() => setSteps({ ...steps, [s.key]: nowLocal() })}>
                        Now
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Stack gap="xs">
          {!ro && (
            <Group gap="xs" align="flex-end">
              <Select size="xs" label="Staff type" data={STAFF_TYPES} value={draft.type || null} onChange={(v) => setDraft({ ...draft, type: v ?? '' })} w={160} />
              <TextInput size="xs" label="Staff" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.currentTarget.value })} w={150} />
              <TextInput size="xs" type="time" label="In" value={draft.in} onChange={(e) => setDraft({ ...draft, in: e.currentTarget.value })} />
              <TextInput size="xs" type="time" label="Out" value={draft.out} onChange={(e) => setDraft({ ...draft, out: e.currentTarget.value })} />
              <Button
                size="xs"
                disabled={!draft.type || draft.name.trim().length < 2}
                onClick={() => {
                  setStaff([...staff, { ...draft, name: draft.name.trim() }])
                  setDraft({ type: '', name: '', in: '', out: '' })
                }}
              >
                Add
              </Button>
            </Group>
          )}
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Staff type</Table.Th>
                <Table.Th>Staff</Table.Th>
                <Table.Th>In</Table.Th>
                <Table.Th>Out</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {staff.map((s, i) => (
                <Table.Tr key={`${s.type}-${s.name}-${i}`}>
                  <Table.Td>{s.type}</Table.Td>
                  <Table.Td>{s.name}</Table.Td>
                  <Table.Td>{s.in}</Table.Td>
                  <Table.Td>{s.out}</Table.Td>
                  <Table.Td>
                    {!ro && (
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => setStaff(staff.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}>
                        <IconTrash size={14} />
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Stack>
      </SimpleGrid>
      <Group justify="space-between" mt="sm">
        <SavedBy r={saved} />
        {!ro && (
          <Button loading={m.isPending} onClick={() => save({ steps: Object.fromEntries(Object.entries(steps).map(([k, v]) => [k, fromLocalInput(v)])), staff })}>
            Save
          </Button>
        )}
      </Group>
    </Card>
  )
}

/** Multiple surgery add: charged with the surgery (at once if it is already done). */
function ExtraSurgeries({ b }: { b: OtView }) {
  const { data: ctx } = useOtContext()
  const can = useCan(['ot.flowsheet.edit', 'ot.notes.edit', 'ot.booking.edit']) && ['scheduled', 'received', 'done'].includes(b.status)
  const [serviceId, setServiceId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const m = useOtMutation(() => addSurgery(b.id, { serviceId, name }))
  return (
    <Card withBorder radius="md">
      <Text fw={700} mb="xs">
        Multiple surgery add
      </Text>
      <Table mb="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Surgery</Table.Th>
            <Table.Th>Added</Table.Th>
            <Table.Th>By</Table.Th>
            <Table.Th>Billed</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <Table.Tr>
            <Table.Td>{b.procedure}</Table.Td>
            <Table.Td>{formatDateTime(b.createdAt)}</Table.Td>
            <Table.Td>{b.createdByName}</Table.Td>
            <Table.Td>{b.serviceName ? (b.status === 'done' ? 'Yes' : 'When done') : 'No charge'}</Table.Td>
          </Table.Tr>
          {b.extraSurgeries.map((x, i) => (
            <Table.Tr key={`${x.name}-${i}`}>
              <Table.Td>{x.name}</Table.Td>
              <Table.Td>{formatDateTime(x.at)}</Table.Td>
              <Table.Td>{x.by}</Table.Td>
              <Table.Td>{x.chargeId ? 'Yes' : x.serviceId ? 'When done' : 'No charge'}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {can && (
        <Group align="flex-end" gap="xs">
          <Select label="New surgery" data={(ctx?.services ?? []).map((s) => ({ value: s.id, label: s.name }))} value={serviceId} onChange={setServiceId} searchable clearable w={320} />
          <TextInput label="Name (optional)" value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <Button
            leftSection={<IconPlus size={14} />}
            disabled={!serviceId && name.trim().length < 2}
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: () => {
                  notifySaved('Surgery added.')
                  setServiceId(null)
                  setName('')
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Add surgery
          </Button>
        </Group>
      )}
    </Card>
  )
}

/** OT TAT analysis: the steps round a circle, green once reached. */
export function TatAnalysis({ b }: { b: OtView }) {
  const { data: ctx } = useOtContext()
  const { data } = useOtRecords<TatData>(b.id, ['tat'])
  const steps = data?.find((r) => r.status === 'active')?.data.steps ?? {}
  const list = ctx?.tatSteps ?? []
  const R = 170
  const C = 230
  return (
    <Card withBorder radius="md">
      <svg viewBox="0 0 460 460" width="100%" style={{ maxWidth: 520, display: 'block', margin: '0 auto' }} role="img" aria-label="OT TAT analysis">
        {list.map((s, i) => {
          const a1 = (i / list.length) * 2 * Math.PI - Math.PI / 2
          const a2 = ((i + 1) / list.length) * 2 * Math.PI - Math.PI / 2
          const done = !!steps[s.key]
          return i < list.length - 1 ? (
            <line
              key={`l-${s.key}`}
              x1={C + R * Math.cos(a1)}
              y1={C + R * Math.sin(a1)}
              x2={C + R * Math.cos(a2)}
              y2={C + R * Math.sin(a2)}
              stroke={done && steps[list[i + 1]!.key] ? '#2f9e44' : '#e03131'}
              strokeWidth={5}
            />
          ) : null
        })}
        {list.map((s, i) => {
          const ang = (i / list.length) * 2 * Math.PI - Math.PI / 2
          const x = C + R * Math.cos(ang)
          const y = C + R * Math.sin(ang)
          const at = steps[s.key]
          return (
            <g key={s.key}>
              <circle cx={x} cy={y} r={38} fill={at ? '#2f9e44' : '#e03131'} />
              <text x={x} y={y - 4} textAnchor="middle" fontSize={10} fill="white" fontWeight={700}>
                {s.label.length > 18 ? `${s.label.slice(0, 16)}…` : s.label}
              </text>
              <text x={x} y={y + 10} textAnchor="middle" fontSize={10} fill="white">
                {at ? localInput(at).slice(11, 16) : '—'}
              </text>
            </g>
          )
        })}
        <text x={C} y={C - 12} textAnchor="middle" fontSize={14} fill="#7048e8" fontWeight={700}>
          {b.procedure.length > 34 ? `${b.procedure.slice(0, 32)}…` : b.procedure}
        </text>
        <text x={C} y={C + 8} textAnchor="middle" fontSize={13} fill="#7048e8">
          By {b.surgeonName}
        </text>
        <text x={C} y={C + 26} textAnchor="middle" fontSize={13} fill="#7048e8">
          On {b.date.split('-').reverse().join('-')}
        </text>
      </svg>
    </Card>
  )
}

// ------------------------------------------------------------------ count sheet

const total1 = (r: CountRow) => r.initial + r.added.reduce((t, n) => t + n, 0)
const total2 = (r: CountRow) => total1(r) + r.added2.reduce((t, n) => t + n, 0)
const blankRow = (name: string): CountRow => ({ name, initial: 0, added: [], first: null, added2: [], second: null, final: null })

export function CountSheetForm({ b }: { b: OtView }) {
  const can = useCan('ot.flowsheet.edit') && writable(b)
  return (
    <FormLoader<CountSheetData> b={b} kind="countSheet">
      {(saved) => <CountInner b={b} ro={!can} saved={saved} />}
    </FormLoader>
  )
}

function CountInner({ b, ro, saved }: { b: OtView; ro: boolean; saved: OtRecord<CountSheetData> | undefined }) {
  const [rows, setRows] = useState<CountRow[]>(saved?.data.rows?.length ? saved.data.rows : COUNT_ITEMS.map(blankRow))
  const [scrub, setScrub] = useState(saved?.data.scrubNurse ?? '')
  const [circ, setCirc] = useState(saved?.data.circulatingNurse ?? '')
  const [extra, setExtra] = useState('')
  const { m, save } = useSaveForm(b, 'countSheet', 'Count sheet')
  const set = (i: number, patch: Partial<CountRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const n = (v: string | number) => (v === '' ? null : Number(v))
  const mismatched = rows.filter((r) => r.final !== null && r.final !== total2(r))
  const numCell = (value: number | null, onChange: (v: number | null) => void, label: string) => (
    <NumberInput size="xs" w={56} min={0} max={999} hideControls value={value ?? ''} onChange={(v) => onChange(n(v))} readOnly={ro} aria-label={label} />
  )
  return (
    <Stack gap="sm">
      {mismatched.length > 0 && <Alert color="red">Final count does not match: {mismatched.map((r) => `${r.name} (expected ${total2(r)}, counted ${r.final})`).join(', ')}.</Alert>}
      <Card withBorder radius="md" p={0}>
        <ScrollArea>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th>Initial</Table.Th>
                <Table.Th>Additional</Table.Th>
                <Table.Th>Total</Table.Th>
                <Table.Th>First</Table.Th>
                <Table.Th>Additional</Table.Th>
                <Table.Th>Total</Table.Th>
                <Table.Th>Second</Table.Th>
                <Table.Th>Final</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r, i) => (
                <Table.Tr key={r.name} bg={r.final !== null && r.final !== total2(r) ? 'var(--mantine-color-red-0)' : undefined}>
                  <Table.Td>{r.name}</Table.Td>
                  <Table.Td>{numCell(r.initial, (v) => set(i, { initial: v ?? 0 }), `${r.name} initial`)}</Table.Td>
                  <Table.Td>
                    <Group gap={2} wrap="nowrap">
                      {[0, 1, 2, 3, 4].map((k) => (
                        <span key={k}>
                          {numCell(r.added[k] ?? null, (v) => set(i, { added: Object.assign([...r.added], { [k]: v ?? 0 }).filter((x) => x !== undefined) }), `${r.name} additional ${k + 1}`)}
                        </span>
                      ))}
                    </Group>
                  </Table.Td>
                  <Table.Td fw={600}>{total1(r)}</Table.Td>
                  <Table.Td>{numCell(r.first, (v) => set(i, { first: v }), `${r.name} first count`)}</Table.Td>
                  <Table.Td>
                    <Group gap={2} wrap="nowrap">
                      {[0, 1, 2, 3].map((k) => (
                        <span key={k}>
                          {numCell(r.added2[k] ?? null, (v) => set(i, { added2: Object.assign([...r.added2], { [k]: v ?? 0 }).filter((x) => x !== undefined) }), `${r.name} additional later ${k + 1}`)}
                        </span>
                      ))}
                    </Group>
                  </Table.Td>
                  <Table.Td fw={600}>{total2(r)}</Table.Td>
                  <Table.Td>{numCell(r.second, (v) => set(i, { second: v }), `${r.name} second count`)}</Table.Td>
                  <Table.Td>{numCell(r.final, (v) => set(i, { final: v }), `${r.name} final count`)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
      <Group align="flex-end">
        {!ro && (
          <>
            <TextInput size="xs" label="Another item" value={extra} onChange={(e) => setExtra(e.currentTarget.value)} />
            <Button
              size="xs"
              variant="light"
              disabled={!extra.trim() || rows.some((r) => r.name.toLowerCase() === extra.trim().toLowerCase())}
              onClick={() => {
                setRows([...rows, blankRow(extra.trim())])
                setExtra('')
              }}
            >
              Add item
            </Button>
          </>
        )}
        <TextInput size="xs" label="Scrub nurse" value={scrub} onChange={(e) => setScrub(e.currentTarget.value)} readOnly={ro} />
        <TextInput size="xs" label="Circulating nurse" value={circ} onChange={(e) => setCirc(e.currentTarget.value)} readOnly={ro} />
      </Group>
      <Group justify="space-between">
        <SavedBy r={saved} />
        {!ro && (
          <Button loading={m.isPending} onClick={() => save({ rows: rows.filter((r) => total2(r) > 0 || r.final !== null || r.first !== null), scrubNurse: scrub, circulatingNurse: circ })}>
            Save
          </Button>
        )}
      </Group>
    </Stack>
  )
}

// ------------------------------------------------------------------ entries (many per booking)

/** Entries are struck off with a reason, never deleted. */
function EntryList<T>({
  b,
  kind,
  editPermission,
  columns,
}: {
  b: OtView
  kind: OtEntryKind
  editPermission: 'ot.flowsheet.edit' | 'ot.anaesthesia.edit'
  columns: { label: string; render: (d: T) => ReactNode }[]
}) {
  const { data } = useOtRecords<T>(b.id, [kind])
  const can = useCan(editPermission) && writable(b)
  const strike = useOtMutation((v: { id: string; reason: string }) => strikeRecord(v.id, v.reason))
  return (
    <Card withBorder radius="md" p={0}>
      <ScrollArea>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Time</Table.Th>
              {columns.map((c) => (
                <Table.Th key={c.label}>{c.label}</Table.Th>
              ))}
              <Table.Th>Entry by</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? [])
              .filter((r) => r.kind === kind)
              .map((r) => (
                <Table.Tr key={r.id} style={r.status === 'struck' ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>
                  <Table.Td>{formatDateTime(r.at)}</Table.Td>
                  {columns.map((c) => (
                    <Table.Td key={c.label}>{c.render(r.data)}</Table.Td>
                  ))}
                  <Table.Td>
                    {r.byName}
                    {r.struckReason && (
                      <Text size="xs" c="red">
                        Struck: {r.struckReason}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {can && r.status === 'active' && (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="red"
                        onClick={() => {
                          const reason = window.prompt('Why strike off this entry?') ?? ''
                          if (reason.trim().length >= 3) strike.mutate({ id: r.id, reason: reason.trim() }, { onError: (e) => showApiError(e) })
                        }}
                      >
                        Strike off
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
          </Table.Tbody>
        </Table>
      </ScrollArea>
    </Card>
  )
}

function useEntry(b: OtView, kind: OtEntryKind, label: string, after: () => void) {
  const m = useOtMutation((v: { at?: string; data: unknown }) => addEntry(b.id, kind, v))
  return { m, add: (v: { at?: string; data: unknown }) => m.mutate(v, { onSuccess: () => (notifySaved(`${label} saved.`), after()), onError: (e) => showApiError(e) }) }
}

const PRODUCTS = [
  { value: 'wholeBlood', label: 'Whole blood' },
  { value: 'prbc', label: 'Packed red cells' },
  { value: 'ffp', label: 'Fresh frozen plasma' },
  { value: 'platelets', label: 'Platelets' },
  { value: 'cryo', label: 'Cryoprecipitate' },
  { value: 'other', label: 'Other' },
]
const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
type Obs = { interval: string; time: string; bp: string; temp: string; pulse: string; resp: string; spo2: string; remark: string }
const blankObs: Obs = { interval: '', time: '', bp: '', temp: '', pulse: '', resp: '', spo2: '', remark: '' }

/** Blood transfusion records: the unit, who started and checked it, observations, reaction. */
export function TransfusionTab({ b }: { b: OtView }) {
  const can = useCan('ot.flowsheet.edit') && writable(b)
  const blank = {
    diagnosis: '',
    product: 'prbc',
    patientGroup: '',
    unitGroup: '',
    unitNo: '',
    expiry: '',
    startedBy: '',
    checkedBy: '',
    startedAt: '',
    endedAt: '',
    amountMl: '' as number | '',
    returnedToLab: false,
    reaction: false,
    reactionNote: '',
  }
  const [f, setF] = useState(blank)
  const [obs, setObs] = useState<Obs[]>([blankObs])
  const { m, add } = useEntry(b, 'transfusion', 'Transfusion record', () => (setF(blank), setObs([blankObs])))
  return (
    <Stack gap="md">
      {can && (
        <Card withBorder radius="md">
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <TextInput label="Diagnosis" withAsterisk value={f.diagnosis} onChange={(e) => setF({ ...f, diagnosis: e.currentTarget.value })} />
            <Select label="Blood product transfused" data={PRODUCTS} value={f.product} onChange={(v) => setF({ ...f, product: v ?? 'prbc' })} />
            <TextInput label="Blood unit no." withAsterisk value={f.unitNo} onChange={(e) => setF({ ...f, unitNo: e.currentTarget.value })} />
            <Select label="Patient blood group" data={GROUPS} value={f.patientGroup || null} onChange={(v) => setF({ ...f, patientGroup: v ?? '' })} clearable />
            <Select label="Blood unit group" data={GROUPS} value={f.unitGroup || null} onChange={(v) => setF({ ...f, unitGroup: v ?? '' })} clearable />
            <TextInput type="date" label="Expiry date" value={f.expiry} onChange={(e) => setF({ ...f, expiry: e.currentTarget.value })} />
            <TextInput label="Transfusion started by" value={f.startedBy} onChange={(e) => setF({ ...f, startedBy: e.currentTarget.value })} />
            <TextInput label="Counter checked by" value={f.checkedBy} onChange={(e) => setF({ ...f, checkedBy: e.currentTarget.value })} />
            <NumberInput label="Amount transfused (ml)" min={0} max={5000} value={f.amountMl} onChange={(v) => setF({ ...f, amountMl: v === '' ? '' : Number(v) })} />
            <TextInput type="time" label="Transfusion started" value={f.startedAt} onChange={(e) => setF({ ...f, startedAt: e.currentTarget.value })} />
            <TextInput type="time" label="Transfusion ended" value={f.endedAt} onChange={(e) => setF({ ...f, endedAt: e.currentTarget.value })} />
          </SimpleGrid>
          <Text fw={600} mt="md" mb={4}>
            Observation
          </Text>
          <Table>
            <Table.Thead>
              <Table.Tr>
                {['Interval', 'Time', 'BP', 'Temp', 'Pulse', 'Resp', 'SpO₂', 'Remark', ''].map((h) => (
                  <Table.Th key={h}>{h}</Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {obs.map((o, i) => (
                <Table.Tr key={i}>
                  {(['interval', 'time', 'bp', 'temp', 'pulse', 'resp', 'spo2', 'remark'] as const).map((k) => (
                    <Table.Td key={k}>
                      <TextInput
                        size="xs"
                        type={k === 'time' ? 'time' : 'text'}
                        value={o[k]}
                        onChange={(e) => setObs(obs.map((x, j) => (j === i ? { ...x, [k]: e.currentTarget.value } : x)))}
                        aria-label={`${k} ${i + 1}`}
                      />
                    </Table.Td>
                  ))}
                  <Table.Td>
                    {obs.length > 1 && (
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => setObs(obs.filter((_, j) => j !== i))} aria-label="Remove observation">
                        <IconTrash size={14} />
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Button size="xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setObs([...obs, blankObs])} mt={4}>
            Add observation
          </Button>
          <Group mt="sm">
            <Checkbox label="Blood returned to lab" checked={f.returnedToLab} onChange={(e) => setF({ ...f, returnedToLab: e.currentTarget.checked })} />
            <Checkbox label="Transfusion reaction" checked={f.reaction} onChange={(e) => setF({ ...f, reaction: e.currentTarget.checked })} />
            {f.reaction && <TextInput placeholder="Reaction details" value={f.reactionNote} onChange={(e) => setF({ ...f, reactionNote: e.currentTarget.value })} />}
          </Group>
          <Group justify="flex-end">
            <Button
              disabled={f.diagnosis.trim().length < 2 || !f.unitNo.trim()}
              loading={m.isPending}
              onClick={() => {
                const { amountMl, ...rest } = f
                add({ data: { ...rest, ...(amountMl === '' ? {} : { amountMl }), observations: obs.filter((o) => Object.values(o).some(Boolean)) } })
              }}
            >
              Save
            </Button>
          </Group>
        </Card>
      )}
      <EntryList<{ diagnosis: string; product: string; unitNo: string; patientGroup: string; unitGroup: string; startedAt: string; endedAt: string; amountMl?: number; reaction: boolean }>
        b={b}
        kind="transfusion"
        editPermission="ot.flowsheet.edit"
        columns={[
          { label: 'Diagnosis', render: (d) => d.diagnosis },
          { label: 'Product', render: (d) => PRODUCTS.find((p) => p.value === d.product)?.label ?? d.product },
          { label: 'Unit', render: (d) => `${d.unitNo} (${d.unitGroup || '?'})` },
          { label: 'Patient group', render: (d) => d.patientGroup },
          { label: 'Started – ended', render: (d) => `${d.startedAt || '—'} – ${d.endedAt || '—'}` },
          { label: 'Amount', render: (d) => (d.amountMl ? `${d.amountMl} ml` : '') },
          { label: 'Reaction', render: (d) => (d.reaction ? <Badge color="red">Yes</Badge> : 'No') },
        ]}
      />
    </Stack>
  )
}

/** Anaesthetic drugs: medicines, gases, volatile agents, antibiotics, tourniquet. */
export function AnaesthesiaDrugsTab({ b }: { b: OtView }) {
  const can = useCan('ot.anaesthesia.edit') && writable(b)
  const blank = { medicines: '', n2oAir: '', o2: '', volatileAgents: '', volatileAt: '', antibiotics: '', antibioticsAt: '', tourniquet: false, tourniquetSite: '', remarks: '' }
  const [f, setF] = useState(blank)
  const [at, setAt] = useState(nowLocal())
  const { m, add } = useEntry(b, 'anaesthesiaDrugs', 'Anaesthetic drugs', () => setF(blank))
  return (
    <Stack gap="md">
      {can && (
        <Card withBorder radius="md">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput type="datetime-local" label="Date and time" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
            <span />
            <Textarea label="Medicines" withAsterisk autosize minRows={2} value={f.medicines} onChange={(e) => setF({ ...f, medicines: e.currentTarget.value })} />
            <Stack gap="xs">
              <TextInput label="N₂O / Air" value={f.n2oAir} onChange={(e) => setF({ ...f, n2oAir: e.currentTarget.value })} />
              <TextInput label="O₂" value={f.o2} onChange={(e) => setF({ ...f, o2: e.currentTarget.value })} />
            </Stack>
            <Textarea label="Volatile agents" autosize value={f.volatileAgents} onChange={(e) => setF({ ...f, volatileAgents: e.currentTarget.value })} />
            <TextInput type="time" label="Volatile agents: time" value={f.volatileAt} onChange={(e) => setF({ ...f, volatileAt: e.currentTarget.value })} />
            <Textarea label="Antibiotics" autosize value={f.antibiotics} onChange={(e) => setF({ ...f, antibiotics: e.currentTarget.value })} />
            <TextInput type="time" label="Antibiotics: time" value={f.antibioticsAt} onChange={(e) => setF({ ...f, antibioticsAt: e.currentTarget.value })} />
            <Checkbox label="Tourniquet" checked={f.tourniquet} onChange={(e) => setF({ ...f, tourniquet: e.currentTarget.checked })} mt="sm" />
            {f.tourniquet ? <TextInput label="Tourniquet site" value={f.tourniquetSite} onChange={(e) => setF({ ...f, tourniquetSite: e.currentTarget.value })} /> : <span />}
            <TextInput label="Remarks" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
          </SimpleGrid>
          <Group justify="flex-end" mt="sm">
            <Button disabled={f.medicines.trim().length < 2} loading={m.isPending} onClick={() => add({ at: fromLocalInput(at) ?? undefined, data: f })}>
              Save
            </Button>
          </Group>
        </Card>
      )}
      <EntryList<typeof blank>
        b={b}
        kind="anaesthesiaDrugs"
        editPermission="ot.anaesthesia.edit"
        columns={[
          { label: 'Medicines', render: (d) => d.medicines },
          { label: 'N₂O / O₂', render: (d) => [d.n2oAir, d.o2].filter(Boolean).join(' / ') },
          { label: 'Volatile', render: (d) => [d.volatileAgents, d.volatileAt].filter(Boolean).join(' at ') },
          { label: 'Antibiotics', render: (d) => [d.antibiotics, d.antibioticsAt].filter(Boolean).join(' at ') },
          { label: 'Tourniquet', render: (d) => (d.tourniquet ? `Yes ${d.tourniquetSite}` : '') },
        ]}
      />
    </Stack>
  )
}

type Vitals = {
  bpSys?: number
  bpDia?: number
  pulse?: number
  fio2?: number
  spo2?: number
  etco2?: number
  paw?: number
  cvp?: number
  tempC?: number
  crystalloidsMl?: number
  colloidMl?: number
  bloodMl?: number
  bloodLossMl?: number
  urineMl?: number
  comments: string
}
const VITAL_FIELDS: { key: keyof Omit<Vitals, 'comments'>; label: string; group: string }[] = [
  { key: 'bpSys', label: 'BP systolic', group: 'Vitals' },
  { key: 'bpDia', label: 'BP diastolic', group: 'Vitals' },
  { key: 'pulse', label: 'Pulse', group: 'Vitals' },
  { key: 'fio2', label: 'FiO₂ %', group: 'Monitoring' },
  { key: 'spo2', label: 'SpO₂ %', group: 'Monitoring' },
  { key: 'etco2', label: 'EtCO₂', group: 'Monitoring' },
  { key: 'paw', label: 'PAW', group: 'Monitoring' },
  { key: 'cvp', label: 'CVP', group: 'Monitoring' },
  { key: 'tempC', label: 'Temp °C', group: 'Monitoring' },
  { key: 'crystalloidsMl', label: 'Crystalloids ml', group: 'Fluids' },
  { key: 'colloidMl', label: 'Colloid ml', group: 'Fluids' },
  { key: 'bloodMl', label: 'Blood ml', group: 'Fluids' },
  { key: 'bloodLossMl', label: 'Blood loss ml', group: 'Fluids' },
  { key: 'urineMl', label: 'Urine output ml', group: 'Fluids' },
]

/** Intra-operative vitals: monitoring and fluids through the surgery. */
export function IntraOpVitalsTab({ b }: { b: OtView }) {
  const can = useCan('ot.anaesthesia.edit') && writable(b)
  const [f, setF] = useState<Vitals>({ comments: '' })
  const [at, setAt] = useState(nowLocal())
  const { m, add } = useEntry(b, 'intraOpVitals', 'Intra-op vitals', () => (setF({ comments: '' }), setAt(nowLocal())))
  return (
    <Stack gap="md">
      {can && (
        <Card withBorder radius="md">
          <TextInput type="datetime-local" label="Date and time" value={at} onChange={(e) => setAt(e.currentTarget.value)} w={240} mb="sm" />
          <SimpleGrid cols={{ base: 2, sm: 4, lg: 7 }} spacing="xs">
            {VITAL_FIELDS.map((v) => (
              <NumberInput key={v.key} size="xs" label={v.label} hideControls value={f[v.key] ?? ''} onChange={(x) => setF({ ...f, [v.key]: x === '' ? undefined : Number(x) })} />
            ))}
          </SimpleGrid>
          <TextInput label="Comments" value={f.comments} onChange={(e) => setF({ ...f, comments: e.currentTarget.value })} mt="xs" />
          <Group justify="flex-end" mt="sm">
            <Button disabled={!VITAL_FIELDS.some((v) => f[v.key] !== undefined)} loading={m.isPending} onClick={() => add({ at: fromLocalInput(at) ?? undefined, data: f })}>
              Save
            </Button>
          </Group>
        </Card>
      )}
      <EntryList<Vitals>
        b={b}
        kind="intraOpVitals"
        editPermission="ot.anaesthesia.edit"
        columns={[
          { label: 'BP', render: (d) => (d.bpSys !== undefined && d.bpDia !== undefined ? `${d.bpSys}/${d.bpDia}` : '') },
          { label: 'Pulse', render: (d) => d.pulse ?? '' },
          { label: 'SpO₂', render: (d) => d.spo2 ?? '' },
          { label: 'EtCO₂', render: (d) => d.etco2 ?? '' },
          { label: 'FiO₂', render: (d) => d.fio2 ?? '' },
          { label: 'Temp', render: (d) => d.tempC ?? '' },
          { label: 'Fluids in', render: (d) => (d.crystalloidsMl ?? 0) + (d.colloidMl ?? 0) + (d.bloodMl ?? 0) || '' },
          { label: 'Blood loss', render: (d) => d.bloodLossMl ?? '' },
          { label: 'Urine', render: (d) => d.urineMl ?? '' },
          { label: 'Comments', render: (d) => d.comments },
        ]}
      />
    </Stack>
  )
}

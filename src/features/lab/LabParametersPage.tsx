import { ActionIcon, Badge, Button, Card, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core'
import { IconPlus, IconSearch, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { LabParameter, LabParameterInput, LabRange } from '@/types/lab'
import { ageFromDays, ageToDays, fromAge, rangeSummary, toAge, type UNIT_DAYS } from './lib'
import { useLabParameters, useSaveLabParameter } from './queries'

const GENDERS = [
  { value: 'B', label: 'Both' },
  { value: 'M', label: 'Male' },
  { value: 'F', label: 'Female' },
]
const UNITS = [
  { value: 'Y', label: 'years' },
  { value: 'M', label: 'months' },
  { value: 'D', label: 'days' },
]

/** Laboratory (14-Dec): parameters (observations) — unit, normal ranges by gender and age, short keys, formulas. */
export function LabParametersPage() {
  const { data: params } = useLabParameters()
  const canCreate = useCan('masters.labTests.create')
  const canEdit = useCan('masters.labTests.edit')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<LabParameter | 'new' | null>(null)
  const s = q.trim().toLowerCase()
  const shown = (params ?? []).filter((p) => !s || p.name.toLowerCase().includes(s) || p.code.toLowerCase().includes(s))
  return (
    <Stack gap="lg">
      <PageHeader
        title="Lab parameters"
        meta={params ? `${params.length} parameters` : undefined}
        actions={
          canCreate && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
              New parameter
            </Button>
          )
        }
      />
      <TextInput placeholder="Search by name or code" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={320} />
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Code</Table.Th>
              <Table.Th>Name</Table.Th>
              <Table.Th>Unit</Table.Th>
              <Table.Th>Normal ranges</Table.Th>
              <Table.Th>Short keys / formula</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((p) => (
              <Table.Tr key={p.id} style={{ cursor: canEdit ? 'pointer' : undefined, opacity: p.active ? 1 : 0.5 }} onClick={() => canEdit && setEditing(p)} aria-label={`Edit ${p.name}`}>
                <Table.Td ff="monospace">{p.code}</Table.Td>
                <Table.Td>
                  {p.name}
                  {p.resultType === 'text' && (
                    <Badge ml={6} size="xs" variant="light">
                      Text
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>{p.unit ?? ''}</Table.Td>
                <Table.Td>
                  <Text size="xs">{p.ranges.map(rangeSummary).join(' · ')}</Text>
                </Table.Td>
                <Table.Td>
                  <Text size="xs" c="dimmed">
                    {p.formula ? `= ${p.formula}` : p.options.map((o) => `${o.key}=${o.value}`).join(', ')}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {editing && <ParameterModal p={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

type RangeRow = {
  gender: 'B' | 'M' | 'F'
  from: number
  fromUnit: keyof typeof UNIT_DAYS
  to: number
  toUnit: keyof typeof UNIT_DAYS
  low: number | ''
  high: number | ''
  cl: number | ''
  ch: number | ''
  text: string
}
const toRow = (r: LabRange): RangeRow => {
  const f = fromAge(r.ageFromDays)
  const t = toAge(r.ageToDays)
  return { gender: r.gender, from: f.n, fromUnit: f.unit, to: t.n, toUnit: t.unit, low: r.low ?? '', high: r.high ?? '', cl: r.criticalLow ?? '', ch: r.criticalHigh ?? '', text: r.normalText ?? '' }
}
const n = (v: number | '') => (v === '' ? null : v)
const fromRow = (r: RangeRow): LabRange => ({
  gender: r.gender,
  ageFromDays: ageFromDays(r.from, r.fromUnit),
  ageToDays: ageToDays(r.to, r.toUnit),
  low: n(r.low),
  high: n(r.high),
  criticalLow: n(r.cl),
  criticalHigh: n(r.ch),
  normalText: r.text.trim() || null,
})

function ParameterModal({ p, onClose }: { p: LabParameter | null; onClose: () => void }) {
  const save = useSaveLabParameter()
  const [f, setF] = useState({
    code: p?.code ?? '',
    name: p?.name ?? '',
    unit: p?.unit ?? '',
    resultType: p?.resultType ?? 'numeric',
    decimals: p?.decimals ?? 1,
    formula: p?.formula ?? '',
    method: p?.method ?? '',
    active: p?.active ?? true,
  })
  const [options, setOptions] = useState(p?.options ?? [])
  const [ranges, setRanges] = useState<RangeRow[]>(() => (p?.ranges ?? [{ gender: 'B', ageFromDays: 0, ageToDays: 120 * 365 }]).map(toRow))
  const setRange = (i: number, patch: Partial<RangeRow>) => setRanges((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const submit = () => {
    const body: LabParameterInput = {
      ...f,
      unit: f.unit.trim() || null,
      formula: f.formula.trim() || null,
      method: f.method.trim() || null,
      options: options.filter((o) => o.key.trim() && o.value.trim()),
      ranges: ranges.map(fromRow),
    }
    save.mutate(
      { id: p?.id, body },
      {
        onSuccess: () => {
          notifySaved(`${body.name} saved.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  }
  return (
    <Modal opened onClose={onClose} title={p ? `Edit ${p.name}` : 'New parameter'} size="80rem">
      <Stack gap="sm">
        <Group grow align="flex-start">
          <TextInput label="Code" withAsterisk description="Used in formulas as {CODE}" value={f.code} onChange={(e) => setF({ ...f, code: e.currentTarget.value.toUpperCase() })} />
          <TextInput label="Name" withAsterisk value={f.name} onChange={(e) => setF({ ...f, name: e.currentTarget.value })} />
          <TextInput label="Unit" value={f.unit} onChange={(e) => setF({ ...f, unit: e.currentTarget.value })} />
          <NumberInput label="Decimals" min={0} max={4} value={f.decimals} onChange={(v) => setF({ ...f, decimals: Number(v) || 0 })} />
        </Group>
        <Group grow align="flex-end">
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Result
            </Text>
            <SegmentedControl
              value={f.resultType}
              onChange={(v) => setF({ ...f, resultType: v as 'numeric' | 'text' })}
              data={[
                { value: 'numeric', label: 'Number' },
                { value: 'text', label: 'Text / choice' },
              ]}
            />
          </Stack>
          <TextInput label="Formula" placeholder="{CHOL} - {HDL} - {TG} / 5" value={f.formula} onChange={(e) => setF({ ...f, formula: e.currentTarget.value })} disabled={f.resultType === 'text'} />
          <TextInput label="Method" value={f.method} onChange={(e) => setF({ ...f, method: e.currentTarget.value })} />
          <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />
        </Group>
        <Text fw={600} size="sm" mt="xs">
          Normal ranges
        </Text>
        <Table withTableBorder verticalSpacing={4}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Gender</Table.Th>
              <Table.Th>Age from</Table.Th>
              <Table.Th>Age below</Table.Th>
              {f.resultType === 'numeric' ? (
                <>
                  <Table.Th>Low</Table.Th>
                  <Table.Th>High</Table.Th>
                  <Table.Th>Critical low</Table.Th>
                  <Table.Th>Critical high</Table.Th>
                </>
              ) : (
                <Table.Th>Normal answer</Table.Th>
              )}
              <Table.Th w={40} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {ranges.map((r, i) => (
              <Table.Tr key={i}>
                <Table.Td>
                  <Select size="xs" w={90} data={GENDERS} value={r.gender} onChange={(v) => setRange(i, { gender: (v ?? 'B') as RangeRow['gender'] })} allowDeselect={false} aria-label="Gender" />
                </Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <NumberInput size="xs" w={64} min={0} value={r.from} onChange={(v) => setRange(i, { from: Number(v) || 0 })} aria-label="Age from" />
                    <Select size="xs" w={90} data={UNITS} value={r.fromUnit} onChange={(v) => setRange(i, { fromUnit: (v ?? 'Y') as RangeRow['fromUnit'] })} allowDeselect={false} aria-label="Unit" />
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <NumberInput size="xs" w={64} min={0} value={r.to} onChange={(v) => setRange(i, { to: Number(v) || 0 })} aria-label="Age below" />
                    <Select size="xs" w={90} data={UNITS} value={r.toUnit} onChange={(v) => setRange(i, { toUnit: (v ?? 'Y') as RangeRow['toUnit'] })} allowDeselect={false} aria-label="Unit" />
                  </Group>
                </Table.Td>
                {f.resultType === 'numeric' ? (
                  (['low', 'high', 'cl', 'ch'] as const).map((k) => (
                    <Table.Td key={k}>
                      <NumberInput size="xs" w={90} value={r[k]} onChange={(v) => setRange(i, { [k]: v === '' ? '' : Number(v) })} aria-label={k} hideControls decimalScale={4} />
                    </Table.Td>
                  ))
                ) : (
                  <Table.Td>
                    <TextInput size="xs" value={r.text} onChange={(e) => setRange(i, { text: e.currentTarget.value })} placeholder="Negative" aria-label="Normal answer" />
                  </Table.Td>
                )}
                <Table.Td>
                  <ActionIcon variant="subtle" color="red" onClick={() => setRanges((rs) => rs.filter((_, j) => j !== i))} aria-label="Remove range">
                    <IconTrash size={14} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPlus size={14} />}
            onClick={() => setRanges((rs) => [...rs, { gender: 'B', from: 0, fromUnit: 'Y', to: 120, toUnit: 'Y', low: '', high: '', cl: '', ch: '', text: '' }])}
          >
            Add range
          </Button>
          <Text size="xs" c="dimmed">
            A child or gender range wins over a "Both, all ages" one.
          </Text>
        </Group>
        <Text fw={600} size="sm" mt="xs">
          Help observations (short keys)
        </Text>
        <Stack gap={4}>
          {options.map((o, i) => (
            <Group key={i} gap="xs">
              <TextInput
                size="xs"
                w={90}
                placeholder="Key"
                value={o.key}
                onChange={(e) => setOptions((os) => os.map((x, j) => (j === i ? { ...x, key: e.currentTarget.value } : x)))}
                aria-label="Short key"
              />
              <TextInput
                size="xs"
                w={260}
                placeholder="Result"
                value={o.value}
                onChange={(e) => setOptions((os) => os.map((x, j) => (j === i ? { ...x, value: e.currentTarget.value } : x)))}
                aria-label="Result"
              />
              <ActionIcon variant="subtle" color="red" onClick={() => setOptions((os) => os.filter((_, j) => j !== i))} aria-label="Remove key">
                <IconTrash size={14} />
              </ActionIcon>
            </Group>
          ))}
          <Group>
            <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setOptions((os) => [...os, { key: '', value: '' }])}>
              Add short key
            </Button>
            <Text size="xs" c="dimmed">
              Typing the key in result entry fills the result, e.g. N → Negative.
            </Text>
          </Group>
        </Stack>
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending} disabled={!f.code.trim() || !f.name.trim()}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

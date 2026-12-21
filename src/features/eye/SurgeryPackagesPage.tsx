import { ActionIcon, Badge, Button, Card, Group, Modal, NumberInput, Select, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core'
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import type { EstimateHead, SurgeryPackage } from '@/types/eye'
import { ESTIMATE_HEADS, headLabel } from '@/types/eye'
import { useSaveSurgeryPackage, useSurgeryPackages } from './queries'

const total = (p: SurgeryPackage) => p.lines.reduce((s, l) => s + l.amountPaise, 0)

/** Eye (20-Dec): Masters → Surgery packages: each eye surgery and its usual charges, head by head. */
export function SurgeryPackagesPage() {
  const { data: packages } = useSurgeryPackages(true)
  const canCreate = useCan('masters.surgeryPackages.create')
  const canEdit = useCan(['masters.surgeryPackages.edit', 'masters.surgeryPackages.cancel'])
  const [editing, setEditing] = useState<SurgeryPackage | 'new' | null>(null)
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Title order={2}>Surgery packages</Title>
          <Text size="sm" c="dimmed">
            The surgery estimate starts from these amounts; the counsellor can change them for each patient.
          </Text>
        </div>
        {canCreate && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
            New package
          </Button>
        )}
      </Group>
      <Card withBorder p={0}>
        <Table striped verticalSpacing="xs" aria-label="Surgery packages">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Code</Table.Th>
              <Table.Th>Surgery</Table.Th>
              <Table.Th>Charges</Table.Th>
              <Table.Th ta="right">Total</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(packages ?? []).map((p) => (
              <Table.Tr key={p.id} opacity={p.active ? 1 : 0.55}>
                <Table.Td>{p.code}</Table.Td>
                <Table.Td>
                  {p.name}{' '}
                  {!p.active && (
                    <Badge size="xs" color="gray">
                      Inactive
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  <Text size="xs" c="dimmed">
                    {p.lines.map((l) => `${l.label || headLabel(l.head)} ${formatINR(l.amountPaise)}`).join(' · ')}
                  </Text>
                </Table.Td>
                <Table.Td ta="right" fw={600}>
                  {formatINR(total(p))}
                </Table.Td>
                <Table.Td>
                  {canEdit && (
                    <ActionIcon variant="subtle" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                      <IconPencil size={16} />
                    </ActionIcon>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      <PackageModal key={editing === 'new' ? 'new' : (editing?.id ?? 'none')} pkg={editing} onClose={() => setEditing(null)} />
    </Stack>
  )
}

type Line = { head: EstimateHead; label: string; rupees: number | '' }

function PackageModal({ pkg, onClose }: { pkg: SurgeryPackage | 'new' | null; onClose: () => void }) {
  const existing = pkg && pkg !== 'new' ? pkg : null
  const save = useSaveSurgeryPackage()
  const canCancel = useCan('masters.surgeryPackages.cancel')
  const [code, setCode] = useState(existing?.code ?? '')
  const [name, setName] = useState(existing?.name ?? '')
  const [active, setActive] = useState(existing?.active ?? true)
  const [lines, setLines] = useState<Line[]>(() =>
    existing?.lines.length ? existing.lines.map((l) => ({ head: l.head, label: l.label, rupees: l.amountPaise / 100 })) : [{ head: 'surgeon', label: '', rupees: '' }],
  )
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const sum = lines.reduce((s, l) => s + (Number(l.rupees) || 0), 0)
  const submit = () =>
    save.mutate(
      { id: existing?.id, body: { code, name, active, lines: lines.map((l) => ({ head: l.head, label: l.label, amountPaise: Math.round((Number(l.rupees) || 0) * 100) })) } },
      {
        onSuccess: () => {
          notifySaved(`${name} saved.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened={!!pkg} onClose={onClose} title={existing ? `Edit ${existing.name}` : 'New surgery package'} size="lg">
      <Stack gap="sm">
        <Group grow align="flex-start">
          <TextInput label="Code" placeholder="e.g. PHACO-IOL" value={code} onChange={(e) => setCode(e.currentTarget.value.toUpperCase())} maw={180} data-autofocus />
          <TextInput label="Surgery name" value={name} onChange={(e) => setName(e.currentTarget.value)} />
        </Group>
        <Table verticalSpacing={4} aria-label="Package charges">
          <Table.Tbody>
            {lines.map((l, i) => (
              <Table.Tr key={i}>
                <Table.Td>
                  <Select
                    size="xs"
                    aria-label={`Head ${i + 1}`}
                    data={ESTIMATE_HEADS.map(([value, label]) => ({ value, label }))}
                    value={l.head}
                    allowDeselect={false}
                    onChange={(h) => setLine(i, { head: (h ?? 'misc') as EstimateHead })}
                    w={170}
                  />
                </Table.Td>
                <Table.Td>
                  <TextInput size="xs" aria-label={`Description ${i + 1}`} placeholder={headLabel(l.head)} value={l.label} onChange={(e) => setLine(i, { label: e.currentTarget.value })} />
                </Table.Td>
                <Table.Td>
                  <NumberInput
                    size="xs"
                    aria-label={`Amount ${i + 1}`}
                    min={0}
                    thousandSeparator=","
                    hideControls
                    value={l.rupees}
                    onChange={(v) => setLine(i, { rupees: v === '' ? '' : Number(v) })}
                    w={110}
                    styles={{ input: { textAlign: 'right' } }}
                  />
                </Table.Td>
                <Table.Td>
                  <ActionIcon variant="subtle" color="red" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    <IconTrash size={14} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group justify="space-between">
          <Button size="compact-sm" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setLines((ls) => [...ls, { head: 'misc', label: '', rupees: '' }])}>
            Add a charge
          </Button>
          <Text fw={600}>Total {formatINR(Math.round(sum * 100))}</Text>
        </Group>
        {existing && <Switch label="Active" checked={active} disabled={!canCancel && existing.active} onChange={(e) => setActive(e.currentTarget.checked)} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

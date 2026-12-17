import { Badge, Button, Card, Checkbox, Group, Modal, NumberInput, ScrollArea, SimpleGrid, Stack, Switch, Table, Tabs, Text, TextInput } from '@mantine/core'
import { IconLink, IconPlus, IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { MICRO_KIND_LABELS, type MicroItem, type MicroKind } from '@/types/lab'
import { useMapMicroItem, useMicroItems, useSaveMicroItem } from './queries'

/**
 * Microbiology (17-Dec): Micro master — organisms, antibiotics and antibiotic groups — and the
 * mapping of antibiotics to each organism (what is tested against it) and to each group.
 */
export function MicroMasterPage() {
  const { data: items } = useMicroItems()
  const canCreate = useCan('masters.labTests.create')
  const canEdit = useCan('masters.labTests.edit')
  const [kind, setKind] = useState<MicroKind>('organism')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<MicroItem | 'new' | null>(null)
  const [mapping, setMapping] = useState<MicroItem | null>(null)
  const s = q.trim().toLowerCase()
  const all = items ?? []
  const shown = all.filter((i) => i.kind === kind && (!s || i.name.toLowerCase().includes(s) || i.code.toLowerCase().includes(s)))
  const name = (id: string) => all.find((x) => x.id === id)?.name ?? ''
  return (
    <Stack gap="lg">
      <PageHeader
        title="Microbiology master"
        meta={items ? `${all.filter((i) => i.kind === 'organism').length} organisms · ${all.filter((i) => i.kind === 'antibiotic').length} antibiotics` : undefined}
        actions={
          canCreate && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
              New {kind === 'antibioticGroup' ? 'group' : kind}
            </Button>
          )
        }
      />
      <Tabs value={kind} onChange={(v) => setKind((v as MicroKind) ?? 'organism')}>
        <Tabs.List>
          {(Object.keys(MICRO_KIND_LABELS) as MicroKind[]).map((k) => (
            <Tabs.Tab key={k} value={k}>
              {MICRO_KIND_LABELS[k]} ({all.filter((i) => i.kind === k).length})
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <TextInput placeholder="Search by name or code" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={320} aria-label="Search" />
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={110}>Code</Table.Th>
              <Table.Th>Name</Table.Th>
              {kind !== 'antibiotic' && <Table.Th>Antibiotics mapped</Table.Th>}
              {kind === 'antibiotic' && <Table.Th>Group</Table.Th>}
              <Table.Th w={90}>Status</Table.Th>
              <Table.Th w={220} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((i) => (
              <Table.Tr key={i.id}>
                <Table.Td ff="monospace">{i.code}</Table.Td>
                <Table.Td>{i.name}</Table.Td>
                {kind !== 'antibiotic' && (
                  <Table.Td>
                    <Text size="sm" lineClamp={1} title={i.antibioticIds.map(name).join(', ')}>
                      <b>{i.antibioticIds.length}</b>
                      {i.antibioticIds.length ? ` — ${i.antibioticIds.map(name).join(', ')}` : ' — none yet'}
                    </Text>
                  </Table.Td>
                )}
                {kind === 'antibiotic' && (
                  <Table.Td>
                    <Text size="sm" c="dimmed">
                      {all
                        .filter((g) => g.kind === 'antibioticGroup' && g.antibioticIds.includes(i.id))
                        .map((g) => g.name)
                        .join(', ') || '—'}
                    </Text>
                  </Table.Td>
                )}
                <Table.Td>
                  <Badge variant="light" color={i.active ? 'teal' : 'gray'}>
                    {i.active ? 'Active' : 'Off'}
                  </Badge>
                </Table.Td>
                <Table.Td>
                  <Group gap={4} justify="flex-end">
                    {canEdit && kind !== 'antibiotic' && (
                      <Button size="compact-sm" variant="light" leftSection={<IconLink size={14} />} onClick={() => setMapping(i)}>
                        Map antibiotics
                      </Button>
                    )}
                    {canEdit && (
                      <Button size="compact-sm" variant="default" onClick={() => setEditing(i)}>
                        Edit
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
            {!shown.length && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text c="dimmed" ta="center" py="md" size="sm">
                    Nothing here yet.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      {editing && <ItemModal item={editing === 'new' ? null : editing} kind={kind} onClose={() => setEditing(null)} />}
      {mapping && <MapModal item={mapping} items={all} onClose={() => setMapping(null)} />}
    </Stack>
  )
}

function ItemModal({ item, kind, onClose }: { item: MicroItem | null; kind: MicroKind; onClose: () => void }) {
  const save = useSaveMicroItem()
  const [code, setCode] = useState(item?.code ?? '')
  const [name, setName] = useState(item?.name ?? '')
  const [sortOrder, setSortOrder] = useState<number>(item?.sortOrder ?? 100)
  const [active, setActive] = useState(item?.active ?? true)
  const what = kind === 'antibioticGroup' ? 'antibiotic group' : kind
  return (
    <Modal opened onClose={onClose} title={item ? `Edit ${item.name}` : `New ${what}`}>
      <Stack gap="sm">
        <TextInput label="Code" withAsterisk maxLength={20} value={code} onChange={(e) => setCode(e.currentTarget.value.toUpperCase())} />
        <TextInput label="Name" withAsterisk maxLength={100} value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <NumberInput label="Order in lists" min={0} max={100000} value={sortOrder} onChange={(v) => setSortOrder(Number(v) || 0)} />
        <Switch label="Active" checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!code.trim() || !name.trim()}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { id: item?.id, body: { kind: item?.kind ?? kind, code: code.trim(), name: name.trim(), sortOrder, active } },
                {
                  onSuccess: () => {
                    notifySaved(`${name.trim()} saved.`)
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

/** Organism → antibiotics tested against it, or group → its antibiotics; grouped, a whole group at a time. */
function MapModal({ item, items, onClose }: { item: MicroItem; items: MicroItem[]; onClose: () => void }) {
  const map = useMapMicroItem()
  const [picked, setPicked] = useState<string[]>(item.antibioticIds)
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const abs = items.filter((i) => i.kind === 'antibiotic' && (i.active || item.antibioticIds.includes(i.id)))
  const groups = items.filter((i) => i.kind === 'antibioticGroup')
  // For an organism, antibiotics are shown under their groups; any left over under "Others".
  const sections =
    item.kind === 'organism'
      ? [
          ...groups.map((g) => ({ name: g.name, ids: g.antibioticIds.filter((id) => abs.some((a) => a.id === id)) })),
          { name: 'Not in a group', ids: abs.filter((a) => !groups.some((g) => g.antibioticIds.includes(a.id))).map((a) => a.id) },
        ].filter((x) => x.ids.length)
      : [{ name: 'Antibiotics', ids: abs.map((a) => a.id) }]
  const nameOf = (id: string) => abs.find((a) => a.id === id)?.name ?? ''
  const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)))
  return (
    <Modal opened onClose={onClose} title={`Map antibiotics — ${item.name}`} size="xl">
      <Stack gap="sm">
        <Group justify="space-between">
          <TextInput placeholder="Find an antibiotic" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} aria-label="Find an antibiotic" />
          <Text size="sm">
            <b>{picked.length}</b> mapped
          </Text>
        </Group>
        <ScrollArea.Autosize mah={460}>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            {sections.map((sec) => {
              const ids = sec.ids.filter((id) => !s || nameOf(id).toLowerCase().includes(s))
              if (!ids.length) return null
              const on = ids.filter((id) => picked.includes(id)).length
              return (
                <Card key={sec.name} withBorder radius="sm" p="xs">
                  <Checkbox
                    label={<Text fw={600}>{sec.name}</Text>}
                    checked={on === ids.length}
                    indeterminate={on > 0 && on < ids.length}
                    onChange={(e) => {
                      const all = e.currentTarget.checked
                      setPicked((p) => (all ? [...new Set([...p, ...ids])] : p.filter((x) => !ids.includes(x))))
                    }}
                    mb={6}
                  />
                  <Stack gap={4} pl="md">
                    {ids.map((id) => (
                      <Checkbox key={id} label={nameOf(id)} checked={picked.includes(id)} onChange={(e) => toggle(id, e.currentTarget.checked)} />
                    ))}
                  </Stack>
                </Card>
              )
            })}
          </SimpleGrid>
        </ScrollArea.Autosize>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={map.isPending}
            onClick={() =>
              map.mutate(
                { id: item.id, antibioticIds: picked },
                {
                  onSuccess: () => {
                    notifySaved(`${item.name}: ${picked.length} antibiotics mapped.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save mapping
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

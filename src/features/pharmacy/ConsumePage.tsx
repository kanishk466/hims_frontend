import { ActionIcon, Alert, Button, Card, Group, NumberInput, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { IconCheck, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { useConsume, useStock } from './queries'
import { LocationSelect } from './shared'

/** Consume items (10-Dec): a department records what it used up; the cost lands on that department. */
export function ConsumePage() {
  const [storeId, setStoreId] = useState<string | null>(null)
  const { data: stock } = useStock({ storeId })
  const [lines, setLines] = useState<{ itemId: string; name: string; unit: string; qty: number; max: number }[]>([])
  const [note, setNote] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const save = useConsume()
  const available = (stock ?? []).filter((s) => s.qty > 0 && !lines.some((l) => l.itemId === s.itemId))
  return (
    <Stack gap="lg">
      <PageHeader title="Consume items" subtitle="Record what a department used up (dressings, gloves, ward stock). Earliest-expiring batches are used first." />
      {done && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setDone(null)}>
          {done} saved.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Stack>
          <Group align="flex-end">
            <LocationSelect
              label="Department"
              withAsterisk
              value={storeId}
              onChange={(v) => {
                setStoreId(v)
                setLines([])
              }}
            />
            {storeId && (
              <Select
                label="Add item"
                placeholder={available.length ? 'Choose an item it holds' : 'No stock held'}
                searchable
                data={available.map((s) => ({ value: s.itemId, label: `${s.name} · ${s.qty} ${s.unit}` }))}
                value={null}
                onChange={(id) => {
                  const s = available.find((x) => x.itemId === id)
                  if (s) setLines((ls) => [...ls, { itemId: s.itemId, name: s.name, unit: s.unit, qty: 1, max: s.qty }])
                }}
                w={380}
              />
            )}
          </Group>
          <Table fz="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th>Held</Table.Th>
                <Table.Th w={120}>Used</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lines.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={4}>
                    <Text c="dimmed" ta="center" py="md">
                      Choose the department, then the items it used.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {lines.map((l, i) => (
                <Table.Tr key={l.itemId}>
                  <Table.Td>{l.name}</Table.Td>
                  <Table.Td>
                    {l.max} {l.unit}
                  </Table.Td>
                  <Table.Td>
                    <NumberInput
                      size="xs"
                      min={1}
                      max={l.max}
                      allowDecimal={false}
                      value={l.qty}
                      onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: Math.min(l.max, typeof v === 'number' ? v : 0) } : x)))}
                      aria-label={`Used quantity of ${l.name}`}
                    />
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={`Remove ${l.name}`}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <TextInput label="Note" value={note} onChange={(e) => setNote(e.currentTarget.value)} placeholder="e.g. Ward dressings, 10 Dec" />
          <Group justify="flex-end">
            <Button
              disabled={!storeId || !lines.length || lines.some((l) => l.qty < 1)}
              loading={save.isPending}
              onClick={() =>
                save.mutate(
                  { storeId: storeId!, ...(note.trim() ? { note: note.trim() } : {}), lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty })) },
                  {
                    onSuccess: (r) => {
                      setDone(r.docNo)
                      setLines([])
                      setNote('')
                      notifySaved(`${r.docNo} saved.`)
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Save consumption
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

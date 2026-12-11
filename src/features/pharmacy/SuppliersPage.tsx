import { ActionIcon, Button, Card, Group, Menu, Modal, Stack, Switch, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconDots, IconPencil, IconPlus, IconRestore, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { confirmDeactivate } from '@/components/confirmDeactivate'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { Generic, Supplier, SupplierInput } from '@/types/pharmacy'
import { useCreateGeneric, useGenericsMaster, useSaveSupplier, useSuppliers, useUpdateGeneric } from './queries'

/** Suppliers master (10-Dec): who the pharmacy buys from. */
export function SuppliersPage() {
  const [showInactive, setShowInactive] = useState(false)
  const { data } = useSuppliers(showInactive)
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  const save = useSaveSupplier()
  const canEdit = useCan('masters.suppliers.edit')
  const canCancel = useCan('masters.suppliers.cancel')
  const toggle = (s: Supplier) => {
    const run = () =>
      save.mutate({ id: s.id, input: { name: s.name, active: !s.active } }, { onSuccess: () => notifySaved(`${s.name} ${s.active ? 'deactivated' : 'reactivated'}.`), onError: (e) => showApiError(e) })
    if (s.active) confirmDeactivate(s.name, 'It will no longer be offered on stock entries.', run)
    else run()
  }
  return (
    <Stack gap="lg">
      <PageHeader
        title="Suppliers"
        subtitle="Distributors and manufacturers the pharmacy buys from."
        actions={
          <Can permission="masters.suppliers.create">
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
              Add supplier
            </Button>
          </Can>
        }
      />
      <Card withBorder radius="md" p={0}>
        <Group p="sm" justify="flex-end">
          <Switch label="Show inactive" checked={showInactive} onChange={(e) => setShowInactive(e.currentTarget.checked)} />
        </Group>
        <Table highlightOnHover verticalSpacing={8} fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>GSTIN</Table.Th>
              <Table.Th>Drug licence</Table.Th>
              <Table.Th>Phone</Table.Th>
              <Table.Th>Address</Table.Th>
              <Table.Th w={50} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!data?.length && (
              <Table.Tr>
                <Table.Td colSpan={6}>
                  <Text c="dimmed" ta="center" py="lg">
                    No suppliers yet.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {data?.map((s) => (
              <Table.Tr key={s.id} style={s.active ? undefined : { opacity: 0.6 }}>
                <Table.Td fw={600}>{s.name}</Table.Td>
                <Table.Td>{s.gstin}</Table.Td>
                <Table.Td>{s.drugLicenseNo}</Table.Td>
                <Table.Td>{s.phone}</Table.Td>
                <Table.Td>{s.address}</Table.Td>
                <Table.Td>
                  {(canEdit || canCancel) && (
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" aria-label={`Actions for ${s.name}`}>
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        {canEdit && (
                          <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setEditing(s)}>
                            Edit
                          </Menu.Item>
                        )}
                        {canCancel && (
                          <Menu.Item leftSection={s.active ? <IconTrash size={16} /> : <IconRestore size={16} />} color={s.active ? 'red' : undefined} onClick={() => toggle(s)}>
                            {s.active ? 'Deactivate' : 'Reactivate'}
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {editing && <SupplierModal supplier={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

function SupplierModal({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const save = useSaveSupplier()
  const [v, setV] = useState<SupplierInput>({
    name: supplier?.name ?? '',
    gstin: supplier?.gstin ?? '',
    drugLicenseNo: supplier?.drugLicenseNo ?? '',
    phone: supplier?.phone ?? '',
    address: supplier?.address ?? '',
  })
  const gstinOk = !v.gstin || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.gstin)
  return (
    <Modal opened onClose={onClose} title={supplier ? `Edit ${supplier.name}` : 'Add supplier'}>
      <Stack>
        <TextInput label="Name" withAsterisk value={v.name} onChange={(e) => setV({ ...v, name: e.currentTarget.value })} data-autofocus />
        <Group grow>
          <TextInput label="GSTIN" value={v.gstin} onChange={(e) => setV({ ...v, gstin: e.currentTarget.value.toUpperCase() })} error={gstinOk ? undefined : 'Not a valid GSTIN'} />
          <TextInput label="Drug licence no." value={v.drugLicenseNo} onChange={(e) => setV({ ...v, drugLicenseNo: e.currentTarget.value })} />
        </Group>
        <TextInput label="Phone" value={v.phone} onChange={(e) => setV({ ...v, phone: e.currentTarget.value })} />
        <Textarea label="Address" value={v.address} onChange={(e) => setV({ ...v, address: e.currentTarget.value })} autosize minRows={2} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={v.name.trim().length < 2 || !gstinOk}
            loading={save.isPending}
            onClick={() => {
              const clean = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x])) as SupplierInput
              save.mutate(
                { id: supplier?.id, input: clean },
                {
                  onSuccess: (s) => {
                    notifySaved(`${s.name} saved.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Generics master (10-Dec): the salt names items are grouped by. */
export function GenericsPage() {
  const [showInactive, setShowInactive] = useState(false)
  const { data } = useGenericsMaster(showInactive)
  const create = useCreateGeneric()
  const update = useUpdateGeneric()
  const canEdit = useCan('masters.drugs.edit')
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Generic | null>(null)
  const [editName, setEditName] = useState('')
  return (
    <Stack gap="lg">
      <PageHeader title="Generics" subtitle="Salt names. Items with the same generic are offered as substitutes at the counter." />
      <Can permission="masters.drugs.create">
        <Card withBorder radius="md">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              create.mutate(name.trim(), {
                onSuccess: (g) => {
                  notifySaved(`${g.name} added.`)
                  setName('')
                },
                onError: (err) => showApiError(err),
              })
            }}
          >
            <Group align="flex-end">
              <TextInput label="New generic" placeholder="e.g. Azithromycin" value={name} onChange={(e) => setName(e.currentTarget.value)} w={320} />
              <Button type="submit" disabled={name.trim().length < 2} loading={create.isPending}>
                Add
              </Button>
            </Group>
          </form>
        </Card>
      </Can>
      <Card withBorder radius="md" p={0}>
        <Group p="sm" justify="space-between">
          <Text size="sm" c="dimmed">
            {data?.length ?? 0} generics
          </Text>
          <Switch label="Show inactive" checked={showInactive} onChange={(e) => setShowInactive(e.currentTarget.checked)} />
        </Group>
        <Table verticalSpacing={6} fz="sm" highlightOnHover>
          <Table.Tbody>
            {data?.map((g) => (
              <Table.Tr key={g.id} style={g.active ? undefined : { opacity: 0.6 }}>
                <Table.Td>{g.name}</Table.Td>
                <Table.Td w={220} ta="right">
                  {canEdit && (
                    <Group gap={4} justify="flex-end">
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        onClick={() => {
                          setEditing(g)
                          setEditName(g.name)
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color={g.active ? 'red' : undefined}
                        onClick={() => update.mutate({ id: g.id, body: { active: !g.active } }, { onError: (e) => showApiError(e) })}
                      >
                        {g.active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </Group>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {editing && (
        <Modal opened onClose={() => setEditing(null)} title={`Rename ${editing.name}`}>
          <Stack>
            <TextInput value={editName} onChange={(e) => setEditName(e.currentTarget.value)} data-autofocus aria-label="Generic name" />
            <Group justify="flex-end">
              <Button
                disabled={editName.trim().length < 2}
                loading={update.isPending}
                onClick={() =>
                  update.mutate(
                    { id: editing.id, body: { name: editName.trim() } },
                    {
                      onSuccess: () => {
                        notifySaved('Renamed.')
                        setEditing(null)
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
      )}
    </Stack>
  )
}

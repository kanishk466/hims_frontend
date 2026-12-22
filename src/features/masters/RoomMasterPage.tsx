import { ActionIcon, Alert, Badge, Button, Card, Checkbox, Group, Modal, Select, Stack, Switch, Table, Text, TextInput, Tooltip } from '@mantine/core'
import { IconBed, IconEdit, IconPlus } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addBeds, getBedTree, parseBedNos, saveRoom, saveWard, setBedMasterActive, updateBed, type Bed, type Room, type Ward } from '@/api/beds'
import { useCan } from '@/auth/useCan'
import { useServices } from '@/features/masters/queries'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'

function useBedTree(includeInactive: boolean) {
  return useQuery({ queryKey: ['beds', includeInactive], queryFn: () => getBedTree(includeInactive) })
}
function useBedsMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['beds'] })
      void qc.invalidateQueries({ queryKey: ['emergency'] })
    },
  })
}

type Editing = { kind: 'ward'; ward?: Ward } | { kind: 'room'; wardId: string; room?: Room } | { kind: 'beds'; room: Room } | { kind: 'bed'; bed: Bed; wardId: string } | null

/**
 * Room master (App modifications, 11-Dec): wards, their rooms (name and number) and beds. The
 * emergency screen offers these beds; a bed with a patient on it can't be deactivated.
 */
export function RoomMasterPage() {
  const [showInactive, setShowInactive] = useState(false)
  const { data: wards, isLoading } = useBedTree(showInactive)
  const canCreate = useCan('masters.beds.create')
  const canEdit = useCan('masters.beds.edit')
  const canDeactivate = useCan(['masters.beds.edit', 'masters.beds.cancel'])
  const [editing, setEditing] = useState<Editing>(null)
  const active = useBedsMutation(({ level, id, value }: { level: 'wards' | 'rooms' | 'beds'; id: string; value: boolean }) => setBedMasterActive(level, id, value))
  const toggle = (level: 'wards' | 'rooms' | 'beds', id: string, value: boolean) => active.mutate({ level, id, value }, { onError: (e) => showApiError(e) })
  const totals = (wards ?? []).reduce(
    (t, w) => {
      for (const r of w.rooms)
        for (const b of r.beds) {
          if (!b.active || !r.active || !w.active) continue
          t.beds += 1
          if (b.occupied) t.occupied += 1
        }
      return t
    },
    { beds: 0, occupied: 0 },
  )

  return (
    <Stack gap="lg">
      <PageHeader
        title="Room master"
        meta={`${totals.beds} active bed${totals.beds === 1 ? '' : 's'}, ${totals.occupied} occupied.`}
        actions={
          <Group gap="sm">
            <Checkbox label="Show inactive" checked={showInactive} onChange={(e) => setShowInactive(e.currentTarget.checked)} />
            {canCreate && (
              <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({ kind: 'ward' })}>
                Add ward
              </Button>
            )}
          </Group>
        }
      />
      {!isLoading && !wards?.length && (
        <Alert color="blue" variant="light" title="No wards yet">
          Add a ward (for example “Casualty”, ticked as a casualty ward), then its rooms and beds. Beds then appear on the Emergency screen.
        </Alert>
      )}
      {(wards ?? []).map((w) => (
        <Card key={w.id} withBorder radius="md" p={0} opacity={w.active ? 1 : 0.6}>
          <Group justify="space-between" p="sm" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
            <Group gap="xs">
              <Text fw={700}>{w.name}</Text>
              {w.casualty && (
                <Badge color="red" variant="light">
                  Casualty
                </Badge>
              )}
              {!w.active && <Badge color="gray">Inactive</Badge>}
            </Group>
            <Group gap="xs">
              {canCreate && w.active && (
                <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setEditing({ kind: 'room', wardId: w.id })}>
                  Add room
                </Button>
              )}
              {canEdit && (
                <Tooltip label="Edit ward">
                  <ActionIcon variant="subtle" aria-label={`Edit ward ${w.name}`} onClick={() => setEditing({ kind: 'ward', ward: w })}>
                    <IconEdit size={16} />
                  </ActionIcon>
                </Tooltip>
              )}
              {canDeactivate && <Switch size="sm" checked={w.active} onChange={(e) => toggle('wards', w.id, e.currentTarget.checked)} aria-label={`Ward ${w.name} active`} />}
            </Group>
          </Group>
          <Table verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={110}>Room no.</Table.Th>
                <Table.Th w={200}>Room name</Table.Th>
                <Table.Th>Beds</Table.Th>
                <Table.Th w={160} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {w.rooms.map((r) => (
                <Table.Tr key={r.id} opacity={r.active ? 1 : 0.6}>
                  <Table.Td>
                    <Text size="sm" ff="monospace" fw={600}>
                      {r.roomNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.name}</Table.Td>
                  <Table.Td>
                    <Group gap={6}>
                      {r.beds.map((b) => (
                        <Tooltip key={b.id} label={b.occupied ? 'Occupied' : b.active ? 'Free. Click to edit' : 'Inactive'}>
                          <Badge
                            variant={b.occupied ? 'filled' : 'light'}
                            color={!b.active ? 'gray' : b.occupied ? 'red' : 'teal'}
                            leftSection={<IconBed size={12} />}
                            style={{ cursor: canEdit ? 'pointer' : undefined }}
                            onClick={() => canEdit && setEditing({ kind: 'bed', bed: b, wardId: w.id })}
                          >
                            {b.bedNo}
                          </Badge>
                        </Tooltip>
                      ))}
                      {!r.beds.length && (
                        <Text size="xs" c="dimmed">
                          No beds
                        </Text>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      {canCreate && r.active && (
                        <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={12} />} onClick={() => setEditing({ kind: 'beds', room: r })}>
                          Beds
                        </Button>
                      )}
                      {canEdit && (
                        <ActionIcon variant="subtle" size="sm" aria-label={`Edit room ${r.roomNo}`} onClick={() => setEditing({ kind: 'room', wardId: w.id, room: r })}>
                          <IconEdit size={14} />
                        </ActionIcon>
                      )}
                      {canDeactivate && <Switch size="xs" checked={r.active} onChange={(e) => toggle('rooms', r.id, e.currentTarget.checked)} aria-label={`Room ${r.roomNo} active`} />}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
              {!w.rooms.length && (
                <Table.Tr>
                  <Table.Td colSpan={4}>
                    <Text size="sm" c="dimmed" ta="center" py="xs">
                      No rooms in this ward yet.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Card>
      ))}
      {editing?.kind === 'ward' && <WardModal ward={editing.ward} onClose={() => setEditing(null)} />}
      {editing?.kind === 'room' && <RoomModal wards={wards ?? []} wardId={editing.wardId} room={editing.room} onClose={() => setEditing(null)} />}
      {editing?.kind === 'beds' && <BedsModal room={editing.room} onClose={() => setEditing(null)} />}
      {editing?.kind === 'bed' && <BedModal wards={wards ?? []} bed={editing.bed} canDeactivate={canDeactivate} onToggle={(v) => toggle('beds', editing.bed.id, v)} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

function WardModal({ ward, onClose }: { ward?: Ward; onClose: () => void }) {
  const save = useBedsMutation((v: { name: string; casualty: boolean; bedServiceId: string | null }) => saveWard(v, ward?.id))
  const [name, setName] = useState(ward?.name ?? '')
  const [casualty, setCasualty] = useState(ward?.casualty ?? false)
  const [bedServiceId, setBedServiceId] = useState<string | null>(ward?.bedServiceId ?? null)
  const { data: services } = useServices()
  const submit = () =>
    save.mutate(
      { name: name.trim(), casualty, bedServiceId: casualty ? null : bedServiceId },
      {
        onSuccess: (w) => {
          notifySaved(`Ward ${w.name} saved.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={ward ? `Edit ward ${ward.name}` : 'Add ward'} centered>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Stack>
          <TextInput label="Ward name" withAsterisk value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus placeholder="Casualty, General Ward, ICU…" />
          <Switch label="Casualty ward" description="Its beds are listed first on the Emergency screen" checked={casualty} onChange={(e) => setCasualty(e.currentTarget.checked)} />
          {!casualty && (
            <Select
              label="Bed charge (per day, IPD)"
              description="Charged on the patient's IPD bill for each day on a bed in this ward"
              data={(services ?? []).filter((s) => s.active && s.group !== 'investigation').map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
              value={bedServiceId}
              onChange={setBedServiceId}
              searchable
              clearable
              placeholder="No bed charge"
            />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()} loading={save.isPending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

function RoomModal({ wards, wardId, room, onClose }: { wards: Ward[]; wardId: string; room?: Room; onClose: () => void }) {
  const save = useBedsMutation((v: { wardId: string; name: string; roomNo: string }) => saveRoom(v, room?.id))
  const [ward, setWard] = useState(room?.wardId ?? wardId)
  const [name, setName] = useState(room?.name ?? '')
  const [roomNo, setRoomNo] = useState(room?.roomNo ?? '')
  const [bedText, setBedText] = useState('')
  const addAfter = useBedsMutation(({ roomId, nos }: { roomId: string; nos: string[] }) => addBeds(roomId, nos))
  const submit = () =>
    save.mutate(
      { wardId: ward, name: name.trim(), roomNo: roomNo.trim() },
      {
        onSuccess: async (r) => {
          const nos = parseBedNos(bedText)
          if (!room && nos.length) await addAfter.mutateAsync({ roomId: r.id, nos }).catch((e: unknown) => showApiError(e))
          notifySaved(`Room ${r.roomNo} saved.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={room ? `Edit room ${room.roomNo}` : 'Add room'} centered>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Stack>
          <Select
            label="Ward"
            data={wards.filter((w) => w.active || w.id === ward).map((w) => ({ value: w.id, label: w.name }))}
            value={ward}
            onChange={(v) => v && setWard(v)}
            allowDeselect={false}
          />
          <Group grow>
            <TextInput label="Room number" withAsterisk value={roomNo} onChange={(e) => setRoomNo(e.currentTarget.value)} data-autofocus placeholder="ER-1, 101…" />
            <TextInput label="Room name" withAsterisk value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="Emergency Room, Male Ward…" />
          </Group>
          {!room && <TextInput label="Bed numbers (optional)" description="For example 1-6, or 1, 2, 3A" value={bedText} onChange={(e) => setBedText(e.currentTarget.value)} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !roomNo.trim()} loading={save.isPending || addAfter.isPending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

function BedsModal({ room, onClose }: { room: Room; onClose: () => void }) {
  const add = useBedsMutation((nos: string[]) => addBeds(room.id, nos))
  const [text, setText] = useState('')
  const nos = parseBedNos(text)
  return (
    <Modal opened onClose={onClose} title={`Add beds to room ${room.roomNo}`} centered>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          add.mutate(nos, {
            onSuccess: (b) => {
              notifySaved(`${b.length} bed${b.length === 1 ? '' : 's'} added.`)
              onClose()
            },
            onError: (err) => showApiError(err),
          })
        }}
      >
        <Stack>
          <TextInput label="Bed numbers" withAsterisk description="For example 1-6, or 1, 2, 3A" value={text} onChange={(e) => setText(e.currentTarget.value)} data-autofocus />
          {nos.length > 0 && (
            <Text size="xs" c="dimmed">
              Adds: {nos.join(', ')}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!nos.length} loading={add.isPending}>
              Add
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

function BedModal({ wards, bed, canDeactivate, onToggle, onClose }: { wards: Ward[]; bed: Bed; canDeactivate: boolean; onToggle: (active: boolean) => void; onClose: () => void }) {
  const save = useBedsMutation((v: { roomId: string; bedNo: string }) => updateBed(bed.id, v))
  const [bedNo, setBedNo] = useState(bed.bedNo)
  const [roomId, setRoomId] = useState(bed.roomId)
  const rooms = wards.flatMap((w) => w.rooms.filter((r) => r.active || r.id === bed.roomId).map((r) => ({ value: r.id, label: `${w.name} / ${r.name} ${r.roomNo}` })))
  return (
    <Modal opened onClose={onClose} title={`Bed ${bed.bedNo}`} centered>
      <Stack>
        {bed.occupied && (
          <Alert color="orange" variant="light">
            A patient is on this bed. It can be renamed, but not moved or deactivated until they are discharged or shifted.
          </Alert>
        )}
        <Select label="Room" data={rooms} value={roomId} onChange={(v) => v && setRoomId(v)} allowDeselect={false} disabled={bed.occupied} />
        <TextInput label="Bed number" value={bedNo} onChange={(e) => setBedNo(e.currentTarget.value)} />
        {canDeactivate && (
          <Switch
            label="Active"
            checked={bed.active}
            disabled={bed.occupied}
            onChange={(e) => {
              onToggle(e.currentTarget.checked)
              onClose()
            }}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!bedNo.trim() || (bedNo.trim() === bed.bedNo && roomId === bed.roomId)}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { roomId, bedNo: bedNo.trim() },
                {
                  onSuccess: () => {
                    notifySaved('Bed saved.')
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

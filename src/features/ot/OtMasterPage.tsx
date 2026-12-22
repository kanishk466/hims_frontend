import { Badge, Button, Card, Checkbox, Chip, Group, Modal, NumberInput, Select, Stack, Switch, Table, Tabs, Text, TextInput, Textarea } from '@mantine/core'
import { IconPencil, IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { saveSurgeonSlot, saveTemplate, saveTheatre, type SurgeonSlotInput, type TheatreInput } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { TEMPLATE_HEADER_LABELS, type OtTemplate, type SurgeonSlot, type TemplateHeader, type Theatre } from '@/types/ot'
import { WEEKDAYS } from './otLib'
import { useOtContext, useOtMutation, useOtTemplates, useSurgeonSlots, useTheatres } from './queries'

/** OT master (22-Dec): theatres with their hours and slot length, surgeons' kept slots, procedure templates. */
export function OtMasterPage() {
  return (
    <Stack gap="lg">
      <PageHeader title="OT master" />
      <Tabs defaultValue="theatres" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="theatres">Operation theatres</Tabs.Tab>
          <Tabs.Tab value="slots">Doctor OT scheduling</Tabs.Tab>
          <Tabs.Tab value="templates">Procedure templates</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="theatres" pt="md">
          <TheatresTab />
        </Tabs.Panel>
        <Tabs.Panel value="slots" pt="md">
          <SurgeonSlotsTab />
        </Tabs.Panel>
        <Tabs.Panel value="templates" pt="md">
          <TemplatesTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function TheatresTab() {
  const { data } = useTheatres()
  const canEdit = useCan('ot.master.edit')
  const [edit, setEdit] = useState<Theatre | 'new' | null>(null)
  return (
    <Card withBorder radius="md" p={0}>
      {canEdit && (
        <Group p="sm">
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
            New OT
          </Button>
        </Group>
      )}
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>OT name</Table.Th>
            <Table.Th>Start</Table.Th>
            <Table.Th>End</Table.Th>
            <Table.Th>Slot (minutes)</Table.Th>
            <Table.Th>Created by</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(data ?? []).map((t) => (
            <Table.Tr key={t.id}>
              <Table.Td fw={600}>{t.name}</Table.Td>
              <Table.Td>{t.startTime}</Table.Td>
              <Table.Td>{t.endTime}</Table.Td>
              <Table.Td>{t.slotMins}</Table.Td>
              <Table.Td>{t.createdByName}</Table.Td>
              <Table.Td>{t.active ? <Badge color="teal">Active</Badge> : <Badge color="gray">Inactive</Badge>}</Table.Td>
              <Table.Td>
                {canEdit && (
                  <Button size="xs" variant="subtle" leftSection={<IconPencil size={14} />} onClick={() => setEdit(t)} aria-label={`Edit ${t.name}`}>
                    Edit
                  </Button>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {edit && <TheatreModal t={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function TheatreModal({ t, onClose }: { t: Theatre | null; onClose: () => void }) {
  const [f, setF] = useState<TheatreInput>({ name: t?.name ?? '', startTime: t?.startTime ?? '08:00', endTime: t?.endTime ?? '20:00', slotMins: t?.slotMins ?? 30, active: t?.active ?? true })
  const m = useOtMutation((v: TheatreInput) => saveTheatre(t?.id ?? null, v))
  return (
    <Modal opened onClose={onClose} title={t ? `Edit ${t.name}` : 'New OT'}>
      <Stack gap="sm">
        <TextInput label="OT name" withAsterisk value={f.name} onChange={(e) => setF({ ...f, name: e.currentTarget.value })} />
        <Group grow>
          <TextInput type="time" label="OT start time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.currentTarget.value })} />
          <TextInput
            type="time"
            label="OT end time"
            value={f.endTime}
            onChange={(e) => setF({ ...f, endTime: e.currentTarget.value })}
            error={f.endTime <= f.startTime ? 'After the start' : undefined}
          />
        </Group>
        <NumberInput label="Slot in minutes" min={5} max={240} value={f.slotMins} onChange={(v) => setF({ ...f, slotMins: Number(v) || 0 })} />
        {t && <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!f.name.trim() || f.endTime <= f.startTime || f.slotMins < 5}
            loading={m.isPending}
            onClick={() =>
              m.mutate(f, {
                onSuccess: (x) => {
                  notifySaved(`${x.name} saved.`)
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

function SurgeonSlotsTab() {
  const { data } = useSurgeonSlots()
  const canEdit = useCan('ot.master.edit')
  const [edit, setEdit] = useState<SurgeonSlot | 'new' | null>(null)
  return (
    <Card withBorder radius="md" p={0}>
      {canEdit && (
        <Group p="sm" justify="space-between">
          <Text size="sm" c="dimmed">
            A surgeon&apos;s kept slots can be booked only for that surgeon on those days.
          </Text>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
            Keep slots for a surgeon
          </Button>
        </Group>
      )}
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Surgeon</Table.Th>
            <Table.Th>OT</Table.Th>
            <Table.Th>Days</Table.Th>
            <Table.Th>Time</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(data ?? []).map((s) => (
            <Table.Tr key={s.id}>
              <Table.Td fw={600}>{s.doctorName}</Table.Td>
              <Table.Td>{s.theatreName}</Table.Td>
              <Table.Td>{s.weekdays.map((d) => WEEKDAYS[d]).join(', ')}</Table.Td>
              <Table.Td>
                {s.startTime}–{s.endTime}
              </Table.Td>
              <Table.Td>{s.active ? <Badge color="teal">Active</Badge> : <Badge color="gray">Inactive</Badge>}</Table.Td>
              <Table.Td>
                {canEdit && (
                  <Button size="xs" variant="subtle" onClick={() => setEdit(s)}>
                    Edit
                  </Button>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {edit && <SurgeonSlotModal s={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function SurgeonSlotModal({ s, onClose }: { s: SurgeonSlot | null; onClose: () => void }) {
  const { data: ctx } = useOtContext()
  const [f, setF] = useState<SurgeonSlotInput>({
    doctorId: s?.doctorId ?? '',
    theatreId: s?.theatreId ?? '',
    weekdays: s?.weekdays ?? [1],
    startTime: s?.startTime ?? '09:00',
    endTime: s?.endTime ?? '12:00',
    active: s?.active ?? true,
  })
  const m = useOtMutation((v: SurgeonSlotInput) => saveSurgeonSlot(s?.id ?? null, v))
  return (
    <Modal opened onClose={onClose} title="Doctor OT scheduling" size="lg">
      <Stack gap="sm">
        <Group grow>
          <Select
            label="Doctor name"
            withAsterisk
            data={(ctx?.surgeons ?? []).map((d) => ({ value: d.id, label: d.name }))}
            value={f.doctorId || null}
            onChange={(v) => setF({ ...f, doctorId: v ?? '' })}
            searchable
          />
          <Select
            label="OT"
            withAsterisk
            data={(ctx?.theatres ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.startTime}–${t.endTime})` }))}
            value={f.theatreId || null}
            onChange={(v) => setF({ ...f, theatreId: v ?? '' })}
          />
        </Group>
        <div>
          <Text size="sm" fw={500} mb={4}>
            Days
          </Text>
          <Chip.Group multiple value={f.weekdays.map(String)} onChange={(v) => setF({ ...f, weekdays: v.map(Number) })}>
            <Group gap={6}>
              {WEEKDAYS.map((d, i) => (
                <Chip key={d} value={String(i)} size="xs">
                  {d}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
        </div>
        <Group grow>
          <TextInput type="time" label="From" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.currentTarget.value })} />
          <TextInput type="time" label="To" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.currentTarget.value })} error={f.endTime <= f.startTime ? 'After the start' : undefined} />
        </Group>
        {s && <Checkbox label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!f.doctorId || !f.theatreId || !f.weekdays.length || f.endTime <= f.startTime}
            loading={m.isPending}
            onClick={() =>
              m.mutate(f, {
                onSuccess: () => {
                  notifySaved('Surgeon slots saved.')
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

function TemplatesTab() {
  const { data } = useOtTemplates()
  const canEdit = useCan('ot.master.edit')
  const [edit, setEdit] = useState<OtTemplate | 'new' | null>(null)
  return (
    <Card withBorder radius="md" p={0}>
      {canEdit && (
        <Group p="sm">
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
            Add new procedure template
          </Button>
        </Group>
      )}
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Header</Table.Th>
            <Table.Th>Template</Table.Th>
            <Table.Th>Text</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(data ?? []).map((t) => (
            <Table.Tr key={t.id} opacity={t.active === false ? 0.5 : 1}>
              <Table.Td>{TEMPLATE_HEADER_LABELS[t.header]}</Table.Td>
              <Table.Td fw={600}>{t.name}</Table.Td>
              <Table.Td>
                <Text size="sm" lineClamp={2}>
                  {t.body}
                </Text>
              </Table.Td>
              <Table.Td>
                {canEdit && (
                  <Button size="xs" variant="subtle" onClick={() => setEdit(t)}>
                    Edit
                  </Button>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {edit && <TemplateModal t={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function TemplateModal({ t, onClose }: { t: OtTemplate | null; onClose: () => void }) {
  const [f, setF] = useState({ header: t?.header ?? ('procedure' as TemplateHeader), name: t?.name ?? '', body: t?.body ?? '', active: t?.active ?? true })
  const m = useOtMutation((v: typeof f) => saveTemplate(t?.id ?? null, v))
  return (
    <Modal opened onClose={onClose} title="OT procedure header master" size="lg">
      <Stack gap="sm">
        <Group grow>
          <Select
            label="Header"
            data={Object.entries(TEMPLATE_HEADER_LABELS).map(([value, label]) => ({ value, label }))}
            value={f.header}
            onChange={(v) => setF({ ...f, header: (v as TemplateHeader) ?? 'procedure' })}
          />
          <TextInput label="Template" withAsterisk value={f.name} onChange={(e) => setF({ ...f, name: e.currentTarget.value })} />
        </Group>
        <Textarea label="Template text" withAsterisk autosize minRows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.currentTarget.value })} />
        {t && <Checkbox label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={f.name.trim().length < 2 || f.body.trim().length < 2}
            loading={m.isPending}
            onClick={() =>
              m.mutate(f, {
                onSuccess: () => {
                  notifySaved('Template saved.')
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            {t ? 'Update' : 'Save'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

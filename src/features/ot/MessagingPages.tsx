import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  FileInput,
  Group,
  Indicator,
  Modal,
  MultiSelect,
  ScrollArea,
  SegmentedControl,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from '@mantine/core'
import { IconBell, IconPaperclip, IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { circularAttachment, saveLandline, sendCircular, type LandlineInput } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import type { CircularRow, Landline } from '@/types/ot'
import { useCircular, useInbox, useLandlines, useOtMutation, useRecipients, useSentCirculars, useUnreadCount } from './queries'
import { openBlobInNewTab } from '@/lib/openTab'

/** The bell in the top bar: unread circulars. */
export function CircularBell() {
  const can = useCan('messaging.circulars.view')
  const { data } = useUnreadCount(can)
  const nav = useNavigate()
  if (!can) return null
  const n = data?.unread ?? 0
  return (
    <Tooltip label={n ? `${n} unread circular${n === 1 ? '' : 's'}` : 'Circulars'}>
      <Indicator label={n} size={16} disabled={!n} color="red" offset={4}>
        <ActionIcon variant="subtle" size="lg" onClick={() => nav('/messages')} aria-label="Circulars">
          <IconBell size={20} />
        </ActionIcon>
      </Indicator>
    </Tooltip>
  )
}

function CircularModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: c } = useCircular(id)
  return (
    <Modal opened onClose={onClose} title={c?.subject ?? 'Circular'} size="lg">
      {c && (
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            From {c.fromUserName}
            {c.fromRoleName ? ` (${c.fromRoleName})` : ''} · {formatDateTime(c.createdAt)} · to {c.to}
          </Text>
          <Text style={{ whiteSpace: 'pre-wrap' }}>{c.body}</Text>
          {c.attachmentName && (
            <Button
              variant="light"
              leftSection={<IconPaperclip size={16} />}
              w="fit-content"
              onClick={async () => {
                try {
                  await openBlobInNewTab(() => circularAttachment(c.id))
                } catch (e) {
                  showApiError(e)
                }
              }}
            >
              {c.attachmentName}
            </Button>
          )}
          {c.readBy && (
            <Text size="xs" c="dimmed">
              Read by: {c.readBy.length ? c.readBy.map((r) => `${r.name} (${formatDateTime(r.at)})`).join(', ') : 'nobody yet'}
            </Text>
          )}
        </Stack>
      )}
    </Modal>
  )
}

function CircularTable({ rows, onOpen, sent }: { rows: CircularRow[]; onOpen: (id: string) => void; sent?: boolean }) {
  return (
    <Card withBorder radius="md" p={0}>
      <ScrollArea>
        <Table highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Date</Table.Th>
              <Table.Th>{sent ? 'To' : 'From department'}</Table.Th>
              {!sent && <Table.Th>From user</Table.Th>}
              <Table.Th>Subject</Table.Th>
              <Table.Th>Attachment</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((c) => (
              <Table.Tr key={c.id} onClick={() => onOpen(c.id)} style={{ cursor: 'pointer', fontWeight: c.read ? undefined : 700 }} bg={c.read ? undefined : 'var(--mantine-color-green-0)'}>
                <Table.Td>{formatDateTime(c.createdAt)}</Table.Td>
                <Table.Td>{sent ? c.to : c.fromRoleName}</Table.Td>
                {!sent && <Table.Td>{c.fromUserName}</Table.Td>}
                <Table.Td>
                  {c.subject} {!c.read && <Badge size="xs">New</Badge>}
                </Table.Td>
                <Table.Td>{c.attachmentName ? <IconPaperclip size={14} /> : null}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      {!rows.length && (
        <Text size="sm" c="dimmed" p="md">
          No circulars.
        </Text>
      )}
    </Card>
  )
}

/** Messaging (22-Dec): circulars to users and departments (roles); each reader sees theirs. */
export function CircularsPage() {
  const canSend = useCan('messaging.circulars.create')
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all')
  const { data } = useInbox(filter)
  const { data: sent } = useSentCirculars(canSend)
  const [open, setOpen] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  return (
    <Stack gap="lg">
      <PageHeader
        title="Circulars"
        actions={
          canSend && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setComposing(true)}>
              New message
            </Button>
          )
        }
      />
      <Tabs defaultValue="inbox" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="inbox">Circular inbox</Tabs.Tab>
          {canSend && <Tabs.Tab value="sent">Sent</Tabs.Tab>}
        </Tabs.List>
        <Tabs.Panel value="inbox" pt="md">
          <Stack gap="sm">
            <SegmentedControl
              w="fit-content"
              value={filter}
              onChange={(v) => setFilter(v as 'all')}
              data={[
                { value: 'all', label: 'All messages' },
                { value: 'unread', label: 'Unread' },
                { value: 'read', label: 'Read' },
              ]}
            />
            <CircularTable rows={data ?? []} onOpen={setOpen} />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="sent" pt="md">
          <CircularTable rows={sent ?? []} onOpen={setOpen} sent />
        </Tabs.Panel>
      </Tabs>
      {open && <CircularModal id={open} onClose={() => setOpen(null)} />}
      {composing && <ComposeModal onClose={() => setComposing(false)} />}
    </Stack>
  )
}

function ComposeModal({ onClose }: { onClose: () => void }) {
  const { data: r } = useRecipients(true)
  const [userIds, setUserIds] = useState<string[]>([])
  const [roleIds, setRoleIds] = useState<string[]>([])
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const m = useOtMutation(() => sendCircular({ subject, body, userIds, roleIds }, file))
  const allUsers = !!r && r.users.length > 0 && userIds.length === r.users.length
  return (
    <Modal opened onClose={onClose} title="Send circular" size="lg">
      <Stack gap="sm">
        <MultiSelect label="Departments (roles)" data={(r?.roles ?? []).map((x) => ({ value: x.id, label: x.name }))} value={roleIds} onChange={setRoleIds} searchable clearable />
        <MultiSelect
          label="Users"
          data={(r?.users ?? []).map((x) => ({ value: x.id, label: `${x.name}${x.designation ? ` · ${x.designation}` : ''}` }))}
          value={userIds}
          onChange={setUserIds}
          searchable
          clearable
        />
        <Checkbox label="Select all users" checked={allUsers} onChange={(e) => setUserIds(e.currentTarget.checked ? (r?.users ?? []).map((x) => x.id) : [])} />
        <TextInput label="Subject" withAsterisk value={subject} onChange={(e) => setSubject(e.currentTarget.value)} />
        <Textarea label="Message" withAsterisk autosize minRows={6} value={body} onChange={(e) => setBody(e.currentTarget.value)} />
        <FileInput label="Attachment" placeholder="Image or PDF, up to 2 MB" value={file} onChange={setFile} accept="image/png,image/jpeg,image/webp,application/pdf" clearable />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={!(userIds.length + roleIds.length) || subject.trim().length < 2 || body.trim().length < 2}
            loading={m.isPending}
            onClick={() =>
              m.mutate(undefined, {
                onSuccess: () => {
                  notifySaved('Circular sent.')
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

/** Landline directory: internal numbers by department. */
export function LandlinePage() {
  const canEdit = useCan('messaging.landline.edit')
  const { data } = useLandlines(canEdit)
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Landline | 'new' | null>(null)
  const rows = (data ?? []).filter((l) => !q || [l.department, l.contactName, l.number, l.extension, l.location].some((x) => x.toLowerCase().includes(q.toLowerCase())))
  return (
    <Stack gap="lg">
      <PageHeader
        title="Landline directory"
        actions={
          canEdit && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
              Add number
            </Button>
          )
        }
      />
      <TextInput placeholder="Search department, name or number" value={q} onChange={(e) => setQ(e.currentTarget.value)} w={320} />
      <Card withBorder radius="md" p={0}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Department</Table.Th>
              <Table.Th>Contact</Table.Th>
              <Table.Th>Number</Table.Th>
              <Table.Th>Extension</Table.Th>
              <Table.Th>Location</Table.Th>
              {canEdit && <Table.Th />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((l) => (
              <Table.Tr key={l.id} opacity={l.active ? 1 : 0.5}>
                <Table.Td fw={600}>{l.department}</Table.Td>
                <Table.Td>{l.contactName}</Table.Td>
                <Table.Td>{l.number}</Table.Td>
                <Table.Td>{l.extension}</Table.Td>
                <Table.Td>{l.location}</Table.Td>
                {canEdit && (
                  <Table.Td>
                    <Button size="xs" variant="subtle" onClick={() => setEdit(l)}>
                      Edit
                    </Button>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!rows.length && (
          <Text size="sm" c="dimmed" p="md">
            No numbers yet.
          </Text>
        )}
      </Card>
      {edit && <LandlineModal l={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Stack>
  )
}

function LandlineModal({ l, onClose }: { l: Landline | null; onClose: () => void }) {
  const [f, setF] = useState<LandlineInput>({
    department: l?.department ?? '',
    contactName: l?.contactName ?? '',
    number: l?.number ?? '',
    extension: l?.extension ?? '',
    location: l?.location ?? '',
    active: l?.active ?? true,
  })
  const m = useOtMutation((v: LandlineInput) => saveLandline(l?.id ?? null, v))
  return (
    <Modal opened onClose={onClose} title={l ? 'Edit number' : 'Add number'}>
      <Stack gap="sm">
        <TextInput label="Department" withAsterisk value={f.department} onChange={(e) => setF({ ...f, department: e.currentTarget.value })} />
        <TextInput label="Contact name" value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.currentTarget.value })} />
        <Group grow>
          <TextInput label="Number" withAsterisk value={f.number} onChange={(e) => setF({ ...f, number: e.currentTarget.value })} />
          <TextInput label="Extension" value={f.extension} onChange={(e) => setF({ ...f, extension: e.currentTarget.value })} />
        </Group>
        <TextInput label="Location" value={f.location} onChange={(e) => setF({ ...f, location: e.currentTarget.value })} />
        {l && <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={f.department.trim().length < 2 || f.number.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(f, {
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

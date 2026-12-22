import { Badge, Button, Card, Drawer, Grid, Group, NumberInput, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea, Timeline } from '@mantine/core'
import { IconTicket } from '@tabler/icons-react'
import { useState } from 'react'
import { createTicket, ticketAction } from '@/api/hospital'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import type { TicketPriority, TicketStatus, TicketView } from '@/types/hospital'
import { useHsMutation, useTicket, useTicketContext, useTickets } from './queries'

const TICKET_COLORS: Record<TicketStatus, string> = { pending: 'yellow', assigned: 'blue', processed: 'teal', closed: 'gray', reopened: 'orange', forwarded: 'grape' }
const PRIORITY: Record<TicketPriority, { label: string; color: string }> = {
  low: { label: 'Low', color: 'gray' },
  medium: { label: 'Medium', color: 'blue' },
  high: { label: 'High', color: 'orange' },
  critical: { label: 'Critical', color: 'red' },
}
const age = (min: number) => (min < 60 ? `${min}m` : min < 1440 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${Math.floor(min / 1440)}d ${Math.floor((min % 1440) / 60)}h`)

function TicketTable({ list, onOpen, desk }: { list: TicketView[]; onOpen: (id: string) => void; desk?: boolean }) {
  return (
    <Card withBorder radius="md" p={0}>
      <Table striped highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Ticket</Table.Th>
            <Table.Th>{desk ? 'From' : 'To'}</Table.Th>
            <Table.Th>Issue</Table.Th>
            <Table.Th>Priority</Table.Th>
            <Table.Th>Assigned to</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th>Age</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {list.map((t) => (
            <Table.Tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(t.id)}>
              <Table.Td>
                <Text ff="monospace" size="sm">
                  {t.ticketNo}
                </Text>
                <Text size="xs" c="dimmed">
                  {formatDateTime(t.createdAt)} · {t.createdByName}
                </Text>
              </Table.Td>
              <Table.Td>{desk ? t.fromRoleName || '—' : t.toRoleName}</Table.Td>
              <Table.Td>
                <Text size="sm" fw={500}>
                  {t.issueType}
                </Text>
                <Text size="xs" c="dimmed" lineClamp={1}>
                  {[t.location, t.description].filter(Boolean).join(' · ')}
                </Text>
              </Table.Td>
              <Table.Td>
                <Badge size="sm" color={PRIORITY[t.priority].color}>
                  {PRIORITY[t.priority].label}
                </Badge>
              </Table.Td>
              <Table.Td>{t.assignedToName ?? '—'}</Table.Td>
              <Table.Td>
                <Badge color={TICKET_COLORS[t.status]}>{t.statusLabel}</Badge>
              </Table.Td>
              <Table.Td>{age(t.ageMinutes)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!list.length && (
        <Text c="dimmed" size="sm" p="md">
          No tickets.
        </Text>
      )}
    </Card>
  )
}

const STATUS_FILTER = [
  { value: 'open', label: 'Open' },
  { value: 'processed', label: 'Processed' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
]

/** Ticketing (billing manual): raise a request to another department and follow it. */
export function TicketsPage() {
  const canCreate = useCan('ticketing.tickets.create')
  const [status, setStatus] = useState('open')
  const { data } = useTickets({ scope: 'mine', status })
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  return (
    <Stack gap="lg">
      <PageHeader
        title="Tickets"
        actions={
          canCreate ? (
            <Button leftSection={<IconTicket size={16} />} onClick={() => setCreating(true)}>
              New ticket
            </Button>
          ) : undefined
        }
      />
      <SegmentedControl value={status} onChange={setStatus} data={STATUS_FILTER} w="fit-content" aria-label="Ticket status" />
      <TicketTable list={data ?? []} onOpen={setOpen} />
      {creating && <NewTicket onClose={() => setCreating(false)} />}
      {open && <TicketDrawer id={open} onClose={() => setOpen(null)} />}
    </Stack>
  )
}

/** Ticket desk: tickets sent to my department. */
export function TicketDeskPage() {
  const [status, setStatus] = useState('open')
  const { data } = useTickets({ scope: 'desk', status })
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="Ticket desk" />
      <SegmentedControl value={status} onChange={setStatus} data={STATUS_FILTER} w="fit-content" aria-label="Ticket status" />
      <TicketTable list={data ?? []} onOpen={setOpen} desk />
      {open && <TicketDrawer id={open} onClose={() => setOpen(null)} />}
    </Stack>
  )
}

function NewTicket({ onClose }: { onClose: () => void }) {
  const { data: ctx } = useTicketContext()
  const [f, setF] = useState({
    fromRoleId: null as string | null,
    toRoleId: null as string | null,
    issueType: '',
    location: '',
    locationCode: '',
    description: '',
    priority: 'medium' as TicketPriority,
    peopleAffected: '',
  })
  const m = useHsMutation(createTicket)
  const ok = f.toRoleId && f.issueType.trim().length >= 2 && f.description.trim().length >= 3
  return (
    <Drawer opened onClose={onClose} title="New ticket" position="right" size="lg">
      <Grid gap="sm">
        <Grid.Col span={6}>
          <Select
            label="Requesting department"
            data={(ctx?.myDepartments ?? []).map((d) => ({ value: d.id, label: d.name }))}
            value={f.fromRoleId ?? ctx?.myDepartments[0]?.id ?? null}
            onChange={(v) => setF({ ...f, fromRoleId: v })}
            allowDeselect={false}
          />
        </Grid.Col>
        <Grid.Col span={6}>
          <Select
            label="Department to"
            withAsterisk
            searchable
            data={(ctx?.departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
            value={f.toRoleId}
            onChange={(v) => setF({ ...f, toRoleId: v })}
          />
        </Grid.Col>
        <Grid.Col span={6}>
          <TextInput label="Issue type" withAsterisk placeholder="Printer, AC, network, bed repair…" value={f.issueType} onChange={(e) => setF({ ...f, issueType: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={6}>
          <Select
            label="Priority"
            data={(['low', 'medium', 'high', 'critical'] as const).map((p) => ({ value: p, label: PRIORITY[p].label }))}
            value={f.priority}
            onChange={(v) => setF({ ...f, priority: (v ?? 'medium') as TicketPriority })}
            allowDeselect={false}
          />
        </Grid.Col>
        <Grid.Col span={8}>
          <TextInput label="Location" value={f.location} onChange={(e) => setF({ ...f, location: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={4}>
          <TextInput label="Location code" value={f.locationCode} onChange={(e) => setF({ ...f, locationCode: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={12}>
          <Textarea
            label="Description"
            withAsterisk
            maxLength={500}
            autosize
            minRows={3}
            description={`${f.description.length}/500`}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.currentTarget.value })}
          />
        </Grid.Col>
        <Grid.Col span={12}>
          <TextInput label="People affected" value={f.peopleAffected} onChange={(e) => setF({ ...f, peopleAffected: e.currentTarget.value })} />
        </Grid.Col>
      </Grid>
      <Group justify="flex-end" mt="md">
        <Button
          disabled={!ok}
          loading={m.isPending}
          onClick={() =>
            m.mutate(
              { ...f, fromRoleId: f.fromRoleId ?? ctx?.myDepartments[0]?.id ?? null, toRoleId: f.toRoleId! },
              { onSuccess: (t) => (notifySaved(`Ticket ${t.ticketNo} raised to ${t.toRoleName}.`), onClose()), onError: (e) => showApiError(e) },
            )
          }
        >
          Raise ticket
        </Button>
      </Group>
    </Drawer>
  )
}

function TicketDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: t } = useTicket(id)
  const { data: ctx } = useTicketContext()
  const [text, setText] = useState('')
  const [assignee, setAssignee] = useState<string | null>(null)
  const [forwardTo, setForwardTo] = useState<string | null>(null)
  const [down, setDown] = useState<number | string>('')
  const m = useHsMutation((v: { action: Parameters<typeof ticketAction>[1]; body: object }) => ticketAction(id, v.action, v.body))
  const run = (action: Parameters<typeof ticketAction>[1], body: object, done: string) =>
    m.mutate({ action, body }, { onSuccess: () => (notifySaved(done), setText('')), onError: (e) => showApiError(e) })
  if (!t) return null
  const open = ['pending', 'assigned', 'reopened', 'forwarded'].includes(t.status)
  const staff = (ctx?.staff ?? []).filter((s) => s.roleId === t.toRoleId)
  return (
    <Drawer opened onClose={onClose} title={`${t.ticketNo}: ${t.issueType}`} position="right" size="lg">
      <Stack gap="sm">
        <Group gap="xs">
          <Badge color={TICKET_COLORS[t.status]}>{t.statusLabel}</Badge>
          <Badge color={PRIORITY[t.priority].color} variant="light">
            {PRIORITY[t.priority].label}
          </Badge>
          {t.downTimeMinutes != null && <Badge variant="outline">Down time {t.downTimeMinutes} min</Badge>}
        </Group>
        <Text size="sm">
          <b>From:</b> {t.fromRoleName || '—'} ({t.createdByName}) · <b>To:</b> {t.toRoleName} · <b>Assigned:</b> {t.assignedToName ?? '—'}
        </Text>
        <Text size="sm">
          <b>Location:</b> {[t.location, t.locationCode].filter(Boolean).join(' / ') || '—'} · <b>People affected:</b> {t.peopleAffected || '—'}
        </Text>
        <Card withBorder p="xs">
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {t.description}
          </Text>
        </Card>
        <Text fw={600} size="sm">
          Replies
        </Text>
        {t.replies.map((r, i) => (
          <Card key={i} withBorder p="xs">
            <Text size="xs" c="dimmed">
              {formatDateTime(r.at)} · {r.by}
            </Text>
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              {r.text}
            </Text>
          </Card>
        ))}
        {t.status !== 'closed' && (t.canRaiser || t.canDesk) && <Textarea label="Reply / remarks" autosize minRows={2} value={text} onChange={(e) => setText(e.currentTarget.value)} />}
        <Group gap="xs">
          {t.status !== 'closed' && (t.canRaiser || t.canDesk) && (
            <Button size="xs" variant="light" disabled={!text.trim()} loading={m.isPending} onClick={() => run('reply', { text }, 'Reply sent.')}>
              Reply
            </Button>
          )}
          {t.canRaiser && t.status !== 'closed' && (
            <Button size="xs" color="gray" loading={m.isPending} onClick={() => run('close', { text }, 'Ticket closed.')}>
              Close ticket
            </Button>
          )}
          {t.canRaiser && (t.status === 'processed' || t.status === 'closed') && (
            <Button size="xs" color="orange" variant="light" loading={m.isPending} onClick={() => run('reopen', { text }, 'Ticket reopened.')}>
              Reopen
            </Button>
          )}
        </Group>
        {t.canDesk && open && (
          <Card withBorder p="sm">
            <Stack gap="xs">
              <Text fw={600} size="sm">
                Desk
              </Text>
              <Group align="flex-end">
                <Select label="Assign to" data={staff.map((s) => ({ value: s.id, label: s.name }))} value={assignee} onChange={setAssignee} searchable w={220} />
                <Button size="xs" disabled={!assignee} loading={m.isPending} onClick={() => run('assign', { userId: assignee }, 'Assigned.')}>
                  Assign
                </Button>
              </Group>
              <Group align="flex-end">
                <NumberInput label="Down time (minutes)" min={0} value={down} onChange={setDown} w={180} />
                <Button
                  size="xs"
                  color="teal"
                  disabled={text.trim().length < 2}
                  loading={m.isPending}
                  onClick={() => run('process', { text, downTimeMinutes: down === '' ? null : Number(down) }, 'Marked processed.')}
                >
                  Processed (with the reply)
                </Button>
              </Group>
              <Group align="flex-end">
                <Select
                  label="Forward to"
                  data={(ctx?.departments ?? []).filter((d) => d.id !== t.toRoleId).map((d) => ({ value: d.id, label: d.name }))}
                  value={forwardTo}
                  onChange={setForwardTo}
                  searchable
                  w={220}
                />
                <Button size="xs" color="grape" variant="light" disabled={!forwardTo} loading={m.isPending} onClick={() => run('forward', { toRoleId: forwardTo, text }, 'Forwarded.')}>
                  Forward
                </Button>
              </Group>
            </Stack>
          </Card>
        )}
        <Timeline bulletSize={10} lineWidth={2} active={t.history.length - 1} mt="sm">
          {t.history.map((h, i) => (
            <Timeline.Item key={i} title={h.action}>
              <Text size="xs" c="dimmed">
                {formatDateTime(h.at)} · {h.by}
              </Text>
            </Timeline.Item>
          ))}
        </Timeline>
      </Stack>
    </Drawer>
  )
}

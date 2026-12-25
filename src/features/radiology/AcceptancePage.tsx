import type { CSSProperties } from 'react'
import { Badge, Button, Card, Checkbox, Group, Menu, Modal, SegmentedControl, Select, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconBell, IconBellOff, IconDots, IconDoorEnter, IconDoorExit, IconEyeOff, IconFileText, IconRotateClockwise, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import { RAD_STATUS, type RadRow, type RadStatus } from '@/types/radiology'
import { useAcceptance, useMoveQueue, useRadLists, useRejectStudy, useReopenStudy } from './queries'
import { PatientCell, RadFilters, RadStatusBadge, ReportBadge, SectionName } from './shared'

const LEGEND: RadStatus[] = ['new', 'called', 'absent', 'in', 'done', 'rejected']

/** Row colour by where the patient is, as on the department's board. */
const rowBg = (s: RadStatus) => (s === 'cancelled' ? undefined : `var(--mantine-color-${RAD_STATUS[s].color}-light)`)

/** Radiology (15-Dec): Radiology acceptance — call the patient, mark absent, take in (accession no.), out, or reject. */
const STICKY_ACTIONS: CSSProperties = { position: 'sticky', right: 0, background: 'var(--mantine-color-body)', boxShadow: '-6px 0 6px -6px rgba(0,0,0,0.3)' }

export function AcceptancePage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'waiting' | 'accepted' | 'rejected'>('waiting')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [type, setType] = useState<'all' | 'opd' | 'emg'>('all')
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const dated = mode !== 'waiting'
  const { data, isFetching } = useAcceptance({ status: mode, section: section ?? undefined, q: debounced || undefined, ...(dated ? range : {}) })
  const rows = (data ?? []).filter((r) => type === 'all' || (type === 'emg') === r.emergency)
  const canMove = useCan('radiology.acceptance.create')
  const canReject = useCan('radiology.acceptance.cancel')
  const canReport = useCan('radiology.results.view')
  const move = useMoveQueue()
  const reopen = useReopenStudy()
  const [taking, setTaking] = useState<RadRow | null>(null)
  const [rejecting, setRejecting] = useState<RadRow | null>(null)

  const go = (r: RadRow, to: 'new' | 'called' | 'absent' | 'in' | 'done', extra: { portable?: boolean; technicianName?: string | null } = {}, done?: string) =>
    move.mutate(
      { id: r.id, body: { to, ...extra } },
      {
        onSuccess: (x) => done && notifySaved(done.replace('{acc}', x.accessionNo ?? '')),
        onError: (e) => showApiError(e),
      },
    )

  return (
    <Stack gap="lg">
      <PageHeader
        title="Radiology acceptance"
        meta={data ? `${rows.length} stud${rows.length === 1 ? 'y' : 'ies'}` : undefined}
        actions={
          <Group gap={6} aria-label="Status colours">
            {LEGEND.map((s) => (
              <Badge key={s} variant="light" color={RAD_STATUS[s].color}>
                {RAD_STATUS[s].label}
              </Badge>
            ))}
          </Group>
        }
      />
      <Card withBorder radius="md">
        <RadFilters range={dated ? range : undefined} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Show
            </Text>
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as typeof mode)}
              data={[
                { value: 'waiting', label: 'Waiting' },
                { value: 'accepted', label: 'Accepted' },
                { value: 'rejected', label: 'Rejected' },
              ]}
            />
          </Stack>
          <Select
            label="Type"
            w={120}
            value={type}
            onChange={(v) => setType((v as typeof type) ?? 'all')}
            data={[
              { value: 'all', label: 'All' },
              { value: 'opd', label: 'OPD' },
              { value: 'emg', label: 'Emergency' },
            ]}
            allowDeselect={false}
          />
        </RadFilters>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table.ScrollContainer minWidth={980}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Type</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Investigation</Table.Th>
                <Table.Th>Paid</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>{mode === 'rejected' ? 'Reason' : 'Technician'}</Table.Th>
                <Table.Th>Portable</Table.Th>
                {/* The actions stay in view when a narrow window scrolls the table sideways. */}
                <Table.Th style={STICKY_ACTIONS} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={r.id} style={{ background: rowBg(r.status) }}>
                  <Table.Td>
                    {r.emergency ? (
                      <Badge color="red" size="sm">
                        EMG
                      </Badge>
                    ) : (
                      <Badge color="gray" variant="outline" size="sm">
                        OPD
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <PatientCell p={r.patient} />
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {r.testName}
                    </Text>
                    <Text size="xs" c="dimmed">
                      <SectionName code={r.section} /> · {r.doctorName ?? 'SELF'}
                      {r.accessionNo ? ` · ${r.accessionNo}` : ''}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{formatDateTime(r.createdAt)}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Stack gap={4}>
                      <RadStatusBadge status={r.status} />
                      {(r.status === 'in' || r.status === 'done') && <ReportBadge status={r.reportStatus} hold={r.hold} />}
                    </Stack>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.status === 'rejected' ? r.rejectReason : (r.technicianName ?? '')}</Text>
                    {r.status === 'rejected' && (
                      <Text size="xs" c="dimmed">
                        {r.rejectedByName}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Checkbox
                      aria-label={`Portable ${r.testName}`}
                      checked={r.portable}
                      disabled={!canMove || r.status === 'done' || r.status === 'rejected'}
                      onChange={(e) => go(r, r.status as 'new', { portable: e.currentTarget.checked })}
                    />
                  </Table.Td>
                  <Table.Td style={STICKY_ACTIONS}>
                    <Group gap={4} wrap="nowrap" justify="flex-end">
                      {canMove && (r.status === 'new' || r.status === 'absent') && (
                        <Button size="compact-sm" variant="light" leftSection={<IconBell size={14} />} onClick={() => go(r, 'called')}>
                          Call
                        </Button>
                      )}
                      {canMove && ['new', 'called', 'absent'].includes(r.status) && (
                        <Button size="compact-sm" leftSection={<IconDoorEnter size={14} />} onClick={() => setTaking(r)}>
                          In
                        </Button>
                      )}
                      {canMove && r.status === 'in' && (
                        <Button size="compact-sm" color="green" leftSection={<IconDoorExit size={14} />} onClick={() => go(r, 'done', {}, `${r.testName} done.`)}>
                          Out
                        </Button>
                      )}
                      {canReport && (r.status === 'in' || r.status === 'done') && (
                        <Tooltip label="Open the report">
                          <Button size="compact-sm" variant="default" leftSection={<IconFileText size={14} />} onClick={() => navigate(`/radiology/results/${r.id}`)}>
                            Report
                          </Button>
                        </Tooltip>
                      )}
                      {canReject && r.status === 'rejected' && (
                        <Button
                          loading={reopen.isPending}
                          size="compact-sm"
                          variant="default"
                          leftSection={<IconRotateClockwise size={14} />}
                          onClick={() => reopen.mutate(r.id, { onSuccess: () => notifySaved('Back in the queue.'), onError: (e) => showApiError(e) })}
                        >
                          Back to queue
                        </Button>
                      )}
                      {(canMove || canReject) && ['new', 'called', 'absent', 'in'].includes(r.status) && (
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <Button size="compact-sm" variant="subtle" aria-label={`More for ${r.testName}`}>
                              <IconDots size={16} />
                            </Button>
                          </Menu.Target>
                          <Menu.Dropdown>
                            {canMove && r.status === 'called' && (
                              <Menu.Item leftSection={<IconBellOff size={14} />} onClick={() => go(r, 'new')}>
                                Un-call
                              </Menu.Item>
                            )}
                            {canMove && (r.status === 'called' || r.status === 'new') && (
                              <Menu.Item leftSection={<IconEyeOff size={14} />} onClick={() => go(r, 'absent')}>
                                Absent
                              </Menu.Item>
                            )}
                            {canReject && r.reportStatus === 'none' && (
                              <Menu.Item color="red" leftSection={<IconX size={14} />} onClick={() => setRejecting(r)}>
                                Reject
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      )}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
              {!rows.length && !isFetching && (
                <Table.Tr>
                  <Table.Td colSpan={8}>
                    <Text c="dimmed" ta="center" py="md" size="sm">
                      {mode === 'waiting' ? 'No paid studies waiting.' : mode === 'accepted' ? 'No patients taken in on these dates.' : 'No rejected studies on these dates.'}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {taking && <TakeInModal r={taking} onClose={() => setTaking(null)} onIn={(technicianName, portable) => go(taking, 'in', { technicianName, portable }, `Patient in. Accession no. {acc}.`)} />}
      {rejecting && <RejectModal r={rejecting} onClose={() => setRejecting(null)} />}
    </Stack>
  )
}

function TakeInModal({ r, onClose, onIn }: { r: RadRow; onClose: () => void; onIn: (technicianName: string, portable: boolean) => void }) {
  const { data: session } = useSession()
  const [name, setName] = useState(session?.user.name ?? '')
  const [portable, setPortable] = useState(r.portable)
  return (
    <Modal opened onClose={onClose} title={`Take in — ${r.patient.name}`}>
      <Stack gap="sm">
        <Text size="sm">{r.testName}</Text>
        <TextInput label="Technician" value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <Checkbox label="Portable (done at the bedside)" checked={portable} onChange={(e) => setPortable(e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button
            onClick={() => {
              onIn(name.trim(), portable)
              onClose()
            }}
          >
            Patient in
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function RejectModal({ r, onClose }: { r: RadRow; onClose: () => void }) {
  const { data: lists } = useRadLists()
  const [reason, setReason] = useState<string | null>(null)
  const reject = useRejectStudy()
  return (
    <Modal opened onClose={onClose} title={`Reject ${r.testName}`}>
      <Stack gap="sm">
        <Text size="sm">{r.patient.name}</Text>
        <Select label="Reason" withAsterisk searchable data={(lists?.rejectReasons ?? []).map((x) => x.label)} value={reason} onChange={setReason} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button
            color="red"
            disabled={!reason}
            loading={reject.isPending}
            onClick={() =>
              reject.mutate(
                { id: r.id, reason: reason! },
                {
                  onSuccess: () => {
                    notifySaved(`${r.testName} rejected.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Reject
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

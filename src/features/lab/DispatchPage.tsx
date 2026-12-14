import { Anchor, Autocomplete, Button, Card, Checkbox, Group, Modal, SegmentedControl, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconPrinter, IconSend } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import type { LabVisitRow } from '@/types/lab'
import { useDispatch, useDispatchList } from './queries'
import { LabFilters, PatientCell } from './shared'

const TO = ['Patient (self)', 'Relative', 'Referring doctor', 'Ward / casualty', 'By email', 'By WhatsApp']

/** Laboratory (14-Dec): Report dispatch — who took the report, their contact, and when. */
export function DispatchPage() {
  const [mode, setMode] = useState<'pending' | 'dispatched'>('pending')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const { data: rows, isFetching } = useDispatchList({ status: mode, q: debounced || undefined, ...range })
  const canDispatch = useCan('lab.dispatch.create')
  const canPrint = useCan('lab.results.print')
  const [checked, setChecked] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const shown = (rows ?? []).filter((r) => !section || r.requests.some((x) => x.section === section))
  const picked = shown.filter((r) => checked.includes(r.visitId))
  return (
    <Stack gap="lg">
      <PageHeader title="Report dispatch" meta={rows ? `${shown.length} patient${shown.length === 1 ? '' : 's'}` : undefined} />
      <Card withBorder radius="md">
        <LabFilters range={range} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Show
            </Text>
            <SegmentedControl
              value={mode}
              onChange={(v) => {
                setMode(v as typeof mode)
                setChecked([])
              }}
              data={[
                { value: 'pending', label: 'To dispatch' },
                { value: 'dispatched', label: 'Dispatched' },
              ]}
            />
          </Stack>
        </LabFilters>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table verticalSpacing="xs" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              {mode === 'pending' && <Table.Th w={36} />}
              <Table.Th>Patient</Table.Th>
              <Table.Th>Tests</Table.Th>
              <Table.Th>{mode === 'pending' ? 'Approved' : 'Dispatched to'}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((r) => (
              <Table.Tr key={r.visitId}>
                {mode === 'pending' && (
                  <Table.Td>
                    <Checkbox
                      aria-label={`Dispatch ${r.patient.name}`}
                      checked={checked.includes(r.visitId)}
                      onChange={() => setChecked((c) => (c.includes(r.visitId) ? c.filter((x) => x !== r.visitId) : [...c, r.visitId]))}
                    />
                  </Table.Td>
                )}
                <Table.Td>
                  <PatientCell p={r.patient} />
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{r.requests.map((x) => x.testName).join(', ')}</Text>
                  <Text size="xs" c="dimmed">
                    {r.visitNo} · {r.doctorName ?? 'SELF'}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {mode === 'pending' ? (
                    <Text size="sm">{r.requests[0]?.approvedAt ? formatDateTime(r.requests[0].approvedAt) : ''}</Text>
                  ) : (
                    <>
                      <Text size="sm">
                        {r.requests[0]?.dispatchedTo}
                        {r.requests[0]?.dispatchContact ? ` · ${r.requests[0].dispatchContact}` : ''}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {r.requests[0]?.dispatchedByName}, {r.requests[0]?.dispatchedAt ? formatDateTime(r.requests[0].dispatchedAt) : ''}
                      </Text>
                    </>
                  )}
                </Table.Td>
                <Table.Td>
                  {canPrint && (
                    <Anchor size="sm" href={`/print/lab-report/${r.visitId}?back=${encodeURIComponent('/lab/dispatch')}`}>
                      <Group gap={4} wrap="nowrap">
                        <IconPrinter size={14} />
                        Print
                      </Group>
                    </Anchor>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
            {!shown.length && !isFetching && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text c="dimmed" ta="center" py="md" size="sm">
                    {mode === 'pending' ? 'No approved reports waiting to go out.' : 'Nothing dispatched in these dates.'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      {mode === 'pending' && canDispatch && (
        <Group justify="flex-end">
          <Button leftSection={<IconSend size={16} />} disabled={!picked.length} onClick={() => setOpen(true)}>
            Dispatch ({picked.length})
          </Button>
        </Group>
      )}
      {open && (
        <DispatchModal
          rows={picked}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false)
            setChecked([])
          }}
        />
      )}
    </Stack>
  )
}

function DispatchModal({ rows, onClose, onDone }: { rows: LabVisitRow[]; onClose: () => void; onDone: () => void }) {
  const [to, setTo] = useState('Patient (self)')
  const [contact, setContact] = useState(rows.length === 1 ? rows[0]!.patient.mobile : '')
  const dispatch = useDispatch()
  return (
    <Modal opened onClose={onClose} title="Dispatch reports">
      <Stack gap="sm">
        <Text size="sm">{rows.map((r) => r.patient.name).join(', ')}</Text>
        <Autocomplete label="Handed to" withAsterisk data={TO} value={to} onChange={setTo} />
        <TextInput label="Contact (mobile / email)" value={contact} onChange={(e) => setContact(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button
            disabled={!to.trim()}
            loading={dispatch.isPending}
            onClick={() =>
              dispatch.mutate(
                { requestIds: rows.flatMap((r) => r.requests.map((x) => x.id)), to: to.trim(), contact: contact.trim() || null },
                {
                  onSuccess: (r) => {
                    notifySaved(`Dispatched ${r.dispatched} report${r.dispatched === 1 ? '' : 's'}.`)
                    onDone()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Dispatch
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

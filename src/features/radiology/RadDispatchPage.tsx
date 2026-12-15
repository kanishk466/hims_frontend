import { Anchor, Autocomplete, Button, Card, Checkbox, Group, Modal, SegmentedControl, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconPrinter, IconSend } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import type { RadRow } from '@/types/radiology'
import { useDispatchRad, useRadDispatchList } from './queries'
import { PatientCell, RadFilters, SectionName } from './shared'

const TO = ['Patient (self)', 'Relative', 'Referring doctor', 'Ward / casualty', 'By email', 'By WhatsApp']

/** Radiology (15-Dec): Report dispatch — print the report, record who took it, contact and time. */
export function RadDispatchPage() {
  const [mode, setMode] = useState<'pending' | 'dispatched'>('pending')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const { data: rows, isFetching } = useRadDispatchList({ status: mode, section: section ?? undefined, q: debounced || undefined, ...range })
  const canDispatch = useCan('radiology.dispatch.create')
  const canPrint = useCan(['radiology.results.print', 'radiology.dispatch.view'])
  const [checked, setChecked] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const shown = rows ?? []
  const picked = shown.filter((r) => checked.includes(r.id))
  return (
    <Stack gap="lg">
      <PageHeader title="Radiology report dispatch" meta={rows ? `${shown.length} report${shown.length === 1 ? '' : 's'}` : undefined} />
      <Card withBorder radius="md">
        <RadFilters range={range} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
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
        </RadFilters>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table verticalSpacing="xs" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              {mode === 'pending' && <Table.Th w={36} />}
              <Table.Th>Patient</Table.Th>
              <Table.Th>Investigation</Table.Th>
              <Table.Th>{mode === 'pending' ? 'Approved' : 'Dispatched to'}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((r) => (
              <Table.Tr key={r.id}>
                {mode === 'pending' && (
                  <Table.Td>
                    <Checkbox
                      aria-label={`Dispatch ${r.patient.name} ${r.testName}`}
                      checked={checked.includes(r.id)}
                      onChange={() => setChecked((c) => (c.includes(r.id) ? c.filter((x) => x !== r.id) : [...c, r.id]))}
                    />
                  </Table.Td>
                )}
                <Table.Td>
                  <PatientCell p={r.patient} />
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{r.testName}</Text>
                  <Text size="xs" c="dimmed">
                    <SectionName code={r.section} /> · {r.accessionNo} · {r.doctorName ?? 'SELF'}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {mode === 'pending' ? (
                    <Text size="sm">
                      {r.approvedAt ? formatDateTime(r.approvedAt) : ''} · {r.approvedByName}
                    </Text>
                  ) : (
                    <>
                      <Text size="sm">
                        {r.dispatchedTo}
                        {r.dispatchContact ? ` · ${r.dispatchContact}` : ''}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {r.dispatchedByName}, {r.dispatchedAt ? formatDateTime(r.dispatchedAt) : ''}
                      </Text>
                    </>
                  )}
                </Table.Td>
                <Table.Td>
                  {canPrint && (
                    <Anchor size="sm" href={`/print/rad-report/${r.id}?back=${encodeURIComponent('/radiology/dispatch')}`}>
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
                    {mode === 'pending' ? 'No approved reports waiting to go out.' : 'Nothing dispatched on these dates.'}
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

function DispatchModal({ rows, onClose, onDone }: { rows: RadRow[]; onClose: () => void; onDone: () => void }) {
  const [to, setTo] = useState('Patient (self)')
  const [contact, setContact] = useState(new Set(rows.map((r) => r.patient.id)).size === 1 ? rows[0]!.patient.mobile : '')
  const dispatch = useDispatchRad()
  return (
    <Modal opened onClose={onClose} title="Dispatch reports">
      <Stack gap="sm">
        <Text size="sm">{rows.map((r) => `${r.patient.name} — ${r.testName}`).join(', ')}</Text>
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
                { requestIds: rows.map((r) => r.id), to: to.trim(), contact: contact.trim() || null },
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

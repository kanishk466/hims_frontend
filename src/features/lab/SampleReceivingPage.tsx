import { Button, Card, Checkbox, Group, Modal, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { IconBarcode, IconCheck, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import type { LabSample } from '@/types/lab'
import { useLabLists, useReceive, useRejectSample, useSamples } from './queries'
import { LabFilters, PatientCell, SectionName, Vial } from './shared'

/**
 * Laboratory (14-Dec): Department receiving. Collected samples arrive in the lab: receive
 * them (scan the barcode or tick), or reject one — its tests go back for a fresh sample.
 */
export function SampleReceivingPage() {
  const [mode, setMode] = useState<'collected' | 'received' | 'rejected'>('collected')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const { data: rows, isFetching } = useSamples({ status: mode, section: section ?? undefined, q: debounced || undefined, ...(mode !== 'collected' ? range : {}) })
  const [checked, setChecked] = useState<string[]>([])
  const [scan, setScan] = useState('')
  const [rejecting, setRejecting] = useState<LabSample | null>(null)
  const receive = useReceive()
  const canReceive = useCan('lab.receiving.create')
  const canReject = useCan('lab.receiving.cancel')
  const toggle = (id: string) => setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const onScan = () => {
    const code = scan.trim().toUpperCase()
    const s = rows?.find((r) => r.sampleNo.toUpperCase() === code)
    if (!s) notifications.show({ color: 'red', message: `No sample ${code} waiting here.` })
    else setChecked((c) => (c.includes(s.id) ? c : [...c, s.id]))
    setScan('')
  }

  return (
    <Stack gap="lg">
      <PageHeader title="Sample receiving" meta={rows ? `${rows.length} sample${rows.length === 1 ? '' : 's'}` : undefined} />
      <Card withBorder radius="md">
        <LabFilters range={mode !== 'collected' ? range : undefined} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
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
                { value: 'collected', label: 'To receive' },
                { value: 'received', label: 'Received' },
                { value: 'rejected', label: 'Rejected' },
              ]}
            />
          </Stack>
          {mode === 'collected' && canReceive && (
            <TextInput
              label="Scan barcode"
              placeholder="Scan or type, then Enter"
              leftSection={<IconBarcode size={14} />}
              value={scan}
              onChange={(e) => setScan(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  onScan()
                }
              }}
              w={220}
            />
          )}
        </LabFilters>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              {mode === 'collected' && (
                <Table.Th w={36}>
                  <Checkbox
                    aria-label="Pick all"
                    checked={!!rows?.length && checked.length === rows.length}
                    indeterminate={checked.length > 0 && checked.length < (rows?.length ?? 0)}
                    onChange={() => setChecked(checked.length === rows?.length ? [] : (rows ?? []).map((r) => r.id))}
                  />
                </Table.Th>
              )}
              <Table.Th>Sample no.</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Tests</Table.Th>
              <Table.Th>Collected</Table.Th>
              <Table.Th>{mode === 'received' ? 'Received' : mode === 'rejected' ? 'Rejected' : ''}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(rows ?? []).map((s) => (
              <Table.Tr key={s.id} style={{ background: checked.includes(s.id) ? 'var(--mantine-color-teal-light)' : undefined }}>
                {mode === 'collected' && (
                  <Table.Td>
                    <Checkbox checked={checked.includes(s.id)} onChange={() => toggle(s.id)} aria-label={`Receive ${s.sampleNo}`} />
                  </Table.Td>
                )}
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <Vial container={s.container} />
                    <Text size="sm" ff="monospace">
                      {s.sampleNo}
                    </Text>
                  </Group>
                </Table.Td>
                <Table.Td>
                  <PatientCell p={s.patient} />
                </Table.Td>
                <Table.Td>
                  {s.tests.map((t) => (
                    <Text key={t.id} size="sm">
                      {t.testName}{' '}
                      <Text span size="xs" c="dimmed">
                        <SectionName code={t.section} />
                      </Text>
                    </Text>
                  ))}
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{formatDateTime(s.collectedAt)}</Text>
                  <Text size="xs" c="dimmed">
                    {s.collectedByName}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {mode === 'collected' && canReject && (
                    <Button size="compact-sm" variant="subtle" color="red" leftSection={<IconX size={14} />} onClick={() => setRejecting(s)}>
                      Reject
                    </Button>
                  )}
                  {mode === 'received' && s.receivedAt && (
                    <>
                      <Text size="sm">{formatDateTime(s.receivedAt)}</Text>
                      <Text size="xs" c="dimmed">
                        {s.receivedByName}
                      </Text>
                    </>
                  )}
                  {mode === 'rejected' && (
                    <>
                      <Text size="sm" c="red">
                        {s.rejectReason}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {s.rejectedByName}, {s.rejectedAt ? formatDateTime(s.rejectedAt) : ''}
                      </Text>
                    </>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
            {!rows?.length && !isFetching && (
              <Table.Tr>
                <Table.Td colSpan={6}>
                  <Text c="dimmed" ta="center" py="md" size="sm">
                    {mode === 'collected' ? 'No samples waiting to be received.' : 'No samples in these dates.'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      {mode === 'collected' && canReceive && (
        <Group justify="flex-end">
          <Button
            leftSection={<IconCheck size={16} />}
            disabled={!checked.length}
            loading={receive.isPending}
            onClick={() =>
              receive.mutate(checked, {
                onSuccess: (r) => {
                  notifySaved(`Received ${r.received} sample${r.received === 1 ? '' : 's'}.`)
                  setChecked([])
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Receive ({checked.length})
          </Button>
        </Group>
      )}
      <RejectModal sample={rejecting} onClose={() => setRejecting(null)} />
    </Stack>
  )
}

function RejectModal({ sample, onClose }: { sample: LabSample | null; onClose: () => void }) {
  const { data: lists } = useLabLists()
  const [reason, setReason] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const reject = useRejectSample()
  const text = [lists?.rejectReasons.find((r) => r.code === reason)?.label, note.trim()].filter(Boolean).join(': ')
  return (
    <Modal opened={!!sample} onClose={onClose} title={sample ? `Reject sample ${sample.sampleNo}` : ''}>
      <Stack gap="sm">
        <Text size="sm">Its tests go back to sample collection for a fresh sample.</Text>
        <Select label="Reason" withAsterisk data={(lists?.rejectReasons ?? []).map((r) => ({ value: r.code, label: r.label }))} value={reason} onChange={setReason} />
        <Textarea label="Note" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button
            color="red"
            disabled={!text}
            loading={reject.isPending}
            onClick={() =>
              reject.mutate(
                { id: sample!.id, reason: text },
                {
                  onSuccess: () => {
                    notifySaved('Sample rejected; its tests are back in sample collection.')
                    setReason(null)
                    setNote('')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Reject sample
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

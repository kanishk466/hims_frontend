import { ActionIcon, Badge, Button, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea, Tooltip } from '@mantine/core'
import { IconStrikethrough } from '@tabler/icons-react'
import { useState } from 'react'
import { addRecord, strikeRecord } from '@/api/ipd'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDate, formatDateTime, formatTime } from '@/lib/dates'
import type { AdmissionView, IntakeOutputData, IpdRecord, MedicationData, NoteData, RecordKind, VitalsData } from '@/types/ipd'
import { bpText, clean, nowLocal, num } from './ipdLib'
import { useIoBalance, useIpdMutation, useRecords } from './queries'

type Props = { a: AdmissionView; canEdit: boolean }
const isOpen = (a: AdmissionView) => a.status === 'admitted' || a.status === 'dischargeAdvised'

function useAdd(a: AdmissionView) {
  const m = useIpdMutation((v: { kind: RecordKind; at?: string; data: object }) => addRecord(a.id, v))
  return {
    pending: m.isPending,
    add: (kind: RecordKind, at: string, data: object, done: string, after?: () => void) =>
      m.mutate(
        { kind, at, data },
        {
          onSuccess: () => {
            notifySaved(done)
            after?.()
          },
          onError: (e) => showApiError(e),
        },
      ),
  }
}

/** Strike off a wrong entry (never deleted). */
function Strike({ r, can }: { r: Pick<IpdRecord, 'id' | 'status'>; can: boolean }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const m = useIpdMutation((v: { id: string; reason: string }) => strikeRecord(v.id, v.reason))
  if (!can || r.status === 'struck') return null
  return (
    <>
      <Tooltip label="Entered by mistake: strike off">
        <ActionIcon variant="subtle" color="gray" size="sm" onClick={() => setOpen(true)} aria-label="Strike off">
          <IconStrikethrough size={14} />
        </ActionIcon>
      </Tooltip>
      {open && (
        <Modal opened onClose={() => setOpen(false)} title="Strike off this entry">
          <Stack gap="sm">
            <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
            <Group justify="flex-end">
              <Button
                color="red"
                disabled={reason.trim().length < 3}
                loading={m.isPending}
                onClick={() => m.mutate({ id: r.id, reason: reason.trim() }, { onSuccess: () => setOpen(false), onError: (e) => showApiError(e) })}
              >
                Strike off
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  )
}

const struck = (r: Pick<IpdRecord, 'status'>) => (r.status === 'struck' ? { textDecoration: 'line-through', opacity: 0.55 } : undefined)

// ------------------------------------------------------------------ vitals

const VITALS: { key: keyof VitalsData; label: string; min: number; max: number; decimal?: boolean }[] = [
  { key: 'pulse', label: 'Pulse (/min)', min: 20, max: 250 },
  { key: 'tempF', label: 'Temp (°F)', min: 90, max: 110, decimal: true },
  { key: 'spo2', label: 'SpO₂ (%)', min: 50, max: 100 },
  { key: 'rr', label: 'Resp. rate (/min)', min: 4, max: 80 },
  { key: 'sugar', label: 'Blood sugar (mg/dl)', min: 10, max: 900 },
  { key: 'painScore', label: 'Pain (0–10)', min: 0, max: 10 },
  { key: 'gcs', label: 'GCS (3–15)', min: 3, max: 15 },
  { key: 'weightKg', label: 'Weight (kg)', min: 0, max: 300, decimal: true },
]

export function VitalsTab({ a, canEdit }: Props) {
  const { data } = useRecords<VitalsData>(a.id, 'vitals')
  const [at, setAt] = useState(nowLocal())
  const [v, setV] = useState<VitalsData>({})
  const { add, pending } = useAdd(a)
  const ro = !canEdit || !isOpen(a)
  const bpHalf = (v.bpSys === undefined) !== (v.bpDia === undefined)
  const any = Object.entries(v).some(([k, x]) => k !== 'notes' && x !== undefined)
  return (
    <Stack gap="sm">
      {!ro && (
        <Stack gap={6} p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }}>
          <Group grow align="flex-end">
            <TextInput type="datetime-local" label="Time" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
            <NumberInput
              label="BP systolic"
              withAsterisk={v.bpDia !== undefined}
              min={40}
              max={300}
              value={v.bpSys ?? ''}
              onChange={(x) => setV({ ...v, bpSys: num(x) })}
              error={bpHalf && v.bpSys === undefined ? 'Required' : undefined}
            />
            <NumberInput
              label="BP diastolic"
              withAsterisk={v.bpSys !== undefined}
              min={20}
              max={200}
              value={v.bpDia ?? ''}
              onChange={(x) => setV({ ...v, bpDia: num(x) })}
              error={bpHalf && v.bpDia === undefined ? 'Required' : undefined}
            />
          </Group>
          <SimpleGrid cols={{ base: 2, md: 4 }}>
            {VITALS.map((f) => (
              <NumberInput
                key={f.key}
                label={f.label}
                min={f.min}
                max={f.max}
                decimalScale={f.decimal ? 1 : 0}
                value={(v[f.key] as number | undefined) ?? ''}
                onChange={(x) => setV({ ...v, [f.key]: num(x) })}
              />
            ))}
          </SimpleGrid>
          <TextInput label="Notes" value={v.notes ?? ''} onChange={(e) => setV({ ...v, notes: e.currentTarget.value })} />
          <Group justify="flex-end">
            <Button loading={pending} disabled={!any || bpHalf} onClick={() => add('vitals', at, clean(v), 'Vitals recorded.', () => setV({}))}>
              Save vitals
            </Button>
          </Group>
        </Stack>
      )}
      <Table.ScrollContainer minWidth={800}>
        <Table verticalSpacing={4} fz="sm" aria-label="Vital signs chart">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Time</Table.Th>
              <Table.Th>BP</Table.Th>
              <Table.Th>Pulse</Table.Th>
              <Table.Th>Temp</Table.Th>
              <Table.Th>SpO₂</Table.Th>
              <Table.Th>RR</Table.Th>
              <Table.Th>Sugar</Table.Th>
              <Table.Th>Pain</Table.Th>
              <Table.Th>GCS</Table.Th>
              <Table.Th>Notes</Table.Th>
              <Table.Th>By</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!data?.length && (
              <Table.Tr>
                <Table.Td colSpan={12}>
                  <Text c="dimmed" ta="center" size="sm">
                    No vitals yet.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {data?.map((r) => (
              <Table.Tr key={r.id} style={struck(r)}>
                <Table.Td>{formatDateTime(r.at)}</Table.Td>
                <Table.Td>{bpText(r.data)}</Table.Td>
                <Table.Td>{r.data.pulse ?? ''}</Table.Td>
                <Table.Td c={r.data.tempF !== undefined && r.data.tempF >= 100.4 ? 'red' : undefined}>{r.data.tempF ?? ''}</Table.Td>
                <Table.Td c={r.data.spo2 !== undefined && r.data.spo2 < 94 ? 'red' : undefined}>{r.data.spo2 ?? ''}</Table.Td>
                <Table.Td>{r.data.rr ?? ''}</Table.Td>
                <Table.Td>{r.data.sugar ?? ''}</Table.Td>
                <Table.Td>{r.data.painScore ?? ''}</Table.Td>
                <Table.Td>{r.data.gcs ?? ''}</Table.Td>
                <Table.Td>{r.struckReason ? `Struck: ${r.struckReason}` : (r.data.notes ?? '')}</Table.Td>
                <Table.Td>{r.byName}</Table.Td>
                <Table.Td>
                  <Strike r={r} can={!ro} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  )
}

// ------------------------------------------------------------------ progress notes

export function NotesTab({ a, canEdit, kind }: Props & { kind: 'nursingNote' | 'doctorNote' }) {
  const { data } = useRecords<NoteData>(a.id, kind)
  const [at, setAt] = useState(nowLocal())
  const [n, setN] = useState<NoteData>({ note: '', plan: '', shift: '' })
  const { add, pending } = useAdd(a)
  const ro = !canEdit || !isOpen(a)
  const doctor = kind === 'doctorNote'
  return (
    <Stack gap="sm">
      {!ro && (
        <Stack gap={6} p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }}>
          <Group grow align="flex-end">
            <TextInput type="datetime-local" label="Time" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
            {!doctor && (
              <Select
                label="Shift"
                data={[
                  { value: 'morning', label: 'Morning' },
                  { value: 'evening', label: 'Evening' },
                  { value: 'night', label: 'Night' },
                ]}
                value={n.shift || null}
                onChange={(v) => setN({ ...n, shift: (v ?? '') as NoteData['shift'] })}
                clearable
              />
            )}
          </Group>
          <Textarea
            label={doctor ? 'Doctor’s round: findings and advice' : 'Nursing note'}
            withAsterisk
            autosize
            minRows={3}
            value={n.note}
            onChange={(e) => setN({ ...n, note: e.currentTarget.value })}
          />
          {doctor && (
            <Textarea label="Plan / orders (new medicines, stopped medicines, tests)" autosize minRows={2} value={n.plan ?? ''} onChange={(e) => setN({ ...n, plan: e.currentTarget.value })} />
          )}
          <Group justify="flex-end">
            <Button
              loading={pending}
              disabled={n.note.trim().length < 2}
              onClick={() => add(kind, at, clean({ ...n, note: n.note.trim() }), 'Note saved.', () => setN({ note: '', plan: '', shift: n.shift }))}
            >
              Save note
            </Button>
          </Group>
        </Stack>
      )}
      {!data?.length && (
        <Text c="dimmed" size="sm">
          No notes yet.
        </Text>
      )}
      {data?.map((r) => (
        <Stack key={r.id} gap={2} p="xs" style={{ borderLeft: '3px solid var(--mantine-primary-color-filled)', ...struck(r) }}>
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {formatDateTime(r.at)} · {r.byName}
              {r.data.shift ? ` · ${r.data.shift} shift` : ''}
            </Text>
            <Strike r={r} can={!ro} />
          </Group>
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {r.data.note}
          </Text>
          {r.data.plan && (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              <b>Plan:</b> {r.data.plan}
            </Text>
          )}
          {r.struckReason && (
            <Text size="xs" c="red">
              Struck off: {r.struckReason}
            </Text>
          )}
        </Stack>
      ))}
    </Stack>
  )
}

// ------------------------------------------------------------------ intake / output

const INTAKE_ROUTES = ['Oral', 'IV', 'Ryle’s tube', 'Blood']
const OUTPUT_ROUTES = ['Urine', 'Vomit', 'Drain', 'Stool', 'Ryle’s aspirate']

export function IntakeOutputTab({ a, canEdit }: Props) {
  const { data } = useRecords<IntakeOutputData>(a.id, 'intakeOutput')
  const { data: balance } = useIoBalance(a.id)
  const [at, setAt] = useState(nowLocal())
  const [f, setF] = useState<IntakeOutputData>({ direction: 'intake', route: 'Oral', item: '', volumeMl: 0, notes: '' })
  const { add, pending } = useAdd(a)
  const ro = !canEdit || !isOpen(a)
  return (
    <Stack gap="sm">
      {!ro && (
        <Group align="flex-end" p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }}>
          <TextInput type="datetime-local" label="Time" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
          <SegmentedControl
            data={[
              { value: 'intake', label: 'Intake' },
              { value: 'output', label: 'Output' },
            ]}
            value={f.direction}
            onChange={(v) => setF({ ...f, direction: v as 'intake' | 'output', route: v === 'intake' ? 'Oral' : 'Urine' })}
            aria-label="Intake or output"
          />
          <Select label="Type" data={f.direction === 'intake' ? INTAKE_ROUTES : OUTPUT_ROUTES} value={f.route} onChange={(v) => setF({ ...f, route: v ?? '' })} w={150} allowDeselect={false} />
          <TextInput label={f.direction === 'intake' ? 'What (diet, fluid, drug)' : 'Remarks'} value={f.item} onChange={(e) => setF({ ...f, item: e.currentTarget.value })} />
          <NumberInput label="Volume (ml)" min={0} max={10000} value={f.volumeMl} onChange={(v) => setF({ ...f, volumeMl: Number(v) || 0 })} w={120} />
          <Button loading={pending} disabled={!f.route} onClick={() => add('intakeOutput', at, clean(f), 'Entry saved.', () => setF({ ...f, item: '', volumeMl: 0 }))}>
            Add
          </Button>
        </Group>
      )}
      {!!balance?.length && (
        <Group gap="xs">
          {balance.slice(0, 5).map((b) => (
            <Badge key={b.date} variant="light" color={b.balanceMl < 0 ? 'red' : 'teal'} size="lg">
              {formatDate(b.date)}: in {b.intakeMl} / out {b.outputMl} = {b.balanceMl > 0 ? '+' : ''}
              {b.balanceMl} ml
            </Badge>
          ))}
        </Group>
      )}
      <Table verticalSpacing={4} fz="sm" aria-label="Intake and output chart">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Time</Table.Th>
            <Table.Th>Intake / output</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th>Item</Table.Th>
            <Table.Th ta="right">ml</Table.Th>
            <Table.Th>By</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data?.map((r) => (
            <Table.Tr key={r.id} style={struck(r)}>
              <Table.Td>
                {formatDate(r.at)} {formatTime(r.at)}
              </Table.Td>
              <Table.Td>{r.data.direction === 'intake' ? 'Intake' : 'Output'}</Table.Td>
              <Table.Td>{r.data.route}</Table.Td>
              <Table.Td>{r.data.item}</Table.Td>
              <Table.Td ta="right">{r.data.volumeMl}</Table.Td>
              <Table.Td>{r.byName}</Table.Td>
              <Table.Td>
                <Strike r={r} can={!ro} />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}

// ------------------------------------------------------------------ medicine administration

export function MedicationChartTab({ a, canEdit }: Props) {
  const { data } = useRecords<MedicationData>(a.id, 'medication')
  const [at, setAt] = useState(nowLocal())
  const [f, setF] = useState<MedicationData>({ drug: '', dose: '', route: 'Oral', status: 'given', notes: '' })
  const { add, pending } = useAdd(a)
  const ro = !canEdit || !isOpen(a)
  return (
    <Stack gap="sm">
      {!ro && (
        <Group align="flex-end" p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }}>
          <TextInput type="datetime-local" label="Time" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
          <TextInput label="Medicine" withAsterisk value={f.drug} onChange={(e) => setF({ ...f, drug: e.currentTarget.value })} />
          <TextInput label="Dose" withAsterisk value={f.dose} onChange={(e) => setF({ ...f, dose: e.currentTarget.value })} w={120} />
          <Select label="Route" data={['Oral', 'IV', 'IM', 'SC', 'Topical', 'Inhalation', 'PR']} value={f.route ?? null} onChange={(v) => setF({ ...f, route: v ?? '' })} w={120} />
          <Select
            label="Given?"
            data={[
              { value: 'given', label: 'Given' },
              { value: 'held', label: 'Held' },
              { value: 'refused', label: 'Refused' },
            ]}
            value={f.status}
            onChange={(v) => setF({ ...f, status: (v ?? 'given') as MedicationData['status'] })}
            w={110}
            allowDeselect={false}
          />
          <Button
            loading={pending}
            disabled={f.drug.trim().length < 2 || !f.dose.trim()}
            onClick={() => add('medication', at, clean(f), 'Medicine recorded.', () => setF({ ...f, drug: '', dose: '' }))}
          >
            Record
          </Button>
        </Group>
      )}
      <Table verticalSpacing={4} fz="sm" aria-label="Medicine administration chart">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Time</Table.Th>
            <Table.Th>Medicine</Table.Th>
            <Table.Th>Dose</Table.Th>
            <Table.Th>Route</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th>By</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data?.map((r) => (
            <Table.Tr key={r.id} style={struck(r)}>
              <Table.Td>{formatDateTime(r.at)}</Table.Td>
              <Table.Td>{r.data.drug}</Table.Td>
              <Table.Td>{r.data.dose}</Table.Td>
              <Table.Td>{r.data.route}</Table.Td>
              <Table.Td>
                <Badge size="sm" variant="light" color={r.data.status === 'given' ? 'teal' : 'orange'}>
                  {r.data.status}
                </Badge>
              </Table.Td>
              <Table.Td>{r.byName}</Table.Td>
              <Table.Td>
                <Strike r={r} can={!ro} />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}

import { ActionIcon, Alert, Badge, Button, Card, Checkbox, Grid, Group, Modal, NumberInput, Radio, Select, SegmentedControl, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { IconCalculator, IconDeviceFloppy, IconPlus, IconPrinter, IconSearch, IconTrash, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDate, formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { AdviceRow, CounsellingInput, EstimateHead } from '@/types/eye'
import { ESTIMATE_HEADS, PAYMENT_PAYERS, PRIORITY_LABEL, SURGERY_EYE_LABEL, headLabel } from '@/types/eye'
import { SURGERY_STATUS } from './eyeLib'
import { useCancelEstimate, useCounselling, useCreateEstimate, useSaveCounselling, useSurgeryPackages } from './queries'

/**
 * Eye (20-Dec): patients the doctor advised surgery for. The counsellor explains the surgery,
 * records the lens choice, consent and decision, then gives the estimate (from the surgery
 * package, which can be changed) and prints it.
 */
export function CounsellingPage() {
  const [status, setStatus] = useState('open')
  const [search, setSearch] = useState('')
  const [q] = useDebouncedValue(search, 300)
  const { data: rows } = useCounselling({ status, q: q || undefined })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = rows?.find((r) => r.id === selectedId) ?? null

  return (
    <Stack gap="md">
      <Title order={2}>Surgery counselling</Title>
      <Grid>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder p="sm">
            <Group mb="sm" align="flex-end" wrap="wrap">
              <SegmentedControl
                size="xs"
                value={status}
                onChange={setStatus}
                data={[
                  { value: 'open', label: 'To counsel' },
                  { value: 'estimated', label: 'Estimate given' },
                  { value: 'declined', label: 'Declined' },
                  { value: 'all', label: 'All' },
                ]}
              />
              <TextInput
                size="xs"
                placeholder="Name, UHID or mobile"
                leftSection={<IconSearch size={14} />}
                value={search}
                onChange={(e) => setSearch(e.currentTarget.value)}
                aria-label="Search counselling"
              />
            </Group>
            <Table highlightOnHover verticalSpacing="xs" aria-label="Surgery advice list">
              <Table.Tbody>
                {(rows ?? []).map((r) => (
                  <Table.Tr
                    key={r.id}
                    onClick={() => setSelectedId(r.id)}
                    style={{ cursor: 'pointer' }}
                    bg={r.id === selectedId ? 'var(--mantine-color-teal-0)' : undefined}
                    aria-label={`Open ${r.patient.name}`}
                  >
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {r.patient.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {r.patient.uhid} · {r.patient.ageText} / {r.patient.gender} · {formatDate(r.createdAt)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{r.surgeryName}</Text>
                      <Group gap={6} mt={2}>
                        <Text size="xs" c="dimmed">
                          {r.eye} · {PRIORITY_LABEL[r.priority] ?? r.priority}
                        </Text>
                        <Badge size="xs" variant="light" color={SURGERY_STATUS[r.status].color}>
                          {SURGERY_STATUS[r.status].label}
                        </Badge>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {rows?.length === 0 && (
                  <Table.Tr>
                    <Table.Td>
                      <Text c="dimmed" ta="center" py="md" size="sm">
                        Nobody here. Patients come here when the eye doctor advises surgery.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 7 }}>
          {selected ? (
            <AdviceDetail key={selected.id} a={selected} />
          ) : (
            <Card withBorder>
              <Text c="dimmed" ta="center" py="xl">
                Pick a patient on the left.
              </Text>
            </Card>
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

function AdviceDetail({ a }: { a: AdviceRow }) {
  const canEdit = useCan(['eye.counselling.create', 'eye.counselling.edit'])
  const canEstimate = useCan('eye.estimates.create')
  const canPrint = useCan('eye.estimates.print')
  const canCancelEst = useCan('eye.estimates.cancel')
  const save = useSaveCounselling()
  const cancelEst = useCancelEstimate()
  const c0 = a.counselling
  const [f, setF] = useState<CounsellingInput>(() => ({
    explained: c0?.explained ?? {},
    iol: c0?.iol ?? {},
    payer: c0?.payer ?? 'Cash',
    tentativeDate: c0?.tentativeDate ?? null,
    outcome: c0?.outcome ?? 'accepted',
    notes: c0?.notes ?? '',
  }))
  const [estOpen, setEstOpen] = useState(false)
  const closed = a.status === 'cancelled'
  const set = <K extends keyof CounsellingInput>(k: K, v: CounsellingInput[K]) => setF((x) => ({ ...x, [k]: v }))
  const submit = () => save.mutate({ id: a.id, body: f }, { onSuccess: () => notifySaved('Counselling saved.'), onError: (e) => showApiError(e) })
  const ymd = (d: Date | string | null) =>
    d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : null

  return (
    <Stack gap="sm">
      <Card withBorder>
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={4}>{a.patient.name}</Title>
            <Text size="sm" c="dimmed">
              {a.patient.uhid} · {a.patient.ageText} / {a.patient.gender} · {a.patient.mobile}
            </Text>
          </div>
          <Badge variant="light" color={SURGERY_STATUS[a.status].color}>
            {SURGERY_STATUS[a.status].label}
          </Badge>
        </Group>
        <Table fz="sm" verticalSpacing={2} mt="xs">
          <Table.Tbody>
            <Table.Tr>
              <Table.Td c="dimmed" w={170}>
                Surgery
              </Table.Td>
              <Table.Td fw={600}>
                {a.surgeryName} · {SURGERY_EYE_LABEL[a.eye]}
              </Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td c="dimmed">Advised by</Table.Td>
              <Table.Td>
                {a.doctorName} · {formatDateTime(a.createdAt)} · {PRIORITY_LABEL[a.priority] ?? a.priority}
              </Table.Td>
            </Table.Tr>
            {a.diagnosis && (
              <Table.Tr>
                <Table.Td c="dimmed">Diagnosis</Table.Td>
                <Table.Td>{a.diagnosis}</Table.Td>
              </Table.Tr>
            )}
            {a.indication && (
              <Table.Tr>
                <Table.Td c="dimmed">Indication</Table.Td>
                <Table.Td>{a.indication}</Table.Td>
              </Table.Tr>
            )}
            {a.preOpInstructions && (
              <Table.Tr>
                <Table.Td c="dimmed">Pre-op instructions</Table.Td>
                <Table.Td>{a.preOpInstructions}</Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>

      {closed && <Alert color="gray">The doctor cancelled this surgery advice.</Alert>}

      <Card withBorder>
        <Title order={5} mb="xs">
          Counselling
        </Title>
        <Text size="sm" fw={500} mb={4}>
          Explained to the patient
        </Text>
        <Group mb="sm">
          {(
            [
              ['procedure', 'The procedure'],
              ['outcomes', 'Expected outcome'],
              ['risks', 'Risks and complications'],
              ['consent', 'Consent taken'],
            ] as const
          ).map(([k, label]) => (
            <Checkbox key={k} label={label} checked={!!f.explained[k]} disabled={!canEdit || closed} onChange={(e) => set('explained', { ...f.explained, [k]: e.currentTarget.checked })} />
          ))}
        </Group>
        <Group grow align="flex-start">
          <TextInput
            label="Lens (IOL) type"
            placeholder="e.g. Foldable hydrophobic"
            value={f.iol.type ?? ''}
            readOnly={!canEdit || closed}
            onChange={(e) => set('iol', { ...f.iol, type: e.currentTarget.value })}
          />
          <TextInput label="Lens company" value={f.iol.company ?? ''} readOnly={!canEdit || closed} onChange={(e) => set('iol', { ...f.iol, company: e.currentTarget.value })} />
          <TextInput label="Lens power" value={f.iol.power ?? ''} readOnly={!canEdit || closed} onChange={(e) => set('iol', { ...f.iol, power: e.currentTarget.value })} />
        </Group>
        <Group grow align="flex-start" mt="xs">
          <Select label="Who pays" data={PAYMENT_PAYERS} value={f.payer || null} readOnly={!canEdit || closed} onChange={(p) => set('payer', p ?? '')} />
          <DatePickerInput label="Tentative surgery date" valueFormat="DD-MM-YYYY" clearable value={f.tentativeDate} readOnly={!canEdit || closed} onChange={(d) => set('tentativeDate', ymd(d))} />
        </Group>
        <Radio.Group mt="sm" label="Patient's decision" value={f.outcome} onChange={(o) => set('outcome', o as CounsellingInput['outcome'])}>
          <Group mt={4}>
            <Radio value="accepted" label="Agrees to surgery" disabled={!canEdit || closed} />
            <Radio value="thinking" label="Will think and come back" disabled={!canEdit || closed} />
            <Radio value="declined" label="Does not want surgery" disabled={!canEdit || closed} />
          </Group>
        </Radio.Group>
        <Textarea mt="xs" label="Counselling notes" autosize minRows={2} value={f.notes} readOnly={!canEdit || closed} onChange={(e) => set('notes', e.currentTarget.value)} />
        <Group justify="space-between" mt="sm">
          <Text size="xs" c="dimmed">
            {c0 ? `Last counselled by ${c0.byName}, ${formatDateTime(c0.at)}` : 'Not counselled yet.'}
          </Text>
          {canEdit && !closed && (
            <Button leftSection={<IconDeviceFloppy size={16} />} onClick={submit} loading={save.isPending}>
              Save counselling
            </Button>
          )}
        </Group>
      </Card>

      <Card withBorder>
        <Group justify="space-between">
          <Title order={5}>Estimate</Title>
          {canEstimate && !closed && a.status !== 'declined' && (
            <Button size="sm" variant={a.estimate ? 'default' : 'filled'} leftSection={<IconCalculator size={16} />} onClick={() => setEstOpen(true)}>
              {a.estimate ? 'New estimate' : 'Make estimate'}
            </Button>
          )}
        </Group>
        {a.estimate ? (
          <Group justify="space-between" mt="xs">
            <Text size="sm">
              <b>{a.estimate.estimateNo}</b> · {formatINR(a.estimate.netPaise)} · {formatDate(a.estimate.createdAt)}
            </Text>
            <Group gap="xs">
              {canPrint && (
                <Button size="compact-sm" variant="light" leftSection={<IconPrinter size={14} />} onClick={() => window.open(`/print/eye-estimate/${a.estimate!.id}`, '_blank')}>
                  Print
                </Button>
              )}
              {canCancelEst && (
                <Button
                  size="compact-sm"
                  variant="subtle"
                  color="red"
                  leftSection={<IconX size={14} />}
                  loading={cancelEst.isPending}
                  onClick={() => cancelEst.mutate(a.estimate!.id, { onSuccess: () => notifySaved('Estimate cancelled.'), onError: (e) => showApiError(e) })}
                >
                  Cancel estimate
                </Button>
              )}
            </Group>
          </Group>
        ) : (
          <Text size="sm" c="dimmed" mt="xs">
            No estimate yet.
          </Text>
        )}
      </Card>
      <EstimateModal opened={estOpen} onClose={() => setEstOpen(false)} a={a} payer={f.payer} />
    </Stack>
  )
}

type Line = { head: EstimateHead; label: string; rupees: number | '' }

function EstimateModal({ opened, onClose, a, payer }: { opened: boolean; onClose: () => void; a: AdviceRow; payer: string }) {
  const { data: packages } = useSurgeryPackages()
  const create = useCreateEstimate()
  const pkg = packages?.find((p) => p.id === a.packageId)
  const fromPackage = (): Line[] => (pkg?.lines.length ? pkg.lines.map((l) => ({ head: l.head, label: l.label, rupees: l.amountPaise / 100 })) : [{ head: 'surgeon', label: '', rupees: '' }])
  const [lines, setLines] = useState<Line[]>(fromPackage)
  const [discount, setDiscount] = useState<number | ''>('')
  const [validDays, setValidDays] = useState<number | ''>(30)
  const [notes, setNotes] = useState('')
  const [seeded, setSeeded] = useState(!!pkg)
  // The package list can arrive after the modal opened.
  if (!seeded && pkg) {
    setSeeded(true)
    setLines(fromPackage())
  }
  const gross = lines.reduce((s, l) => s + (Number(l.rupees) || 0), 0)
  const net = Math.max(0, gross - (Number(discount) || 0))
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  // The print tab opens on the click (a tab opened after the save is blocked as a pop-up).
  const submit = () => {
    const tab = window.open('', '_blank')
    create.mutate(
      {
        adviceId: a.id,
        body: {
          lines: lines.filter((l) => Number(l.rupees) > 0).map((l) => ({ head: l.head, label: l.label, amountPaise: Math.round(Number(l.rupees) * 100) })),
          discountPaise: Math.round((Number(discount) || 0) * 100),
          payer,
          validDays: Number(validDays) || 30,
          notes,
        },
      },
      {
        onSuccess: (e) => {
          notifySaved(`Estimate ${e.estimateNo} made.`)
          onClose()
          if (tab) tab.location.href = `/print/eye-estimate/${e.id}`
          else window.open(`/print/eye-estimate/${e.id}`, '_blank')
        },
        onError: (e) => {
          tab?.close()
          showApiError(e)
        },
      },
    )
  }
  return (
    <Modal opened={opened} onClose={onClose} title={`Estimate — ${a.surgeryName}`} size="lg">
      <Text size="sm" c="dimmed" mb="xs">
        {pkg ? `From the package "${pkg.name}". Change any amount for this patient.` : 'No package chosen by the doctor: enter the charges.'}
      </Text>
      <Table verticalSpacing={4} aria-label="Estimate lines">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Head</Table.Th>
            <Table.Th>Description (optional)</Table.Th>
            <Table.Th ta="right">Amount (₹)</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {lines.map((l, i) => (
            <Table.Tr key={i}>
              <Table.Td>
                <Select
                  size="xs"
                  aria-label={`Head ${i + 1}`}
                  data={ESTIMATE_HEADS.map(([value, label]) => ({ value, label }))}
                  value={l.head}
                  allowDeselect={false}
                  onChange={(h) => setLine(i, { head: (h ?? 'misc') as EstimateHead })}
                  w={170}
                />
              </Table.Td>
              <Table.Td>
                <TextInput size="xs" aria-label={`Description ${i + 1}`} placeholder={headLabel(l.head)} value={l.label} onChange={(e) => setLine(i, { label: e.currentTarget.value })} />
              </Table.Td>
              <Table.Td>
                <NumberInput
                  size="xs"
                  aria-label={`Amount ${i + 1}`}
                  min={0}
                  decimalScale={2}
                  thousandSeparator=","
                  hideControls
                  value={l.rupees}
                  onChange={(v) => setLine(i, { rupees: v === '' ? '' : Number(v) })}
                  w={120}
                  styles={{ input: { textAlign: 'right' } }}
                />
              </Table.Td>
              <Table.Td>
                <ActionIcon variant="subtle" color="red" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                  <IconTrash size={14} />
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Button size="compact-sm" variant="subtle" leftSection={<IconPlus size={14} />} mt={4} onClick={() => setLines((ls) => [...ls, { head: 'misc', label: '', rupees: '' }])}>
        Add a charge
      </Button>
      <Group grow mt="sm" align="flex-start">
        <NumberInput label="Discount (₹)" min={0} decimalScale={2} thousandSeparator="," value={discount} onChange={(v) => setDiscount(v === '' ? '' : Number(v))} />
        <NumberInput label="Valid for (days)" min={1} max={180} allowDecimal={false} value={validDays} onChange={(v) => setValidDays(v === '' ? '' : Number(v))} />
      </Group>
      <Textarea
        mt="xs"
        label="Notes on the estimate"
        autosize
        minRows={1}
        placeholder="e.g. Final bill may change with the lens chosen and stay"
        value={notes}
        onChange={(e) => setNotes(e.currentTarget.value)}
      />
      <Group justify="space-between" mt="md">
        <Text>
          Total {formatINR(Math.round(gross * 100))}
          {Number(discount) > 0 ? ` − ${formatINR(Math.round(Number(discount) * 100))}` : ''} = <b>{formatINR(Math.round(net * 100))}</b>
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending} disabled={gross <= 0}>
            Save and print estimate
          </Button>
        </Group>
      </Group>
    </Modal>
  )
}

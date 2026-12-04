import { Alert, Button, Group, Modal, NumberInput, PinInput, Radio, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core'
import { IconAlertTriangle, IconCheck, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import type { BillDraft } from '@/api/billing'
import { Can } from '@/auth/Can'
import { MoneyInput } from '@/components/MoneyInput'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import type { BillNote, BillView } from '@/types/opd'
import { useServices, useValueList } from '../masters/queries'
import { useBillPreview, useCreateCreditNote, useCreateDebitNote } from './queries'

function NoteSuccess({ note, onClose }: { note: BillNote; onClose: () => void }) {
  return (
    <Stack align="center">
      <IconCheck size={40} color="var(--mantine-color-teal-6)" />
      <Title order={2}>{formatINR(note.patientPaise)}</Title>
      <Text ff="monospace">{note.noteNo}</Text>
      <Text c="dimmed" size="sm">
        {note.status === 'pending' ? 'Awaiting approval' : `Approved${note.decidedByName ? ` by ${note.decidedByName}` : ''}`}
      </Text>
      <Group>
        <Can permission="opd.billing.print">
          <Button leftSection={<IconPrinter size={16} />} component="a" href={`/print/note/${note.id}`} target="_blank" data-autofocus>
            Print
          </Button>
        </Can>
        <Button variant="subtle" onClick={onClose}>
          Done
        </Button>
      </Group>
    </Stack>
  )
}

/** P1 §5.5/§6 screen 6 — remove a service (pro rata on qty) or give a flat discount on the
 *  patient share, after the bill is already made. Pending unless a supervisor's PIN decides
 *  it on the spot (optional — unlike an advance refund, approval isn't mandatory here). */
export function CreditNoteModal({ bill, onClose }: { bill: BillView; onClose: () => void }) {
  const { data: reasons } = useValueList('creditNoteReason')
  const create = useCreateCreditNote()
  const [mode, setMode] = useState<'lines' | 'discount'>('lines')
  const [qtys, setQtys] = useState<Record<string, number>>({})
  const [discountPaise, setDiscountPaise] = useState<number | undefined>(undefined)
  const [reason, setReason] = useState<string | null>(null)
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [result, setResult] = useState<BillNote | null>(null)
  const remaining = bill.patientNetPaise + (bill.adjustmentPaise ?? 0)

  const lines = Object.entries(qtys)
    .filter(([, qty]) => qty > 0)
    .map(([billLineId, qty]) => ({ billLineId, qty }))
  const canSubmit = (mode === 'lines' ? lines.length > 0 : !!discountPaise) && !!reason

  const submit = () =>
    create.mutate(
      {
        billId: bill.id,
        input: {
          ...(mode === 'lines' ? { lines } : { discountPaise }),
          reason: reason!,
          ...(overrideOpen && supUsername && supPin ? { supervisorOverride: { username: supUsername, pin: supPin } } : {}),
        },
      },
      {
        onSuccess: (n) => {
          notifySaved(`${n.noteNo}: ₹${(n.patientPaise / 100).toFixed(2)} credit note${n.status === 'pending' ? ', awaiting approval' : ' approved'}.`)
          setResult(n)
        },
        onError: (e) => showApiError(e),
      },
    )

  if (result)
    return (
      <Modal opened onClose={onClose} title="Credit note raised" centered>
        <NoteSuccess note={result} onClose={onClose} />
      </Modal>
    )

  return (
    <Modal opened onClose={onClose} title={`Credit note · ${bill.billNo}`} size="lg">
      <Stack>
        <Radio.Group value={mode} onChange={(v) => setMode(v as 'lines' | 'discount')} label="Credit">
          <Group mt={4}>
            <Radio value="lines" label="Specific services" />
            <Radio value="discount" label="A flat amount" />
          </Group>
        </Radio.Group>

        {mode === 'lines' ? (
          <Table verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Service</Table.Th>
                <Table.Th className="num">Billed qty</Table.Th>
                <Table.Th className="num">Credit qty</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {bill.lines.map((l) => (
                <Table.Tr key={l.id}>
                  <Table.Td>{l.name}</Table.Td>
                  <Table.Td className="num">{l.qty}</Table.Td>
                  <Table.Td className="num">
                    <NumberInput
                      size="xs"
                      w={90}
                      min={0}
                      max={l.qty}
                      value={qtys[l.id] ?? 0}
                      onChange={(v) => setQtys((q) => ({ ...q, [l.id]: Number(v) || 0 }))}
                      aria-label={`Credit qty for ${l.name}`}
                    />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        ) : (
          <MoneyInput label={`Discount amount (₹${(remaining / 100).toFixed(2)} on the patient share)`} value={discountPaise} onChange={setDiscountPaise} />
        )}

        <Select label="Reason" data={(reasons ?? []).map((r) => ({ value: r.code, label: r.label }))} value={reason} onChange={setReason} clearable withAsterisk />

        <Alert color="gray" variant="light" icon={<IconAlertTriangle />} p="xs">
          <Stack gap="xs">
            <Group justify="space-between">
              <Text size="sm">A credit note is pending until approved, unless a supervisor decides it now with their PIN.</Text>
              {!overrideOpen && (
                <Button size="compact-xs" variant="default" onClick={() => setOverrideOpen(true)}>
                  Approve now
                </Button>
              )}
            </Group>
            {overrideOpen && (
              <Group gap="xs" align="center" wrap="wrap">
                <TextInput size="xs" placeholder="Supervisor's username" value={supUsername} onChange={(e) => setSupUsername(e.currentTarget.value)} aria-label="Supervisor's username" w={180} />
                <PinInput size="xs" length={4} type="number" value={supPin} onChange={setSupPin} aria-label="Supervisor's PIN" />
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    setOverrideOpen(false)
                    setSupUsername('')
                    setSupPin('')
                  }}
                >
                  Cancel
                </Button>
              </Group>
            )}
          </Stack>
        </Alert>

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending} disabled={!canSubmit}>
            Raise credit note
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** P1 §5.6/§6 screen 6 — add a missed charge after the bill is made. No pending state: this
 *  screen is only shown to someone who already holds `opd.creditNotes.approve`. */
export function DebitNoteModal({ bill, onClose }: { bill: BillView; onClose: () => void }) {
  const { data: services } = useServices()
  const { data: reasons } = useValueList('debitNoteReason')
  const create = useCreateDebitNote()
  const [lines, setLines] = useState<{ serviceId: string; qty: number; ratePaise?: number }[]>([])
  const [reason, setReason] = useState<string | null>(null)
  const [result, setResult] = useState<BillNote | null>(null)
  const add = (serviceId: string | null) => serviceId && setLines((l) => [...l, { serviceId, qty: 1 }])
  const svc = (id: string) => services?.find((s) => s.id === id)
  // BUG-051: price the added services the same way the note will — rate, panel share and
  // patient share per line, and the total, before it is raised.
  const draft: BillDraft = { lines, discountPercent: 0 }
  const { data: preview } = useBillPreview(bill.visitId, draft)
  const submit = () =>
    create.mutate(
      { billId: bill.id, input: { lines, reason: reason! } },
      {
        onSuccess: (n) => {
          notifySaved(`${n.noteNo}: ₹${(n.patientPaise / 100).toFixed(2)} debit note added to ${bill.billNo}.`)
          setResult(n)
        },
        onError: (e) => showApiError(e),
      },
    )

  if (result)
    return (
      <Modal opened onClose={onClose} title="Debit note added" centered>
        <NoteSuccess note={result} onClose={onClose} />
      </Modal>
    )

  return (
    <Modal opened onClose={onClose} title={`Debit note · ${bill.billNo}`} size="lg">
      <Stack>
        <Select
          placeholder="Add a service (type to search)…"
          searchable
          data={(services ?? []).filter((s) => !s.auto).map((s) => ({ value: s.id, label: `${s.code} – ${s.name}` }))}
          value={null}
          onChange={add}
          aria-label="Add a service"
        />
        <Table verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Service</Table.Th>
              <Table.Th className="num">Qty</Table.Th>
              <Table.Th className="num">Rate</Table.Th>
              <Table.Th className="num">Panel</Table.Th>
              <Table.Th className="num">Patient</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {lines.map((l, i) => {
              const s = svc(l.serviceId)
              const priced = preview?.lines[i]
              return (
                <Table.Tr key={`${l.serviceId}-${i}`}>
                  <Table.Td>{s?.name}</Table.Td>
                  <Table.Td className="num">
                    <NumberInput size="xs" w={80} min={1} value={l.qty} onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: Number(v) || 1 } : x)))} aria-label="Quantity" />
                  </Table.Td>
                  <Table.Td className="num">
                    {s?.openPrice ? (
                      <MoneyInput size="xs" w={110} value={l.ratePaise} onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ratePaise: v } : x)))} aria-label="Rate" />
                    ) : (
                      <Text size="sm">{priced ? formatINR(priced.ratePaise) : '—'}</Text>
                    )}
                  </Table.Td>
                  <Table.Td className="num">{priced ? formatINR(priced.panelPaise) : '—'}</Table.Td>
                  <Table.Td className="num">{priced ? formatINR(priced.patientPaise) : '—'}</Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
        {preview && (
          <Text size="sm" ta="right">
            Total {formatINR(preview.grossPaise)}
            {preview.panelPaise ? ` · panel ${formatINR(preview.panelPaise)}` : ''} · patient {formatINR(preview.patientNetPaise)}
          </Text>
        )}
        <Select label="Reason" data={(reasons ?? []).map((r) => ({ value: r.code, label: r.label }))} value={reason} onChange={setReason} clearable withAsterisk />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending} disabled={lines.length === 0 || !reason}>
            Add debit note
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

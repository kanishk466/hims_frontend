import { Alert, Badge, Button, Card, Checkbox, Grid, Group, Modal, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, TextInput, Timeline } from '@mantine/core'
import { IconArrowLeft, IconFileInvoice, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { addAdvance, bounceCheque, bulkSettle, cancelInvoice, clearCheque, generateInvoice, settleInvoice } from '@/api/credit'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { addDays, formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR, rupeesToPaise } from '@/lib/money'
import type { AdvanceMode, Amounts, InvoiceDetail, InvoiceType, PaymentInput, SettlementMode } from '@/types/credit'
import { INVOICE_STATUS_COLORS, MODE_LABELS, needsReference, panelInvoicePrintPath, rowState, totals } from './creditLib'
import { useAdvances, useCandidates, useCreditContext, useCreditMutation, useInvoice, useInvoices, useReceivables, useSettlements } from './queries'

const TYPES = [
  { value: 'opd', label: 'OPD' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'ipd', label: 'IPD' },
]
const paise = (s: string | undefined) => rupeesToPaise(s || '0') ?? 0
const openPrint = (path: string) => window.open(path, '_blank', 'noopener')

function usePanelOptions(groups?: boolean) {
  const { data } = useCreditContext()
  return (data?.panels ?? []).filter((p) => (groups === undefined ? true : p.isGroup === groups)).map((p) => ({ value: p.id, label: p.name }))
}

// ---------------------------------------------------------------- generate invoice

/** Generate invoice (credit control): pick the panel's uninvoiced bills of one type and send them under a docket. */
export function GenerateInvoicePage() {
  const panels = usePanelOptions()
  const [from, setFrom] = useState(addDays(todayIST(), -30))
  const [to, setTo] = useState(todayIST())
  const [panelId, setPanelId] = useState<string | null>(null)
  const [type, setType] = useState<InvoiceType>('opd')
  const [q, setQ] = useState('')
  const { data } = useCandidates({ from, to, panelId: panelId ?? undefined, type, q })
  const [picked, setPicked] = useState<string[]>([])
  const [f, setF] = useState({ docketNo: '', dispatchNo: '', dispatchDate: todayIST(), remarks: '' })
  const m = useCreditMutation(generateInvoice)
  const nav = useNavigate()
  const rows = data ?? []
  const chosen = rows.filter((r) => picked.includes(r.billId))
  const lockPanel = chosen[0]?.panelId
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const total = chosen.reduce((t, r) => t + r.panelPayablePaise, 0)
  return (
    <Stack gap="lg">
      <PageHeader title="Generate invoice" />
      <Group align="flex-end">
        <TextInput type="date" label="Bill date from" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <TextInput type="date" label="Bill date to" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        <Select label="Panel" placeholder="All panels" data={panels} value={panelId} onChange={(v) => (setPanelId(v), setPicked([]))} clearable searchable w={220} />
        <SegmentedControl value={type} onChange={(v) => (setType(v as InvoiceType), setPicked([]))} data={TYPES} aria-label="Bill type" />
        <TextInput label="Search" placeholder="Bill No., UHID, name, IPD No." value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              <Table.Th>Bill</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th>Panel</Table.Th>
              <Table.Th>Policy / approval</Table.Th>
              <Table.Th ta="right">Bill amount</Table.Th>
              <Table.Th ta="right">Panel payable</Table.Th>
              <Table.Th ta="right">Patient payable</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.billId}>
                <Table.Td>
                  <Checkbox checked={picked.includes(r.billId)} disabled={!!lockPanel && lockPanel !== r.panelId} onChange={() => toggle(r.billId)} aria-label={`Select ${r.billNo}`} />
                </Table.Td>
                <Table.Td>
                  <Text ff="monospace" size="sm">
                    {r.billNo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDay(r.billDate)}
                    {r.ipdNo ? ` · ${r.ipdNo}` : ''}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {r.patient.name}
                  <Text size="xs" c="dimmed">
                    {r.patient.uhid}
                  </Text>
                </Table.Td>
                <Table.Td>{r.panelName}</Table.Td>
                <Table.Td>
                  <Text size="xs">{r.patient.policyNo || '—'}</Text>
                  <Text size="xs" c="dimmed">
                    {r.approvalNo || '—'}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{formatINR(r.grossPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(r.panelPayablePaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(r.patientPayablePaise)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!rows.length && (
          <Text c="dimmed" size="sm" p="md">
            No panel bills waiting for an invoice.
          </Text>
        )}
      </Card>
      {chosen.length > 0 && (
        <Card withBorder radius="md">
          <Text fw={600} mb="xs">
            {chosen.length} bill{chosen.length > 1 ? 's' : ''} of {chosen[0]!.panelName}: {formatINR(total)}
          </Text>
          <Group align="flex-end">
            <TextInput label="Docket No." withAsterisk value={f.docketNo} onChange={(e) => setF({ ...f, docketNo: e.currentTarget.value })} />
            <TextInput label="Dispatch No." value={f.dispatchNo} onChange={(e) => setF({ ...f, dispatchNo: e.currentTarget.value })} />
            <TextInput type="date" label="Dispatch date" value={f.dispatchDate} onChange={(e) => setF({ ...f, dispatchDate: e.currentTarget.value })} />
            <TextInput label="Remarks" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} w={260} />
            <Button
              leftSection={<IconFileInvoice size={16} />}
              disabled={!f.docketNo.trim()}
              loading={m.isPending}
              onClick={() =>
                m.mutate(
                  { panelId: chosen[0]!.panelId, type, billIds: chosen.map((r) => r.billId), ...f },
                  { onSuccess: (inv) => (notifySaved(`Invoice ${inv.invoiceNo} made: ${formatINR(inv.panelPayablePaise)}.`), nav(`/credit/invoices/${inv.id}`)), onError: (e) => showApiError(e) },
                )
              }
            >
              Generate invoice
            </Button>
          </Group>
        </Card>
      )}
    </Stack>
  )
}

// ---------------------------------------------------------------- invoices

/** Bill invoice detail: every panel invoice, with what is still due. */
export function InvoicesPage() {
  const panels = usePanelOptions()
  const [status, setStatus] = useState('outstanding')
  const [panelId, setPanelId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const { data } = useInvoices({ status, panelId: panelId ?? undefined, q })
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader title="Panel invoices" />
      <Group align="flex-end">
        <SegmentedControl
          value={status}
          onChange={setStatus}
          data={[
            { value: 'outstanding', label: 'Outstanding' },
            { value: 'settled', label: 'Settled' },
            { value: 'cancelled', label: 'Cancelled' },
            { value: 'all', label: 'All' },
          ]}
          aria-label="Invoice status"
        />
        <Select label="Panel" placeholder="All panels" data={panels} value={panelId} onChange={setPanelId} clearable searchable w={220} />
        <TextInput label="Search" placeholder="Invoice, docket, dispatch or bill No." value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Invoice</Table.Th>
              <Table.Th>Panel</Table.Th>
              <Table.Th>Docket / dispatch</Table.Th>
              <Table.Th>Bills</Table.Th>
              <Table.Th ta="right">Panel payable</Table.Th>
              <Table.Th ta="right">Received</Table.Th>
              <Table.Th ta="right">Balance</Table.Th>
              <Table.Th>Status</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((i) => (
              <Table.Tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/credit/invoices/${i.id}`)}>
                <Table.Td>
                  <Text ff="monospace" size="sm">
                    {i.invoiceNo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {i.typeLabel} · {i.createdByName}
                  </Text>
                </Table.Td>
                <Table.Td>{i.panelName}</Table.Td>
                <Table.Td>
                  {i.docketNo}
                  <Text size="xs" c="dimmed">
                    {formatDay(i.dispatchDate)}
                    {i.dispatchNo ? ` · ${i.dispatchNo}` : ''}
                  </Text>
                </Table.Td>
                <Table.Td>{i.bills}</Table.Td>
                <Table.Td ta="right">{formatINR(i.panelPayablePaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(i.receivedPaise)}</Table.Td>
                <Table.Td ta="right">
                  <Text size="sm" fw={600} c={i.overdue ? 'red' : undefined}>
                    {formatINR(i.balancePaise)}
                  </Text>
                  {i.overdue && (
                    <Text size="xs" c="red">
                      overdue · {i.ageDays} days
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <Badge color={INVOICE_STATUS_COLORS[i.status]}>{i.statusLabel}</Badge>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No invoices.
          </Text>
        )}
      </Card>
    </Stack>
  )
}

function PaymentFields({ v, set, advance, availablePaise }: { v: PaymentInput; set: (p: Partial<PaymentInput>) => void; advance?: boolean; availablePaise?: number }) {
  return (
    <Group align="flex-end">
      <TextInput type="date" label="Date" withAsterisk max={todayIST()} value={v.date} onChange={(e) => set({ date: e.currentTarget.value })} />
      <Select
        label="Payment mode"
        data={(Object.keys(MODE_LABELS) as SettlementMode[])
          .filter((k) => advance || k !== 'advance')
          .map((k) => ({ value: k, label: k === 'advance' && availablePaise !== undefined ? `${MODE_LABELS[k]} (${formatINR(availablePaise)} available)` : MODE_LABELS[k] }))}
        value={v.mode}
        onChange={(x) => set({ mode: (x ?? 'cash') as SettlementMode })}
        allowDeselect={false}
        w={260}
      />
      {(v.mode === 'bank' || v.mode === 'cheque') && <TextInput label="Bank" value={v.bankName} onChange={(e) => set({ bankName: e.currentTarget.value })} />}
      {needsReference(v.mode) && <TextInput label="Reference / UTR / cheque No." withAsterisk value={v.reference} onChange={(e) => set({ reference: e.currentTarget.value })} />}
      <TextInput label="Remarks" value={v.remarks} onChange={(e) => set({ remarks: e.currentTarget.value })} w={220} />
    </Group>
  )
}

const ROW_BG = { none: undefined, partial: 'var(--mantine-color-yellow-1)', full: 'var(--mantine-color-pink-1)', wrong: 'var(--mantine-color-red-2)' } as const
type Typed = Record<string, { received?: string; tds?: string; writeOff?: string; deduction?: string }>
const amountsOf = (t: Typed[string] | undefined): Amounts => ({ receivedPaise: paise(t?.received), tdsPaise: paise(t?.tds), writeOffPaise: paise(t?.writeOff), deductionPaise: paise(t?.deduction) })

/** One invoice: its bills, bill-wise settlement, prints, cancel and history. */
export function InvoiceDetailPage() {
  const { id } = useParams()
  const { data: inv } = useInvoice(id)
  const nav = useNavigate()
  if (!inv) return null
  return <InvoiceDetailBody inv={inv} onBack={() => nav('/credit/invoices')} />
}

function InvoiceDetailBody({ inv, onBack }: { inv: InvoiceDetail; onBack: () => void }) {
  const canSettle = useCan('credit.settlement.create')
  const canCancel = useCan('credit.invoices.cancel')
  const canPrint = useCan('credit.invoices.print')
  const [typed, setTyped] = useState<Typed>({})
  const [pay, setPay] = useState<PaymentInput>({ date: todayIST(), mode: 'bank', bankName: '', reference: '', remarks: '' })
  const [cancelling, setCancelling] = useState(false)
  const m = useCreditMutation(() =>
    settleInvoice(inv.id, {
      ...pay,
      lines: inv.lines
        .filter((l) => l.status === 'active')
        .map((l) => ({ lineId: l.id, ...amountsOf(typed[l.id]) }))
        .filter((l) => l.receivedPaise + l.tdsPaise + l.writeOffPaise + l.deductionPaise > 0),
    }),
  )
  const live = inv.status === 'open' || inv.status === 'partlySettled'
  const rows = inv.lines.filter((l) => l.status === 'active' || inv.status === 'cancelled')
  const t = totals(rows.map((l) => amountsOf(typed[l.id])))
  const wrong = rows.some((l) => rowState(l.balancePaise, amountsOf(typed[l.id])) === 'wrong')
  const setCell = (lineId: string, k: keyof Typed[string], v: string) => setTyped((x) => ({ ...x, [lineId]: { ...x[lineId], [k]: v } }))
  const cell = (lineId: string, k: keyof Typed[string], label: string) => (
    <TextInput size="xs" w={90} aria-label={label} value={typed[lineId]?.[k] ?? ''} onChange={(e) => setCell(lineId, k, e.currentTarget.value)} />
  )
  return (
    <Stack gap="lg">
      <PageHeader
        title={`${inv.invoiceNo}: ${inv.panelName}`}
        actions={
          <>
            <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={onBack}>
              Invoices
            </Button>
            {canPrint && (
              <>
                <Button variant="light" leftSection={<IconPrinter size={16} />} onClick={() => openPrint(panelInvoicePrintPath(inv.id))}>
                  Print detailed
                </Button>
                <Button variant="light" onClick={() => openPrint(panelInvoicePrintPath(inv.id, true))}>
                  Print summary
                </Button>
              </>
            )}
            {canCancel && live && inv.receivedPaise + inv.tdsPaise + inv.writeOffPaise + inv.deductionPaise === 0 && (
              <Button color="red" variant="subtle" onClick={() => setCancelling(true)}>
                Cancel invoice
              </Button>
            )}
          </>
        }
      />
      <Card withBorder radius="md">
        <Group gap="xs" mb="sm">
          <Badge color={INVOICE_STATUS_COLORS[inv.status]}>{inv.statusLabel}</Badge>
          <Badge variant="light">{inv.typeLabel}</Badge>
          {inv.overdue && <Badge color="red">Overdue (due {formatDay(inv.dueDate!)})</Badge>}
        </Group>
        <SimpleGrid cols={{ base: 2, md: 5 }}>
          <Stat label="Docket / dispatch" value={`${inv.docketNo}${inv.dispatchNo ? ` · ${inv.dispatchNo}` : ''} · ${formatDay(inv.dispatchDate)}`} />
          <Stat label="Panel payable" value={formatINR(inv.panelPayablePaise)} />
          <Stat label="Received" value={formatINR(inv.receivedPaise)} />
          <Stat label="TDS / write-off / deduction" value={`${formatINR(inv.tdsPaise)} / ${formatINR(inv.writeOffPaise)} / ${formatINR(inv.deductionPaise)}`} />
          <Stat label="Balance" value={formatINR(inv.balancePaise)} strong />
        </SimpleGrid>
        {inv.cancelReason && (
          <Alert color="gray" mt="sm" p="xs">
            Cancelled: {inv.cancelReason}
          </Alert>
        )}
      </Card>
      <Card withBorder radius="md" p={0}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Bill</Table.Th>
              <Table.Th>Patient</Table.Th>
              <Table.Th ta="right">Panel payable</Table.Th>
              <Table.Th ta="right">Settled so far</Table.Th>
              <Table.Th ta="right">Balance</Table.Th>
              {canSettle && live && (
                <>
                  <Table.Th>Received</Table.Th>
                  <Table.Th>TDS</Table.Th>
                  <Table.Th>Write-off</Table.Th>
                  <Table.Th>Deduction</Table.Th>
                </>
              )}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((l) => (
              <Table.Tr key={l.id} style={{ background: ROW_BG[rowState(l.balancePaise, amountsOf(typed[l.id]))] }}>
                <Table.Td>
                  <Text ff="monospace" size="sm">
                    {l.billNo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDay(l.billDate)}
                    {l.ipdNo ? ` · ${l.ipdNo}` : ''}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {l.patient.name}
                  <Text size="xs" c="dimmed">
                    {l.patient.uhid}
                    {l.patient.policyNo ? ` · ${l.patient.policyNo}` : ''}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{formatINR(l.panelPayablePaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(l.receivedPaise + l.tdsPaise + l.writeOffPaise + l.deductionPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(l.balancePaise)}</Table.Td>
                {canSettle && live && (
                  <>
                    <Table.Td>{l.balancePaise > 0 && cell(l.id, 'received', `Received ${l.billNo}`)}</Table.Td>
                    <Table.Td>{l.balancePaise > 0 && cell(l.id, 'tds', `TDS ${l.billNo}`)}</Table.Td>
                    <Table.Td>{l.balancePaise > 0 && cell(l.id, 'writeOff', `Write-off ${l.billNo}`)}</Table.Td>
                    <Table.Td>{l.balancePaise > 0 && cell(l.id, 'deduction', `Deduction ${l.billNo}`)}</Table.Td>
                  </>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {canSettle && live && (
        <Card withBorder radius="md">
          <Stack gap="sm">
            <Text fw={600}>Settlement</Text>
            <PaymentFields v={pay} set={(p) => setPay({ ...pay, ...p })} advance availablePaise={inv.availableAdvancePaise} />
            <Group gap="lg" p="xs" style={{ background: wrong ? 'var(--mantine-color-red-1)' : 'var(--mantine-color-yellow-0)', borderRadius: 6 }}>
              <Text size="sm">Received: {formatINR(t.receivedPaise)}</Text>
              <Text size="sm">TDS: {formatINR(t.tdsPaise)}</Text>
              <Text size="sm">Write-off: {formatINR(t.writeOffPaise)}</Text>
              <Text size="sm">Deduction: {formatINR(t.deductionPaise)}</Text>
              <Text size="sm" fw={700}>
                Total: {formatINR(t.total)}
              </Text>
              {wrong && (
                <Text size="sm" c="red" fw={600}>
                  A bill gets more than its balance.
                </Text>
              )}
            </Group>
            <Group justify="flex-end">
              <Button
                disabled={!t.total || wrong || (needsReference(pay.mode) && !pay.reference.trim()) || (pay.mode === 'advance' && t.receivedPaise > inv.availableAdvancePaise)}
                loading={m.isPending}
                onClick={() =>
                  m.mutate(undefined, { onSuccess: (r) => (notifySaved(`Settled ${formatINR(t.total)}. Balance ${formatINR(r.balancePaise)}.`), setTyped({})), onError: (e) => showApiError(e) })
                }
              >
                Save settlement
              </Button>
            </Group>
          </Stack>
        </Card>
      )}
      {inv.settlements.length > 0 && (
        <Card withBorder radius="md" p={0}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Settlement</Table.Th>
                <Table.Th>Mode</Table.Th>
                <Table.Th ta="right">Received</Table.Th>
                <Table.Th ta="right">TDS</Table.Th>
                <Table.Th ta="right">Write-off</Table.Th>
                <Table.Th ta="right">Deduction</Table.Th>
                <Table.Th>By</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {inv.settlements.map((s) => (
                <Table.Tr key={s.id}>
                  <Table.Td>
                    <Text ff="monospace" size="sm">
                      {s.settlementNo}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {formatDay(s.date)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {MODE_LABELS[s.mode]}
                    <Text size="xs" c="dimmed">
                      {[s.bankName, s.reference, ...s.advanceUses.map((a) => a.receiptNo)].filter(Boolean).join(' · ')}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right">{formatINR(s.receivedPaise)}</Table.Td>
                  <Table.Td ta="right">{formatINR(s.tdsPaise)}</Table.Td>
                  <Table.Td ta="right">{formatINR(s.writeOffPaise)}</Table.Td>
                  <Table.Td ta="right">{formatINR(s.deductionPaise)}</Table.Td>
                  <Table.Td>{s.createdByName}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <Card withBorder radius="md">
        <Timeline bulletSize={10} lineWidth={2} active={inv.history.length - 1}>
          {inv.history.map((h, i) => (
            <Timeline.Item key={i} title={h.action}>
              <Text size="xs" c="dimmed">
                {formatDateTime(h.at)} · {h.by}
              </Text>
            </Timeline.Item>
          ))}
        </Timeline>
      </Card>
      {cancelling && <CancelInvoice id={inv.id} invoiceNo={inv.invoiceNo} onClose={() => setCancelling(false)} />}
    </Stack>
  )
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size={strong ? 'lg' : 'sm'} fw={strong ? 700 : 500}>
        {value}
      </Text>
    </Stack>
  )
}

function CancelInvoice({ id, invoiceNo, onClose }: { id: string; invoiceNo: string; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useCreditMutation(() => cancelInvoice(id, reason))
  return (
    <Modal opened onClose={onClose} title={`Cancel ${invoiceNo}`}>
      <Stack gap="sm">
        <Text size="sm">The bills go back to the generate-invoice list.</Text>
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
        <Group justify="flex-end">
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={m.isPending}
            onClick={() => m.mutate(undefined, { onSuccess: () => (notifySaved('Invoice cancelled.'), onClose()), onError: (e) => showApiError(e) })}
          >
            Cancel invoice
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

// ---------------------------------------------------------------- bulk settlement

/** Invoice bulk settlement: one payment from a panel spread over several of its invoices. */
export function BulkSettlementPage() {
  const panels = usePanelOptions()
  const [panelId, setPanelId] = useState<string | null>(null)
  const { data } = useInvoices({ status: 'outstanding', panelId: panelId ?? undefined }, !!panelId)
  const [typed, setTyped] = useState<Record<string, { received?: string; tds?: string }>>({})
  const [pay, setPay] = useState<PaymentInput>({ date: todayIST(), mode: 'bank', bankName: '', reference: '', remarks: '' })
  const items = (data ?? []).map((i) => ({ invoiceId: i.id, receivedPaise: paise(typed[i.id]?.received), tdsPaise: paise(typed[i.id]?.tds), balance: i.balancePaise }))
  const total = items.reduce((t, x) => t + x.receivedPaise, 0)
  const wrong = items.some((x) => x.receivedPaise + x.tdsPaise > x.balance)
  const m = useCreditMutation(() =>
    bulkSettle({ ...pay, panelId: panelId!, items: items.filter((x) => x.receivedPaise + x.tdsPaise > 0).map(({ invoiceId, receivedPaise, tdsPaise }) => ({ invoiceId, receivedPaise, tdsPaise })) }),
  )
  return (
    <Stack gap="lg">
      <PageHeader title="Invoice bulk settlement" />
      <Select label="Panel" data={panels} value={panelId} onChange={(v) => (setPanelId(v), setTyped({}))} searchable w={280} />
      {panelId && (
        <>
          <Card withBorder radius="md" p={0}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Invoice</Table.Th>
                  <Table.Th>Docket</Table.Th>
                  <Table.Th ta="right">Panel payable</Table.Th>
                  <Table.Th ta="right">Balance</Table.Th>
                  <Table.Th>Received</Table.Th>
                  <Table.Th>TDS</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(data ?? []).map((i) => (
                  <Table.Tr key={i.id}>
                    <Table.Td>
                      <Text ff="monospace" size="sm">
                        {i.invoiceNo}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {i.typeLabel} · {formatDay(i.dispatchDate)}
                      </Text>
                    </Table.Td>
                    <Table.Td>{i.docketNo}</Table.Td>
                    <Table.Td ta="right">{formatINR(i.panelPayablePaise)}</Table.Td>
                    <Table.Td ta="right">{formatINR(i.balancePaise)}</Table.Td>
                    <Table.Td>
                      <TextInput
                        size="xs"
                        w={110}
                        aria-label={`Received ${i.invoiceNo}`}
                        value={typed[i.id]?.received ?? ''}
                        onChange={(e) => setTyped({ ...typed, [i.id]: { ...typed[i.id], received: e.currentTarget.value } })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <TextInput
                        size="xs"
                        w={90}
                        aria-label={`TDS ${i.invoiceNo}`}
                        value={typed[i.id]?.tds ?? ''}
                        onChange={(e) => setTyped({ ...typed, [i.id]: { ...typed[i.id], tds: e.currentTarget.value } })}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            {!data?.length && (
              <Text c="dimmed" size="sm" p="md">
                No outstanding invoices for this panel.
              </Text>
            )}
          </Card>
          <Card withBorder radius="md">
            <Stack gap="sm">
              <PaymentFields v={pay} set={(p) => setPay({ ...pay, ...p })} advance />
              <Text size="sm" fw={600} c={wrong ? 'red' : undefined}>
                Total received {formatINR(total)}
                {wrong ? ' · an invoice gets more than its balance' : ''}
              </Text>
              <Text size="xs" c="dimmed">
                Each invoice’s amount is spread over its bills, oldest bill first.
              </Text>
              <Group justify="flex-end">
                <Button
                  disabled={wrong || !items.some((x) => x.receivedPaise + x.tdsPaise > 0) || (needsReference(pay.mode) && !pay.reference.trim())}
                  loading={m.isPending}
                  onClick={() =>
                    m.mutate(undefined, {
                      onSuccess: (r) => (notifySaved(`${r.settlements.length} invoice${r.settlements.length > 1 ? 's' : ''} settled: ${formatINR(r.receivedPaise)} received.`), setTyped({})),
                      onError: (e) => showApiError(e),
                    })
                  }
                >
                  Save bulk settlement
                </Button>
              </Group>
            </Stack>
          </Card>
        </>
      )}
    </Stack>
  )
}

// ---------------------------------------------------------------- settled detail

/** Invoice settled detail: settlements in a period. */
export function SettlementsPage() {
  const panels = usePanelOptions()
  const [from, setFrom] = useState(addDays(todayIST(), -30))
  const [to, setTo] = useState(todayIST())
  const [panelId, setPanelId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const { data } = useSettlements({ from, to, panelId: panelId ?? undefined, q })
  const nav = useNavigate()
  const t = totals(data ?? [])
  return (
    <Stack gap="lg">
      <PageHeader title="Invoice settled detail" />
      <Group align="flex-end">
        <TextInput type="date" label="From settlement date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <TextInput type="date" label="To settlement date" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        <Select label="Panel" placeholder="All panels" data={panels} value={panelId} onChange={setPanelId} clearable searchable w={220} />
        <TextInput label="Invoice / settlement / reference No." value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Settlement</Table.Th>
              <Table.Th>Invoice</Table.Th>
              <Table.Th>Panel</Table.Th>
              <Table.Th>Mode</Table.Th>
              <Table.Th ta="right">Received</Table.Th>
              <Table.Th ta="right">TDS</Table.Th>
              <Table.Th ta="right">Write-off</Table.Th>
              <Table.Th ta="right">Deduction</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((s) => (
              <Table.Tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/credit/invoices/${s.invoiceId}`)}>
                <Table.Td>
                  <Text ff="monospace" size="sm">
                    {s.settlementNo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDay(s.date)} · {s.createdByName}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {s.invoiceNo}
                  <Text size="xs" c="dimmed">
                    {s.docketNo}
                  </Text>
                </Table.Td>
                <Table.Td>{s.panelName}</Table.Td>
                <Table.Td>
                  {MODE_LABELS[s.mode]}
                  <Text size="xs" c="dimmed">
                    {[s.bankName, s.reference].filter(Boolean).join(' · ')}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{formatINR(s.receivedPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(s.tdsPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(s.writeOffPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(s.deductionPaise)}</Table.Td>
              </Table.Tr>
            ))}
            {!!data?.length && (
              <Table.Tr>
                <Table.Td colSpan={4} fw={700}>
                  Total
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(t.receivedPaise)}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(t.tdsPaise)}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(t.writeOffPaise)}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(t.deductionPaise)}
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No settlements in the period.
          </Text>
        )}
      </Card>
    </Stack>
  )
}

// ---------------------------------------------------------------- panel advance

const CHEQUE = {
  na: { label: '', color: 'gray' },
  pending: { label: 'Cheque pending', color: 'orange' },
  cleared: { label: 'Cleared', color: 'teal' },
  bounced: { label: 'Bounced', color: 'red' },
} as const

/** Panel advance (group receipt): money from a panel or a panel group, cheques held until cleared. */
export function PanelAdvancePage() {
  const canCreate = useCan('credit.advance.create')
  const canApprove = useCan('credit.advance.approve')
  const all = usePanelOptions()
  const groups = usePanelOptions(true)
  const [status, setStatus] = useState('all')
  const { data } = useAdvances({ status })
  const [f, setF] = useState({
    onBehalf: 'panel' as 'group' | 'panel',
    panelId: null as string | null,
    amount: '',
    receivedDate: todayIST(),
    mode: 'cash' as AdvanceMode,
    bankName: '',
    reference: '',
    remarks: '',
  })
  const [bounce, setBounce] = useState<{ id: string; receiptNo: string } | null>(null)
  const add = useCreditMutation(() => addAdvance({ ...f, panelId: f.panelId!, amountPaise: paise(f.amount) }))
  const clear = useCreditMutation((id: string) => clearCheque(id))
  const amount = paise(f.amount)
  return (
    <Stack gap="lg">
      <PageHeader title="Panel advance" />
      {canCreate && (
        <Card withBorder radius="md">
          <Grid gap="sm" align="flex-end">
            <Grid.Col span={{ base: 12, md: 3 }}>
              <Select
                label="Advance on behalf of"
                data={[
                  { value: 'panel', label: 'Panel' },
                  { value: 'group', label: 'Panel group' },
                ]}
                value={f.onBehalf}
                onChange={(v) => setF({ ...f, onBehalf: (v ?? 'panel') as 'group' | 'panel', panelId: null })}
                allowDeselect={false}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 3 }}>
              <Select
                label={f.onBehalf === 'group' ? 'Panel group' : 'Panel'}
                withAsterisk
                data={f.onBehalf === 'group' ? groups : all}
                value={f.panelId}
                onChange={(v) => setF({ ...f, panelId: v })}
                searchable
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, md: 2 }}>
              <TextInput label="Amount (₹)" withAsterisk value={f.amount} onChange={(e) => setF({ ...f, amount: e.currentTarget.value })} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, md: 2 }}>
              <TextInput type="date" label="Received date" max={todayIST()} value={f.receivedDate} onChange={(e) => setF({ ...f, receivedDate: e.currentTarget.value })} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, md: 2 }}>
              <Select
                label="Payment mode"
                data={(['cash', 'bank', 'online', 'cheque'] as const).map((k) => ({ value: k, label: MODE_LABELS[k] }))}
                value={f.mode}
                onChange={(v) => setF({ ...f, mode: (v ?? 'cash') as AdvanceMode })}
                allowDeselect={false}
              />
            </Grid.Col>
            {f.mode !== 'cash' && (
              <>
                <Grid.Col span={{ base: 6, md: 3 }}>
                  <TextInput label="Bank" value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.currentTarget.value })} />
                </Grid.Col>
                <Grid.Col span={{ base: 6, md: 3 }}>
                  <TextInput label="Reference / cheque No." withAsterisk value={f.reference} onChange={(e) => setF({ ...f, reference: e.currentTarget.value })} />
                </Grid.Col>
              </>
            )}
            <Grid.Col span={{ base: 12, md: 4 }}>
              <TextInput label="Remarks" value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 2 }}>
              <Button
                fullWidth
                disabled={!f.panelId || amount < 100 || (f.mode !== 'cash' && !f.reference.trim())}
                loading={add.isPending}
                onClick={() =>
                  add.mutate(undefined, {
                    onSuccess: (a) => (
                      notifySaved(`${a.receiptNo}: ${formatINR(a.amountPaise)} from ${a.panelName}${a.chequeStatus === 'pending' ? ' (on hold until the cheque clears)' : ''}.`),
                      setF({ ...f, amount: '', reference: '', remarks: '' })
                    ),
                    onError: (e) => showApiError(e),
                  })
                }
              >
                Save
              </Button>
            </Grid.Col>
          </Grid>
          {f.mode === 'cheque' && (
            <Text size="xs" c="dimmed" mt="xs">
              A cheque is added to the panel advance only when it is marked cleared.
            </Text>
          )}
        </Card>
      )}
      <SegmentedControl
        value={status}
        onChange={setStatus}
        w="fit-content"
        aria-label="Advance filter"
        data={[
          { value: 'all', label: 'All' },
          { value: 'available', label: 'Available' },
          { value: 'pending', label: 'Pending cheques' },
          { value: 'bounced', label: 'Bounced cheques' },
        ]}
      />
      <Card withBorder radius="md" p={0}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Receipt</Table.Th>
              <Table.Th>Panel / group</Table.Th>
              <Table.Th>Mode</Table.Th>
              <Table.Th ta="right">Received</Table.Th>
              <Table.Th ta="right">Used</Table.Th>
              <Table.Th ta="right">Available</Table.Th>
              <Table.Th>Cheque</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((a) => (
              <Table.Tr key={a.id}>
                <Table.Td>
                  <Text ff="monospace" size="sm">
                    {a.receiptNo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDay(a.receivedDate)} · {a.createdByName}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {a.panelName}
                  <Text size="xs" c="dimmed">
                    {a.onBehalf === 'group' ? 'Panel group' : 'Panel'}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {MODE_LABELS[a.mode]}
                  <Text size="xs" c="dimmed">
                    {[a.bankName, a.reference].filter(Boolean).join(' · ')}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{formatINR(a.amountPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(a.usedPaise)}</Table.Td>
                <Table.Td ta="right">{formatINR(a.availablePaise)}</Table.Td>
                <Table.Td>
                  {a.chequeStatus !== 'na' && <Badge color={CHEQUE[a.chequeStatus].color}>{CHEQUE[a.chequeStatus].label}</Badge>}
                  {a.bounceReason && (
                    <Text size="xs" c="red">
                      {a.bounceReason}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  {canApprove && a.chequeStatus === 'pending' && (
                    <Group gap={4} wrap="nowrap">
                      <Button size="xs" color="teal" loading={clear.isPending} onClick={() => clear.mutate(a.id, { onSuccess: () => notifySaved('Cheque cleared.'), onError: (e) => showApiError(e) })}>
                        Clear
                      </Button>
                      <Button size="xs" color="red" variant="light" onClick={() => setBounce({ id: a.id, receiptNo: a.receiptNo })}>
                        Bounce
                      </Button>
                    </Group>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            No advances.
          </Text>
        )}
      </Card>
      {bounce && <BounceModal {...bounce} onClose={() => setBounce(null)} />}
    </Stack>
  )
}

function BounceModal({ id, receiptNo, onClose }: { id: string; receiptNo: string; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useCreditMutation(() => bounceCheque(id, reason))
  return (
    <Modal opened onClose={onClose} title={`Cheque bounced: ${receiptNo}`}>
      <Stack gap="sm">
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
        <Group justify="flex-end">
          <Button
            color="red"
            disabled={reason.trim().length < 2}
            loading={m.isPending}
            onClick={() => m.mutate(undefined, { onSuccess: () => (notifySaved('Marked bounced.'), onClose()), onError: (e) => showApiError(e) })}
          >
            Mark bounced
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

// ---------------------------------------------------------------- receivables

/** Panel receivables: what each panel owes, by age, and its advance. */
export function ReceivablesPage() {
  const { data } = useReceivables()
  const sum = (k: 'outstandingPaise' | 'd0_30' | 'd31_60' | 'd61_90' | 'd90plus' | 'advancePaise') => (data ?? []).reduce((t, r) => t + r[k], 0)
  return (
    <Stack gap="lg">
      <PageHeader title="Panel receivables" />
      <Card withBorder radius="md" p={0}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Panel</Table.Th>
              <Table.Th>Invoices</Table.Th>
              <Table.Th ta="right">0–30 days</Table.Th>
              <Table.Th ta="right">31–60</Table.Th>
              <Table.Th ta="right">61–90</Table.Th>
              <Table.Th ta="right">90+</Table.Th>
              <Table.Th ta="right">Outstanding</Table.Th>
              <Table.Th ta="right">Advance</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((r) => (
              <Table.Tr key={r.panelId}>
                <Table.Td>
                  {r.panelName}
                  {r.overdue > 0 && (
                    <Text size="xs" c="red">
                      {r.overdue} overdue
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{r.invoices}</Table.Td>
                <Table.Td ta="right">{formatINR(r.d0_30)}</Table.Td>
                <Table.Td ta="right">{formatINR(r.d31_60)}</Table.Td>
                <Table.Td ta="right">{formatINR(r.d61_90)}</Table.Td>
                <Table.Td ta="right">{formatINR(r.d90plus)}</Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(r.outstandingPaise)}
                </Table.Td>
                <Table.Td ta="right">
                  {formatINR(r.advancePaise)}
                  {r.chequesPendingPaise > 0 && (
                    <Text size="xs" c="orange">
                      + {formatINR(r.chequesPendingPaise)} cheques pending
                    </Text>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
            {!!data?.length && (
              <Table.Tr>
                <Table.Td colSpan={2} fw={700}>
                  Total
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(sum('d0_30'))}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(sum('d31_60'))}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(sum('d61_90'))}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(sum('d90plus'))}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(sum('outstandingPaise'))}
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {formatINR(sum('advancePaise'))}
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
        {!data?.length && (
          <Text c="dimmed" size="sm" p="md">
            Nothing outstanding.
          </Text>
        )}
      </Card>
    </Stack>
  )
}

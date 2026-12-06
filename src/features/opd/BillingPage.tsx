import { ActionIcon, Alert, Badge, Box, Button, Card, Divider, Grid, Group, Menu, Modal, NumberInput, PinInput, Radio, Select, Stack, Table, Tabs, Text, TextInput, Title, Tooltip, UnstyledButton } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import { IconAlertTriangle, IconCash, IconCheck, IconClipboardCheck, IconDots, IconMessage, IconMinus, IconPlus, IconPrinter, IconQrcode, IconTrash, IconX } from '@tabler/icons-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { BillDraft, BillListRow } from '@/api/billing'
import type { SendMessageResult } from '@/api/messages'
import { isApiError } from '@/api/client'
import { Can } from '@/auth/Can'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { QrCode } from '@/components/QrCode'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatTime, todayIST } from '@/lib/dates'
import { matchesText } from '@/lib/filters'
import { formatINR } from '@/lib/money'
import { changeDue } from '@/lib/opd/billSplit'
import type { BillDraftLine, BillView, PaymentResult, VisitRow } from '@/types/opd'
import { useServices, useValueList } from '../masters/queries'
import { useIntegrationSettings } from '../setup/queries'
import { PatientBadge } from './PatientBadge'
import { useAdvanceBalance, useBillPreview, useBillingContext, useBillingSettings, useBills, useCancelBill, useCreateBill, useDecideDiscount, usePayLater, useSendMessage, useTakePayment, useVisits } from './queries'
import { NeedsAnotherApprover, SelfApprovalInput } from './SelfApprovalInput'
import { AccountStrip } from './AccountStrip'
import { CreditNoteModal, DebitNoteModal } from './CreditDebitNoteModal'
import { MlcBadge } from './MlcBadge'
import { VisitFlow } from './VisitFlow'
import { VisitStatusBadge } from './VisitStatusBadge'

/** OPD Spec screen 5: consultation fee, ordered tests and procedures, payment, receipt. */
export function BillingPage() {
  const [params, setParams] = useSearchParams()
  const visitId = params.get('visit')
  const { data: bills } = useBills()
  const { data: modes } = useValueList('paymentMode')
  const modeLabel = (c: string) => modes?.find((m) => m.code === c)?.label ?? c
  const total = Object.values(bills?.collectedByMode ?? {}).reduce((s, x) => s + x, 0)

  return (
    <Stack gap="lg">
      <PageHeader
        title="Billing counter"
        subtitle={
          <>
            Collected today: <b>{formatINR(total)}</b>
            {Object.entries(bills?.collectedByMode ?? {}).map(([m, a]) => ` · ${modeLabel(m)} ${formatINR(a)}`)}
          </>
        }
        actions={
          <Group gap="xs">
            <Can permission="opd.billing.print">
              <Button variant="default" leftSection={<IconPrinter size={16} />} component={Link} to="/opd/receipts">
                Reprint receipt
              </Button>
            </Can>
            <Can permission="opd.creditNotes.approve">
              <Button variant="default" leftSection={<IconClipboardCheck size={16} />} component={Link} to="/opd/approvals">
                Approvals inbox
              </Button>
            </Can>
          </Group>
        }
      />
      <Can permission="opd.billing.approve">{(bills?.pendingApprovals ?? 0) > 0 && <ApprovalsCard />}</Can>
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <VisitList selected={visitId} onSelect={(id) => setParams({ visit: id })} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 8 }}>
          {visitId ? (
            <BillingPanel key={visitId} visitId={visitId} />
          ) : (
            <Card withBorder radius="md" py="xl">
              <Text c="dimmed" ta="center">
                Pick a patient on the left. Patients waiting to pay are listed first.
              </Text>
            </Card>
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

function VisitList({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const [tab, setTab] = useState<string | null>('due')
  const [q, setQ] = useState('')
  const { data: visits } = useVisits({}, 5000)
  const { data: bills } = useBills()
  const due = (v: VisitRow) => (!v.consultPaid && !v.waiveConsultation && !['cancelled', 'noShow'].includes(v.status)) || v.pendingCharges > 0
  const rows = useMemo(() => (visits ?? []).filter((v) => (tab === 'due' ? due(v) : true) && matchesText(q, v.patient.name, v.patient.uhid, v.token, v.patient.mobile)), [visits, tab, q])

  return (
    <Card withBorder radius="md" p={0}>
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List grow>
          <Tabs.Tab value="due">To bill ({(visits ?? []).filter(due).length})</Tabs.Tab>
          <Tabs.Tab value="all">All today ({visits?.length ?? 0})</Tabs.Tab>
          <Tabs.Tab value="bills">Bills ({bills?.rows.length ?? 0})</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      <TextInput m="sm" placeholder="Name, UHID, token or mobile" value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Find a visit" autoFocus />
      <Stack gap={0} mah={560} style={{ overflowY: 'auto' }}>
        {tab === 'bills'
          ? bills?.rows
              .filter((b) => matchesText(q, b.patientName, b.uhid, b.billNo))
              .map((b) => (
                <UnstyledButton key={b.id} onClick={() => onSelect(b.visitId)} px="sm" py={8} style={{ borderTop: '1px solid var(--app-divider)', background: selected === b.visitId ? 'var(--mantine-primary-color-light)' : undefined }}>
                  <Group justify="space-between" wrap="nowrap">
                    <div>
                      <Text size="sm" fw={500}>
                        {b.patientName}
                      </Text>
                      <Text size="xs" c="dimmed" ff="monospace">
                        {b.billNo}
                      </Text>
                    </div>
                    <Stack gap={2} align="flex-end">
                      <Text size="sm" fw={600} td={b.status === 'cancelled' ? 'line-through' : undefined}>
                        {formatINR(b.grossPaise)}
                      </Text>
                      <BillStatus status={b.status} pending={b.discountPending} />
                    </Stack>
                  </Group>
                </UnstyledButton>
              ))
          : rows.map((v) => (
              <UnstyledButton key={v.id} onClick={() => onSelect(v.id)} px="sm" py={8} style={{ borderTop: '1px solid var(--app-divider)', background: selected === v.id ? 'var(--mantine-primary-color-light)' : undefined }}>
                <Group justify="space-between" wrap="nowrap">
                  <Group gap="sm" wrap="nowrap">
                    <Text fw={700} w={26} ta="right">
                      {v.token}
                    </Text>
                    <div>
                      <Text size="sm" fw={500}>
                        {v.patient.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {v.doctorName} · {v.payerName}
                      </Text>
                    </div>
                  </Group>
                  <Stack gap={2} align="flex-end">
                    {!v.consultPaid && !v.waiveConsultation && !['cancelled', 'noShow'].includes(v.status) && (
                      <Badge size="xs" color="red" variant="light">
                        consultation due
                      </Badge>
                    )}
                    {v.pendingCharges > 0 && (
                      <Badge size="xs" color="orange" variant="light">
                        {v.pendingCharges} test order{v.pendingCharges > 1 ? 's' : ''}
                      </Badge>
                    )}
                    {!due(v) && <VisitStatusBadge status={v.status} />}
                  </Stack>
                </Group>
              </UnstyledButton>
            ))}
        {tab !== 'bills' && rows.length === 0 && (
          <Text c="dimmed" ta="center" py="lg" size="sm">
            Nothing to bill.
          </Text>
        )}
      </Stack>
    </Card>
  )
}

function BillStatus({ status, pending }: { status: BillView['status']; pending?: boolean }) {
  if (pending && status === 'unpaid')
    return (
      <Badge size="xs" color="yellow">
        discount awaiting approval
      </Badge>
    )
  const c = { unpaid: ['red', 'unpaid'], partlyPaid: ['orange', 'partly paid'], paid: ['teal', 'paid'], cancelled: ['gray', 'cancelled'] }[status]
  return (
    <Badge size="xs" color={c[0]} variant="light">
      {c[1]}
    </Badge>
  )
}

function BillingPanel({ visitId }: { visitId: string }) {
  const { data: ctx } = useBillingContext(visitId)
  const [paying, setPaying] = useState<BillView | null>(null)
  const [payingLater, setPayingLater] = useState<BillView | null>(null)
  const [cancelling, setCancelling] = useState<BillView | null>(null)
  const [sending, setSending] = useState<BillView | null>(null)
  const [crediting, setCrediting] = useState<BillView | null>(null)
  const [debiting, setDebiting] = useState<BillView | null>(null)
  if (!ctx) return null
  const v = ctx.visit

  return (
    <Stack>
      <Card withBorder radius="md">
        <Group justify="space-between" align="flex-start">
          <Stack gap="xs">
            <PatientBadge patient={v.patient} size="lg" />
            <AccountStrip patientId={v.patient.id} />
          </Stack>
          <Stack gap={2} align="flex-end">
            <Text size="sm">
              Token <b>{v.token}</b> · {v.doctorName}
            </Text>
            <Text size="xs" c="dimmed">
              {v.visitTypeLabel} · {v.payerName} · {ctx.categoryLabel}
            </Text>
            <VisitStatusBadge status={v.status} />
            <MlcBadge mlc={v.mlc} />
          </Stack>
        </Group>
        <Box mt="sm">
          <VisitFlow visit={v} here="pay" />
        </Box>
        {ctx.panel && (
          <Text size="xs" c="grape.8" mt="xs">
            {ctx.panel.name}: patient pays {ctx.panel.copayPercent}% co-pay{ctx.panel.excluded.length ? `; ${ctx.panel.excluded.join(', ')} not covered` : ''}
            {ctx.panel.capPaise ? `; panel pays at most ${formatINR(ctx.panel.capPaise)} per visit` : ''}
            {v.panelApprovalNo ? ` · approval ${v.panelApprovalNo}` : ''}
          </Text>
        )}
      </Card>

      {ctx.bills.map((b) => (
        <Card key={b.id} withBorder radius="md" padding="sm" style={b.status === 'cancelled' ? { opacity: 0.6 } : undefined}>
          <Group justify="space-between">
            <Group gap="xs">
              <Text fw={600} ff="monospace">
                {b.billNo}
              </Text>
              <BillStatus status={b.status} pending={b.discount?.status === 'pending'} />
              <Text size="xs" c="dimmed">
                {formatTime(b.createdAt)} · {b.createdByName}
              </Text>
            </Group>
            <Group gap="xs">
              <Text fw={700}>{formatINR(b.patientNetPaise)}</Text>
              {(b.status === 'unpaid' || b.status === 'partlyPaid') && b.discount?.status !== 'pending' && (
                <Can permission="opd.billing.create">
                  <Button size="xs" leftSection={<IconCash size={14} />} onClick={() => setPaying(b)}>
                    Take payment
                  </Button>
                  <Button size="xs" variant="default" onClick={() => setPayingLater(b)}>
                    Pay later
                  </Button>
                </Can>
              )}
              <BillMenu bill={b} onCancel={() => setCancelling(b)} onSendReceipt={() => setSending(b)} onCredit={() => setCrediting(b)} onDebit={() => setDebiting(b)} />
            </Group>
          </Group>
          <Text size="xs" c="dimmed">
            {b.lines.map((l) => l.name).join(' · ')}
            {b.panelPaise > 0 ? ` · panel pays ${formatINR(b.panelPaise)}` : ''}
            {b.discount ? ` · discount ${b.discount.percent}% (${b.discount.status})` : ''}
            {b.cancelReason ? ` · cancelled: ${b.cancelReason}` : ''}
          </Text>
          {/* BUG-048: an open bill shows what is still owed, not just what was billed. */}
          {(b.status === 'unpaid' || b.status === 'partlyPaid') && (
            <Text size="xs" c={b.paidPaise > 0 ? 'orange.8' : 'dimmed'} aria-label={`Paid and balance on bill ${b.billNo}`}>
              Paid {formatINR(b.paidPaise)} · balance {formatINR(b.patientNetPaise + (b.adjustmentPaise ?? 0) - b.paidPaise)}
            </Text>
          )}
          {b.creditApproval && (
            <Text size="xs" c="orange.8">
              {formatINR(b.creditApproval.amountPaise)} {b.creditApproval.kind === 'payLater' ? 'deferred' : 'kept outstanding'} · {b.creditApproval.reason} · approved by {b.creditApproval.approvedByName}
            </Text>
          )}
        </Card>
      ))}

      {/* BUG-031: nothing left to put on a bill means no empty "New bill" — a consultation
       *  already on an active bill stays there until that bill is paid or cancelled. */}
      {ctx.suggested.length > 0 ? <BillBuilder key={ctx.suggested.map((s) => s.orderId ?? s.serviceId).join()} visitId={visitId} ctx={ctx} onCreated={(b) => (b.status === 'unpaid' && b.discount?.status !== 'pending' && b.patientNetPaise > 0 ? setPaying(b) : null)} /> : null}
      {paying && <PaymentModal bill={paying} upiId={ctx.upiId} onClose={() => setPaying(null)} />}
      {payingLater && <PayLaterModal bill={payingLater} onClose={() => setPayingLater(null)} />}
      {cancelling && <CancelBillModal bill={cancelling} onClose={() => setCancelling(null)} />}
      {sending && <SendReceiptModal bill={sending} onClose={() => setSending(null)} />}
      {crediting && <CreditNoteModal bill={crediting} onClose={() => setCrediting(null)} />}
      {debiting && <DebitNoteModal bill={debiting} onClose={() => setDebiting(null)} />}
    </Stack>
  )
}

function BillMenu({ bill, onCancel, onSendReceipt, onCredit, onDebit }: { bill: BillView; onCancel: () => void; onSendReceipt: () => void; onCredit: () => void; onDebit: () => void }) {
  const canCancel = useCan('opd.billing.cancel')
  const { data: integrations } = useIntegrationSettings()
  const canSend = (integrations?.smsEnabled || integrations?.whatsappEnabled) && bill.status === 'paid'
  const notCancelled = bill.status !== 'cancelled'
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label={`Actions for bill ${bill.billNo}`}>
          <IconDots size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Can permission="opd.billing.print">
          <Menu.Item leftSection={<IconPrinter size={16} />} component="a" href={`/print/receipt/${bill.id}?size=a5`} target="_blank">
            Print bill / receipt (A5)
          </Menu.Item>
          <Menu.Item leftSection={<IconPrinter size={16} />} component="a" href={`/print/receipt/${bill.id}?size=thermal`} target="_blank">
            Print on thermal (80 mm)
          </Menu.Item>
        </Can>
        {canSend && (
          <Menu.Item leftSection={<IconMessage size={16} />} onClick={onSendReceipt}>
            Send receipt by SMS/WhatsApp
          </Menu.Item>
        )}
        {notCancelled && (
          <Can permission="opd.creditNotes.create">
            <Menu.Item leftSection={<IconMinus size={16} />} onClick={onCredit}>
              Credit note
            </Menu.Item>
          </Can>
        )}
        {notCancelled && (
          <Can permission="opd.creditNotes.approve">
            <Menu.Item leftSection={<IconPlus size={16} />} onClick={onDebit}>
              Debit note
            </Menu.Item>
          </Can>
        )}
        {canCancel && notCancelled && (
          <Menu.Item leftSection={<IconX size={16} />} color="red" onClick={onCancel}>
            Cancel bill{bill.paidPaise ? ' and refund' : ''}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  )
}

function SendReceiptModal({ bill, onClose }: { bill: BillView; onClose: () => void }) {
  const { data: integrations } = useIntegrationSettings()
  const options = [
    integrations?.smsEnabled ? { value: 'sms', label: 'SMS' } : null,
    integrations?.whatsappEnabled ? { value: 'whatsapp', label: 'WhatsApp' } : null,
  ].filter((x): x is { value: string; label: string } => !!x)
  const [channel, setChannel] = useState<string | null>(options[0]?.value ?? null)
  const [sent, setSent] = useState<SendMessageResult | null>(null)
  const send = useSendMessage()
  const submit = () => {
    if (!channel) return
    send.mutate(
      { channel: channel as 'sms' | 'whatsapp', event: 'billReceipt', patientId: bill.patientId, vars: { billNo: bill.billNo, amount: (bill.patientNetPaise / 100).toFixed(2) } },
      { onSuccess: setSent, onError: (e) => showApiError(e) },
    )
  }
  return (
    <Modal opened onClose={onClose} title={`Send receipt · ${bill.billNo}`}>
      <Stack>
        {sent ? (
          <>
            <Text size="sm" c="dimmed">
              Sent to {sent.to} by {sent.channel === 'sms' ? 'SMS' : 'WhatsApp'} (simulated — nothing actually left this app):
            </Text>
            <Text size="sm" p="sm" bg="var(--app-subtle-bg)" style={{ borderRadius: 8 }}>
              {sent.body}
            </Text>
            <Group justify="flex-end">
              <Button onClick={onClose}>Done</Button>
            </Group>
          </>
        ) : (
          <>
            <Select label="Channel" data={options} value={channel} onChange={setChannel} allowDeselect={false} />
            <Group justify="flex-end">
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={!channel} loading={send.isPending}>
                Send
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Modal>
  )
}

function BillBuilder({ visitId, ctx, onCreated }: { visitId: string; ctx: NonNullable<ReturnType<typeof useBillingContext>['data']>; onCreated: (b: BillView) => void }) {
  const { data: services } = useServices()
  const { data: reasons } = useValueList('discountReason')
  const create = useCreateBill()
  const [lines, setLines] = useState<BillDraftLine[]>(ctx.suggested)
  const [pct, setPct] = useState(ctx.categoryDiscountPercent)
  const [reason, setReason] = useState<string | null>(ctx.categoryDiscountPercent > 0 ? (reasons?.find((r) => r.label.toLowerCase().includes(ctx.categoryLabel.toLowerCase().split(' ')[0] ?? ''))?.code ?? null) : null)
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [creditOpen, setCreditOpen] = useState(false)
  const [creditUsername, setCreditUsername] = useState('')
  const [creditPin, setCreditPin] = useState('')
  const draft: BillDraft = { lines, discountPercent: pct, discountReason: reason ?? undefined }
  const { data: preview, error } = useBillPreview(visitId, draft)
  const add = (serviceId: string | null) => serviceId && setLines((l) => [...l, { serviceId, qty: 1 }])
  const save = () =>
    create.mutate(
      {
        visitId,
        draft: {
          ...draft,
          ...(overrideOpen && supUsername && supPin ? { supervisorOverride: { username: supUsername, pin: supPin } } : {}),
          ...(creditOpen && creditUsername && creditPin ? { creditOverride: { username: creditUsername, pin: creditPin } } : {}),
        },
      },
      {
        onSuccess: (b) => {
          notifySaved(
            b.discount?.status === 'approved' && overrideOpen
              ? `Bill ${b.billNo} saved. Discount approved by ${b.discount.decidedByName}.`
              : b.discount?.status === 'pending'
                ? `Bill ${b.billNo} saved. The discount is waiting for approval.`
                : b.status === 'paid'
                  ? `Bill ${b.billNo}: nothing to collect.`
                  : `Bill ${b.billNo} saved.`,
          )
          onCreated(b)
        },
        onError: (e) => showApiError(e),
      },
    )
  useHotkeys([['mod+Enter', save]], [])
  const svc = (id: string) => services?.find((s) => s.id === id)

  return (
    <Card withBorder radius="md">
      <Stack>
        <Text fw={600}>New bill</Text>
        <Table verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Service</Table.Th>
              <Table.Th w={70}>Qty</Table.Th>
              <Table.Th ta="right">Rate</Table.Th>
              <Table.Th ta="right">Panel</Table.Th>
              <Table.Th ta="right">Patient</Table.Th>
              <Table.Th w={40} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {lines.map((l, i) => {
              const p = preview?.lines[i]
              const s = svc(l.serviceId)
              return (
                <Table.Tr key={`${l.serviceId}-${i}`}>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {p?.name ?? s?.name}
                    </Text>
                    {p && (
                      <Tooltip label={p.priceNote} multiline maw={360}>
                        <Text size="xs" c="dimmed" style={{ cursor: 'help' }} truncate maw={300}>
                          {l.orderId ? 'Ordered by doctor · ' : ''}
                          {p.priceNote}
                        </Text>
                      </Tooltip>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <NumberInput size="xs" min={1} max={20} value={l.qty} onChange={(x) => setLines((ls) => ls.map((y, j) => (j === i ? { ...y, qty: Number(x) || 1 } : y)))} aria-label="Quantity" />
                  </Table.Td>
                  <Table.Td ta="right">
                    {s?.openPrice ? (
                      <MoneyInput size="xs" w={110} value={l.ratePaise ?? p?.ratePaise} onChange={(x) => setLines((ls) => ls.map((y, j) => (j === i ? { ...y, ratePaise: x ?? 0 } : y)))} aria-label="Rate" />
                    ) : (
                      formatINR(p?.ratePaise ?? 0)
                    )}
                  </Table.Td>
                  <Table.Td ta="right">{p?.panelPaise ? formatINR(p.panelPaise) : '—'}</Table.Td>
                  <Table.Td ta="right" fw={600}>
                    {formatINR(p?.patientPaise ?? 0)}
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={`Remove ${s?.name}`}>
                      <IconTrash size={14} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
        <Select
          placeholder="Add a service (type to search)…"
          leftSection={<IconPlus size={14} />}
          searchable
          data={(services ?? []).filter((s) => !s.auto).map((s) => ({ value: s.id, label: `${s.code} – ${s.name}` }))}
          value={null}
          onChange={add}
          aria-label="Add a service"
        />
        <Divider />
        <Grid gap="sm" align="flex-end">
          <Grid.Col span={{ base: 6, sm: 3 }}>
            <NumberInput label="Discount" suffix=" %" min={0} max={100} allowDecimal={false} value={pct} onChange={(x) => setPct(Number(x) || 0)} description={`Your limit: ${ctx.myDiscountLimit}%`} />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 4 }}>
            <Select label="Reason" data={(reasons ?? []).map((r) => ({ value: r.code, label: r.label }))} value={reason} onChange={setReason} disabled={pct === 0} clearable error={pct > 0 && !reason ? 'Choose a reason' : undefined} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 5 }}>
            {preview && (
              <Stack gap={2} align="flex-end">
                <Text size="sm" c="dimmed">
                  Total {formatINR(preview.grossPaise)}
                  {preview.panelPaise ? ` · panel ${formatINR(preview.panelPaise)}` : ''}
                  {preview.discountPaise ? ` · discount −${formatINR(preview.discountPaise)}` : ''}
                </Text>
                <Text size="xl" fw={800} aria-label="To collect">
                  {formatINR(preview.patientNetPaise)}
                </Text>
                {preview.discountNeedsApproval && (
                  <Text size="xs" c="yellow.8">
                    after approval ({formatINR(preview.patientGrossPaise)} until approved)
                  </Text>
                )}
              </Stack>
            )}
          </Grid.Col>
        </Grid>
        {preview?.panelCredit?.exceeded && (
          <Alert color="orange" icon={<IconAlertTriangle />} p="xs">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="sm">
                  {preview.panelCredit.panelName} has {formatINR(preview.panelCredit.openPaise)} open dues already; this bill takes it to {formatINR(preview.panelCredit.openPaise + preview.panelCredit.thisBillPaise)}, above its {formatINR(preview.panelCredit.limitPaise)} credit limit. A supervisor must approve it.
                </Text>
                {!creditOpen && (
                  <Button size="compact-xs" variant="default" onClick={() => setCreditOpen(true)}>
                    Use a supervisor's PIN
                  </Button>
                )}
              </Group>
              {creditOpen && (
                <Group gap="xs" align="center" wrap="wrap">
                  <TextInput
                    size="xs"
                    placeholder="Supervisor's username"
                    value={creditUsername}
                    onChange={(e) => setCreditUsername(e.currentTarget.value)}
                    aria-label="Supervisor's username for the panel credit limit"
                    w={180}
                  />
                  <PinInput size="xs" length={4} type="number" value={creditPin} onChange={setCreditPin} aria-label="Supervisor's PIN for the panel credit limit" />
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    onClick={() => {
                      setCreditOpen(false)
                      setCreditUsername('')
                      setCreditPin('')
                    }}
                  >
                    Cancel
                  </Button>
                </Group>
              )}
            </Stack>
          </Alert>
        )}
        {preview?.discountNeedsApproval && (
          <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="sm">{pct}% is above your limit. The bill will wait for an approver (Admin, Accounts or MD); collect payment after approval.</Text>
                {!overrideOpen && (
                  <Button size="compact-xs" variant="default" onClick={() => setOverrideOpen(true)}>
                    Use a supervisor's PIN instead
                  </Button>
                )}
              </Group>
              {overrideOpen && (
                <Group gap="xs" align="center" wrap="wrap">
                  <TextInput
                    size="xs"
                    placeholder="Supervisor's username"
                    value={supUsername}
                    onChange={(e) => setSupUsername(e.currentTarget.value)}
                    aria-label="Supervisor's username"
                    w={180}
                  />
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
        )}
        {error && <Alert color="red">{(error as Error).message}</Alert>}
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            Ctrl+Enter saves the bill
          </Text>
          <Can permission="opd.billing.create">
            <Button size="md" onClick={save} loading={create.isPending} disabled={!lines.length || (pct > 0 && !reason)}>
              Save bill
            </Button>
          </Can>
        </Group>
      </Stack>
    </Card>
  )
}

function PaymentModal({ bill, upiId, onClose }: { bill: BillView; upiId: string; onClose: () => void }) {
  const { data: modes } = useValueList('paymentMode')
  const { data: advance } = useAdvanceBalance(bill.patientId)
  const pay = useTakePayment()
  // P1 §5.1 — the balance an approved credit/debit note may already have moved.
  const due = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
  const [rows, setRows] = useState<{ mode: string; amountPaise: number; reference: string }[]>([{ mode: 'cash', amountPaise: due, reference: '' }])
  const [tendered, setTendered] = useState<number | undefined>(undefined)
  const [result, setResult] = useState<PaymentResult | null>(null)
  const [keepReason, setKeepReason] = useState('')
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [limitError, setLimitError] = useState<string | null>(null)
  // P1 §5.4 — "From advance" pre-fills with min(advance, balance) the first time the
  // patient's advance balance loads, reducing the default cash row to match; the cashier can
  // change either afterwards, so this only runs once, before anything has been touched.
  const [fromAdvance, setFromAdvance] = useState<number | undefined>(undefined)
  const [advanceInitialized, setAdvanceInitialized] = useState(false)
  useEffect(() => {
    if (!advance || advanceInitialized) return
    setAdvanceInitialized(true)
    const use = Math.min(advance.advancePaise, due)
    if (use > 0) {
      setFromAdvance(use)
      setRows((rs) => (rs.length === 1 && rs[0] ? [{ ...rs[0], amountPaise: Math.max(0, due - use) }] : rs))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advance, advanceInitialized])
  const entered = rows.reduce((s, r) => s + (r.amountPaise || 0), 0) + (fromAdvance || 0)
  const remaining = Math.max(0, due - entered)
  const needsRef = (m: string) => !!modes?.find((x) => x.code === m)?.meta.needsReference
  const upiRow = rows.find((r) => r.mode === 'upi')
  const cashRow = rows.find((r) => r.mode === 'cash')
  const submit = () =>
    pay.mutate(
      {
        billId: bill.id,
        input: {
          lines: rows.filter((r) => r.amountPaise > 0).map((r) => ({ mode: r.mode, amountPaise: r.amountPaise, reference: r.reference || undefined })),
          ...(fromAdvance ? { useAdvancePaise: fromAdvance } : {}),
          ...(remaining > 0 ? { keepOutstanding: { reason: keepReason } } : {}),
          ...(overrideOpen && supUsername && supPin ? { supervisorOverride: { username: supUsername, pin: supPin } } : {}),
        },
      },
      {
        onSuccess: (r) => { setResult(r); notifySaved('receiptNo' in r ? `Receipt ${r.receiptNo}` : `Bill ${r.billNo}: paid from advance.`) },
        onError: (e) => {
          if (isApiError(e) && e.code === 'limit') {
            setOverrideOpen(true)
            setLimitError(e.message)
            return
          }
          showApiError(e)
        },
      },
    )

  if (result)
    return (
      <Modal opened onClose={onClose} title="Payment received" centered>
        <Stack align="center">
          <IconCheck size={40} color="var(--mantine-color-teal-6)" />
          <Title order={2}>{formatINR('receiptNo' in result ? result.totalPaise : due)}</Title>
          {'receiptNo' in result ? <Text ff="monospace">{result.receiptNo}</Text> : <Text c="dimmed">Paid entirely from advance</Text>}
          <Group>
            <Can permission="opd.billing.print">
              <Button leftSection={<IconPrinter size={16} />} component="a" href={`/print/receipt/${bill.id}?size=thermal&autoprint=1`} target="_blank" data-autofocus>
                Print receipt (80 mm)
              </Button>
              <Button variant="default" component="a" href={`/print/receipt/${bill.id}?size=a5&autoprint=1`} target="_blank">
                A5
              </Button>
            </Can>
            <Button variant="subtle" onClick={onClose}>
              Done
            </Button>
          </Group>
        </Stack>
      </Modal>
    )

  return (
    <Modal opened onClose={onClose} title={`Take payment · ${bill.billNo}`} size="lg">
      <Stack>
        <Group justify="space-between">
          <Text>{bill.patient.name}</Text>
          <Title order={2} aria-label="Amount due">
            {formatINR(due)}
          </Title>
        </Group>
        {!!advance?.advancePaise && (
          <Group align="flex-end">
            <MoneyInput
              label={`From advance (₹${(advance.advancePaise / 100).toFixed(2)} available)`}
              value={fromAdvance}
              onChange={(v) => setFromAdvance(v ?? 0)}
              w={220}
            />
            {!!fromAdvance && fromAdvance > advance.advancePaise && (
              <Text size="sm" c="red">
                Only {formatINR(advance.advancePaise)} is available.
              </Text>
            )}
          </Group>
        )}
        <Group gap="xs">
          {['cash', 'upi', 'card'].map((m) => (
            <Button key={m} variant="light" size="xs" onClick={() => setRows([{ mode: m, amountPaise: Math.max(0, due - (fromAdvance || 0)), reference: '' }])}>
              All {modes?.find((x) => x.code === m)?.label ?? m}
            </Button>
          ))}
          <Button variant="subtle" size="xs" onClick={() => setRows((r) => [...r, { mode: 'upi', amountPaise: Math.max(0, due - entered), reference: '' }])}>
            Split payment
          </Button>
        </Group>
        {rows.map((r, i) => (
          <Group key={i} align="flex-end" wrap="nowrap">
            <Select
              label={i === 0 ? 'Mode' : undefined}
              data={(modes ?? []).map((m) => ({ value: m.code, label: m.label }))}
              value={r.mode}
              onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, mode: v ?? 'cash' } : x)))}
              allowDeselect={false}
              w={180}
            />
            <MoneyInput label={i === 0 ? 'Amount' : undefined} value={r.amountPaise} onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, amountPaise: v ?? 0 } : x)))} w={140} />
            {needsRef(r.mode) && (
              <TextInput label={i === 0 || needsRef(r.mode) ? 'Reference (UTR / approval code)' : undefined} value={r.reference} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, reference: e.currentTarget.value } : x)))} style={{ flex: 1 }} withAsterisk />
            )}
            {rows.length > 1 && (
              <ActionIcon variant="subtle" color="red" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Remove payment line" mb={4}>
                <IconTrash size={14} />
              </ActionIcon>
            )}
          </Group>
        ))}
        {entered > due && (
          <Text size="sm" c="red">
            Entered {formatINR(entered)}: {formatINR(entered - due)} more than the balance.
          </Text>
        )}
        {remaining > 0 && entered > 0 && (
          <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
            <Stack gap="xs">
              <TextInput
                size="xs"
                label={`Reason for leaving ${formatINR(remaining)} outstanding`}
                withAsterisk
                value={keepReason}
                onChange={(e) => setKeepReason(e.currentTarget.value)}
                placeholder="e.g. Will pay the rest tomorrow"
              />
              {limitError && (
                <Text size="sm" c="red">
                  {limitError}
                </Text>
              )}
              <Group justify="space-between">
                <Text size="sm">{limitError ? 'A supervisor can approve it.' : 'If this is above your own limit, a supervisor can approve it on the spot.'}</Text>
                {!overrideOpen && (
                  <Button size="compact-xs" variant="default" onClick={() => setOverrideOpen(true)}>
                    Use a supervisor's PIN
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
        )}
        {cashRow && cashRow.amountPaise > 0 && (
          <Group align="flex-end">
            <MoneyInput label="Cash given by patient" value={tendered} onChange={setTendered} w={180} />
            {tendered !== undefined && (
              <Text size="lg" fw={700} c={tendered >= cashRow.amountPaise ? 'teal' : 'red'}>
                {tendered >= cashRow.amountPaise ? `Return ${formatINR(changeDue(tendered, cashRow.amountPaise))}` : 'Not enough'}
              </Text>
            )}
          </Group>
        )}
        {/* BUG-040: a QR needs a real UPI id — never show one with a placeholder or blank id. */}
        {upiRow && upiRow.amountPaise > 0 && upiId.trim() && (
          <Card withBorder radius="md" p="sm">
            <Group>
              <QrCode value={`upi://pay?pa=${upiId.trim()}&pn=${encodeURIComponent('Hospital')}&am=${(upiRow.amountPaise / 100).toFixed(2)}&tn=${encodeURIComponent(bill.billNo)}&cu=INR`} label="UPI payment QR code" size={140} />
              <Stack gap={4}>
                <Group gap={6}>
                  <IconQrcode size={16} />
                  <Text fw={600}>Patient scans to pay {formatINR(upiRow.amountPaise)}</Text>
                </Group>
                <Text size="sm" c="dimmed">
                  UPI ID {upiId.trim()}. Enter the UTR from the patient’s app as the reference.
                </Text>
                <Text size="xs" c="dimmed">
                  Demo: the live system confirms the payment through the gateway.
                </Text>
              </Stack>
            </Group>
          </Card>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
                    <Button
            size="md"
            onClick={submit}
            loading={pay.isPending}
            disabled={
              entered === 0 ||
              entered > due ||
              (remaining > 0 && !keepReason.trim()) ||
              rows.some((r) => r.amountPaise > 0 && needsRef(r.mode) && !r.reference) ||
              (!!fromAdvance && fromAdvance > (advance?.advancePaise ?? 0))
            }
          >
            {remaining > 0 ? `Collect ${formatINR(entered)}, keep ${formatINR(remaining)} outstanding` : `Confirm ${formatINR(due)} received`}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** P1 §5.2 — defers the whole remaining balance instead of collecting anything now. */
function PayLaterModal({ bill, onClose }: { bill: BillView; onClose: () => void }) {
  const due = bill.patientNetPaise + (bill.adjustmentPaise ?? 0) - bill.paidPaise
  const defer = usePayLater()
  const [reason, setReason] = useState('')
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [limitError, setLimitError] = useState<string | null>(null)
  const submit = () =>
    defer.mutate(
      { billId: bill.id, input: { reason, ...(overrideOpen && supUsername && supPin ? { supervisorOverride: { username: supUsername, pin: supPin } } : {}) } },
      {
        onSuccess: () => {
          notifySaved(`Bill ${bill.billNo}: ${formatINR(due)} deferred.`)
          onClose()
        },
        onError: (e) => {
          if (isApiError(e) && e.code === 'limit') {
            setOverrideOpen(true)
            setLimitError(e.message)
            return
          }
          showApiError(e)
        },
      },
    )
  return (
    <Modal opened onClose={onClose} title={`Pay later · ${bill.billNo}`}>
      <Stack>
        <Text size="sm">Defers the whole {formatINR(due)} balance — nothing is collected now. The consultation can still go ahead.</Text>
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Patient needs to be seen now" data-autofocus />
        {limitError && (
          <Text size="sm" c="red">
            {limitError}
          </Text>
        )}
        <Group justify="space-between">
          <Text size="xs" c="dimmed">{limitError ? 'A supervisor can approve it.' : 'Above your own limit? A supervisor can approve it on the spot.'}</Text>
          {!overrideOpen && (
            <Button size="compact-xs" variant="default" onClick={() => setOverrideOpen(true)}>
              Use a supervisor's PIN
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
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button onClick={submit} loading={defer.isPending} disabled={!reason.trim()}>
            Defer {formatINR(due)}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function CancelBillModal({ bill, onClose }: { bill: BillView; onClose: () => void }) {
  const { data: reasons } = useValueList('cancelReason')
  const { data: modeList } = useValueList('paymentMode')
  const modeLabel = (m: string) => modeList?.find((x) => x.code === m)?.label ?? m
  const cancel = useCancelBill()
  const [reason, setReason] = useState<string | null>(null)
  // BUG-049: a bill from an earlier day corrects a closed period, so it needs a second
  // person's PIN. BUG-050: the money goes back the way it came by default.
  const earlierDay = bill.visit.date !== todayIST()
  const paidModes = [...new Set(bill.receipts.filter((r) => r.kind === 'payment').flatMap((r) => r.lines.map((l) => l.mode)))]
  const [refundTo, setRefundTo] = useState<'original' | 'cash' | 'advance'>(paidModes.length ? 'original' : 'advance')
  const [refundReference, setRefundReference] = useState('')
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [selfReason, setSelfReason] = useState('')
  // BUG-034: a refund above the clinic's threshold needs a second person or a
  // supervisor PIN, exactly like an earlier-day bill's cancellation.
  const { data: settings } = useBillingSettings()
  // No cash leaves when the money goes to the patient's advance, so the refund threshold
  // does not apply to that choice (the earlier-day rule still does).
  const needsSecond = bill.paidPaise > 0 && refundTo !== 'advance' && bill.paidPaise > (settings?.refundApprovalAbovePaise ?? 0)
  const secondNeeded = earlierDay || needsSecond
  const secondGiven = (!!supUsername.trim() && supPin.length === 4) || !!selfReason.trim()
  const pinMissing = secondNeeded && !secondGiven
  const submit = () =>
    cancel.mutate(
      {
        billId: bill.id,
        input: {
          reason: reason!,
          refundTo,
          ...(refundTo === 'original' && refundReference.trim() ? { refundReference: refundReference.trim() } : {}),
          ...(secondNeeded && supUsername.trim() && supPin.length === 4 ? { supervisorOverride: { username: supUsername.trim(), pin: supPin } } : {}),
          ...(selfReason.trim() ? { selfApprovalReason: selfReason.trim() } : {}),
        },
      },
      { onSuccess: () => { notifySaved(`Bill ${bill.billNo} cancelled.`); onClose() }, onError: (e) => showApiError(e) },
    )
  return (
    <Modal opened onClose={onClose} title={`Cancel bill ${bill.billNo}?`}>
      <Stack>
        <Text size="sm">The bill stays on record as cancelled.</Text>
        {secondNeeded && (
          <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
            <Stack gap="xs">
              <Text size="sm">
                {earlierDay
                  ? `This bill is from ${bill.visit.date}. Cancelling an earlier day's bill needs a supervisor's PIN.`
                  : `A refund above ${formatINR(settings?.refundApprovalAbovePaise ?? 0)} needs a second person or a supervisor's PIN.`}
              </Text>
              {settings?.singleUserMode && needsSecond && !earlierDay && <SelfApprovalInput value={selfReason} onChange={setSelfReason} />}
              <Group gap="xs" align="center" wrap="wrap">
                <TextInput size="xs" placeholder="Supervisor's username" value={supUsername} onChange={(e) => setSupUsername(e.currentTarget.value)} aria-label="Supervisor's username" w={180} />
                <PinInput size="xs" length={4} type="number" value={supPin} onChange={setSupPin} aria-label="Supervisor's PIN" />
              </Group>
            </Stack>
          </Alert>
        )}
        {bill.paidPaise > 0 && (
          <Radio.Group value={refundTo} onChange={(v) => setRefundTo(v as 'original' | 'cash' | 'advance')} label={`${formatINR(bill.paidPaise)} was already paid — where should it go?`}>
            <Group mt={4}>
              {paidModes.length > 0 && <Radio value="original" label={`Refund by ${paidModes.map(modeLabel).join(' / ')} (the mode it was paid in)`} />}
              <Radio value="cash" label="Refund in cash (a refund receipt)" />
              <Radio value="advance" label="Patient's advance (no cash moves)" />
            </Group>
          </Radio.Group>
        )}
        {refundTo === 'original' && paidModes.some((m) => m !== 'cash') && (
          <TextInput
            label="Refund reference"
            placeholder="UTR / approval code (leave blank to reuse the payment's)"
            value={refundReference}
            onChange={(e) => setRefundReference(e.currentTarget.value)}
          />
        )}
        <Select label="Reason" withAsterisk data={(reasons ?? []).map((r) => ({ value: r.label, label: r.label }))} value={reason} onChange={setReason} data-autofocus />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Keep bill
          </Button>
          <Button color="red" disabled={!reason || pinMissing} loading={cancel.isPending} onClick={submit}>
            Cancel bill
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function ApprovalsCard() {
  const { data: bills } = useBills()
  const pending = (bills?.rows ?? []).filter((b) => b.discountPending && b.status !== 'cancelled')
  return (
    <Card withBorder radius="md" style={{ borderColor: 'var(--mantine-color-yellow-4)' }}>
      <Text fw={600} mb="xs">
        Discounts waiting for your approval
      </Text>
      {pending.map((b) => (
        <Group key={b.id} justify="space-between" py={4} align="flex-end" wrap="nowrap">
          <Text size="sm">
            {b.patientName} · {b.billNo} · <b>{b.discountPercent}%</b> on {formatINR(b.patientNetPaise)} · asked by {b.createdByName}
          </Text>
          <ApproveDiscount bill={b} />
        </Group>
      ))}
    </Card>
  )
}

/** BUG-032: the requester's own discount is hidden until someone else can decide it, or
 *  (single-user mode) decided by them with a typed reason. */
function ApproveDiscount({ bill }: { bill: BillListRow }) {
  const decide = useDecideDiscount()
  const { data: settings } = useBillingSettings()
  const { data: session } = useSession()
  const me = session?.user.id
  const mine = !!me && bill.discountRequestedBy === me
  const blocked = mine && !settings?.singleUserMode
  const [reason, setReason] = useState('')
  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      {mine && settings?.singleUserMode && <SelfApprovalInput value={reason} onChange={setReason} />}
      {blocked ? (
        <NeedsAnotherApprover />
      ) : (
        <Button
          size="xs"
          color="teal"
          disabled={mine && !reason.trim()}
          onClick={() =>
            decide.mutate(
              { billId: bill.id, approve: true, selfReason: mine ? reason.trim() : undefined },
              { onSuccess: () => notifySaved('Discount approved.'), onError: (e) => showApiError(e) },
            )
          }
        >
          Approve
        </Button>
      )}
      <Button size="xs" variant="default" onClick={() => decide.mutate({ billId: bill.id, approve: false }, { onSuccess: () => notifySaved('Discount rejected: full amount due.'), onError: (e) => showApiError(e) })}>
        Reject
      </Button>
    </Group>
  )
}


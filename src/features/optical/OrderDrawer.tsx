import { Alert, Badge, Button, Card, Drawer, Group, Modal, NumberInput, PinInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, Textarea, TextInput, Timeline } from '@mantine/core'
import { IconArrowBackUp, IconCheck, IconGift, IconPrinter, IconTruckDelivery, IconX } from '@tabler/icons-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { rxSummary } from '@/features/eye/eyeLib'
import { PaymentModal } from '@/features/opd/BillingPage'
import { useBill } from '@/features/opd/queries'
import { useValueList } from '@/features/masters/queries'
import { useStock } from '@/features/pharmacy/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import {
  OPTICAL_NEXT,
  OPTICAL_OPTIONAL,
  OPTICAL_STAGES,
  OPTICAL_STATUS_COLORS,
  OPTICAL_STATUS_LABELS,
  type OpticalNextStatus,
  type OpticalOrder,
  type OpticalOrderRow,
  type OpticalStatus,
} from '@/types/optical'
import { glassRxPrintPath, opticalOrderPrintPath } from './opticalLib'
import { useAddFreeItems, useOpticalOrder, useReturnOpticalItems, useReverseOpticalOrder, useSetOpticalStatus } from './queries'

export function StatusBadge({ status }: { status: OpticalStatus }) {
  return (
    <Badge color={OPTICAL_STATUS_COLORS[status]} variant="light" size="sm">
      {OPTICAL_STATUS_LABELS[status]}
    </Badge>
  )
}

/** One optical order: what was ordered, the money, the prescription, its stages, and what can be done next. */
export function OrderDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: o } = useOpticalOrder(id)
  return (
    <Drawer opened={!!id} onClose={onClose} position="right" size="xl" title={o ? `Optical order ${o.orderNo}` : 'Optical order'}>
      {o && <OrderBody o={o} />}
    </Drawer>
  )
}

function OrderBody({ o }: { o: OpticalOrder }) {
  const canEdit = useCan('optical.orders.edit')
  const canReturn = useCan('optical.returns.create')
  const canReverse = useCan('optical.returns.cancel')
  const [modal, setModal] = useState<'free' | 'return' | 'reverse' | null>(null)
  const open = !['delivered', 'returned', 'reversed'].includes(o.status)
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Stack gap={0}>
          <Text fw={600}>{o.patient.name}</Text>
          <Text size="sm" c="dimmed">
            {o.patient.uhid} · {o.patient.ageText} / {o.patient.gender} · {o.patient.mobile}
          </Text>
        </Stack>
        <StatusBadge status={o.status} />
      </Group>
      <SimpleGrid cols={4} spacing="xs">
        <Money label="Bill" value={o.netPaise} hint={o.billNo} />
        <Money label="Paid" value={o.paidPaise} />
        <Money label="Balance" value={o.balancePaise} color={o.balancePaise > 0 ? 'red' : 'teal'} />
        <Money label="Deposit asked" value={o.depositPaise} hint={`Payer: ${o.payerName}`} />
      </SimpleGrid>
      {o.status === 'pending' && (
        <Alert color="yellow">
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <span>Waiting for the deposit at the cashier (bill {o.billNo}). The order is confirmed once it is paid.</span>
            {/* 24-Dec: the deposit can be taken right here too. */}
            <TakePayment o={o} />
          </Group>
        </Alert>
      )}
      <Card withBorder radius="md" p="sm">
        <Table fz="sm" verticalSpacing={4} aria-label="Ordered items">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th>Category</Table.Th>
              <Table.Th ta="right">Qty</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {o.lines.map((l) => (
              <Table.Tr key={l.itemId}>
                <Table.Td>{l.name}</Table.Td>
                <Table.Td>{l.category}</Table.Td>
                <Table.Td ta="right">{l.qty}</Table.Td>
              </Table.Tr>
            ))}
            {o.freeItems.map((f) => (
              <Table.Tr key={`${f.batchId}-${f.at}`}>
                <Table.Td>
                  {f.name}{' '}
                  <Badge size="xs" color="teal" variant="light">
                    Free ₹0.00
                  </Badge>
                </Table.Td>
                <Table.Td>Free item</Table.Td>
                <Table.Td ta="right">{f.qty}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {o.remarks && (
          <Text size="sm" mt={6}>
            <Text span c="dimmed">
              Remarks:{' '}
            </Text>
            {o.remarks}
          </Text>
        )}
        {o.expectedDate && (
          <Text size="sm" c="dimmed">
            Expected {formatDay(o.expectedDate)}
          </Text>
        )}
      </Card>
      {o.rx && (
        <Card withBorder radius="md" p="sm">
          <Group justify="space-between">
            <Stack gap={0}>
              <Text size="sm" fw={600}>
                Prescription {o.rx.version > 1 ? `version ${o.rx.version} (changed by ${o.rx.byName})` : `by ${o.rx.doctorName}`}
              </Text>
              <Text size="sm" ff="monospace">
                {rxSummary(o.rx.rx)}
              </Text>
              {o.rx.rx.lensType && (
                <Text size="xs" c="dimmed">
                  {o.rx.rx.lensType}
                </Text>
              )}
            </Stack>
            <Button size="xs" variant="default" leftSection={<IconPrinter size={14} />} component="a" href={glassRxPrintPath(o.rx.visitId, o.rx.versionId)} target="_blank">
              Glass Rx
            </Button>
          </Group>
        </Card>
      )}
      {canEdit && open && o.status !== 'pending' && <NextStep o={o} onFree={() => setModal('free')} />}
      <Group gap="xs">
        <Button size="xs" variant="default" leftSection={<IconPrinter size={14} />} component="a" href={opticalOrderPrintPath(o.id)} target="_blank">
          Print order slip
        </Button>
        {canReturn && o.status === 'delivered' && o.returnable.some((l) => l.returnableQty > 0) && (
          <Button size="xs" variant="light" color="orange" leftSection={<IconArrowBackUp size={14} />} onClick={() => setModal('return')}>
            Return items
          </Button>
        )}
        {canReverse && open && (
          <Button size="xs" variant="light" color="red" leftSection={<IconX size={14} />} onClick={() => setModal('reverse')}>
            Reverse order
          </Button>
        )}
      </Group>
      <Text fw={600} size="sm">
        History
      </Text>
      <Timeline active={o.history.length - 1} bulletSize={14} lineWidth={2}>
        {o.history.map((h, i) => (
          <Timeline.Item key={i} title={h.status === 'note' ? 'Note' : OPTICAL_STATUS_LABELS[h.status]}>
            <Text size="xs" c="dimmed">
              {formatDateTime(h.at)} · {h.by}
            </Text>
            {h.note && <Text size="sm">{h.note}</Text>}
          </Timeline.Item>
        ))}
      </Timeline>
      {modal === 'free' && <FreeItemsModal o={o} onClose={() => setModal(null)} />}
      {modal === 'return' && <ReturnModal o={o} onClose={() => setModal(null)} />}
      {modal === 'reverse' && <ReverseModal o={o} onClose={() => setModal(null)} />}
    </Stack>
  )
}

function Money({ label, value, hint, color }: { label: string; value: number; hint?: string; color?: string }) {
  return (
    <Card withBorder radius="sm" p="xs">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={700} c={color}>
        {formatINR(value)}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
    </Card>
  )
}

/** Take what is due on the order's bill (deposit or balance) without leaving the drawer. */
function TakePayment({ o }: { o: OpticalOrder }) {
  const canCollect = useCan('opd.billing.create')
  const qc = useQueryClient()
  const [paying, setPaying] = useState(false)
  const { data: bill } = useBill(paying ? o.billId : null)
  // Loaded up front so the payment modes are there when the dialog opens.
  useValueList('paymentMode')
  if (!canCollect || !o.billId || o.balancePaise <= 0) return null
  return (
    <>
      <Button size="xs" variant="light" style={{ flexShrink: 0 }} onClick={() => setPaying(true)}>
        Take payment
      </Button>
      {paying && bill && (
        <PaymentModal
          bill={bill}
          upiId=""
          onClose={() => {
            setPaying(false)
            void qc.invalidateQueries({ queryKey: ['optical'] })
          }}
        />
      )}
    </>
  )
}

/** Move the order on: the usual next stage first, any later one possible; free items at "Ready". */
function NextStep({ o, onFree }: { o: OpticalOrder; onFree: () => void }) {
  const set = useSetOpticalStatus()
  const [note, setNote] = useState('')
  const at = (OPTICAL_STAGES as readonly string[]).indexOf(o.status)
  const later = OPTICAL_NEXT.filter((s) => (OPTICAL_STAGES as readonly string[]).indexOf(s) > at)
  const usual = later.find((s) => !OPTICAL_OPTIONAL.includes(s)) ?? later[0]
  const [pick, setPick] = useState<OpticalNextStatus | null>(null)
  const target = pick ?? usual
  const go = (status: OpticalNextStatus) =>
    set.mutate(
      { id: o.id, body: { status, ...(note.trim() ? { note: note.trim() } : {}) } },
      {
        onSuccess: (r) => {
          notifySaved(`${r.orderNo}: ${OPTICAL_STATUS_LABELS[r.status]}`)
          setNote('')
          setPick(null)
        },
        onError: (e) => showApiError(e),
      },
    )
  if (!target) return null
  return (
    <Card withBorder radius="md" p="sm" bg="var(--mantine-color-blue-light)">
      <Stack gap="xs">
        <Text size="sm" fw={600}>
          Next step
        </Text>
        <Group align="flex-end" wrap="wrap">
          <Select
            label="Move to"
            w={220}
            data={later.map((s) => ({ value: s, label: OPTICAL_STATUS_LABELS[s] }))}
            value={target}
            onChange={(v) => setPick(v as OpticalNextStatus)}
            allowDeselect={false}
          />
          <TextInput label="Note (optional)" placeholder="Lab name, call made, delay reason…" value={note} onChange={(e) => setNote(e.currentTarget.value)} style={{ flex: 1, minWidth: 180 }} />
          <Button
            leftSection={target === 'delivered' ? <IconTruckDelivery size={16} /> : <IconCheck size={16} />}
            loading={set.isPending}
            onClick={() => go(target)}
            disabled={target === 'delivered' && o.balancePaise > 0}
          >
            {target === 'delivered' ? 'Mark delivered' : `Mark “${OPTICAL_STATUS_LABELS[target]}”`}
          </Button>
        </Group>
        {target === 'delivered' && o.balancePaise > 0 && (
          <Group gap="xs" wrap="nowrap" align="center">
            <Text size="sm" c="red">
              {formatINR(o.balancePaise)} is still due on bill {o.billNo}: the patient pays it before delivery.
            </Text>
            {/* The balance can be taken right here, as the deposit is on the booking screen. */}
            <TakePayment o={o} />
          </Group>
        )}
        {o.status === 'readyForDelivery' && (
          <Group>
            <Button size="xs" variant="light" color="teal" leftSection={<IconGift size={14} />} onClick={onFree}>
              Add free items (₹0)
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  )
}

function FreeItemsModal({ o, onClose }: { o: OpticalOrder; onClose: () => void }) {
  const { data } = useStock({ storeId: o.storeId, itemType: 'optical' })
  const accessories = (data ?? []).filter((r) => r.form === 'Accessory')
  const items = accessories.length ? accessories : (data ?? [])
  const [lines, setLines] = useState<{ itemId: string; qty: number }[]>([])
  const add = useAddFreeItems()
  return (
    <Modal opened onClose={onClose} title="Free items with the order (₹0.00)">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Taken out of the optical store and listed on the order at ₹0.00 (case, lens cleaner…).
        </Text>
        {items.map((r) => {
          const l = lines.find((x) => x.itemId === r.itemId)
          return (
            <Group key={r.itemId} justify="space-between">
              <Stack gap={0}>
                <Text size="sm">{r.name}</Text>
                <Text size="xs" c="dimmed">
                  {r.qty} in stock
                </Text>
              </Stack>
              <NumberInput
                w={90}
                size="xs"
                min={0}
                max={r.qty}
                allowDecimal={false}
                value={l?.qty ?? 0}
                aria-label={`Free ${r.name}`}
                onChange={(v) => {
                  const qty = typeof v === 'number' ? v : 0
                  setLines((ls) => [...ls.filter((x) => x.itemId !== r.itemId), ...(qty > 0 ? [{ itemId: r.itemId, qty }] : [])])
                }}
              />
            </Group>
          )
        })}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!lines.length}
            loading={add.isPending}
            onClick={() =>
              add.mutate(
                { id: o.id, body: { lines } },
                {
                  onSuccess: () => {
                    notifySaved('Free items added.')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Add free items
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Optical return: a delivered order's items come back; cash refunded or kept as advance. */
export function ReturnModal({ o, onClose }: { o: OpticalOrder; onClose: () => void }) {
  const [qty, setQty] = useState<Record<string, number>>({})
  const [reason, setReason] = useState('')
  const [refundTo, setRefundTo] = useState<'cash' | 'advance'>('cash')
  const ret = useReturnOpticalItems()
  const lines = Object.entries(qty)
    .filter(([, q]) => q > 0)
    .map(([billLineId, q]) => ({ billLineId, qty: q }))
  const value = o.returnable.reduce((t, l) => t + Math.round((l.patientPaise / l.soldQty) * (qty[l.billLineId] ?? 0)), 0)
  return (
    <Modal opened onClose={onClose} title={`Return items · ${o.orderNo}`} size="lg">
      <Stack gap="sm">
        <Table fz="sm" verticalSpacing={4}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th ta="right">Sold</Table.Th>
              <Table.Th ta="right">Returned</Table.Th>
              <Table.Th w={110}>Return now</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {o.returnable.map((l) => (
              <Table.Tr key={l.billLineId}>
                <Table.Td>{l.name}</Table.Td>
                <Table.Td ta="right">{l.soldQty}</Table.Td>
                <Table.Td ta="right">{l.returnedQty}</Table.Td>
                <Table.Td>
                  <NumberInput
                    size="xs"
                    min={0}
                    max={l.returnableQty}
                    allowDecimal={false}
                    disabled={l.returnableQty <= 0}
                    value={qty[l.billLineId] ?? 0}
                    onChange={(v) => setQty((q) => ({ ...q, [l.billLineId]: typeof v === 'number' ? v : 0 }))}
                    aria-label={`Return ${l.name}`}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Textarea label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Frame broke within warranty" autosize minRows={1} />
        <SegmentedControl
          value={refundTo}
          onChange={(v) => setRefundTo(v as 'cash' | 'advance')}
          data={[
            { value: 'cash', label: 'Refund in cash' },
            { value: 'advance', label: 'Keep as advance' },
          ]}
          aria-label="Refund to"
        />
        <Group justify="space-between">
          <Text size="sm">About {formatINR(value)} back to the patient</Text>
          <Group>
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button
              color="orange"
              disabled={!lines.length || reason.trim().length < 3}
              loading={ret.isPending}
              onClick={() =>
                ret.mutate(
                  { id: o.id, body: { lines, reason: reason.trim(), refundTo } },
                  {
                    onSuccess: (r) => {
                      notifySaved(
                        `Return ${r.noteNo}${r.refundReceiptNo ? `: ${formatINR(r.refundPaise)} refunded (${r.refundReceiptNo})` : r.refundPaise > 0 ? `: ${formatINR(r.refundPaise)} kept as advance` : ''}.`,
                      )
                      onClose()
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Take return
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Optical order reverse: an order not delivered is cancelled with its bill; stock comes back. */
export function ReverseModal({ o, onClose }: { o: Pick<OpticalOrderRow, 'id' | 'orderNo' | 'paidPaise' | 'billNo'>; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [refundTo, setRefundTo] = useState<'original' | 'cash' | 'advance'>('original')
  const [sup, setSup] = useState({ username: '', pin: '' })
  const [needsSup, setNeedsSup] = useState(false)
  const rev = useReverseOpticalOrder()
  return (
    <Modal opened onClose={onClose} title={`Reverse order ${o.orderNo}`}>
      <Stack gap="sm">
        <Text size="sm">Bill {o.billNo} is cancelled and the items go back into the optical store.</Text>
        <Textarea label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Patient cancelled, wrong frame booked" autosize minRows={1} />
        {o.paidPaise > 0 && (
          <>
            <Text size="sm">{formatINR(o.paidPaise)} was paid. Give it back:</Text>
            <SegmentedControl
              value={refundTo}
              onChange={(v) => setRefundTo(v as typeof refundTo)}
              data={[
                { value: 'original', label: 'As it was paid' },
                { value: 'cash', label: 'In cash' },
                { value: 'advance', label: 'Keep as advance' },
              ]}
              aria-label="Refund to"
            />
            {(needsSup || refundTo !== 'advance') && (
              <Group gap="xs" align="center">
                <TextInput
                  size="xs"
                  placeholder="Supervisor's username"
                  value={sup.username}
                  onChange={(e) => setSup({ ...sup, username: e.currentTarget.value })}
                  aria-label="Supervisor's username"
                  w={180}
                />
                <PinInput size="xs" length={4} type="number" value={sup.pin} onChange={(pin) => setSup({ ...sup, pin })} aria-label="Supervisor's PIN" />
                <Text size="xs" c="dimmed">
                  A cash refund may need a supervisor.
                </Text>
              </Group>
            )}
          </>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={rev.isPending}
            onClick={() =>
              rev.mutate(
                { id: o.id, body: { reason: reason.trim(), refundTo, ...(sup.username && sup.pin.length === 4 ? { supervisorOverride: sup } : {}) } },
                {
                  onSuccess: (r) => {
                    notifySaved(`${r.orderNo} reversed; bill ${r.billNo} cancelled.`)
                    onClose()
                  },
                  onError: (e) => {
                    setNeedsSup(true)
                    showApiError(e)
                  },
                },
              )
            }
          >
            Reverse order
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

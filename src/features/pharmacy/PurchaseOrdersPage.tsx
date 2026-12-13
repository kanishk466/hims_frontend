import { ActionIcon, Alert, Badge, Button, Card, Checkbox, Grid, Group, Modal, NumberInput, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconCheck, IconFileImport, IconPrinter, IconTrash } from '@tabler/icons-react'
import { Fragment, useState } from 'react'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { ITEM_GST_RATES } from '@/types/masters'
import { PO_STATUS_COLORS, PO_STATUS_LABELS, prLineLeft, type PurchaseOrder, type PurchaseOrderStatus } from '@/types/pharmacy'
import { itemLabel, poPrintPath, useStoreChoice } from './lib'
import { ReasonModal } from './PurchaseRequestsPage'
import { useApprovePurchaseOrder, useCancelPurchaseOrder, useCreatePurchaseOrder, usePurchaseOrders, usePurchaseRequests, useSuppliers } from './queries'
import { DateRange, ItemSearch, StoreSelect } from './shared'

type Row = { itemId: string; name: string; unit: string; qty: number; ratePaise: number; gstPercent: number; prId?: string; prNo?: string; prLine?: number; max?: number }

export function PoStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  return (
    <Badge size="sm" variant="light" color={PO_STATUS_COLORS[status]}>
      {PO_STATUS_LABELS[status]}
    </Badge>
  )
}

const lineValue = (r: { qty: number; ratePaise: number; gstPercent: number }) => Math.round(r.qty * r.ratePaise * (1 + r.gstPercent / 100))

/**
 * Main Drug Store (13-Dec): Purchase Order to a supplier, from approved purchase requests or
 * directly. It is approved before goods are received against it (GRN by PO).
 */
export function PurchaseOrdersPage() {
  const canCreate = useCan('pharmacy.purchaseOrders.create')
  return (
    <Stack gap="lg">
      <PageHeader title="Purchase order" subtitle="Order from a supplier. Approved orders are received on Stock entry → GRN by purchase order." />
      <Tabs defaultValue={canCreate ? 'new' : 'list'} keepMounted={false}>
        <Tabs.List>
          {canCreate && <Tabs.Tab value="new">Create purchase order</Tabs.Tab>}
          <Tabs.Tab value="list">View purchase orders</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="new" pt="md">
          <NewOrder />
        </Tabs.Panel>
        <Tabs.Panel value="list" pt="md">
          <OrderList />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function NewOrder() {
  const [storeId, setStoreId] = useStoreChoice()
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [expectedDate, setExpectedDate] = useState<string | null>(null)
  const [remarks, setRemarks] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [fromPr, setFromPr] = useState(false)
  const [saved, setSaved] = useState<PurchaseOrder | null>(null)
  const { data: suppliers } = useSuppliers()
  const create = useCreatePurchaseOrder()
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const total = rows.reduce((s, r) => s + lineValue(r), 0)
  const ready = !!storeId && !!supplierId && rows.length > 0 && rows.every((r) => r.qty > 0 && (!r.max || r.qty <= r.max))
  return (
    <Stack>
      {saved && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setSaved(null)}>
          {saved.poNo} saved for {formatINR(saved.totalPaise)}. It needs approval before goods are received.{' '}
          <Button size="compact-xs" variant="subtle" component="a" href={poPrintPath(saved.id)} target="_blank" leftSection={<IconPrinter size={14} />}>
            Print
          </Button>
        </Alert>
      )}
      <Card withBorder radius="md">
        <Grid align="flex-end">
          <Grid.Col span="content">
            <StoreSelect
              value={storeId}
              onChange={(id) => {
                setStoreId(id)
                setRows((rs) => rs.filter((r) => !r.prId))
              }}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <Select label="Supplier" withAsterisk searchable data={(suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))} value={supplierId} onChange={setSupplierId} />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 2 }}>
            <DatePickerInput
              label="Expected by"
              clearable
              value={expectedDate}
              onChange={(v) => setExpectedDate(typeof v === 'string' ? v.slice(0, 10) : null)}
              minDate={todayIST()}
              valueFormat="DD MMM YYYY"
            />
          </Grid.Col>
        </Grid>
      </Card>
      <Card withBorder radius="md">
        <Stack>
          <Group align="flex-end">
            <ItemSearch
              w={380}
              label="Add item directly"
              onPick={(d) => setRows((rs) => [...rs, { itemId: d.id, name: itemLabel(d), unit: d.unit, qty: 0, ratePaise: 0, gstPercent: d.purchaseGstPercent ?? d.gstPercent ?? 12 }])}
            />
            <Button variant="light" leftSection={<IconFileImport size={16} />} disabled={!storeId} onClick={() => setFromPr(true)}>
              Add from approved purchase requests
            </Button>
          </Group>
          <Table.ScrollContainer minWidth={820}>
            <Table fz="sm" verticalSpacing={6}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>From request</Table.Th>
                  <Table.Th w={100}>Quantity</Table.Th>
                  <Table.Th w={120}>Rate</Table.Th>
                  <Table.Th w={90}>GST</Table.Th>
                  <Table.Th ta="right">Value</Table.Th>
                  <Table.Th w={40} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={7}>
                      <Text c="dimmed" ta="center" py="md">
                        Add items, or bring them in from approved purchase requests.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {rows.map((r, i) => (
                  <Table.Tr key={i}>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {r.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        in {r.unit}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {r.prNo ? (
                        <Text size="xs" ff="monospace">
                          {r.prNo}
                        </Text>
                      ) : (
                        <Text size="xs" c="dimmed">
                          Direct
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        min={0}
                        max={r.max}
                        allowDecimal={false}
                        value={r.qty || ''}
                        onChange={(v) => set(i, { qty: typeof v === 'number' ? v : 0 })}
                        error={r.max !== undefined && r.qty > r.max ? `At most ${r.max}` : undefined}
                        aria-label={`Quantity of ${r.name}`}
                      />
                    </Table.Td>
                    <Table.Td>
                      <MoneyInput size="xs" value={r.ratePaise || undefined} onChange={(v) => set(i, { ratePaise: v ?? 0 })} aria-label={`Rate of ${r.name}`} />
                    </Table.Td>
                    <Table.Td>
                      <Select
                        size="xs"
                        data={ITEM_GST_RATES.map((g) => ({ value: String(g), label: `${g}%` }))}
                        value={String(r.gstPercent)}
                        onChange={(v) => set(i, { gstPercent: Number(v ?? 0) })}
                        allowDeselect={false}
                        aria-label={`GST of ${r.name}`}
                      />
                    </Table.Td>
                    <Table.Td ta="right">{formatINR(lineValue(r))}</Table.Td>
                    <Table.Td>
                      <ActionIcon variant="subtle" color="red" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove ${r.name}`}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <TextInput label="Remark" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Text fw={700}>Total with GST {formatINR(total)}</Text>
            <Button
              disabled={!ready}
              loading={create.isPending}
              onClick={() =>
                create.mutate(
                  {
                    supplierId: supplierId!,
                    storeId: storeId!,
                    ...(expectedDate ? { expectedDate } : {}),
                    ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
                    lines: rows.map((r) => ({ itemId: r.itemId, qty: r.qty, ratePaise: r.ratePaise, gstPercent: r.gstPercent, ...(r.prId ? { prId: r.prId, prLine: r.prLine } : {}) })),
                  },
                  {
                    onSuccess: (po) => {
                      setSaved(po)
                      notifySaved(`${po.poNo} saved.`)
                      setRows([])
                      setRemarks('')
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Save purchase order
            </Button>
          </Group>
        </Stack>
      </Card>
      {fromPr && storeId && (
        <PickRequestLines
          storeId={storeId}
          taken={rows}
          onClose={() => setFromPr(false)}
          onPick={(picked) => {
            setRows((rs) => [...rs, ...picked])
            setFromPr(false)
          }}
        />
      )}
    </Stack>
  )
}

/** Approved purchase request lines for a store with something still to buy. Also used by GRN by PR. */
export function PickRequestLines({ storeId, taken, onClose, onPick }: { storeId: string; taken: { prId?: string; prLine?: number }[]; onClose: () => void; onPick: (rows: Row[]) => void }) {
  const { data } = usePurchaseRequests({ status: 'approved', storeId })
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const lines = (data ?? []).flatMap((pr) =>
    pr.lines.map((l, i) => ({ pr, l, i, left: prLineLeft(l), key: `${pr.id}:${i}` })).filter((x) => x.left > 0 && !taken.some((t) => t.prId === x.pr.id && t.prLine === x.i)),
  )
  return (
    <Modal opened onClose={onClose} title="Approved purchase requests" size="xl">
      <Stack>
        <Table fz="sm" verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={40} />
              <Table.Th>Request</Table.Th>
              <Table.Th>Item</Table.Th>
              <Table.Th ta="right">Approved</Table.Th>
              <Table.Th ta="right">Left to buy</Table.Th>
              <Table.Th ta="right">Estimated rate</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!lines.length && (
              <Table.Tr>
                <Table.Td colSpan={6}>
                  <Text c="dimmed" ta="center" py="md">
                    No approved request has anything left to buy for this store.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {lines.map((x) => (
              <Table.Tr key={x.key}>
                <Table.Td>
                  <Checkbox
                    aria-label={`Pick ${x.l.name} from ${x.pr.prNo}`}
                    checked={picked.has(x.key)}
                    onChange={(e) => {
                      const next = new Set(picked)
                      if (e.currentTarget.checked) next.add(x.key)
                      else next.delete(x.key)
                      setPicked(next)
                    }}
                  />
                </Table.Td>
                <Table.Td ff="monospace">{x.pr.prNo}</Table.Td>
                <Table.Td>{x.l.name}</Table.Td>
                <Table.Td ta="right">{x.l.approvedQty}</Table.Td>
                <Table.Td ta="right">{x.left}</Table.Td>
                <Table.Td ta="right">{formatINR(x.l.estRatePaise)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!picked.size}
            onClick={() =>
              onPick(
                lines
                  .filter((x) => picked.has(x.key))
                  .map((x) => ({
                    itemId: x.l.itemId,
                    name: x.l.name,
                    unit: x.l.unit,
                    qty: x.left,
                    max: x.left,
                    ratePaise: x.l.estRatePaise,
                    gstPercent: 12,
                    prId: x.pr.id,
                    prNo: x.pr.prNo,
                    prLine: x.i,
                  })),
              )
            }
          >
            Add {picked.size} line{picked.size === 1 ? '' : 's'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function OrderList() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [status, setStatus] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const { data } = usePurchaseOrders({ ...range, ...(status ? { status } : {}), ...(q.trim() ? { q: q.trim() } : {}) })
  const [open, setOpen] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<PurchaseOrder | null>(null)
  const approve = useApprovePurchaseOrder()
  const cancel = useCancelPurchaseOrder()
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" align="flex-end">
        <DateRange from={range.from} to={range.to} onChange={setRange} />
        <Select
          label="Status"
          clearable
          placeholder="Any"
          w={190}
          value={status}
          onChange={setStatus}
          data={(Object.keys(PO_STATUS_LABELS) as PurchaseOrderStatus[]).map((s) => ({ value: s, label: PO_STATUS_LABELS[s] }))}
        />
        <TextInput label="PO number" value={q} onChange={(e) => setQ(e.currentTarget.value)} w={180} />
      </Group>
      <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label="Purchase orders">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Order</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Supplier</Table.Th>
            <Table.Th>Store</Table.Th>
            <Table.Th>Expected</Table.Th>
            <Table.Th ta="right">Total</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" py="md">
                  No purchase orders.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((o) => (
            <Fragment key={o.id}>
              <Table.Tr onClick={() => setOpen(open === o.id ? null : o.id)} style={{ cursor: 'pointer' }}>
                <Table.Td ff="monospace">{o.poNo}</Table.Td>
                <Table.Td>{formatDateTime(o.createdAt)}</Table.Td>
                <Table.Td>{o.supplierName}</Table.Td>
                <Table.Td>{o.storeName}</Table.Td>
                <Table.Td>{o.expectedDate ? formatDay(o.expectedDate) : ''}</Table.Td>
                <Table.Td ta="right">{formatINR(o.totalPaise)}</Table.Td>
                <Table.Td>
                  <PoStatusBadge status={o.status} />
                </Table.Td>
                <Table.Td onClick={(e) => e.stopPropagation()}>
                  <Group gap={4} wrap="nowrap" justify="flex-end">
                    {o.status === 'pending' && (
                      <Can permission="pharmacy.purchaseOrders.approve">
                        <Button
                          size="compact-xs"
                          loading={approve.isPending}
                          onClick={() => approve.mutate(o.id, { onSuccess: (p) => notifySaved(`${p.poNo} approved.`), onError: (e) => showApiError(e) })}
                        >
                          Approve
                        </Button>
                      </Can>
                    )}
                    <Can permission="pharmacy.purchaseOrders.print">
                      <ActionIcon variant="subtle" component="a" href={poPrintPath(o.id)} target="_blank" aria-label={`Print ${o.poNo}`}>
                        <IconPrinter size={16} />
                      </ActionIcon>
                    </Can>
                    {['pending', 'approved', 'partial'].includes(o.status) && (
                      <Can permission="pharmacy.purchaseOrders.cancel">
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => setCancelling(o)}>
                          {o.status === 'partial' ? 'Close' : 'Cancel'}
                        </Button>
                      </Can>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
              {open === o.id && (
                <Table.Tr>
                  <Table.Td colSpan={8} bg="var(--app-subtle-bg)">
                    <Table fz="xs">
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>Item</Table.Th>
                          <Table.Th>Request</Table.Th>
                          <Table.Th ta="right">Ordered</Table.Th>
                          <Table.Th ta="right">Received</Table.Th>
                          <Table.Th ta="right">Rate</Table.Th>
                          <Table.Th ta="right">GST</Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {o.lines.map((l, i) => (
                          <Table.Tr key={i}>
                            <Table.Td>{l.name}</Table.Td>
                            <Table.Td>{l.prNo ?? 'Direct'}</Table.Td>
                            <Table.Td ta="right">{l.qty}</Table.Td>
                            <Table.Td ta="right">{l.receivedQty || '—'}</Table.Td>
                            <Table.Td ta="right">{formatINR(l.ratePaise)}</Table.Td>
                            <Table.Td ta="right">{l.gstPercent}%</Table.Td>
                          </Table.Tr>
                        ))}
                      </Table.Tbody>
                    </Table>
                    <Text size="xs" c="dimmed" mt={4}>
                      By {o.createdByName}
                      {o.approvedByName ? ` · approved by ${o.approvedByName}` : ''}
                      {o.reason ? ` · ${o.reason}` : ''}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Fragment>
          ))}
        </Table.Tbody>
      </Table>
      {cancelling && (
        <ReasonModal
          title={`${cancelling.status === 'partial' ? 'Close' : 'Cancel'} ${cancelling.poNo}`}
          loading={cancel.isPending}
          onClose={() => setCancelling(null)}
          onDone={(reason) =>
            cancel.mutate(
              { id: cancelling.id, reason },
              {
                onSuccess: (p) => {
                  notifySaved(`${p.poNo} ${p.status}.`)
                  setCancelling(null)
                },
                onError: (e) => showApiError(e),
              },
            )
          }
        />
      )}
    </Card>
  )
}

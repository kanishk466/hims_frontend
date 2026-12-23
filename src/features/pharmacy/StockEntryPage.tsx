import { ActionIcon, Alert, Anchor, Badge, Button, Card, Grid, Group, NumberInput, SegmentedControl, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { DatePickerInput, MonthPickerInput } from '@mantine/dates'
import { IconCheck, IconFileImport, IconPrinter, IconTrash } from '@tabler/icons-react'
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { ITEM_GST_RATES } from '@/types/masters'
import type { StockEntry, StockEntryKind, StockEntryLineInput } from '@/types/pharmacy'
import { PickRequestLines } from './PurchaseOrdersPage'
import { useCreateStockEntry, useDeleteStockEntry, usePostStockEntry, usePurchaseOrders, useStockEntries, useSuppliers, useUpdateStockEntry } from './queries'
import { itemLabel, useStoreChoice } from './lib'
import { DateRange, ItemSearch, StoreSelect } from './shared'

type Row = StockEntryLineInput & { name: string; unit: string; expirable?: boolean; label?: string; max?: number }
type Kind = StockEntryKind
type Source = 'direct' | 'pr' | 'po'

/**
 * Stock entry (10-Dec): a purchase from a supplier (GRN) or the opening stock.
 * Main Drug Store (13-Dec): GRN direct, by purchase request or by purchase order; stock-in
 * without GRN; save as a draft (edit later on Entries) or save and post into stock.
 */
export function StockEntryPage() {
  const [tab, setTab] = useState<string | null>('new')
  const [editing, setEditing] = useState<StockEntry | null>(null)
  const canCreate = useCan('pharmacy.stock.create')
  return (
    <Stack gap="lg">
      <PageHeader title="Stock entry (GRN)" />
      <Tabs value={canCreate || editing ? tab : 'list'} onChange={setTab} keepMounted={false}>
        <Tabs.List>
          {(canCreate || editing) && <Tabs.Tab value="new">{editing ? `Edit ${editing.entryNo}` : 'New entry'}</Tabs.Tab>}
          <Tabs.Tab value="list">View PO / direct GRN</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="new" pt="md">
          <NewEntry
            key={editing?.id ?? 'new'}
            editing={editing}
            onDone={() => {
              if (editing) {
                setEditing(null)
                setTab('list')
              }
            }}
          />
        </Tabs.Panel>
        <Tabs.Panel value="list" pt="md">
          <EntryList
            onEdit={(e) => {
              setEditing(e)
              setTab('new')
            }}
          />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

const rowsOf = (e: StockEntry): Row[] =>
  e.lines.map((l) => ({
    itemId: l.itemId,
    name: l.name,
    unit: '',
    batchNo: l.batchNo,
    expiry: l.expiry >= '2099-01-01' ? '' : l.expiry,
    expirable: l.expiry >= '2099-01-01' ? false : undefined,
    qty: l.qty,
    freeQty: l.freeQty,
    costPaise: l.costPaise,
    mrpPaise: l.mrpPaise,
    gstPercent: l.gstPercent,
    ...(l.poLine != null ? { poLine: l.poLine } : {}),
    ...(l.prId ? { prId: l.prId, prLine: l.prLine ?? undefined } : {}),
  }))

function NewEntry({ editing, onDone }: { editing: StockEntry | null; onDone: () => void }) {
  const [chosenStore, setStoreId] = useStoreChoice()
  const storeId = editing?.storeId ?? chosenStore
  const [kind, setKind] = useState<Kind>(editing?.kind ?? 'purchase')
  const [source, setSource] = useState<Source>(editing?.source ?? 'direct')
  const [poId, setPoId] = useState<string | null>(editing?.poId ?? null)
  const [supplierId, setSupplierId] = useState<string | null>(editing?.supplierId ?? null)
  const [invoiceNo, setInvoiceNo] = useState(editing?.invoiceNo ?? '')
  const [invoiceDate, setInvoiceDate] = useState<string | null>(editing?.invoiceDate ?? todayIST())
  const [remarks, setRemarks] = useState(editing?.remarks ?? '')
  const [rows, setRows] = useState<Row[]>(() => (editing ? rowsOf(editing) : []))
  const [saved, setSaved] = useState<StockEntry | null>(null)
  const [pickPr, setPickPr] = useState(false)
  const { data: suppliers } = useSuppliers()
  const { data: orders } = usePurchaseOrders({ status: 'approved,partial', ...(storeId ? { storeId } : {}) }, kind === 'purchase' && source === 'po' && !!storeId)
  const create = useCreateStockEntry()
  const update = useUpdateStockEntry()
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const total = rows.reduce((s, r) => s + r.qty * r.costPaise, 0)
  const rowOk = (r: Row) => r.batchNo.trim() && (r.expiry || r.expirable !== true) && r.qty > 0 && r.mrpPaise > 0 && r.costPaise <= r.mrpPaise && (r.max === undefined || r.qty <= r.max)
  const ready =
    !!storeId &&
    rows.length > 0 &&
    rows.every(rowOk) &&
    (kind !== 'purchase' || (!!supplierId && !!invoiceNo.trim())) &&
    (kind !== 'adjustIn' || remarks.trim().length >= 3) &&
    (source !== 'po' || !!poId)

  const pickOrder = (id: string | null) => {
    setPoId(id)
    const po = orders?.find((o) => o.id === id)
    if (!po) return setRows([])
    setSupplierId(po.supplierId)
    setRows(
      po.lines
        .map((l, i) => ({ l, i, due: l.qty - l.receivedQty }))
        .filter((x) => x.due > 0)
        .map(({ l, i, due }) => ({
          itemId: l.itemId,
          name: l.name,
          unit: l.unit,
          batchNo: '',
          expiry: '',
          qty: due,
          max: due,
          freeQty: 0,
          costPaise: l.ratePaise,
          mrpPaise: 0,
          gstPercent: l.gstPercent,
          poLine: i,
          label: `${po.poNo} · due ${due}`,
        })),
    )
  }

  const submit = (status: 'draft' | 'posted') => {
    const input = {
      kind,
      status,
      source: kind === 'purchase' ? source : ('direct' as const),
      ...(kind === 'purchase' && source === 'po' && poId ? { poId } : {}),
      storeId: storeId!,
      ...(supplierId && kind !== 'opening' ? { supplierId } : {}),
      ...(invoiceNo.trim() && kind === 'purchase' ? { invoiceNo: invoiceNo.trim() } : {}),
      ...(invoiceDate && kind === 'purchase' ? { invoiceDate } : {}),
      ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
      lines: rows.map(({ name: _n, unit: _u, expirable: _e, label: _l, max: _m, ...l }) => ({ ...l, batchNo: l.batchNo.trim(), ...(l.expiry ? { expiry: l.expiry } : { expiry: undefined }) })),
    }
    const done = {
      onSuccess: (e: StockEntry) => {
        setSaved(e)
        notifySaved(e.status === 'draft' ? `Draft ${e.entryNo} saved — not in stock yet.` : `${e.entryNo} posted into stock.`)
        if (!editing) {
          setRows([])
          setInvoiceNo('')
          setRemarks('')
          setPoId(null)
        }
        onDone()
      },
      onError: (e: unknown) => showApiError(e),
    }
    if (editing) update.mutate({ id: editing.id, input }, done)
    else create.mutate(input, done)
  }

  return (
    <Stack>
      {saved && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setSaved(null)}>
          {saved.entryNo}: {saved.lines.length} batch{saved.lines.length === 1 ? '' : 'es'} worth {formatINR(saved.totalCostPaise)}{' '}
          {saved.status === 'draft' ? 'saved as a draft (not in stock yet; post it from View PO / direct GRN).' : 'added to stock.'}{' '}
          <Button size="compact-xs" variant="subtle" component="a" href={`/print/grn/${saved.id}`} target="_blank" leftSection={<IconPrinter size={14} />}>
            Print
          </Button>
        </Alert>
      )}
      {editing && (
        <Alert color="orange" variant="light">
          Editing draft {editing.entryNo}. It goes into stock only when posted.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Stack gap="sm">
          <Group align="flex-end">
            <SegmentedControl
              value={kind}
              onChange={(v) => {
                setKind(v as Kind)
                if (v !== 'purchase') setSource('direct')
              }}
              data={[
                { value: 'purchase', label: 'Purchase (GRN)' },
                { value: 'opening', label: 'Opening stock' },
                { value: 'adjustIn', label: 'Stock-in without GRN' },
              ]}
              aria-label="Entry type"
            />
            {kind === 'purchase' && (
              <SegmentedControl
                value={source}
                onChange={(v) => {
                  setSource(v as Source)
                  setRows([])
                  setPoId(null)
                }}
                data={[
                  { value: 'direct', label: 'Direct GRN' },
                  { value: 'pr', label: 'GRN by purchase request' },
                  { value: 'po', label: 'GRN by purchase order' },
                ]}
                aria-label="GRN type"
              />
            )}
          </Group>
          <Grid align="flex-end">
            <Grid.Col span="content">
              <StoreSelect
                value={storeId}
                onChange={(id) => {
                  setStoreId(id)
                  if (source !== 'direct') setRows([])
                }}
                disabled={!!editing}
              />
            </Grid.Col>
            {kind === 'purchase' && source === 'po' && (
              <Grid.Col span={{ base: 12, sm: 3 }}>
                <Select
                  label="Purchase order"
                  withAsterisk
                  searchable
                  placeholder={orders?.length ? 'Approved orders' : 'No approved order'}
                  data={(orders ?? []).map((o) => ({ value: o.id, label: `${o.poNo} · ${o.supplierName}` }))}
                  value={poId}
                  onChange={pickOrder}
                />
              </Grid.Col>
            )}
            {kind !== 'opening' && (
              <Grid.Col span={{ base: 12, sm: 3 }}>
                <Select
                  label="Supplier"
                  withAsterisk={kind === 'purchase'}
                  searchable
                  clearable
                  disabled={source === 'po'}
                  data={(suppliers ?? []).map((sp) => ({ value: sp.id, label: sp.name }))}
                  value={supplierId}
                  onChange={setSupplierId}
                  description={
                    suppliers && suppliers.length === 0 ? (
                      <>
                        No suppliers yet:{' '}
                        <Anchor component={Link} to="/masters/suppliers" size="xs">
                          add one in Masters
                        </Anchor>
                      </>
                    ) : undefined
                  }
                />
              </Grid.Col>
            )}
            {kind === 'purchase' && (
              <>
                <Grid.Col span={{ base: 6, sm: 2 }}>
                  <TextInput label="Invoice no." withAsterisk value={invoiceNo} onChange={(e) => setInvoiceNo(e.currentTarget.value)} />
                </Grid.Col>
                <Grid.Col span={{ base: 6, sm: 2 }}>
                  <DatePickerInput
                    label="Invoice date"
                    value={invoiceDate}
                    onChange={(v) => setInvoiceDate(typeof v === 'string' ? v.slice(0, 10) : null)}
                    maxDate={todayIST()}
                    valueFormat="DD MMM YYYY"
                  />
                </Grid.Col>
              </>
            )}
          </Grid>
          {kind === 'adjustIn' && (
            <Text size="sm" c="dimmed">
              For an emergency purchase, a free sample or a donation. Say why in the remark below.
            </Text>
          )}
        </Stack>
      </Card>
      <Card withBorder radius="md">
        <Stack>
          {kind === 'purchase' && source === 'pr' ? (
            <Button variant="light" leftSection={<IconFileImport size={16} />} disabled={!storeId} onClick={() => setPickPr(true)} w="fit-content">
              Add lines from approved purchase requests
            </Button>
          ) : source !== 'po' ? (
            <ItemSearch
              w={420}
              onPick={(d) =>
                setRows((rs) => [
                  ...rs,
                  {
                    itemId: d.id,
                    name: itemLabel(d),
                    unit: d.unit,
                    expirable: d.isExpirable !== false,
                    batchNo: '',
                    expiry: '',
                    qty: 0,
                    freeQty: 0,
                    costPaise: 0,
                    mrpPaise: 0,
                    gstPercent: d.purchaseGstPercent ?? d.gstPercent ?? 12,
                  },
                ])
              }
            />
          ) : null}
          <Table.ScrollContainer minWidth={1050}>
            <Table fz="sm" verticalSpacing={6}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Item</Table.Th>
                  <Table.Th w={120}>Batch</Table.Th>
                  <Table.Th w={150}>Expiry</Table.Th>
                  <Table.Th w={90}>Qty</Table.Th>
                  <Table.Th w={80}>Free</Table.Th>
                  <Table.Th w={110}>Cost / unit</Table.Th>
                  <Table.Th w={110}>MRP / unit</Table.Th>
                  <Table.Th w={90}>GST</Table.Th>
                  <Table.Th ta="right">Value</Table.Th>
                  <Table.Th w={40} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={10}>
                      <Text c="dimmed" ta="center" py="md">
                        {source === 'po'
                          ? 'Choose an approved purchase order: its items come in here.'
                          : source === 'pr'
                            ? 'Add the lines received from approved purchase requests.'
                            : 'Add the items on the invoice.'}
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
                        {r.label ?? (r.unit ? `per ${r.unit}` : '')}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <TextInput size="xs" value={r.batchNo} onChange={(e) => set(i, { batchNo: e.currentTarget.value.toUpperCase() })} aria-label={`Batch of ${r.name}`} />
                    </Table.Td>
                    <Table.Td>
                      {/* Expiry is printed as a month: pick the month, saved as its last day. */}
                      <MonthPickerInput
                        size="xs"
                        clearable={r.expirable !== true}
                        placeholder={r.expirable === false ? 'Does not expire' : undefined}
                        value={r.expiry ? `${r.expiry.slice(0, 7)}-01` : null}
                        onChange={(v) => set(i, { expiry: typeof v === 'string' && v ? endOfMonth(v) : '' })}
                        minDate={`${todayIST().slice(0, 7)}-01`}
                        valueFormat="MMM YYYY"
                        aria-label={`Expiry of ${r.name}`}
                      />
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
                      <NumberInput
                        size="xs"
                        min={0}
                        allowDecimal={false}
                        value={r.freeQty}
                        onChange={(v) => set(i, { freeQty: typeof v === 'number' ? v : 0 })}
                        aria-label={`Free quantity of ${r.name}`}
                      />
                    </Table.Td>
                    <Table.Td>
                      <MoneyInput size="xs" value={r.costPaise} onChange={(v) => set(i, { costPaise: v ?? 0 })} aria-label={`Cost of ${r.name}`} error={r.costPaise > r.mrpPaise && r.mrpPaise > 0} />
                    </Table.Td>
                    <Table.Td>
                      <MoneyInput size="xs" value={r.mrpPaise || undefined} onChange={(v) => set(i, { mrpPaise: v ?? 0 })} aria-label={`MRP of ${r.name}`} />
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
                    <Table.Td ta="right">{formatINR(r.qty * r.costPaise)}</Table.Td>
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
          <TextInput label={kind === 'adjustIn' ? 'Reason (remark)' : 'Remarks'} withAsterisk={kind === 'adjustIn'} value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              Free quantity goes into stock at no cost. Cost may not be above MRP. A draft can be edited and is posted later.
            </Text>
            <Group>
              <Text fw={700}>Total {formatINR(total)}</Text>
              <Button variant="default" disabled={!ready || create.isPending || update.isPending} onClick={() => submit('draft')}>
                Save draft
              </Button>
              <Can permission={editing ? 'pharmacy.stock.edit' : 'pharmacy.stock.create'}>
                <Button disabled={!ready} loading={create.isPending || update.isPending} onClick={() => submit('posted')}>
                  Save &amp; post
                </Button>
              </Can>
            </Group>
          </Group>
        </Stack>
      </Card>
      {pickPr && storeId && (
        <PickRequestLines
          storeId={storeId}
          taken={rows}
          onClose={() => setPickPr(false)}
          onPick={(picked) => {
            setRows((rs) => [
              ...rs,
              ...picked.map((p) => ({
                itemId: p.itemId,
                name: p.name,
                unit: p.unit,
                batchNo: '',
                expiry: '',
                qty: p.qty,
                max: p.max,
                freeQty: 0,
                costPaise: p.ratePaise,
                mrpPaise: 0,
                gstPercent: 12,
                prId: p.prId,
                prLine: p.prLine,
                label: `${p.prNo} · left ${p.max}`,
              })),
            ])
            setPickPr(false)
          }}
        />
      )}
    </Stack>
  )
}

function EntryList({ onEdit }: { onEdit: (e: StockEntry) => void }) {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [status, setStatus] = useState<'all' | 'draft' | 'posted'>('all')
  const [q, setQ] = useState('')
  const { data } = useStockEntries({ ...range, ...(status !== 'all' ? { status } : {}), ...(q.trim() ? { q: q.trim() } : {}) })
  const [open, setOpen] = useState<string | null>(null)
  const post = usePostStockEntry()
  const del = useDeleteStockEntry()
  const canEdit = useCan('pharmacy.stock.edit')
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" align="flex-end">
        {status !== 'draft' && <DateRange from={range.from} to={range.to} onChange={setRange} />}
        <SegmentedControl
          aria-label="GRN status"
          value={status}
          onChange={(v) => setStatus(v as typeof status)}
          data={[
            { value: 'all', label: 'All' },
            { value: 'draft', label: 'Drafts' },
            { value: 'posted', label: 'Posted' },
          ]}
        />
        <TextInput label="Search" placeholder="Supplier, PO or invoice no." value={q} onChange={(e) => setQ(e.currentTarget.value)} w={240} />
      </Group>
      <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label="Stock entries">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Entry</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th>Supplier</Table.Th>
            <Table.Th>Invoice</Table.Th>
            <Table.Th>PO</Table.Th>
            <Table.Th ta="right">Value</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={9}>
                <Text c="dimmed" ta="center" py="lg">
                  No stock entries{status === 'draft' ? ' waiting to be posted' : ' in this period'}.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((e) => (
            <Fragment key={e.id}>
              <Table.Tr onClick={() => setOpen(open === e.id ? null : e.id)} style={{ cursor: 'pointer' }}>
                <Table.Td ff="monospace">{e.entryNo}</Table.Td>
                <Table.Td>{formatDateTime(e.at)}</Table.Td>
                <Table.Td>
                  {e.kind === 'opening' ? 'Opening stock' : e.kind === 'adjustIn' ? 'Stock-in without GRN' : e.source === 'po' ? 'GRN by PO' : e.source === 'pr' ? 'GRN by PR' : 'Direct GRN'}
                </Table.Td>
                <Table.Td>{e.supplierName}</Table.Td>
                <Table.Td>
                  {e.invoiceNo}
                  {e.invoiceDate ? ` · ${formatDay(e.invoiceDate)}` : ''}
                </Table.Td>
                <Table.Td ff="monospace">{e.poNo}</Table.Td>
                <Table.Td ta="right">{formatINR(e.totalCostPaise)}</Table.Td>
                <Table.Td>
                  <Badge size="sm" variant="light" color={e.status === 'draft' ? 'orange' : 'teal'}>
                    {e.status === 'draft' ? 'Draft' : 'Posted'}
                  </Badge>
                </Table.Td>
                <Table.Td onClick={(ev) => ev.stopPropagation()}>
                  <Group gap={4} wrap="nowrap" justify="flex-end">
                    {e.status === 'draft' && canEdit && (
                      <>
                        <Button size="compact-xs" variant="subtle" onClick={() => onEdit(e)}>
                          Edit
                        </Button>
                        <Button
                          size="compact-xs"
                          loading={post.isPending && post.variables === e.id}
                          onClick={() => post.mutate(e.id, { onSuccess: (p) => notifySaved(`${p.entryNo} posted into stock.`), onError: (err) => showApiError(err) })}
                        >
                          Post
                        </Button>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={`Delete draft ${e.entryNo}`}
                          onClick={() => del.mutate(e.id, { onSuccess: () => notifySaved(`Draft ${e.entryNo} deleted.`), onError: (err) => showApiError(err) })}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </>
                    )}
                    <ActionIcon variant="subtle" component="a" href={`/print/grn/${e.id}`} target="_blank" aria-label={`Print ${e.entryNo}`}>
                      <IconPrinter size={16} />
                    </ActionIcon>
                  </Group>
                </Table.Td>
              </Table.Tr>
              {open === e.id && (
                <Table.Tr>
                  <Table.Td colSpan={9} bg="var(--mantine-color-gray-0)">
                    {e.lines.map((l, i) => (
                      <Text key={i} size="xs">
                        {l.name} · batch {l.batchNo} · {l.expiry >= '2099-01-01' ? 'no expiry' : `exp ${formatDay(l.expiry)}`} · {l.qty}
                        {l.freeQty ? ` + ${l.freeQty} free` : ''} @ {formatINR(l.costPaise)} (MRP {formatINR(l.mrpPaise)})
                      </Text>
                    ))}
                    {e.remarks && <Text size="xs">Remark: {e.remarks}</Text>}
                    <Text size="xs" c="dimmed">
                      Entered by {e.byName}
                      {e.postedByName ? ` · posted by ${e.postedByName}` : ''}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Fragment>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  )
}

/** The last day of the month of a YYYY-MM-DD date (2028-12-01 → 2028-12-31). */
export function endOfMonth(ymd: string): string {
  const [y, m] = ymd.slice(0, 7).split('-').map(Number)
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate()
  return `${ymd.slice(0, 7)}-${String(last).padStart(2, '0')}`
}

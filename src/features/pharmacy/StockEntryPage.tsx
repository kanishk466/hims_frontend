import { ActionIcon, Alert, Button, Card, Grid, Group, NumberInput, SegmentedControl, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconCheck, IconTrash } from '@tabler/icons-react'
import { Fragment, useState } from 'react'
import { Can } from '@/auth/Can'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { ITEM_GST_RATES } from '@/types/masters'
import type { StockEntry, StockEntryLineInput } from '@/types/pharmacy'
import { useCreateStockEntry, useStockEntries, useSuppliers } from './queries'
import { itemLabel, useStoreChoice } from './lib'
import { DateRange, ItemSearch, StoreSelect } from './shared'

type Row = StockEntryLineInput & { name: string; unit: string }

/** Stock entry (10-Dec): a purchase from a supplier (GRN) or the opening stock. */
export function StockEntryPage() {
  return (
    <Stack gap="lg">
      <PageHeader title="Stock entry" subtitle="Receive a supplier's invoice batch by batch, or enter opening stock. Prices are per unit; MRP includes GST." />
      <Tabs defaultValue="new" keepMounted={false}>
        <Tabs.List>
          <Can permission="pharmacy.stock.create">
            <Tabs.Tab value="new">New entry</Tabs.Tab>
          </Can>
          <Tabs.Tab value="list">Entries</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="new" pt="md">
          <NewEntry />
        </Tabs.Panel>
        <Tabs.Panel value="list" pt="md">
          <EntryList />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function NewEntry() {
  const [storeId, setStoreId] = useStoreChoice()
  const [kind, setKind] = useState<'purchase' | 'opening'>('purchase')
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
  const [invoiceDate, setInvoiceDate] = useState<string | null>(todayIST())
  const [remarks, setRemarks] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [saved, setSaved] = useState<StockEntry | null>(null)
  const { data: suppliers } = useSuppliers()
  const create = useCreateStockEntry()
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const total = rows.reduce((s, r) => s + r.qty * r.costPaise, 0)
  const rowOk = (r: Row) => r.batchNo.trim() && r.expiry && r.qty > 0 && r.mrpPaise > 0 && r.costPaise <= r.mrpPaise
  const ready = !!storeId && rows.length > 0 && rows.every(rowOk) && (kind === 'opening' || (!!supplierId && !!invoiceNo.trim()))

  const submit = () =>
    create.mutate(
      {
        kind,
        storeId: storeId!,
        ...(supplierId ? { supplierId } : {}),
        ...(invoiceNo.trim() ? { invoiceNo: invoiceNo.trim() } : {}),
        ...(invoiceDate && kind === 'purchase' ? { invoiceDate } : {}),
        ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
        lines: rows.map(({ name: _n, unit: _u, ...l }) => ({ ...l, batchNo: l.batchNo.trim() })),
      },
      {
        onSuccess: (e) => {
          setSaved(e)
          notifySaved(`Stock entry ${e.entryNo} saved.`)
          setRows([])
          setInvoiceNo('')
          setRemarks('')
        },
        onError: (e) => showApiError(e),
      },
    )

  return (
    <Stack>
      {saved && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setSaved(null)}>
          {saved.entryNo}: {saved.lines.length} batch{saved.lines.length === 1 ? '' : 'es'} worth {formatINR(saved.totalCostPaise)} added to stock.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Grid align="flex-end">
          <Grid.Col span="content">
            <SegmentedControl
              value={kind}
              onChange={(v) => setKind(v as 'purchase' | 'opening')}
              data={[
                { value: 'purchase', label: 'Purchase (GRN)' },
                { value: 'opening', label: 'Opening stock' },
              ]}
              aria-label="Entry type"
            />
          </Grid.Col>
          <Grid.Col span="content">
            <StoreSelect value={storeId} onChange={setStoreId} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 3 }}>
            <Select
              label="Supplier"
              withAsterisk={kind === 'purchase'}
              searchable
              clearable
              data={(suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))}
              value={supplierId}
              onChange={setSupplierId}
            />
          </Grid.Col>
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
      </Card>
      <Card withBorder radius="md">
        <Stack>
          <ItemSearch
            w={420}
            onPick={(d) =>
              setRows((rs) => [...rs, { itemId: d.id, name: itemLabel(d), unit: d.unit, batchNo: '', expiry: '', qty: 0, freeQty: 0, costPaise: 0, mrpPaise: 0, gstPercent: d.gstPercent ?? 12 }])
            }
          />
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
                        Add the items on the invoice.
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
                        per {r.unit}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <TextInput size="xs" value={r.batchNo} onChange={(e) => set(i, { batchNo: e.currentTarget.value.toUpperCase() })} aria-label={`Batch of ${r.name}`} />
                    </Table.Td>
                    <Table.Td>
                      <DatePickerInput
                        size="xs"
                        value={r.expiry || null}
                        onChange={(v) => set(i, { expiry: typeof v === 'string' ? v.slice(0, 10) : '' })}
                        minDate={todayIST()}
                        valueFormat="MMM YYYY"
                        aria-label={`Expiry of ${r.name}`}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumberInput size="xs" min={0} allowDecimal={false} value={r.qty || ''} onChange={(v) => set(i, { qty: typeof v === 'number' ? v : 0 })} aria-label={`Quantity of ${r.name}`} />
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
          <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              Free quantity goes into stock at no cost. Cost may not be above MRP.
            </Text>
            <Group>
              <Text fw={700}>Total {formatINR(total)}</Text>
              <Button disabled={!ready} loading={create.isPending} onClick={submit}>
                Save stock entry
              </Button>
            </Group>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

function EntryList() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const { data } = useStockEntries(range)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm">
        <DateRange from={range.from} to={range.to} onChange={setRange} />
      </Group>
      <Table fz="sm" verticalSpacing={6} highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Entry</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th>Supplier</Table.Th>
            <Table.Th>Invoice</Table.Th>
            <Table.Th>Lines</Table.Th>
            <Table.Th ta="right">Value</Table.Th>
            <Table.Th>By</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" py="lg">
                  No stock entries in this period.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((e) => (
            <Fragment key={e.id}>
              <Table.Tr onClick={() => setOpen(open === e.id ? null : e.id)} style={{ cursor: 'pointer' }}>
                <Table.Td ff="monospace">{e.entryNo}</Table.Td>
                <Table.Td>{formatDateTime(e.at)}</Table.Td>
                <Table.Td>{e.kind === 'opening' ? 'Opening stock' : 'Purchase'}</Table.Td>
                <Table.Td>{e.supplierName}</Table.Td>
                <Table.Td>
                  {e.invoiceNo}
                  {e.invoiceDate ? ` · ${formatDay(e.invoiceDate)}` : ''}
                </Table.Td>
                <Table.Td>{e.lines.length}</Table.Td>
                <Table.Td ta="right">{formatINR(e.totalCostPaise)}</Table.Td>
                <Table.Td>{e.byName}</Table.Td>
              </Table.Tr>
              {open === e.id && (
                <Table.Tr>
                  <Table.Td colSpan={8} bg="var(--mantine-color-gray-0)">
                    {e.lines.map((l) => (
                      <Text key={l.batchId} size="xs">
                        {l.name} · batch {l.batchNo} · exp {formatDay(l.expiry)} · {l.qty}
                        {l.freeQty ? ` + ${l.freeQty} free` : ''} @ {formatINR(l.costPaise)} (MRP {formatINR(l.mrpPaise)})
                      </Text>
                    ))}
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

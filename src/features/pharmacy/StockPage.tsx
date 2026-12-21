import { ActionIcon, Alert, Badge, Button, Card, Checkbox, Drawer, Group, Modal, NumberInput, SegmentedControl, Stack, Switch, Table, Text, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { IconAdjustments, IconCalendarRepeat, IconCurrencyRupee, IconListCheck, IconSearch, IconTruckReturn } from '@tabler/icons-react'
import { useState } from 'react'
import { Can } from '@/auth/Can'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { BatchRow, StockRow } from '@/types/pharmacy'
import { useAdjustStock, useChangeBatchPrice, useItemBatches, useRenewExpiry, useReorder, useSetLevels, useStock } from './queries'
import { useStoreChoice } from './lib'
import { useStoreScope } from './storeScope'
import { ExpiryText, StockStatusBadge, StoreSelect } from './shared'
import { StoreSetupNotes } from './StoreSetupNotes'

/** Stock & tools (10-Dec): what is on the shelf, and the tools that correct it. */
export function StockPage() {
  const scope = useStoreScope()
  const [storeId, setStoreId] = useStoreChoice()
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const [status, setStatus] = useState('all')
  const [includeZero, setIncludeZero] = useState(false)
  const { data } = useStock({ storeId, q: debounced, includeZero, status: status === 'all' ? undefined : status })
  const [picked, setPicked] = useState<string[]>([])
  const [levelsOpen, setLevelsOpen] = useState(false)
  const [reorderOpen, setReorderOpen] = useState(false)
  const [item, setItem] = useState<StockRow | null>(null)
  const today = todayIST()
  const rows = data ?? []
  const value = rows.reduce((s, r) => s + r.costValuePaise, 0)

  return (
    <Stack gap="lg">
      <PageHeader
        title={`${scope.titlePrefix}Stock & tools`}
        actions={
          <Group align="flex-end">
            <StoreSelect value={storeId} onChange={setStoreId} />
            <Button variant="default" leftSection={<IconListCheck size={16} />} onClick={() => setReorderOpen(true)}>
              Reorder list
            </Button>
          </Group>
        }
      />
      {!scope.storeType && <StoreSetupNotes />}
      <Card withBorder radius="md" p={0}>
        <Group p="sm" justify="space-between">
          <Group>
            <TextInput placeholder="Search item, generic or code" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} aria-label="Search stock" />
            <SegmentedControl
              value={status}
              onChange={setStatus}
              data={[
                { value: 'all', label: 'All' },
                { value: 'low,out', label: 'Low & out' },
                { value: 'over', label: 'Above max' },
              ]}
              aria-label="Stock status"
            />
            <Switch label="Show items with no stock" checked={includeZero} onChange={(e) => setIncludeZero(e.currentTarget.checked)} />
          </Group>
          <Group>
            <Text size="sm" c="dimmed">
              {rows.length} items · {formatINR(value)} at cost
            </Text>
            <Can permission={scope.stockEdit}>
              <Button size="xs" variant="light" leftSection={<IconAdjustments size={16} />} disabled={!picked.length} onClick={() => setLevelsOpen(true)}>
                Set levels ({picked.length})
              </Button>
            </Can>
          </Group>
        </Group>
        <Table.ScrollContainer minWidth={1100}>
          <Table highlightOnHover verticalSpacing={6} fz="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={36}>
                  <Checkbox aria-label="Select all" checked={rows.length > 0 && picked.length === rows.length} onChange={(e) => setPicked(e.currentTarget.checked ? rows.map((r) => r.itemId) : [])} />
                </Table.Th>
                <Table.Th>Item</Table.Th>
                <Table.Th>Rack</Table.Th>
                <Table.Th ta="right">In stock</Table.Th>
                <Table.Th ta="right">Expired</Table.Th>
                <Table.Th>Nearest expiry</Table.Th>
                <Table.Th ta="right">MRP</Table.Th>
                <Table.Th ta="right">Value (cost)</Table.Th>
                <Table.Th>Min / reorder / max</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={10}>
                    <Text c="dimmed" ta="center" py="lg">
                      Nothing in stock matches.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {rows.map((r) => (
                <Table.Tr key={r.itemId}>
                  <Table.Td>
                    <Checkbox
                      aria-label={`Select ${r.name}`}
                      checked={picked.includes(r.itemId)}
                      onChange={(e) => {
                        const on = e.currentTarget.checked
                        setPicked((p) => (on ? [...p, r.itemId] : p.filter((x) => x !== r.itemId)))
                      }}
                    />
                  </Table.Td>
                  <Table.Td onClick={() => setItem(r)} style={{ cursor: 'pointer' }}>
                    <Text size="sm" fw={600} c="blue">
                      {r.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {[r.code, r.generic].filter(Boolean).join(' · ')}
                    </Text>
                  </Table.Td>
                  <Table.Td>{[r.rackName, r.shelfName].filter(Boolean).join(' / ')}</Table.Td>
                  <Table.Td ta="right">
                    {r.qty} {r.unit}
                  </Table.Td>
                  <Table.Td ta="right">
                    {r.expiredQty ? (
                      <Text c="red" size="sm">
                        {r.expiredQty}
                      </Text>
                    ) : (
                      ''
                    )}
                  </Table.Td>
                  <Table.Td>{r.nearestExpiry && <ExpiryText expiry={r.nearestExpiry} today={today} />}</Table.Td>
                  <Table.Td ta="right">{r.mrpPaise ? formatINR(r.mrpPaise) : ''}</Table.Td>
                  <Table.Td ta="right">{formatINR(r.costValuePaise)}</Table.Td>
                  <Table.Td>
                    {r.minLevel || r.reorderLevel || r.maxLevel ? (
                      `${r.minLevel} / ${r.reorderLevel} / ${r.maxLevel}`
                    ) : (
                      <Text size="xs" c="dimmed">
                        not set
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <StockStatusBadge status={r.status} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {levelsOpen && (
        <LevelsModal
          itemIds={picked}
          onClose={(done) => {
            setLevelsOpen(false)
            if (done) setPicked([])
          }}
        />
      )}
      {reorderOpen && <ReorderModal storeId={storeId} onClose={() => setReorderOpen(false)} />}
      <Drawer opened={!!item} onClose={() => setItem(null)} position="right" size="xl" title={item ? `${item.name} — batches` : ''}>
        {item && storeId && <BatchesPanel storeId={storeId} item={item} />}
      </Drawer>
    </Stack>
  )
}

function LevelsModal({ itemIds, onClose }: { itemIds: string[]; onClose: (done: boolean) => void }) {
  const save = useSetLevels()
  const [v, setV] = useState<{ minLevel?: number; reorderLevel?: number; maxLevel?: number; reorderQty?: number; rackName?: string; shelfName?: string }>({})
  const num = (k: 'minLevel' | 'reorderLevel' | 'maxLevel' | 'reorderQty', label: string) => (
    <NumberInput label={label} min={0} allowDecimal={false} value={v[k] ?? ''} onChange={(x) => setV({ ...v, [k]: typeof x === 'number' ? x : undefined })} placeholder="Keep" />
  )
  return (
    <Modal opened onClose={() => onClose(false)} title={`Set levels for ${itemIds.length} item${itemIds.length === 1 ? '' : 's'}`}>
      <Stack>
        <Text size="sm" c="dimmed">
          Leave a box empty to keep what each item has.
        </Text>
        <Group grow>
          {num('minLevel', 'Minimum')}
          {num('reorderLevel', 'Reorder at')}
        </Group>
        <Group grow>
          {num('maxLevel', 'Maximum')}
          {num('reorderQty', 'Reorder quantity')}
        </Group>
        <Group grow>
          <TextInput label="Rack" placeholder="Keep" value={v.rackName ?? ''} onChange={(e) => setV({ ...v, rackName: e.currentTarget.value || undefined })} />
          <TextInput label="Shelf" placeholder="Keep" value={v.shelfName ?? ''} onChange={(e) => setV({ ...v, shelfName: e.currentTarget.value || undefined })} />
        </Group>
        {v.maxLevel !== undefined && v.minLevel !== undefined && v.maxLevel > 0 && v.maxLevel < v.minLevel && <Alert color="red">Maximum is below minimum.</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={Object.values(v).every((x) => x === undefined)}
            onClick={() =>
              save.mutate(
                { itemIds, ...v },
                {
                  onSuccess: (r) => {
                    notifySaved(`Levels set for ${r.updated} item${r.updated === 1 ? '' : 's'}.`)
                    onClose(true)
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function ReorderModal({ storeId, onClose }: { storeId: string | null; onClose: () => void }) {
  const { data } = useReorder(storeId)
  return (
    <Modal opened onClose={onClose} title="Reorder list" size="lg">
      <Table fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Item</Table.Th>
            <Table.Th ta="right">In stock</Table.Th>
            <Table.Th ta="right">Order</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={3}>
                <Text c="dimmed" ta="center" py="md">
                  Nothing is at or below its reorder level.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((r) => (
            <Table.Tr key={r.itemId}>
              <Table.Td>{r.name}</Table.Td>
              <Table.Td ta="right">
                {r.qty} {r.unit}
              </Table.Td>
              <Table.Td ta="right" fw={600}>
                {r.suggestQty} {r.unit}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Modal>
  )
}

function BatchesPanel({ storeId, item }: { storeId: string; item: StockRow }) {
  const scope = useStoreScope()
  const { data } = useItemBatches(storeId, item.itemId)
  const [renew, setRenew] = useState<BatchRow | null>(null)
  const [price, setPrice] = useState<BatchRow | null>(null)
  const [adjust, setAdjust] = useState<{ batch: BatchRow; kind: 'adjust' | 'supplierReturn' } | null>(null)
  const today = todayIST()
  return (
    <Stack>
      <Table fz="sm" verticalSpacing={6}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Batch</Table.Th>
            <Table.Th>Expiry</Table.Th>
            <Table.Th ta="right">Qty</Table.Th>
            <Table.Th ta="right">Cost</Table.Th>
            <Table.Th ta="right">MRP</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={6}>
                <Text c="dimmed" ta="center" py="md">
                  No batch holds stock.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((b) => (
            <Table.Tr key={b.id}>
              <Table.Td ff="monospace">{b.batchNo}</Table.Td>
              <Table.Td>
                <ExpiryText expiry={b.expiry} today={today} />
              </Table.Td>
              <Table.Td ta="right">{b.qty}</Table.Td>
              <Table.Td ta="right">{formatINR(b.costPaise)}</Table.Td>
              <Table.Td ta="right">{formatINR(b.mrpPaise)}</Table.Td>
              <Table.Td>
                <Can permission={scope.stockEdit}>
                  <Group gap={4} wrap="nowrap" justify="flex-end">
                    <ActionIcon variant="subtle" aria-label={`Change expiry of ${b.batchNo}`} title="Change expiry" onClick={() => setRenew(b)}>
                      <IconCalendarRepeat size={16} />
                    </ActionIcon>
                    <ActionIcon variant="subtle" aria-label={`Change price of ${b.batchNo}`} title="Change unit price / selling price" onClick={() => setPrice(b)}>
                      <IconCurrencyRupee size={16} />
                    </ActionIcon>
                    <ActionIcon variant="subtle" aria-label={`Correct count of ${b.batchNo}`} title="Correct count" onClick={() => setAdjust({ batch: b, kind: 'adjust' })}>
                      <IconAdjustments size={16} />
                    </ActionIcon>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label={`Return ${b.batchNo} to supplier`}
                      title="Return to supplier / write off"
                      onClick={() => setAdjust({ batch: b, kind: 'supplierReturn' })}
                    >
                      <IconTruckReturn size={16} />
                    </ActionIcon>
                  </Group>
                </Can>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {renew && <RenewExpiryModal batch={renew} onClose={() => setRenew(null)} />}
      {price && <PriceModal batch={price} onClose={() => setPrice(null)} />}
      {adjust && <AdjustModal storeId={storeId} batch={adjust.batch} kind={adjust.kind} unit={item.unit} onClose={() => setAdjust(null)} />}
    </Stack>
  )
}

/** Main Drug Store (13-Dec): Change Unit Price (cost) and Change Selling Price (MRP) of a batch. */
function PriceModal({ batch, onClose }: { batch: BatchRow; onClose: () => void }) {
  const save = useChangeBatchPrice()
  const [cost, setCost] = useState<number>(batch.costPaise)
  const [mrp, setMrp] = useState<number>(batch.mrpPaise)
  const [reason, setReason] = useState('')
  const changed = cost !== batch.costPaise || mrp !== batch.mrpPaise
  return (
    <Modal opened onClose={onClose} title={`Change price of batch ${batch.batchNo}`}>
      <Stack>
        <Text size="sm" c="dimmed">
          The unit price is what the store paid (stock value). The selling price is the MRP a patient pays. Both are per unit.
        </Text>
        <Group grow>
          <MoneyInput label="Unit price (cost)" value={cost} onChange={(v) => setCost(v ?? 0)} error={cost > mrp ? 'Above the selling price' : undefined} />
          <MoneyInput label="Selling price (MRP)" value={mrp} onChange={(v) => setMrp(v ?? 0)} />
        </Group>
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Entered as 0 on the GRN, price revision" />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!changed || mrp <= 0 || cost > mrp || reason.trim().length < 3}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { batchId: batch.id, ...(cost !== batch.costPaise ? { costPaise: cost } : {}), ...(mrp !== batch.mrpPaise ? { mrpPaise: mrp } : {}), reason: reason.trim() },
                {
                  onSuccess: () => {
                    notifySaved(`Batch ${batch.batchNo}: price saved.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function RenewExpiryModal({ batch, onClose }: { batch: BatchRow; onClose: () => void }) {
  const save = useRenewExpiry()
  const [expiry, setExpiry] = useState<string | null>(batch.expiry)
  const [reason, setReason] = useState('')
  return (
    <Modal opened onClose={onClose} title={`Change expiry of batch ${batch.batchNo}`}>
      <Stack>
        <Text size="sm" c="dimmed">
          Use when the supplier's corrected label or a re-test extends the expiry. Every unit of this batch in every store changes.
        </Text>
        <DatePickerInput label="New expiry" value={expiry} onChange={(v) => setExpiry(typeof v === 'string' ? v.slice(0, 10) : null)} valueFormat="DD MMM YYYY" />
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!expiry || reason.trim().length < 3}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { batchId: batch.id, expiry: expiry!, reason: reason.trim() },
                {
                  onSuccess: () => {
                    notifySaved(`Batch ${batch.batchNo} now expires ${formatDay(expiry!)}.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function AdjustModal({ storeId, batch, kind, unit, onClose }: { storeId: string; batch: BatchRow; kind: 'adjust' | 'supplierReturn'; unit: string; onClose: () => void }) {
  const save = useAdjustStock()
  const [counted, setCounted] = useState<number | undefined>(kind === 'adjust' ? batch.qty : undefined)
  const [returnQty, setReturnQty] = useState<number | undefined>(batch.qty)
  const [reason, setReason] = useState(kind === 'supplierReturn' && batch.expired ? 'Expired' : '')
  const delta = kind === 'adjust' ? (counted ?? batch.qty) - batch.qty : -(returnQty ?? 0)
  return (
    <Modal opened onClose={onClose} title={kind === 'adjust' ? `Correct the count of batch ${batch.batchNo}` : `Return batch ${batch.batchNo} to the supplier`}>
      <Stack>
        <Text size="sm">
          On record: {batch.qty} {unit}
        </Text>
        {kind === 'adjust' ? (
          <NumberInput label="Counted on the shelf" min={0} allowDecimal={false} value={counted ?? ''} onChange={(v) => setCounted(typeof v === 'number' ? v : undefined)} />
        ) : (
          <NumberInput label="Quantity going back" min={1} max={batch.qty} allowDecimal={false} value={returnQty ?? ''} onChange={(v) => setReturnQty(typeof v === 'number' ? v : undefined)} />
        )}
        {delta !== 0 && (
          <Badge variant="light" color={delta > 0 ? 'teal' : 'red'}>
            {delta > 0 ? '+' : ''}
            {delta} {unit}
          </Badge>
        )}
        <TextInput
          label="Reason"
          withAsterisk
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
          placeholder={kind === 'adjust' ? 'e.g. Physical count, breakage' : 'e.g. Expired, damaged in transit'}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            color={delta < 0 ? 'red' : undefined}
            disabled={delta === 0 || reason.trim().length < 3}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { kind, storeId, reason: reason.trim(), lines: [{ batchId: batch.id, qty: delta }] },
                {
                  onSuccess: (r) => {
                    notifySaved(`${r.docNo} saved.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

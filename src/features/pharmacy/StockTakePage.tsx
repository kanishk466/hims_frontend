import { Alert, Badge, Button, Card, Group, NumberInput, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { IconCheck, IconListCheck } from '@tabler/icons-react'
import { Fragment, useState } from 'react'
import { getItemBatches, getStock } from '@/api/pharmacy'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { StockTake } from '@/types/pharmacy'
import { itemLabel, useScopedStores } from './lib'
import { ReasonModal } from './PurchaseRequestsPage'
import { useCreateStockTake, useDecideStockTake, useStockTakes } from './queries'
import { DateRange, ItemSearch, LocationSelect, StoreSelect } from './shared'
import { useStoreScope } from './storeScope'

type Line = { batchId: string; name: string; batchNo: string; expiry: string; systemQty: number; countedQty: number | null; costPaise: number }

/**
 * Main Drug Store (13-Dec): Stock Take (physical verification) and its approval. The count
 * changes nothing; on approval each batch is set to what was counted.
 */
export function StockTakePage() {
  const scope = useStoreScope()
  const canCount = useCan(scope.stockTakeCreate)
  const canApprove = useCan(scope.stockTakeApprove)
  return (
    <Stack gap="lg">
      <PageHeader title={`${scope.titlePrefix}Stock take`} />
      <Tabs defaultValue={canCount ? 'count' : canApprove ? 'approve' : 'list'} keepMounted={false}>
        <Tabs.List>
          {canCount && <Tabs.Tab value="count">Stock take (count)</Tabs.Tab>}
          {canApprove && <Tabs.Tab value="approve">Physical verification approval</Tabs.Tab>}
          <Tabs.Tab value="list">All stock takes</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="count" pt="md">
          <Count />
        </Tabs.Panel>
        <Tabs.Panel value="approve" pt="md">
          <TakeList pending />
        </Tabs.Panel>
        <Tabs.Panel value="list" pt="md">
          <TakeList />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function Count() {
  const scope = useStoreScope()
  const [storeId, setStoreId] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [loading, setLoading] = useState(false)
  const [remarks, setRemarks] = useState('')
  const [saved, setSaved] = useState<StockTake | null>(null)
  const create = useCreateStockTake()
  const addBatches = async (itemId: string, name: string) => {
    const batches = await getItemBatches(storeId!, itemId)
    setLines((ls) => [
      ...ls,
      ...batches
        .filter((b) => !ls.some((l) => l.batchId === b.id))
        .map((b) => ({ batchId: b.id, name, batchNo: b.batchNo, expiry: b.expiry, systemQty: b.qty, countedQty: null, costPaise: b.costPaise })),
    ])
  }
  const loadAll = async () => {
    setLoading(true)
    try {
      const rows = await getStock({ storeId: storeId! })
      for (const r of rows.slice(0, 300)) await addBatches(r.itemId, r.name)
    } catch (e) {
      showApiError(e)
    } finally {
      setLoading(false)
    }
  }
  const counted = lines.filter((l) => l.countedQty !== null)
  return (
    <Stack>
      {saved && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setSaved(null)}>
          {saved.takeNo} saved with {saved.lines.length} batch{saved.lines.length === 1 ? '' : 'es'}. It changes stock once approved.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Group align="flex-end">
          {scope.storeType ? (
            <StoreSelect
              label="Store counted"
              value={storeId}
              onChange={(v) => {
                setStoreId(v)
                setLines([])
              }}
            />
          ) : (
            <LocationSelect
              label="Store or role counted"
              value={storeId}
              onChange={(v) => {
                setStoreId(v)
                setLines([])
              }}
            />
          )}
          <ItemSearch w={380} disabled={!storeId} label="Add an item's batches" onPick={(d) => void addBatches(d.id, itemLabel(d))} />
          <Button variant="light" leftSection={<IconListCheck size={16} />} disabled={!storeId} loading={loading} onClick={() => void loadAll()}>
            Add every item in stock
          </Button>
        </Group>
      </Card>
      <Card withBorder radius="md">
        <Stack>
          <Table fz="sm" verticalSpacing={6} aria-label="Stock take count">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th>Batch</Table.Th>
                <Table.Th>Expiry</Table.Th>
                <Table.Th ta="right">System</Table.Th>
                <Table.Th w={130}>Counted</Table.Th>
                <Table.Th ta="right">Difference</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!lines.length && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed" ta="center" py="md">
                      Choose the store, then add items to count.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {lines.map((l, i) => {
                const diff = l.countedQty === null ? null : l.countedQty - l.systemQty
                return (
                  <Table.Tr key={l.batchId}>
                    <Table.Td>{l.name}</Table.Td>
                    <Table.Td ff="monospace">{l.batchNo}</Table.Td>
                    <Table.Td>{l.expiry >= '2099-01-01' ? '—' : formatDay(l.expiry)}</Table.Td>
                    <Table.Td ta="right">{l.systemQty}</Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        min={0}
                        allowDecimal={false}
                        value={l.countedQty ?? ''}
                        onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, countedQty: typeof v === 'number' ? v : null } : x)))}
                        aria-label={`Counted quantity of ${l.name} batch ${l.batchNo}`}
                      />
                    </Table.Td>
                    <Table.Td ta="right" c={diff ? (diff < 0 ? 'red' : 'teal') : undefined}>
                      {diff === null ? '' : diff > 0 ? `+${diff}` : diff}
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
          <TextInput label="Remark" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Text size="sm" c="dimmed">
              {counted.length} of {lines.length} counted · {counted.filter((l) => l.countedQty !== l.systemQty).length} different
            </Text>
            <Button
              disabled={!storeId || !counted.length}
              loading={create.isPending}
              onClick={() =>
                create.mutate(
                  { storeId: storeId!, ...(remarks.trim() ? { remarks: remarks.trim() } : {}), lines: counted.map((l) => ({ batchId: l.batchId, countedQty: l.countedQty! })) },
                  {
                    onSuccess: (t) => {
                      setSaved(t)
                      setLines([])
                      setRemarks('')
                      notifySaved(`${t.takeNo} saved for approval.`)
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Save for approval
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

function TakeList({ pending = false }: { pending?: boolean }) {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [status, setStatus] = useState<string | null>(null)
  const { data: all } = useStockTakes(pending ? { status: 'pending' } : { ...range, ...(status ? { status } : {}) })
  const scope = useStoreScope()
  const stores = useScopedStores()
  const data = scope.storeType ? all?.filter((t) => stores?.some((s) => s.id === t.storeId)) : all
  const { data: session } = useSession()
  const decide = useDecideStockTake()
  const [open, setOpen] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<StockTake | null>(null)
  const label = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Rejected' } as const
  const color = { pending: 'yellow', approved: 'teal', rejected: 'red' } as const
  return (
    <Card withBorder radius="md" p={0}>
      {!pending && (
        <Group p="sm" align="flex-end">
          <DateRange from={range.from} to={range.to} onChange={setRange} />
          <Select label="Status" clearable placeholder="Any" w={200} value={status} onChange={setStatus} data={Object.entries(label).map(([value, l]) => ({ value, label: l }))} />
        </Group>
      )}
      <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label={pending ? 'Stock takes waiting for approval' : 'Stock takes'}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Stock take</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Store</Table.Th>
            <Table.Th>Batches</Table.Th>
            <Table.Th>Different</Table.Th>
            <Table.Th ta="right">Difference value</Table.Th>
            <Table.Th>Counted by</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={9}>
                <Text c="dimmed" ta="center" py="md">
                  {pending ? 'Nothing waiting for approval.' : 'No stock takes.'}
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((t) => {
            const diffs = t.lines.filter((l) => l.countedQty !== l.systemQty)
            const own = t.createdBy === session?.user.id
            return (
              <Fragment key={t.id}>
                <Table.Tr onClick={() => setOpen(open === t.id ? null : t.id)} style={{ cursor: 'pointer' }}>
                  <Table.Td ff="monospace">{t.takeNo}</Table.Td>
                  <Table.Td>{formatDateTime(t.createdAt)}</Table.Td>
                  <Table.Td>{t.storeName}</Table.Td>
                  <Table.Td>{t.lines.length}</Table.Td>
                  <Table.Td>{diffs.length}</Table.Td>
                  <Table.Td ta="right">{formatINR(t.lines.reduce((s, l) => s + (l.countedQty - l.systemQty) * l.costPaise, 0))}</Table.Td>
                  <Table.Td>{t.createdByName}</Table.Td>
                  <Table.Td>
                    <Badge size="sm" variant="light" color={color[t.status]}>
                      {label[t.status]}
                    </Badge>
                  </Table.Td>
                  <Table.Td onClick={(e) => e.stopPropagation()}>
                    {pending && t.status === 'pending' && (
                      <Group gap={4} wrap="nowrap" justify="flex-end">
                        <Button
                          size="compact-xs"
                          disabled={own}
                          title={own ? 'Someone else must approve your count' : undefined}
                          loading={decide.isPending}
                          onClick={() =>
                            decide.mutate({ id: t.id, approve: true }, { onSuccess: (r) => notifySaved(`${r.takeNo} approved: stock corrected (${r.docNo}).`), onError: (e) => showApiError(e) })
                          }
                        >
                          Approve
                        </Button>
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => setRejecting(t)}>
                          Reject
                        </Button>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
                {open === t.id && (
                  <Table.Tr>
                    <Table.Td colSpan={9} bg="var(--app-subtle-bg)">
                      <Table fz="xs">
                        <Table.Thead>
                          <Table.Tr>
                            <Table.Th>Item</Table.Th>
                            <Table.Th>Batch</Table.Th>
                            <Table.Th ta="right">System</Table.Th>
                            <Table.Th ta="right">Counted</Table.Th>
                            <Table.Th ta="right">Difference</Table.Th>
                            {t.status === 'approved' && <Table.Th ta="right">Corrected</Table.Th>}
                          </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                          {t.lines.map((l) => (
                            <Table.Tr key={l.batchId}>
                              <Table.Td>{l.name}</Table.Td>
                              <Table.Td>{l.batchNo}</Table.Td>
                              <Table.Td ta="right">{l.systemQty}</Table.Td>
                              <Table.Td ta="right">{l.countedQty}</Table.Td>
                              <Table.Td ta="right">{l.countedQty - l.systemQty}</Table.Td>
                              {t.status === 'approved' && <Table.Td ta="right">{l.appliedDiff ?? 0}</Table.Td>}
                            </Table.Tr>
                          ))}
                        </Table.Tbody>
                      </Table>
                      <Text size="xs" c="dimmed" mt={4}>
                        {t.remarks ? `Remark: ${t.remarks} · ` : ''}
                        {t.decidedByName ? `${label[t.status]} by ${t.decidedByName}` : ''}
                        {t.reason ? ` · ${t.reason}` : ''}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Fragment>
            )
          })}
        </Table.Tbody>
      </Table>
      {rejecting && (
        <ReasonModal
          title={`Reject ${rejecting.takeNo}`}
          loading={decide.isPending}
          onClose={() => setRejecting(null)}
          onDone={(reason) =>
            decide.mutate(
              { id: rejecting.id, approve: false, reason },
              {
                onSuccess: () => {
                  notifySaved(`${rejecting.takeNo} rejected.`)
                  setRejecting(null)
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

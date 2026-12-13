import { ActionIcon, Alert, Badge, Button, Card, Checkbox, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Table, Tabs, Text, TextInput, Textarea } from '@mantine/core'
import { IconCheck, IconTrash, IconX } from '@tabler/icons-react'
import { Fragment, useState } from 'react'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { PR_STATUS_COLORS, PR_STATUS_LABELS, STORE_TYPE_LABELS, type PurchaseRequest, type PurchaseRequestStatus, type StoreType } from '@/types/pharmacy'
import { itemLabel, useDefaultRequestingRole } from './lib'
import { useCancelPurchaseRequest, useCreatePurchaseRequest, useDecidePurchaseRequests, usePurchaseRequests, useStores } from './queries'
import { DateRange, ItemSearch, MyRoleSelect } from './shared'

type Row = { itemId: string; name: string; unit: string; qty: number; estRatePaise: number; remarks: string }

export function PrStatusBadge({ status }: { status: PurchaseRequestStatus }) {
  return (
    <Badge size="sm" variant="light" color={PR_STATUS_COLORS[status]}>
      {PR_STATUS_LABELS[status]}
    </Badge>
  )
}

/** Store type, then the stores of that type. */
function StoreTypeAndStore({ type, onType, storeId, onStore }: { type: StoreType; onType: (t: StoreType) => void; storeId: string | null; onStore: (id: string | null) => void }) {
  const { data: stores } = useStores()
  const ofType = (stores ?? []).filter((s) => (s.storeType ?? 'medical') === type)
  return (
    <>
      <SegmentedControl
        aria-label="Store type"
        value={type}
        onChange={(v) => {
          onType(v as StoreType)
          onStore(null)
        }}
        data={(['medical', 'general'] as const).map((t) => ({ value: t, label: STORE_TYPE_LABELS[t] }))}
      />
      <Select
        label="Store"
        withAsterisk
        data={ofType.map((s) => ({ value: s.id, label: s.name }))}
        value={storeId ?? (ofType.length === 1 ? ofType[0]!.id : null)}
        onChange={onStore}
        w={220}
        placeholder={ofType.length ? 'Choose' : 'No store of this type'}
      />
    </>
  )
}

/**
 * Main Drug Store (13-Dec): Purchase Request. Create a request; approve it at two levels
 * (HOD, then Admin / Purchase), many at once; view every request with its status.
 */
export function PurchaseRequestsPage() {
  const canCreate = useCan('pharmacy.purchaseRequests.create')
  const canHod = useCan('pharmacy.purchaseRequests.approve')
  const canFinal = useCan('pharmacy.purchaseApproval.approve')
  return (
    <Stack gap="lg">
      <PageHeader
        title="Purchase request"
        subtitle="Ask for items to be bought for a store. The HOD approves first, then Admin / Purchase. Approved requests go on a purchase order or straight to a GRN."
      />
      <Tabs defaultValue={canCreate ? 'new' : canHod || canFinal ? 'approve' : 'all'} keepMounted={false}>
        <Tabs.List>
          {canCreate && <Tabs.Tab value="new">Create purchase request</Tabs.Tab>}
          {(canHod || canFinal) && <Tabs.Tab value="approve">PR approval</Tabs.Tab>}
          <Tabs.Tab value="all">View purchase requests</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="new" pt="md">
          <NewRequest />
        </Tabs.Panel>
        <Tabs.Panel value="approve" pt="md">
          <Stack>
            {canHod && <ApprovalList level="hod" />}
            {canFinal && <ApprovalList level="final" />}
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="all" pt="md">
          <AllRequests />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function NewRequest() {
  const [type, setType] = useState<StoreType>('medical')
  const [storeId, setStoreId] = useState<string | null>(null)
  const { data: stores } = useStores()
  const ofType = (stores ?? []).filter((s) => (s.storeType ?? 'medical') === type)
  const store = storeId ?? (ofType.length === 1 ? ofType[0]!.id : null)
  const defaultRole = useDefaultRequestingRole()
  const [pickedRole, setRoleId] = useState<string | null>(null)
  const roleId = pickedRole ?? defaultRole
  const [rows, setRows] = useState<Row[]>([])
  const [remarks, setRemarks] = useState('')
  const [saved, setSaved] = useState<PurchaseRequest | null>(null)
  const create = useCreatePurchaseRequest()
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const total = rows.reduce((s, r) => s + r.qty * r.estRatePaise, 0)
  const ready = !!store && !!roleId && rows.length > 0 && rows.every((r) => r.qty > 0)
  return (
    <Stack>
      {saved && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setSaved(null)}>
          {saved.prNo} sent to the HOD for approval.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Group align="flex-end">
          <StoreTypeAndStore type={type} onType={setType} storeId={store} onStore={setStoreId} />
          <MyRoleSelect value={roleId} onChange={setRoleId} />
        </Group>
      </Card>
      <Card withBorder radius="md">
        <Stack>
          <ItemSearch
            w={420}
            onPick={(d) => {
              if (rows.some((r) => r.itemId === d.id)) return
              setRows((rs) => [...rs, { itemId: d.id, name: itemLabel(d), unit: d.unit, qty: 0, estRatePaise: 0, remarks: '' }])
            }}
          />
          <Table fz="sm" verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th w={110}>Quantity</Table.Th>
                <Table.Th w={130}>Estimated rate</Table.Th>
                <Table.Th ta="right">Value</Table.Th>
                <Table.Th>Remark</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed" ta="center" py="md">
                      Add the items needed.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {rows.map((r, i) => (
                <Table.Tr key={r.itemId}>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {r.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      in {r.unit}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <NumberInput size="xs" min={0} allowDecimal={false} value={r.qty || ''} onChange={(v) => set(i, { qty: typeof v === 'number' ? v : 0 })} aria-label={`Quantity of ${r.name}`} />
                  </Table.Td>
                  <Table.Td>
                    <MoneyInput size="xs" value={r.estRatePaise || undefined} onChange={(v) => set(i, { estRatePaise: v ?? 0 })} aria-label={`Estimated rate of ${r.name}`} />
                  </Table.Td>
                  <Table.Td ta="right">{formatINR(r.qty * r.estRatePaise)}</Table.Td>
                  <Table.Td>
                    <TextInput size="xs" value={r.remarks} onChange={(e) => set(i, { remarks: e.currentTarget.value })} aria-label={`Remark for ${r.name}`} />
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove ${r.name}`}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Textarea label="Remark" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} autosize minRows={1} />
          <Group justify="flex-end">
            <Text fw={700}>Estimated {formatINR(total)}</Text>
            <Button
              disabled={!ready}
              loading={create.isPending}
              onClick={() =>
                create.mutate(
                  {
                    storeId: store!,
                    requestedByRoleId: roleId!,
                    ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
                    lines: rows.map((r) => ({ itemId: r.itemId, qty: r.qty, estRatePaise: r.estRatePaise, ...(r.remarks.trim() ? { remarks: r.remarks.trim() } : {}) })),
                  },
                  {
                    onSuccess: (pr) => {
                      setSaved(pr)
                      notifySaved(`${pr.prNo} saved.`)
                      setRows([])
                      setRemarks('')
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
      </Card>
    </Stack>
  )
}

/** Requests waiting at one level: tick many and approve or reject together. */
function ApprovalList({ level }: { level: 'hod' | 'final' }) {
  const [type, setType] = useState<StoreType | 'all'>('all')
  const { data } = usePurchaseRequests({ status: level === 'hod' ? 'pending' : 'hodApproved', ...(type !== 'all' ? { storeType: type } : {}) })
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const [qty, setQty] = useState<Record<string, Record<number, number>>>({})
  const [rejecting, setRejecting] = useState(false)
  const decide = useDecidePurchaseRequests()
  const rows = data ?? []
  const ids = [...picked].filter((id) => rows.some((r) => r.id === id))
  const run = (approve: boolean, list: string[], reason?: string, lines?: { index: number; qty: number }[]) =>
    decide.mutate(
      { ids: list, approve, ...(reason ? { reason } : {}), ...(lines?.length ? { lines } : {}) },
      {
        onSuccess: (done) => {
          notifySaved(`${done.map((d) => d.prNo).join(', ')} ${approve ? 'approved' : 'rejected'}.`)
          setPicked(new Set())
          setRejecting(false)
        },
        onError: (e) => showApiError(e),
      },
    )
  const title = level === 'hod' ? 'Waiting for HOD approval' : 'Waiting for final approval (Admin / Purchase)'
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" justify="space-between">
        <Group>
          <Text fw={600}>{title}</Text>
          <Badge variant="light">{rows.length}</Badge>
        </Group>
        <Group>
          <SegmentedControl
            size="xs"
            aria-label={`${title}: store type`}
            value={type}
            onChange={(v) => setType(v as StoreType | 'all')}
            data={[
              { value: 'all', label: 'All' },
              { value: 'medical', label: 'Medical store' },
              { value: 'general', label: 'General store' },
            ]}
          />
          <Button size="xs" color="red" variant="light" leftSection={<IconX size={14} />} disabled={!ids.length} onClick={() => setRejecting(true)}>
            Reject ({ids.length})
          </Button>
          <Button size="xs" leftSection={<IconCheck size={14} />} disabled={!ids.length} loading={decide.isPending} onClick={() => run(true, ids)}>
            Approve ({ids.length})
          </Button>
        </Group>
      </Group>
      <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label={title}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={40}>
              <Checkbox
                aria-label={`Select all: ${title}`}
                checked={rows.length > 0 && ids.length === rows.length}
                indeterminate={ids.length > 0 && ids.length < rows.length}
                onChange={(e) => setPicked(e.currentTarget.checked ? new Set(rows.map((r) => r.id)) : new Set())}
              />
            </Table.Th>
            <Table.Th>Request</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Store</Table.Th>
            <Table.Th>Asked by</Table.Th>
            <Table.Th>Items</Table.Th>
            <Table.Th ta="right">Estimated</Table.Th>
            {level === 'final' && <Table.Th>HOD</Table.Th>}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!rows.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" py="md">
                  Nothing waiting.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {rows.map((r) => (
            <Fragment key={r.id}>
              <Table.Tr>
                <Table.Td>
                  <Checkbox
                    aria-label={`Select ${r.prNo}`}
                    checked={picked.has(r.id)}
                    onChange={(e) => {
                      const next = new Set(picked)
                      if (e.currentTarget.checked) next.add(r.id)
                      else next.delete(r.id)
                      setPicked(next)
                    }}
                  />
                </Table.Td>
                <Table.Td ff="monospace" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  {r.prNo}
                </Table.Td>
                <Table.Td>{formatDateTime(r.createdAt)}</Table.Td>
                <Table.Td>
                  {r.storeName}
                  <Text size="xs" c="dimmed">
                    {STORE_TYPE_LABELS[r.storeType]}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {r.requestedByRoleName}
                  <Text size="xs" c="dimmed">
                    {r.createdByName}
                  </Text>
                </Table.Td>
                <Table.Td>{r.lines.length}</Table.Td>
                <Table.Td ta="right">{formatINR(r.estTotalPaise)}</Table.Td>
                {level === 'final' && <Table.Td>{r.hodByName}</Table.Td>}
              </Table.Tr>
              {open === r.id && (
                <Table.Tr>
                  <Table.Td colSpan={8} bg="var(--app-subtle-bg)">
                    <Stack gap={6}>
                      {r.lines.map((l, i) => (
                        <Group key={i} gap="sm">
                          <Text size="sm" w={260}>
                            {l.name}
                          </Text>
                          <Text size="sm" c="dimmed" w={160}>
                            asked {l.qty} {l.unit} @ {formatINR(l.estRatePaise)}
                          </Text>
                          {level === 'final' && (
                            <NumberInput
                              size="xs"
                              w={110}
                              min={0}
                              max={l.qty}
                              allowDecimal={false}
                              value={qty[r.id]?.[i] ?? l.qty}
                              onChange={(v) => setQty({ ...qty, [r.id]: { ...qty[r.id], [i]: typeof v === 'number' ? v : 0 } })}
                              aria-label={`Approve quantity of ${l.name}`}
                            />
                          )}
                          {l.remarks && (
                            <Text size="xs" c="dimmed">
                              {l.remarks}
                            </Text>
                          )}
                        </Group>
                      ))}
                      {r.remarks && <Text size="xs">Remark: {r.remarks}</Text>}
                      {level === 'final' && (
                        <Group>
                          <Button
                            size="xs"
                            onClick={() =>
                              run(
                                true,
                                [r.id],
                                undefined,
                                Object.entries(qty[r.id] ?? {}).map(([index, q]) => ({ index: Number(index), qty: q })),
                              )
                            }
                          >
                            Approve {r.prNo} with these quantities
                          </Button>
                        </Group>
                      )}
                    </Stack>
                  </Table.Td>
                </Table.Tr>
              )}
            </Fragment>
          ))}
        </Table.Tbody>
      </Table>
      {rejecting && (
        <ReasonModal title={`Reject ${ids.length} request${ids.length === 1 ? '' : 's'}`} loading={decide.isPending} onClose={() => setRejecting(false)} onDone={(reason) => run(false, ids, reason)} />
      )}
    </Card>
  )
}

export function ReasonModal({ title, label = 'Reason', loading, onClose, onDone }: { title: string; label?: string; loading?: boolean; onClose: () => void; onDone: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Modal opened onClose={onClose} title={title}>
      <Stack>
        <TextInput label={label} withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button color="red" disabled={reason.trim().length < 3} loading={loading} onClick={() => onDone(reason.trim())}>
            Confirm
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function AllRequests() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [status, setStatus] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const { data } = usePurchaseRequests({ ...range, ...(status ? { status } : {}), ...(q.trim() ? { q: q.trim() } : {}) })
  const [open, setOpen] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<PurchaseRequest | null>(null)
  const cancel = useCancelPurchaseRequest()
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
          data={(Object.keys(PR_STATUS_LABELS) as PurchaseRequestStatus[]).map((s) => ({ value: s, label: PR_STATUS_LABELS[s] }))}
        />
        <TextInput label="PR number" value={q} onChange={(e) => setQ(e.currentTarget.value)} w={180} />
        <Group gap={6} ml="auto">
          {(Object.keys(PR_STATUS_LABELS) as PurchaseRequestStatus[]).map((s) => (
            <PrStatusBadge key={s} status={s} />
          ))}
        </Group>
      </Group>
      <Table fz="sm" verticalSpacing={6} highlightOnHover aria-label="Purchase requests">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Request</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Store</Table.Th>
            <Table.Th>Asked by</Table.Th>
            <Table.Th>Items</Table.Th>
            <Table.Th ta="right">Estimated</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" py="md">
                  No purchase requests.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((r) => (
            <Fragment key={r.id}>
              <Table.Tr onClick={() => setOpen(open === r.id ? null : r.id)} style={{ cursor: 'pointer' }}>
                <Table.Td ff="monospace">{r.prNo}</Table.Td>
                <Table.Td>{formatDateTime(r.createdAt)}</Table.Td>
                <Table.Td>
                  {r.storeName}
                  <Text size="xs" c="dimmed">
                    {STORE_TYPE_LABELS[r.storeType]}
                  </Text>
                </Table.Td>
                <Table.Td>{r.requestedByRoleName}</Table.Td>
                <Table.Td>{r.lines.length}</Table.Td>
                <Table.Td ta="right">{formatINR(r.estTotalPaise)}</Table.Td>
                <Table.Td>
                  <PrStatusBadge status={r.status} />
                </Table.Td>
                <Table.Td onClick={(e) => e.stopPropagation()}>
                  {['pending', 'hodApproved', 'approved'].includes(r.status) && !r.lines.some((l) => l.orderedQty || l.receivedQty) && (
                    <Can permission="pharmacy.purchaseRequests.cancel">
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => setCancelling(r)}>
                        Cancel
                      </Button>
                    </Can>
                  )}
                </Table.Td>
              </Table.Tr>
              {open === r.id && (
                <Table.Tr>
                  <Table.Td colSpan={8} bg="var(--app-subtle-bg)">
                    <Table fz="xs">
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>Item</Table.Th>
                          <Table.Th ta="right">Asked</Table.Th>
                          <Table.Th ta="right">Approved</Table.Th>
                          <Table.Th ta="right">Ordered</Table.Th>
                          <Table.Th ta="right">Received</Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {r.lines.map((l, i) => (
                          <Table.Tr key={i}>
                            <Table.Td>{l.name}</Table.Td>
                            <Table.Td ta="right">{l.qty}</Table.Td>
                            <Table.Td ta="right">{l.approvedQty ?? '—'}</Table.Td>
                            <Table.Td ta="right">{l.orderedQty || '—'}</Table.Td>
                            <Table.Td ta="right">{l.receivedQty || '—'}</Table.Td>
                          </Table.Tr>
                        ))}
                      </Table.Tbody>
                    </Table>
                    <Text size="xs" c="dimmed" mt={4}>
                      Raised by {r.createdByName}
                      {r.hodByName ? ` · HOD: ${r.hodByName}` : ''}
                      {r.approvedByName ? ` · Final: ${r.approvedByName}` : ''}
                      {r.reason ? ` · ${r.reason}` : ''}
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
          title={`Cancel ${cancelling.prNo}`}
          loading={cancel.isPending}
          onClose={() => setCancelling(null)}
          onDone={(reason) =>
            cancel.mutate(
              { id: cancelling.id, reason },
              {
                onSuccess: () => {
                  notifySaved(`${cancelling.prNo} cancelled.`)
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

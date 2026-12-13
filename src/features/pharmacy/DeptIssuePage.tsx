import { Alert, Badge, Button, Card, Group, Modal, NumberInput, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { IconArrowBackUp, IconCheck, IconPackageExport } from '@tabler/icons-react'
import { useState } from 'react'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import type { Requisition } from '@/types/pharmacy'
import {
  useCancelReturnRequest,
  useCreateReturnRequest,
  useDecideReturnRequest,
  useDeptReturn,
  useDeptReturns,
  useDirectIssue,
  useIssueRequisition,
  useItemBatches,
  useRequisitions,
  useReturnRequests,
  useStock,
} from './queries'
import { RequisitionTable } from './RequisitionsPage'
import { itemLabel, useDefaultRequestingRole, useStoreChoice } from './lib'
import { ReasonModal } from './PurchaseRequestsPage'
import { DateRange, ItemSearch, LocationSelect, MyRoleSelect, StoreSelect } from './shared'

/** Issue items to roles (10-Dec; role-wise 12-Dec): a store sends approved requisitions; roles return what they don't use. */
export function DeptIssuePage() {
  return (
    <Stack gap="lg">
      <PageHeader
        title="Issue to role"
        subtitle="Send approved requisitions (indents) from a store, earliest expiry first, or issue directly without one. Unused items come back as a return from the role."
      />
      <Tabs defaultValue="issue" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="issue">To issue</Tabs.Tab>
          <Can permission="pharmacy.deptIssue.create">
            <Tabs.Tab value="direct">Direct issue</Tabs.Tab>
          </Can>
          <Can permission={['pharmacy.deptIssue.create', 'pharmacy.requisitions.create']}>
            <Tabs.Tab value="return">Return from role</Tabs.Tab>
          </Can>
          <Can permission={['pharmacy.returnRequests.view', 'pharmacy.returnRequests.approve']}>
            <Tabs.Tab value="returnRequests">Return requests</Tabs.Tab>
          </Can>
          <Tabs.Tab value="returns">Returns received</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="issue" pt="md">
          <ToIssue />
        </Tabs.Panel>
        <Tabs.Panel value="direct" pt="md">
          <DirectIssue />
        </Tabs.Panel>
        <Tabs.Panel value="returnRequests" pt="md">
          <ReturnRequestList />
        </Tabs.Panel>
        <Tabs.Panel value="return" pt="md">
          <NewDeptReturn />
        </Tabs.Panel>
        <Tabs.Panel value="returns" pt="md">
          <ReturnsReceived />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function ToIssue() {
  const { data } = useRequisitions({ status: 'approved,partial' })
  const canIssue = useCan('pharmacy.deptIssue.create')
  const [issuing, setIssuing] = useState<Requisition | null>(null)
  const rows = [...(data ?? [])].sort((a, b) => Number(b.priority === 'urgent') - Number(a.priority === 'urgent') || a.createdAt.localeCompare(b.createdAt))
  return (
    <Card withBorder radius="md" p={0}>
      <RequisitionTable
        rows={rows}
        actions={(r) =>
          canIssue && (
            <Button size="xs" leftSection={<IconPackageExport size={14} />} onClick={() => setIssuing(r)}>
              Issue
            </Button>
          )
        }
      />
      {issuing && <IssueModal req={issuing} onClose={() => setIssuing(null)} />}
    </Card>
  )
}

function IssueModal({ req, onClose }: { req: Requisition; onClose: () => void }) {
  const issue = useIssueRequisition()
  const { data: stock } = useStock({ storeId: req.storeId, includeZero: true })
  const left = (l: Requisition['lines'][number]) => (l.approvedQty ?? 0) - l.issuedQty
  const inStock = (itemId: string) => stock?.find((s) => s.itemId === itemId)?.qty ?? 0
  const [qty, setQty] = useState<Record<string, number | undefined>>({})
  const valueOf = (l: Requisition['lines'][number]) => (l.itemId in qty ? (qty[l.itemId] ?? 0) : Math.min(left(l), inStock(l.itemId)))
  const lines = req.lines.filter((l) => left(l) > 0).map((l) => ({ itemId: l.itemId, qty: valueOf(l) }))
  return (
    <Modal opened onClose={onClose} title={`Issue ${req.reqNo} to ${req.departmentName}`} size="lg">
      <Stack>
        <Table fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th>Still to issue</Table.Th>
              <Table.Th>In {req.storeName}</Table.Th>
              <Table.Th w={120}>Issue now</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {req.lines
              .filter((l) => left(l) > 0)
              .map((l) => (
                <Table.Tr key={l.itemId}>
                  <Table.Td>{l.name}</Table.Td>
                  <Table.Td>
                    {left(l)} {l.unit}
                  </Table.Td>
                  <Table.Td c={inStock(l.itemId) < left(l) ? 'orange' : undefined}>{inStock(l.itemId)}</Table.Td>
                  <Table.Td>
                    <NumberInput
                      size="xs"
                      min={0}
                      max={left(l)}
                      allowDecimal={false}
                      value={l.itemId in qty ? (qty[l.itemId] ?? '') : valueOf(l)}
                      onChange={(v) => setQty((q) => ({ ...q, [l.itemId]: typeof v === 'number' ? Math.min(left(l), v) : undefined }))}
                      aria-label={`Issue quantity of ${l.name}`}
                    />
                  </Table.Td>
                </Table.Tr>
              ))}
          </Table.Tbody>
        </Table>
        <Text size="xs" c="dimmed">
          Batches are picked earliest expiry first; expired stock is never issued. Whatever is left stays open for a later issue.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={lines.every((l) => l.qty === 0)}
            loading={issue.isPending}
            onClick={() =>
              issue.mutate(
                { id: req.id, lines: lines.filter((l) => l.qty > 0) },
                {
                  onSuccess: (r) => {
                    notifySaved(`${r.reqNo}: ${r.status === 'issued' ? 'issued in full' : 'issued in part'}.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Issue
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** A role sends unused items back to a store (used from both sides). */
/**
 * Return from a role. asRequest (Main Drug Store, 13-Dec — Department Return Requisition): the
 * role asks, and nothing moves until the store approves on Issue to role → Return requests.
 */
export function NewDeptReturn({ asRequest = false }: { asRequest?: boolean }) {
  const [storeId, setStoreId] = useStoreChoice()
  const defaultRole = useDefaultRequestingRole()
  const [pickedDept, setDepartmentId] = useState<string | null>(null)
  const departmentId = pickedDept ?? (asRequest ? defaultRole : null)
  const { data: stock } = useStock({ storeId: departmentId })
  const [itemId, setItemId] = useState<string | null>(null)
  const { data: batches } = useItemBatches(departmentId, itemId)
  const [lines, setLines] = useState<{ batchId: string; label: string; qty: number; max: number }[]>([])
  const [reason, setReason] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const save = useDeptReturn()
  const request = useCreateReturnRequest()
  return (
    <Stack>
      {done && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setDone(null)}>
          {asRequest ? `${done} sent: the items go back when the store approves.` : `${done} saved: the items are back in the pharmacy.`}
        </Alert>
      )}
      <Card withBorder radius="md">
        <Stack>
          <Group align="flex-end">
            {asRequest ? (
              <MyRoleSelect
                label="Returning role"
                value={departmentId}
                onChange={(v) => {
                  setDepartmentId(v)
                  setLines([])
                  setItemId(null)
                }}
              />
            ) : (
              <LocationSelect
                label="Returning role"
                value={departmentId}
                onChange={(v) => {
                  setDepartmentId(v)
                  setLines([])
                  setItemId(null)
                }}
                onlyDepartments
              />
            )}
            <StoreSelect label="Back to store" value={storeId} onChange={setStoreId} />
          </Group>
          {departmentId && (
            <Group align="flex-end">
              <SelectItemInDept rows={(stock ?? []).map((s) => ({ value: s.itemId, label: `${s.name} · ${s.qty} ${s.unit}` }))} value={itemId} onChange={setItemId} />
            </Group>
          )}
          {itemId && (
            <Table fz="sm">
              <Table.Tbody>
                {(batches ?? []).map((b) => (
                  <Table.Tr key={b.id}>
                    <Table.Td>
                      Batch {b.batchNo} · exp {formatDay(b.expiry)} · {b.qty} held
                    </Table.Td>
                    <Table.Td w={120}>
                      <Button
                        size="xs"
                        variant="light"
                        disabled={lines.some((l) => l.batchId === b.id)}
                        onClick={() => setLines((ls) => [...ls, { batchId: b.id, label: `${stock?.find((s) => s.itemId === itemId)?.name ?? ''} · ${b.batchNo}`, qty: b.qty, max: b.qty }])}
                      >
                        Add
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          {lines.length > 0 && (
            <Table fz="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Returning</Table.Th>
                  <Table.Th w={120}>Quantity</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lines.map((l, i) => (
                  <Table.Tr key={l.batchId}>
                    <Table.Td>{l.label}</Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        min={0}
                        max={l.max}
                        allowDecimal={false}
                        value={l.qty}
                        onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: Math.min(l.max, typeof v === 'number' ? v : 0) } : x)))}
                        aria-label={`Return quantity of ${l.label}`}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Not needed, patient discharged" />
          <Group justify="flex-end">
            <Button
              leftSection={<IconArrowBackUp size={16} />}
              disabled={!storeId || !departmentId || !lines.some((l) => l.qty > 0) || reason.trim().length < 3}
              loading={save.isPending || request.isPending}
              onClick={() => {
                const picked = lines.filter((l) => l.qty > 0).map((l) => ({ batchId: l.batchId, qty: l.qty }))
                const ok = (no: string) => {
                  setDone(no)
                  setLines([])
                  setReason('')
                  notifySaved(`${no} saved.`)
                }
                if (asRequest)
                  request.mutate({ fromRoleId: departmentId!, storeId: storeId!, reason: reason.trim(), lines: picked }, { onSuccess: (r) => ok(r.reqNo), onError: (e) => showApiError(e) })
                else save.mutate({ departmentId: departmentId!, storeId: storeId!, reason: reason.trim(), lines: picked }, { onSuccess: (r) => ok(r.docNo), onError: (e) => showApiError(e) })
              }}
            >
              {asRequest ? 'Send return request' : 'Return to pharmacy'}
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

function SelectItemInDept({ rows, value, onChange }: { rows: { value: string; label: string }[]; value: string | null; onChange: (v: string | null) => void }) {
  return <Select label="Item held by the role" searchable data={rows} value={value} onChange={onChange} w={380} nothingFoundMessage="This role holds no stock" />
}

function ReturnsReceived() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const { data } = useDeptReturns(range)
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm">
        <DateRange from={range.from} to={range.to} onChange={setRange} />
      </Group>
      <Table fz="sm" verticalSpacing={6}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Document</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>From</Table.Th>
            <Table.Th>Items</Table.Th>
            <Table.Th>Reason</Table.Th>
            <Table.Th>By</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={6}>
                <Text c="dimmed" ta="center" py="lg">
                  No returns from roles in this period.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((r) => (
            <Table.Tr key={r.docNo}>
              <Table.Td ff="monospace">{r.docNo}</Table.Td>
              <Table.Td>{formatDateTime(r.at)}</Table.Td>
              <Table.Td>
                {r.departmentName} → {r.storeName}
              </Table.Td>
              <Table.Td>{r.items.map((i) => `${i.name} (${i.batchNo}) × ${i.qty}`).join(', ')}</Table.Td>
              <Table.Td>{r.reason}</Table.Td>
              <Table.Td>{r.byName}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  )
}

/** Direct issue (Main Drug Store, 13-Dec): issue to a role without an indent. */
function DirectIssue() {
  const [storeId, setStoreId] = useStoreChoice()
  const [departmentId, setDepartmentId] = useState<string | null>(null)
  const [lines, setLines] = useState<{ itemId: string; name: string; unit: string; qty: number }[]>([])
  const [note, setNote] = useState('')
  const [done, setDone] = useState<Requisition | null>(null)
  const issue = useDirectIssue()
  return (
    <Stack>
      {done && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setDone(null)}>
          {done.reqNo}: issued to {done.departmentName}.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Stack>
          <Group align="flex-end">
            <StoreSelect label="From store" value={storeId} onChange={setStoreId} />
            <LocationSelect label="Issue to role" value={departmentId} onChange={setDepartmentId} exclude={storeId} />
          </Group>
          <ItemSearch
            w={420}
            onPick={(d) => {
              if (!lines.some((l) => l.itemId === d.id)) setLines((ls) => [...ls, { itemId: d.id, name: itemLabel(d), unit: d.unit, qty: 0 }])
            }}
          />
          {lines.length > 0 && (
            <Table fz="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Item</Table.Th>
                  <Table.Th w={140}>Issue quantity</Table.Th>
                  <Table.Th w={60} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lines.map((l, i) => (
                  <Table.Tr key={l.itemId}>
                    <Table.Td>
                      {l.name}
                      <Text size="xs" c="dimmed">
                        in {l.unit}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        min={0}
                        allowDecimal={false}
                        value={l.qty || ''}
                        onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: typeof v === 'number' ? v : 0 } : x)))}
                        aria-label={`Issue quantity of ${l.name}`}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                        Remove
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          <TextInput label="Note" value={note} onChange={(e) => setNote(e.currentTarget.value)} placeholder="e.g. Emergency, no indent" />
          <Group justify="flex-end">
            <Text size="sm" c="dimmed">
              Earliest expiry first. Only stock on hand can be issued.
            </Text>
            <Button
              leftSection={<IconPackageExport size={16} />}
              disabled={!storeId || !departmentId || !lines.length || lines.some((l) => l.qty <= 0)}
              loading={issue.isPending}
              onClick={() =>
                issue.mutate(
                  { storeId: storeId!, departmentId: departmentId!, ...(note.trim() ? { note: note.trim() } : {}), lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty })) },
                  {
                    onSuccess: (r) => {
                      setDone(r)
                      setLines([])
                      setNote('')
                      notifySaved(`${r.reqNo} issued.`)
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Issue
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

/** Department return requisitions (Main Drug Store, 13-Dec): the store approves and the items come back. */
export function ReturnRequestList({ mine = false }: { mine?: boolean }) {
  const today = todayIST()
  const [status, setStatus] = useState<string | null>('pending')
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const { data } = useReturnRequests({ ...(status ? { status } : {}), ...(status === 'pending' ? {} : range) })
  const decide = useDecideReturnRequest()
  const cancel = useCancelReturnRequest()
  const canApprove = useCan('pharmacy.returnRequests.approve') && !mine
  const canCreate = useCan('pharmacy.returnRequests.create')
  const [rejecting, setRejecting] = useState<string | null>(null)
  const label = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' } as const
  const color = { pending: 'yellow', approved: 'teal', rejected: 'red', cancelled: 'gray' } as const
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" align="flex-end">
        <Select label="Status" w={160} clearable placeholder="Any" value={status} onChange={setStatus} data={Object.entries(label).map(([value, l]) => ({ value, label: l }))} />
        {status !== 'pending' && <DateRange from={range.from} to={range.to} onChange={setRange} />}
      </Group>
      <Table fz="sm" verticalSpacing={6} aria-label="Return requests">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Request</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>From role</Table.Th>
            <Table.Th>To store</Table.Th>
            <Table.Th>Items</Table.Th>
            <Table.Th>Reason</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" py="md">
                  No return requests.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td ff="monospace">{r.reqNo}</Table.Td>
              <Table.Td>{formatDateTime(r.createdAt)}</Table.Td>
              <Table.Td>{r.fromRoleName}</Table.Td>
              <Table.Td>{r.storeName}</Table.Td>
              <Table.Td>
                {r.lines.map((l) => (
                  <Text key={l.batchId} size="xs">
                    {l.name} · {l.batchNo} · {l.qty}
                  </Text>
                ))}
              </Table.Td>
              <Table.Td>{r.reason}</Table.Td>
              <Table.Td>
                <Badge size="sm" variant="light" color={color[r.status]}>
                  {label[r.status]}
                </Badge>
              </Table.Td>
              <Table.Td>
                {r.status === 'pending' && (
                  <Group gap={4} wrap="nowrap" justify="flex-end">
                    {canApprove && (
                      <>
                        <Button
                          size="compact-xs"
                          loading={decide.isPending}
                          onClick={() => decide.mutate({ id: r.id, approve: true }, { onSuccess: () => notifySaved(`${r.reqNo} approved: items back in stock.`), onError: (e) => showApiError(e) })}
                        >
                          Approve
                        </Button>
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => setRejecting(r.id)}>
                          Reject
                        </Button>
                      </>
                    )}
                    {mine && canCreate && (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="red"
                        onClick={() => cancel.mutate(r.id, { onSuccess: () => notifySaved(`${r.reqNo} cancelled.`), onError: (e) => showApiError(e) })}
                      >
                        Cancel
                      </Button>
                    )}
                  </Group>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {rejecting && (
        <ReasonModal
          title="Reject the return request"
          loading={decide.isPending}
          onClose={() => setRejecting(null)}
          onDone={(reason) =>
            decide.mutate(
              { id: rejecting, approve: false, reason },
              {
                onSuccess: () => {
                  notifySaved('Return request rejected.')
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

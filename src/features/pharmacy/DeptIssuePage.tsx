import { Alert, Button, Card, Group, Modal, NumberInput, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { IconArrowBackUp, IconCheck, IconPackageExport } from '@tabler/icons-react'
import { useState } from 'react'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import type { Requisition } from '@/types/pharmacy'
import { useDeptReturn, useDeptReturns, useIssueRequisition, useItemBatches, useRequisitions, useStock } from './queries'
import { RequisitionTable } from './RequisitionsPage'
import { useStoreChoice } from './lib'
import { DateRange, LocationSelect, StoreSelect } from './shared'

/** Issue items to department (10-Dec): the pharmacy sends approved requisitions; departments return what they don't use. */
export function DeptIssuePage() {
  return (
    <Stack gap="lg">
      <PageHeader title="Issue to department" subtitle="Send approved requisitions from the pharmacy, earliest expiry first. Unused items come back as a department return." />
      <Tabs defaultValue="issue" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="issue">To issue</Tabs.Tab>
          <Can permission={['pharmacy.deptIssue.create', 'pharmacy.requisitions.create']}>
            <Tabs.Tab value="return">Department return</Tabs.Tab>
          </Can>
          <Tabs.Tab value="returns">Returns received</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="issue" pt="md">
          <ToIssue />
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

/** A department sends unused items back (used from both the pharmacy and the department side). */
export function NewDeptReturn() {
  const [storeId, setStoreId] = useStoreChoice()
  const [departmentId, setDepartmentId] = useState<string | null>(null)
  const { data: stock } = useStock({ storeId: departmentId })
  const [itemId, setItemId] = useState<string | null>(null)
  const { data: batches } = useItemBatches(departmentId, itemId)
  const [lines, setLines] = useState<{ batchId: string; label: string; qty: number; max: number }[]>([])
  const [reason, setReason] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const save = useDeptReturn()
  return (
    <Stack>
      {done && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setDone(null)}>
          {done} saved: the items are back in the pharmacy.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Stack>
          <Group align="flex-end">
            <LocationSelect
              label="Returning department"
              value={departmentId}
              onChange={(v) => {
                setDepartmentId(v)
                setLines([])
                setItemId(null)
              }}
              onlyDepartments
            />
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
              loading={save.isPending}
              onClick={() =>
                save.mutate(
                  { departmentId: departmentId!, storeId: storeId!, reason: reason.trim(), lines: lines.filter((l) => l.qty > 0).map((l) => ({ batchId: l.batchId, qty: l.qty })) },
                  {
                    onSuccess: (r) => {
                      setDone(r.docNo)
                      setLines([])
                      setReason('')
                      notifySaved(`${r.docNo} saved.`)
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Return to pharmacy
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

function SelectItemInDept({ rows, value, onChange }: { rows: { value: string; label: string }[]; value: string | null; onChange: (v: string | null) => void }) {
  return <Select label="Item held by the department" searchable data={rows} value={value} onChange={onChange} w={380} nothingFoundMessage="The department holds no stock" />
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
                  No department returns in this period.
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

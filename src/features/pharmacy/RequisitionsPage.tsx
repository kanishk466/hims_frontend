import { ActionIcon, Alert, Badge, Button, Card, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core'
import { IconCheck, IconTrash, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { Can } from '@/auth/Can'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import type { Requisition } from '@/types/pharmacy'
import { NewDeptReturn, ReturnRequestList } from './DeptIssuePage'
import { useCancelRequisition, useCreateRequisition, useDecideRequisition, useRequisitions, useStores } from './queries'
import { useStoreScope } from './storeScope'
import { itemLabel, useScopedStores, useStoreChoice } from './lib'
import { useDefaultRequestingRole } from './lib'
import { DateRange, ItemSearch, MyRoleSelect, RequisitionStatusBadge, StoreSelect } from './shared'

/** Requisitions (10-Dec; role-wise 12-Dec): a role asks a pharmacy store for items; an approver passes it. */
export function RequisitionsPage() {
  const scope = useStoreScope()
  // Optical (21-Dec): the optical menu's "Internal requisition" asks the main store, returns stay with the pharmacy.
  const optical = !!scope.storeType
  return (
    <Stack gap="lg">
      <PageHeader title={optical ? 'Optical internal requisition' : 'Requisitions'} />
      <Tabs defaultValue="list" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="list">{optical ? 'Requisition status' : 'Requisitions'}</Tabs.Tab>
          <Can permission={scope.requisitionCreate}>
            <Tabs.Tab value="new">{optical ? 'Create requisition' : 'New requisition'}</Tabs.Tab>
            {!optical && <Tabs.Tab value="return">Return to pharmacy</Tabs.Tab>}
          </Can>
          {!optical && (
            <Can permission="pharmacy.returnRequests.create">
              <Tabs.Tab value="returnRequest">Return requisition</Tabs.Tab>
            </Can>
          )}
        </Tabs.List>
        <Tabs.Panel value="returnRequest" pt="md">
          <Stack>
            <NewDeptReturn asRequest />
            <ReturnRequestList mine />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="list" pt="md">
          <RequisitionList />
        </Tabs.Panel>
        <Tabs.Panel value="new" pt="md">
          <NewRequisition />
        </Tabs.Panel>
        <Tabs.Panel value="return" pt="md">
          <NewDeptReturn />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function NewRequisition() {
  const scope = useStoreScope()
  const { data: allStores } = useStores()
  const { data: session } = useSession()
  const [choice, setChoice] = useStoreChoice()
  const defaultRole = useDefaultRequestingRole()
  // Optical: the optical store (one of the user's roles) asks a store that is not optical.
  const opticalRoles = scope.storeType ? (session?.roles ?? []).filter((r) => allStores?.some((s) => s.id === r.id && s.storeType === scope.storeType)) : null
  const sources = scope.storeType ? (allStores ?? []).filter((s) => s.storeType !== scope.storeType) : null
  const [sourcePick, setSourcePick] = useState<string | null>(null)
  const storeId = sources ? (sourcePick ?? sources[0]?.id ?? null) : choice
  const setStoreId = sources ? setSourcePick : setChoice
  const [picked, setDepartmentId] = useState<string | null>(null)
  const departmentId = picked ?? (opticalRoles ? (opticalRoles.find((r) => r.id === defaultRole)?.id ?? opticalRoles[0]?.id ?? null) : defaultRole)
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal')
  const [narration, setNarration] = useState('')
  const [lines, setLines] = useState<{ itemId: string; name: string; unit: string; qty: number; remarks: string }[]>([])
  const [saved, setSaved] = useState<Requisition | null>(null)
  const create = useCreateRequisition()
  const ready = !!storeId && !!departmentId && lines.length > 0 && lines.every((l) => l.qty > 0)
  return (
    <Stack>
      {saved && (
        <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={() => setSaved(null)}>
          {saved.reqNo} sent to {saved.storeName}. It now waits for approval.
        </Alert>
      )}
      <Card withBorder radius="md">
        <Stack>
          <Group align="flex-end">
            {opticalRoles ? (
              <Select
                label="Requesting store"
                withAsterisk
                data={opticalRoles.map((r) => ({ value: r.id, label: r.name }))}
                value={departmentId}
                onChange={setDepartmentId}
                allowDeselect={false}
                w={240}
              />
            ) : (
              <MyRoleSelect withAsterisk value={departmentId} onChange={setDepartmentId} />
            )}
            {sources ? (
              <Select label="From store" data={sources.map((s) => ({ value: s.id, label: s.name }))} value={storeId} onChange={setStoreId} allowDeselect={false} w={220} />
            ) : (
              <StoreSelect label="From store" value={storeId} onChange={setStoreId} />
            )}
            <SegmentedControl
              value={priority}
              onChange={(v) => setPriority(v as 'normal' | 'urgent')}
              data={[
                { value: 'normal', label: 'Normal' },
                { value: 'urgent', label: 'Urgent' },
              ]}
              aria-label="Priority"
            />
          </Group>
          <ItemSearch w={420} onPick={(d) => setLines((ls) => (ls.some((l) => l.itemId === d.id) ? ls : [...ls, { itemId: d.id, name: itemLabel(d), unit: d.unit, qty: 1, remarks: '' }]))} />
          <Table fz="sm" verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th w={120}>Quantity</Table.Th>
                <Table.Th>Remarks</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lines.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={4}>
                    <Text c="dimmed" ta="center" py="md">
                      Add the items needed.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {lines.map((l, i) => (
                <Table.Tr key={l.itemId}>
                  <Table.Td>
                    {l.name}{' '}
                    <Text span size="xs" c="dimmed">
                      ({l.unit})
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <NumberInput
                      size="xs"
                      min={1}
                      allowDecimal={false}
                      value={l.qty}
                      onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: typeof v === 'number' ? v : 0 } : x)))}
                      aria-label={`Quantity of ${l.name}`}
                    />
                  </Table.Td>
                  <Table.Td>
                    <TextInput
                      size="xs"
                      value={l.remarks}
                      onChange={(e) => {
                        const v = e.currentTarget.value
                        setLines((ls) => ls.map((x, j) => (j === i ? { ...x, remarks: v } : x)))
                      }}
                      aria-label={`Remarks for ${l.name}`}
                    />
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={`Remove ${l.name}`}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <TextInput label="Narration" value={narration} onChange={(e) => setNarration(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Button
              disabled={!ready}
              loading={create.isPending}
              onClick={() =>
                create.mutate(
                  {
                    departmentId: departmentId!,
                    storeId: storeId!,
                    priority,
                    ...(narration.trim() ? { narration: narration.trim() } : {}),
                    lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, ...(l.remarks.trim() ? { remarks: l.remarks.trim() } : {}) })),
                  },
                  {
                    onSuccess: (r) => {
                      setSaved(r)
                      setLines([])
                      setNarration('')
                      notifySaved(`${r.reqNo} raised.`)
                    },
                    onError: (e) => showApiError(e),
                  },
                )
              }
            >
              Raise requisition
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  )
}

export function RequisitionTable({ rows, actions }: { rows: Requisition[]; actions: (r: Requisition) => React.ReactNode }) {
  return (
    <Table.ScrollContainer minWidth={950}>
      <Table fz="sm" verticalSpacing={6} highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Requisition</Table.Th>
            <Table.Th>Raised</Table.Th>
            <Table.Th>Role</Table.Th>
            <Table.Th>Items (asked / approved / issued)</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={6}>
                <Text c="dimmed" ta="center" py="lg">
                  No requisitions.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {rows.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td>
                <Text ff="monospace" size="sm">
                  {r.reqNo}
                </Text>
                {r.priority === 'urgent' && (
                  <Badge size="xs" color="red">
                    Urgent
                  </Badge>
                )}
              </Table.Td>
              <Table.Td>
                {formatDateTime(r.createdAt)}
                <Text size="xs" c="dimmed">
                  by {r.createdByName}
                </Text>
              </Table.Td>
              <Table.Td>
                {r.departmentName}
                <Text size="xs" c="dimmed">
                  from {r.storeName}
                </Text>
              </Table.Td>
              <Table.Td>
                {r.lines.map((l) => (
                  <Text key={l.itemId} size="xs">
                    {l.name}: {l.requestedQty} / {l.approvedQty ?? '–'} / {l.issuedQty} {l.unit}
                  </Text>
                ))}
              </Table.Td>
              <Table.Td>
                <RequisitionStatusBadge status={r.status} />
                {r.decisionNote && (
                  <Text size="xs" c="dimmed">
                    {r.decisionNote}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>{actions(r)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

function RequisitionList() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [status, setStatus] = useState<string | null>(null)
  const { data: all } = useRequisitions({ ...range, status: status ?? undefined })
  const scope = useStoreScope()
  const optical = useScopedStores()
  const data = scope.storeType ? all?.filter((r) => optical?.some((s) => s.id === r.departmentId)) : all
  const canApprove = useCan(scope.requisitionApprove)
  const canCreate = useCan(scope.requisitionCreate)
  const [deciding, setDeciding] = useState<Requisition | null>(null)
  const cancel = useCancelRequisition()
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" align="flex-end">
        <DateRange from={range.from} to={range.to} onChange={setRange} />
        <Select
          label="Status"
          placeholder="Any"
          clearable
          data={[
            { value: 'pending', label: 'Waiting for approval' },
            { value: 'approved,partial', label: 'To be issued' },
            { value: 'issued', label: 'Issued' },
            { value: 'rejected,cancelled', label: 'Rejected / cancelled' },
          ]}
          value={status}
          onChange={setStatus}
          w={220}
        />
      </Group>
      <RequisitionTable
        rows={data ?? []}
        actions={(r) => (
          <Group gap={4} wrap="nowrap" justify="flex-end">
            {canApprove && r.status === 'pending' && (
              <Button size="xs" onClick={() => setDeciding(r)}>
                Approve / reject
              </Button>
            )}
            {(canCreate || canApprove) && (r.status === 'pending' || (r.status === 'approved' && r.lines.every((l) => l.issuedQty === 0))) && (
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={`Cancel ${r.reqNo}`}
                title="Cancel"
                loading={cancel.isPending}
                onClick={() => cancel.mutate({ id: r.id, reason: 'Cancelled by the requesting role' }, { onSuccess: () => notifySaved(`${r.reqNo} cancelled.`), onError: (e) => showApiError(e) })}
              >
                <IconX size={16} />
              </ActionIcon>
            )}
          </Group>
        )}
      />
      {deciding && <DecideModal req={deciding} onClose={() => setDeciding(null)} />}
    </Card>
  )
}

function DecideModal({ req, onClose }: { req: Requisition; onClose: () => void }) {
  const decide = useDecideRequisition()
  const [qty, setQty] = useState<Record<string, number | undefined>>(Object.fromEntries(req.lines.map((l) => [l.itemId, l.requestedQty])))
  const [note, setNote] = useState('')
  const run = (approve: boolean) =>
    decide.mutate(
      { id: req.id, approve, ...(note.trim() ? { note: note.trim() } : {}), lines: approve ? req.lines.map((l) => ({ itemId: l.itemId, approvedQty: qty[l.itemId] ?? 0 })) : [] },
      {
        onSuccess: () => {
          notifySaved(`${req.reqNo} ${approve ? 'approved' : 'rejected'}.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={`${req.reqNo} · ${req.departmentName}`} size="lg">
      <Stack>
        <Table fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th>Asked</Table.Th>
              <Table.Th w={130}>Approve</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {req.lines.map((l) => (
              <Table.Tr key={l.itemId}>
                <Table.Td>
                  {l.name}
                  {l.remarks && (
                    <Text size="xs" c="dimmed">
                      {l.remarks}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  {l.requestedQty} {l.unit}
                </Table.Td>
                <Table.Td>
                  <NumberInput
                    size="xs"
                    min={0}
                    max={l.requestedQty}
                    allowDecimal={false}
                    value={qty[l.itemId] ?? ''}
                    onChange={(v) => setQty((q) => ({ ...q, [l.itemId]: typeof v === 'number' ? Math.min(l.requestedQty, v) : undefined }))}
                    aria-label={`Approved quantity of ${l.name}`}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <TextInput label="Note" placeholder="Required when rejecting" value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" color="red" disabled={!note.trim()} loading={decide.isPending} onClick={() => run(false)}>
            Reject
          </Button>
          <Button disabled={Object.values(qty).every((q) => !q)} loading={decide.isPending} onClick={() => run(true)}>
            Approve
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

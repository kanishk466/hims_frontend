import { Badge, Button, Card, Group, Modal, NumberInput, ScrollArea, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { IconArrowBackUp } from '@tabler/icons-react'
import { useState } from 'react'
import { acceptReturn, admissionReturns, cancelReturn, createReturn, ipdSales, pharmacyReturns, rejectReturn, returnable } from '@/api/ipd'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { addDays, formatDateTime, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { AdmissionView, ReturnStatus, ReturnView } from '@/types/ipd'
import { useIpdMutation } from './queries'

const STATUS: Record<ReturnStatus, { label: string; color: string }> = {
  requested: { label: 'Waiting at the pharmacy', color: 'yellow' },
  accepted: { label: 'Accepted', color: 'teal' },
  rejected: { label: 'Rejected', color: 'red' },
  cancelled: { label: 'Cancelled', color: 'gray' },
}

function ReturnLines({ r }: { r: ReturnView }) {
  return (
    <Stack gap={0}>
      {r.lines.map((l) => (
        <Text size="sm" key={l.chargeId}>
          {l.itemName} (batch {l.batchNo}) × {l.qty} · {formatINR(l.qty * l.ratePaise)}
        </Text>
      ))}
    </Stack>
  )
}

/** IPD return (22-Dec): the ward sends unused medicines back; the pharmacy accepts them (stock back, bill credited). */
export function PatientReturns({ a }: { a: AdmissionView }) {
  const canCreate = useCan('ipd.returns.create')
  const { data } = useQuery({ queryKey: ['ipd', 'returns', a.id], queryFn: () => admissionReturns(a.id) })
  const [open, setOpen] = useState(false)
  const cancel = useIpdMutation((id: string) => cancelReturn(id))
  const isOpen = (a.status === 'admitted' || a.status === 'dischargeAdvised') && !a.finalBill
  return (
    <Card withBorder radius="sm" p="sm">
      <Group justify="space-between" mb={4}>
        <Text fw={600}>Medicine returns</Text>
        {canCreate && isOpen && (
          <Button size="xs" variant="light" leftSection={<IconArrowBackUp size={14} />} onClick={() => setOpen(true)}>
            Return medicines
          </Button>
        )}
      </Group>
      {!data?.length && (
        <Text size="sm" c="dimmed">
          No returns.
        </Text>
      )}
      {data?.map((r) => (
        <Group key={r.id} justify="space-between" align="flex-start" py={4} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <Stack gap={0}>
            <Group gap="xs">
              <Text ff="monospace" size="sm" fw={600}>
                {r.returnNo}
              </Text>
              <Badge size="sm" color={STATUS[r.status].color}>
                {STATUS[r.status].label}
              </Badge>
              <Text size="xs" c="dimmed">
                {formatDateTime(r.createdAt)} · {r.createdByName}
              </Text>
            </Group>
            <ReturnLines r={r} />
          </Stack>
          {canCreate && r.status === 'requested' && (
            <Button loading={cancel.isPending} size="xs" variant="subtle" color="red" onClick={() => cancel.mutate(r.id, { onError: (e) => showApiError(e) })}>
              Cancel
            </Button>
          )}
        </Group>
      ))}
      {open && <ReturnModal a={a} onClose={() => setOpen(false)} />}
    </Card>
  )
}

function ReturnModal({ a, onClose }: { a: AdmissionView; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ['ipd', 'returnable', a.id], queryFn: () => returnable(a.id) })
  const [qty, setQty] = useState<Record<string, number>>({})
  const [reason, setReason] = useState('')
  const m = useIpdMutation(() =>
    createReturn(a.id, {
      lines: Object.entries(qty)
        .filter(([, q]) => q > 0)
        .map(([chargeId, q]) => ({ chargeId, qty: q })),
      reason,
    }),
  )
  const total = (data ?? []).reduce((t, l) => t + (qty[l.chargeId] ?? 0) * l.ratePaise, 0)
  return (
    <Modal opened onClose={onClose} title={`Return medicines: ${a.patient.name}`} size="xl">
      <Stack gap="sm">
        <ScrollArea h={340}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Medicine</Table.Th>
                <Table.Th>Batch</Table.Th>
                <Table.Th>Issued</Table.Th>
                <Table.Th>From</Table.Th>
                <Table.Th>On the bill</Table.Th>
                <Table.Th>Return</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(data ?? []).map((l) => {
                const max = l.qty - l.pendingQty
                return (
                  <Table.Tr key={l.chargeId}>
                    <Table.Td>{l.itemName}</Table.Td>
                    <Table.Td>{l.batchNo}</Table.Td>
                    <Table.Td>{formatDateTime(l.at)}</Table.Td>
                    <Table.Td>
                      <Text size="xs">{l.from}</Text>
                    </Table.Td>
                    <Table.Td>
                      {l.qty}
                      {l.pendingQty ? ` (${l.pendingQty} already sent back)` : ''}
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        w={80}
                        min={0}
                        max={max}
                        disabled={max <= 0}
                        value={qty[l.chargeId] ?? 0}
                        onChange={(v) => setQty({ ...qty, [l.chargeId]: Math.min(max, Number(v) || 0) })}
                        aria-label={`Return ${l.itemName}`}
                      />
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        </ScrollArea>
        {!data?.length && (
          <Text size="sm" c="dimmed">
            Nothing issued by the pharmacy can be returned.
          </Text>
        )}
        <TextInput label="Reason" value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="space-between">
          <Text size="sm">Credit on the bill once the pharmacy accepts: {formatINR(total)}</Text>
          <Group>
            <Button variant="default" onClick={onClose}>
              Close
            </Button>
            <Button
              disabled={!total}
              loading={m.isPending}
              onClick={() =>
                m.mutate(undefined, {
                  onSuccess: (r) => {
                    notifySaved(`${r.returnNo} sent to the pharmacy.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                })
              }
            >
              Send to the pharmacy
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Pharmacy → IPD returns: accept (stock back into the batch, the bill credited) or reject. */
export function IpdReturnsPage() {
  const [status, setStatus] = useState<'pending' | 'all'>('pending')
  const { data } = useQuery({ queryKey: ['ipd', 'pharmacyReturns', status], queryFn: () => pharmacyReturns(status), refetchInterval: 60_000 })
  const canApprove = useCan('ipd.returns.approve')
  const accept = useIpdMutation((id: string) => acceptReturn(id))
  const [reject, setReject] = useState<ReturnView | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="IPD returns" meta={status === 'pending' && data ? `${data.length} waiting` : undefined} />
      <SegmentedControl
        w="fit-content"
        value={status}
        onChange={(v) => setStatus(v as 'pending')}
        data={[
          { value: 'pending', label: 'Waiting' },
          { value: 'all', label: 'All' },
        ]}
      />
      <Card withBorder radius="md" p={0}>
        <ScrollArea>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Return</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Medicines</Table.Th>
                <Table.Th>Credit</Table.Th>
                <Table.Th>Sent</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(data ?? []).map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td ff="monospace">{r.returnNo}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.patient.name}</Text>
                    <Text size="xs" c="dimmed">
                      {r.patient.uhid} · {r.ipdNo} · {r.bed}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <ReturnLines r={r} />
                    {r.reason && (
                      <Text size="xs" c="dimmed">
                        {r.reason}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>{formatINR(r.amountPaise)}</Table.Td>
                  <Table.Td>
                    <Text size="xs">
                      {formatDateTime(r.createdAt)} · {r.createdByName}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge color={STATUS[r.status].color}>{STATUS[r.status].label}</Badge>
                  </Table.Td>
                  <Table.Td>
                    {canApprove && r.status === 'requested' && (
                      <Group gap={4} wrap="nowrap">
                        <Button
                          size="xs"
                          loading={accept.isPending && accept.variables === r.id}
                          onClick={() => accept.mutate(r.id, { onSuccess: (x) => notifySaved(`${x.returnNo} accepted; stock back, bill credited.`), onError: (e) => showApiError(e) })}
                        >
                          Accept
                        </Button>
                        <Button size="xs" variant="subtle" color="red" onClick={() => setReject(r)}>
                          Reject
                        </Button>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
        {!data?.length && (
          <Text size="sm" c="dimmed" p="md">
            No returns.
          </Text>
        )}
      </Card>
      {reject && <RejectModal r={reject} onClose={() => setReject(null)} />}
    </Stack>
  )
}

function RejectModal({ r, onClose }: { r: ReturnView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useIpdMutation(() => rejectReturn(r.id, reason))
  return (
    <Modal opened onClose={onClose} title={`Reject ${r.returnNo}`}>
      <Stack gap="sm">
        <ReturnLines r={r} />
        <Textarea label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button color="red" disabled={reason.trim().length < 3} loading={m.isPending} onClick={() => m.mutate(undefined, { onSuccess: onClose, onError: (e) => showApiError(e) })}>
            Reject
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** View IPD sales: medicines charged to admitted patients, from ward indents and OT issues. */
export function IpdSalesPage() {
  const [from, setFrom] = useState(addDays(todayIST(), -6))
  const [to, setTo] = useState(todayIST())
  const [type, setType] = useState('all')
  const [q, setQ] = useState('')
  const [user, setUser] = useState('')
  const [item, setItem] = useState('')
  const { data } = useQuery({ queryKey: ['ipd', 'sales', from, to, type, q, user, item], queryFn: () => ipdSales({ from, to, type, q, user, item }) })
  const total = (data ?? []).reduce((t, r) => t + r.amountPaise, 0)
  return (
    <Stack gap="lg">
      <PageHeader title="IPD sales" meta={data ? `${data.length} lines · ${formatINR(total)}` : undefined} />
      <Card withBorder radius="md" p="sm">
        <Group align="flex-end" gap="sm">
          <TextInput label="UHID / IPD No. / patient" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
          <Select
            label="Type"
            value={type}
            onChange={(v) => setType(v ?? 'all')}
            data={[
              { value: 'all', label: 'All' },
              { value: 'indent', label: 'Ward indents' },
              { value: 'otIssue', label: 'OT issues' },
            ]}
          />
          <TextInput label="User" value={user} onChange={(e) => setUser(e.currentTarget.value)} />
          <TextInput label="Item" value={item} onChange={(e) => setItem(e.currentTarget.value)} />
          <TextInput type="date" label="From date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
          <TextInput type="date" label="To date" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        </Group>
      </Card>
      <Card withBorder radius="md" p={0}>
        <ScrollArea>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Time</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Item</Table.Th>
                <Table.Th>Qty</Table.Th>
                <Table.Th>Rate</Table.Th>
                <Table.Th>Amount</Table.Th>
                <Table.Th>Type</Table.Th>
                <Table.Th>By</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(data ?? []).map((r) => (
                <Table.Tr key={r.chargeId} style={r.status !== 'active' ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>
                  <Table.Td>{formatDateTime(r.at)}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.patient.name}</Text>
                    <Text size="xs" c="dimmed">
                      {r.patient.uhid} · {r.ipdNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.itemName}</Text>
                    <Text size="xs" c="dimmed">
                      {r.note}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.qty}</Table.Td>
                  <Table.Td>{formatINR(r.ratePaise)}</Table.Td>
                  <Table.Td>{formatINR(r.amountPaise)}</Table.Td>
                  <Table.Td>{r.type === 'otIssue' ? 'OT issue' : 'Ward indent'}</Table.Td>
                  <Table.Td>{r.byName}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
    </Stack>
  )
}

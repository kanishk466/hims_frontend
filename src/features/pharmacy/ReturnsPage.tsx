import { Alert, Badge, Button, Card, Group, NumberInput, Radio, Stack, Table, Tabs, Text, TextInput, Title } from '@mantine/core'
import { IconArrowBackUp, IconCheck, IconSearch } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { lookupReturnable } from '@/api/pharmacy'
import { isApiError } from '@/api/client'
import { Can } from '@/auth/Can'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { ReturnResult } from '@/types/pharmacy'
import { useCreateReturn, useReturns } from './queries'
import { DateRange } from './shared'

/** Returns (10-Dec): a patient brings items back; stock returns to its batch and the money is refunded. */
export function ReturnsPage() {
  return (
    <Stack gap="lg">
      <PageHeader title="Pharmacy returns" />
      <Tabs defaultValue="new" keepMounted={false}>
        <Tabs.List>
          <Can permission="pharmacy.returns.create">
            <Tabs.Tab value="new">New return</Tabs.Tab>
          </Can>
          <Tabs.Tab value="list">View returns</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="new" pt="md">
          <NewReturn />
        </Tabs.Panel>
        <Tabs.Panel value="list" pt="md">
          <ReturnList />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function NewReturn() {
  const [no, setNo] = useState('')
  const [looked, setLooked] = useState<string | null>(null)
  const { data, error, isFetching } = useQuery({ queryKey: ['pharmacy', 'returnable', looked], queryFn: () => lookupReturnable(looked!), enabled: !!looked, retry: false })
  const [qty, setQty] = useState<Record<string, number | undefined>>({})
  const [reason, setReason] = useState('')
  const [refundTo, setRefundTo] = useState<'cash' | 'advance'>('cash')
  const [done, setDone] = useState<ReturnResult | null>(null)
  const save = useCreateReturn()
  const walkIn = !!data?.bill.details?.pharmacy?.walkIn
  const chosen = (data?.lines ?? []).filter((l) => (qty[l.billLineId] ?? 0) > 0)
  const estimate = chosen.reduce((s, l) => s + Math.round((l.patientPaise / l.soldQty) * (qty[l.billLineId] ?? 0)), 0)

  const submit = () =>
    data &&
    save.mutate(
      { billId: data.bill.id, lines: chosen.map((l) => ({ billLineId: l.billLineId, qty: qty[l.billLineId]! })), reason: reason.trim(), refundTo: walkIn ? 'cash' : refundTo },
      {
        onSuccess: (r) => {
          setDone(r)
          notifySaved(`Return ${r.noteNo} saved.`)
          setQty({})
          setReason('')
        },
        onError: (e) => showApiError(e),
      },
    )

  return (
    <Stack>
      <Card withBorder radius="md">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setDone(null)
            setQty({})
            setLooked(no.trim() || null)
          }}
        >
          <Group align="flex-end">
            <TextInput label="Bill or receipt number" placeholder="e.g. PHB/2026-27/000012" value={no} onChange={(e) => setNo(e.currentTarget.value)} w={300} data-autofocus />
            <Button type="submit" leftSection={<IconSearch size={16} />} loading={isFetching}>
              Find
            </Button>
          </Group>
        </form>
      </Card>
      {error && <Alert color="red">{isApiError(error) ? error.message : 'Could not find that bill.'}</Alert>}
      {done && (
        <Alert color="teal" icon={<IconCheck />}>
          Return {done.noteNo} saved.{' '}
          {done.refundPaise > 0
            ? done.refundReceiptNo
              ? `Refund ${formatINR(done.refundPaise)} in cash (receipt ${done.refundReceiptNo}).`
              : `${formatINR(done.refundPaise)} kept in the patient's advance.`
            : 'It reduced what was still owed on the bill.'}
        </Alert>
      )}
      {data && (
        <Card withBorder radius="md">
          <Stack>
            <Group justify="space-between">
              <Stack gap={0}>
                <Title order={4}>{data.bill.billNo}</Title>
                <Text size="sm" c="dimmed">
                  {data.bill.details?.pharmacy?.walkIn?.name ?? data.bill.patient.name} · {walkIn ? 'Walk-in' : data.bill.patient.uhid} · {formatDateTime(data.bill.createdAt)}
                </Text>
              </Stack>
              <Text>
                {/* After a return the paid amount drops by the refund: show the return next to it so it does not read as money due. */}
                Bill {formatINR(data.bill.patientNetPaise)}
                {(data.bill.adjustmentPaise ?? 0) < 0 ? ` · returned ${formatINR(-(data.bill.adjustmentPaise ?? 0))}` : ''} · paid {formatINR(data.bill.paidPaise)}
                {` · balance ${formatINR(Math.max(0, data.bill.patientNetPaise + (data.bill.adjustmentPaise ?? 0) - data.bill.paidPaise))}`}
              </Text>
            </Group>
            <Table fz="sm" verticalSpacing={6}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>Batch</Table.Th>
                  <Table.Th>Sold</Table.Th>
                  <Table.Th>Returned</Table.Th>
                  <Table.Th w={120}>Return now</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.lines.map((l) => (
                  <Table.Tr key={l.billLineId}>
                    <Table.Td>{l.name}</Table.Td>
                    <Table.Td>
                      {l.batchNo} · exp {formatDay(l.expiry)}
                    </Table.Td>
                    <Table.Td>{l.soldQty}</Table.Td>
                    <Table.Td>{l.returnedQty || ''}</Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="xs"
                        min={0}
                        max={l.returnableQty}
                        allowDecimal={false}
                        disabled={l.returnableQty === 0}
                        value={qty[l.billLineId] ?? ''}
                        onChange={(v) => setQty((q) => ({ ...q, [l.billLineId]: typeof v === 'number' ? Math.min(l.returnableQty, v) : undefined }))}
                        aria-label={`Return quantity of ${l.name}`}
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Course changed by doctor" />
            {!walkIn && (
              <Radio.Group label="Refund" value={refundTo} onChange={(v) => setRefundTo(v as 'cash' | 'advance')}>
                <Group mt={4}>
                  <Radio value="cash" label="Cash now" />
                  <Radio value="advance" label="Keep in the patient's advance" />
                </Group>
              </Radio.Group>
            )}
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                About {formatINR(estimate)} for the items chosen. Anything still owed on the bill is reduced first.
              </Text>
              <Button leftSection={<IconArrowBackUp size={16} />} disabled={!chosen.length || reason.trim().length < 3} loading={save.isPending} onClick={submit}>
                Save return
              </Button>
            </Group>
          </Stack>
        </Card>
      )}
    </Stack>
  )
}

function ReturnList() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today, to: today })
  const { data } = useReturns(range)
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm">
        <DateRange from={range.from} to={range.to} onChange={setRange} />
      </Group>
      <Table fz="sm" verticalSpacing={6} highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Return</Table.Th>
            <Table.Th>Date</Table.Th>
            <Table.Th>Bill</Table.Th>
            <Table.Th>Customer</Table.Th>
            <Table.Th>Items</Table.Th>
            <Table.Th ta="right">Amount</Table.Th>
            <Table.Th>Reason</Table.Th>
            <Table.Th>By</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!data?.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" py="lg">
                  No returns in this period.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {data?.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td ff="monospace">{r.noteNo}</Table.Td>
              <Table.Td>{formatDateTime(r.at)}</Table.Td>
              <Table.Td ff="monospace">{r.billNo}</Table.Td>
              <Table.Td>
                {r.patientName}
                {!r.uhid && (
                  <Badge ml={6} size="xs" variant="light">
                    Walk-in
                  </Badge>
                )}
              </Table.Td>
              <Table.Td>{r.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</Table.Td>
              <Table.Td ta="right">{formatINR(r.amountPaise)}</Table.Td>
              <Table.Td>{r.reason}</Table.Td>
              <Table.Td>{r.byName}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  )
}

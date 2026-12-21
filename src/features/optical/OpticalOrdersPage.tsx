import { Badge, Card, Group, SegmentedControl, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { DateRange } from '@/features/pharmacy/shared'
import { formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { OPTICAL_STATUS_LABELS, type OpticalOrderRow, type OpticalStatus } from '@/types/optical'
import { OrderDrawer, StatusBadge } from './OrderDrawer'
import { useOpticalOrders } from './queries'

/** Optical order tracking (21-Dec): open orders by stage, or every order of a period. */
export function OpticalOrdersPage() {
  const [params, setParams] = useSearchParams()
  const openId = params.get('order')
  const [view, setView] = useState<'open' | 'period'>('open')
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [status, setStatus] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const { data } = useOpticalOrders(view === 'open' ? { open: true, q: debounced, ...(status ? { status } : {}) } : { ...range, q: debounced, ...(status ? { status } : {}) })
  const rows = data ?? []
  const counts = rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {})
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('order', id)
    else next.delete('order')
    setParams(next, { replace: true })
  }
  return (
    <Stack gap="lg">
      <PageHeader title="Optical order tracking" />
      <Card withBorder radius="md" p={0}>
        <Group p="sm" align="flex-end" wrap="wrap">
          <SegmentedControl
            value={view}
            onChange={(v) => setView(v as 'open' | 'period')}
            data={[
              { value: 'open', label: 'Open orders' },
              { value: 'period', label: 'By booking date' },
            ]}
            aria-label="Which orders"
          />
          {view === 'period' && <DateRange from={range.from} to={range.to} onChange={setRange} />}
          <Select
            label="Stage"
            placeholder="Any"
            clearable
            w={220}
            value={status}
            onChange={setStatus}
            data={(Object.keys(OPTICAL_STATUS_LABELS) as OpticalStatus[]).map((s) => ({ value: s, label: `${OPTICAL_STATUS_LABELS[s]}${counts[s] ? ` (${counts[s]})` : ''}` }))}
          />
          <TextInput label="Find" placeholder="Order, bill, name, UHID, mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} />
        </Group>
        <OrdersTable rows={rows} onOpen={setOpen} empty={view === 'open' ? 'No open optical orders.' : 'No optical orders booked in this period.'} />
      </Card>
      <OrderDrawer id={openId} onClose={() => setOpen(null)} />
    </Stack>
  )
}

export function OrdersTable({ rows, onOpen, empty }: { rows: OpticalOrderRow[]; onOpen: (id: string) => void; empty: string }) {
  const today = todayIST()
  return (
    <Table.ScrollContainer minWidth={980}>
      <Table highlightOnHover verticalSpacing={6} fz="sm" aria-label="Optical orders">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Order</Table.Th>
            <Table.Th>Booked</Table.Th>
            <Table.Th>Patient</Table.Th>
            <Table.Th>Items</Table.Th>
            <Table.Th>Stage</Table.Th>
            <Table.Th>Expected</Table.Th>
            <Table.Th ta="right">Bill</Table.Th>
            <Table.Th ta="right">Paid</Table.Th>
            <Table.Th ta="right">Balance</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!rows.length && (
            <Table.Tr>
              <Table.Td colSpan={9}>
                <Text c="dimmed" ta="center" py="md">
                  {empty}
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {rows.map((r) => (
            <Table.Tr key={r.id} onClick={() => onOpen(r.id)} style={{ cursor: 'pointer' }}>
              <Table.Td>
                <Text size="sm" fw={600} ff="monospace">
                  {r.orderNo}
                </Text>
                <Text size="xs" c="dimmed">
                  {r.billNo}
                </Text>
              </Table.Td>
              <Table.Td>
                {formatDay(r.createdAt.slice(0, 10))}
                {r.ageDays > 0 && (
                  <Text size="xs" c="dimmed">
                    {r.ageDays} day{r.ageDays === 1 ? '' : 's'} ago
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                <Text size="sm">{r.patient.name}</Text>
                <Text size="xs" c="dimmed">
                  {r.patient.uhid} · {r.patient.mobile}
                </Text>
              </Table.Td>
              <Table.Td maw={260}>
                <Text size="sm" lineClamp={2}>
                  {r.items}
                </Text>
              </Table.Td>
              <Table.Td>
                <StatusBadge status={r.status} />
              </Table.Td>
              <Table.Td>
                {r.expectedDate ? (
                  <Text size="sm" c={r.expectedDate < today && !['delivered', 'returned', 'reversed'].includes(r.status) ? 'red' : undefined}>
                    {formatDay(r.expectedDate)}
                  </Text>
                ) : (
                  '—'
                )}
              </Table.Td>
              <Table.Td ta="right">
                {formatINR(r.netPaise)}
                {r.payerId !== 'cash' && (
                  <Badge ml={4} size="xs" variant="light">
                    {r.payerName}
                  </Badge>
                )}
              </Table.Td>
              <Table.Td ta="right">{formatINR(r.paidPaise)}</Table.Td>
              <Table.Td ta="right">
                <Text size="sm" c={r.balancePaise > 0 ? 'red' : undefined}>
                  {formatINR(r.balancePaise)}
                </Text>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

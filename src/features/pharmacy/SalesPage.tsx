import { ActionIcon, Badge, Card, Group, Menu, Stack, Table, Text, TextInput } from '@mantine/core'
import { IconCash, IconDots, IconPrinter, IconSearch, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { CancelBillModal, PaymentModal } from '@/features/opd/BillingPage'
import { useBill } from '@/features/opd/queries'
import { formatDateTime, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { pharmacyPrintPath } from './lib'
import { useSales } from './queries'
import { DateRange } from './shared'

const STATUS: Record<string, { label: string; color: string }> = {
  paid: { label: 'Paid', color: 'teal' },
  partlyPaid: { label: 'Partly paid', color: 'yellow' },
  unpaid: { label: 'Unpaid', color: 'orange' },
  cancelled: { label: 'Cancelled', color: 'gray' },
}

/** View Sales (10-Dec): pharmacy bills between two dates. */
export function SalesPage() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today, to: today })
  const [q, setQ] = useState('')
  const { data } = useSales(range)
  const [action, setAction] = useState<{ kind: 'pay' | 'cancel'; billId: string } | null>(null)
  const canPay = useCan('opd.billing.create')
  const canCancel = useCan('opd.billing.cancel')
  const needle = q.trim().toLowerCase()
  const rows = (data ?? []).filter(
    (r) => !needle || r.billNo.toLowerCase().includes(needle) || r.patientName.toLowerCase().includes(needle) || (r.uhid ?? '').toLowerCase().includes(needle) || (r.mobile ?? '').includes(needle),
  )
  const live = rows.filter((r) => r.status !== 'cancelled')
  const sum = (k: 'netPaise' | 'paidPaise' | 'balancePaise' | 'returnedPaise') => live.reduce((s, r) => s + r[k], 0)

  return (
    <Stack gap="lg">
      <PageHeader title="View sales" subtitle="Pharmacy bills: print, take a balance, or cancel." />
      <Card withBorder radius="md" p={0}>
        <Group p="sm" justify="space-between" align="flex-end">
          <Group align="flex-end">
            <DateRange from={range.from} to={range.to} onChange={setRange} />
            <TextInput label="Search" placeholder="Bill, name, UHID or mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} />
          </Group>
          <Text size="sm" c="dimmed">
            {live.length} bills · net {formatINR(sum('netPaise'))} · due {formatINR(sum('balancePaise'))}
          </Text>
        </Group>
        <Table.ScrollContainer minWidth={1000}>
          <Table highlightOnHover verticalSpacing={6} fz="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Bill</Table.Th>
                <Table.Th>Date</Table.Th>
                <Table.Th>Customer</Table.Th>
                <Table.Th>Items</Table.Th>
                <Table.Th ta="right">Net (after returns)</Table.Th>
                <Table.Th ta="right">Returned</Table.Th>
                <Table.Th ta="right">Paid</Table.Th>
                <Table.Th ta="right">Balance</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>By</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={11}>
                    <Text c="dimmed" ta="center" py="lg">
                      No sales in this period.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {rows.map((r) => (
                <Table.Tr key={r.id} style={r.status === 'cancelled' ? { opacity: 0.6 } : undefined}>
                  <Table.Td ff="monospace">{r.billNo}</Table.Td>
                  <Table.Td>{formatDateTime(r.at)}</Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {r.patientName}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {r.walkIn ? 'Walk-in' : r.uhid}
                      {r.mobile ? ` · ${r.mobile}` : ''}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.items}</Table.Td>
                  <Table.Td ta="right">{formatINR(r.netPaise)}</Table.Td>
                  <Table.Td ta="right">{r.returnedPaise ? formatINR(r.returnedPaise) : ''}</Table.Td>
                  <Table.Td ta="right">{formatINR(r.paidPaise)}</Table.Td>
                  <Table.Td ta="right">{r.balancePaise > 0 ? formatINR(r.balancePaise) : ''}</Table.Td>
                  <Table.Td>
                    <Badge size="sm" variant="light" color={STATUS[r.status]?.color ?? 'gray'}>
                      {STATUS[r.status]?.label ?? r.status}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{r.createdByName}</Table.Td>
                  <Table.Td>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" aria-label={`Actions for ${r.billNo}`}>
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item leftSection={<IconPrinter size={16} />} component="a" href={`${pharmacyPrintPath(r.id)}?size=a5`} target="_blank">
                          Print invoice
                        </Menu.Item>
                        {canPay && r.status !== 'cancelled' && r.balancePaise > 0 && (
                          <Menu.Item leftSection={<IconCash size={16} />} onClick={() => setAction({ kind: 'pay', billId: r.id })}>
                            Take payment
                          </Menu.Item>
                        )}
                        {canCancel && r.status !== 'cancelled' && r.returnedPaise === 0 && (
                          <Menu.Item leftSection={<IconX size={16} />} color="red" onClick={() => setAction({ kind: 'cancel', billId: r.id })}>
                            Cancel bill
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {action && <BillAction kind={action.kind} billId={action.billId} onClose={() => setAction(null)} />}
    </Stack>
  )
}

function BillAction({ kind, billId, onClose }: { kind: 'pay' | 'cancel'; billId: string; onClose: () => void }) {
  const { data: bill } = useBill(billId)
  if (!bill) return null
  return kind === 'pay' ? <PaymentModal bill={bill} upiId="" printPath={pharmacyPrintPath} onClose={onClose} /> : <CancelBillModal bill={bill} onClose={onClose} />
}

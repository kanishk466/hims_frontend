import { Alert, Card, Group, Stack, Tabs, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { DateRange } from '@/features/pharmacy/shared'
import { todayIST } from '@/lib/dates'
import { OrdersTable } from './OpticalOrdersPage'
import { OrderDrawer } from './OrderDrawer'
import { useOpticalOrders } from './queries'

/**
 * Optical return & reverse (21-Dec): a delivered order's items are returned (cash patients,
 * refund or advance); an order not yet delivered is reversed (its bill cancelled, typically a
 * panel order with nothing paid, or a booking made by mistake).
 */
export function OpticalReturnsPage() {
  const canReturn = useCan('optical.returns.create')
  const canReverse = useCan('optical.returns.cancel')
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="Optical return & reverse" />
      <Tabs defaultValue={canReturn ? 'return' : 'reverse'} keepMounted={false}>
        <Tabs.List>
          {canReturn && <Tabs.Tab value="return">Optical order return</Tabs.Tab>}
          {canReverse && <Tabs.Tab value="reverse">Optical order reverse</Tabs.Tab>}
        </Tabs.List>
        <Tabs.Panel value="return" pt="md">
          <Alert color="gray" mb="sm">
            Delivered orders. Open one and choose <b>Return items</b>: stock comes back and the money is refunded in cash or kept as advance.
          </Alert>
          <List status="delivered" onOpen={setOpen} empty="No delivered orders in this period." withRange />
        </Tabs.Panel>
        <Tabs.Panel value="reverse" pt="md">
          <Alert color="gray" mb="sm">
            Orders not yet delivered. Open one and choose <b>Reverse order</b>: the bill is cancelled, any payment refunded, and the items go back into stock.
          </Alert>
          <List open onOpen={setOpen} empty="No open optical orders." />
        </Tabs.Panel>
      </Tabs>
      <OrderDrawer id={open} onClose={() => setOpen(null)} />
    </Stack>
  )
}

function List({ status, open, withRange, onOpen, empty }: { status?: string; open?: boolean; withRange?: boolean; onOpen: (id: string) => void; empty: string }) {
  const today = todayIST()
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today })
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const { data } = useOpticalOrders({ ...(open ? { open: true } : range), ...(status ? { status } : {}), q: debounced })
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" align="flex-end">
        {withRange && <DateRange from={range.from} to={range.to} onChange={setRange} />}
        <TextInput label="Find" placeholder="Order, bill, name, UHID, mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} />
        <Text size="sm" c="dimmed">
          {data?.length ?? 0} orders
        </Text>
      </Group>
      <OrdersTable rows={data ?? []} onOpen={onOpen} empty={empty} />
    </Card>
  )
}

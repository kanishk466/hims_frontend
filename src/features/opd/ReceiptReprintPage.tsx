import { Alert, Badge, Button, Card, Grid, Group, Loader, Stack, Table, Text, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { IconPrinter, IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { ReceiptKind } from '@/types/opd'
import { useSearchReceipts } from './queries'

const KIND_LABEL: Record<ReceiptKind, string> = { payment: 'Payment', advance: 'Advance deposit', refund: 'Refund', advanceRefund: 'Advance refund' }
const KIND_COLOR: Record<ReceiptKind, string> = { payment: 'teal', advance: 'teal', refund: 'red', advanceRefund: 'red' }

/** P1 §6 screen 8 — find any past receipt by UHID, bill no., receipt no. or date, across
 *  the whole clinic, and print it again (the slip carries a "DUPLICATE COPY" mark). */
export function ReceiptReprintPage() {
  const [uhid, setUhid] = useState('')
  const [billNo, setBillNo] = useState('')
  const [receiptNo, setReceiptNo] = useState('')
  const [date, setDate] = useState<string | null>(null)
  const [debounced] = useDebouncedValue({ uhid, billNo, receiptNo, date: date ?? undefined }, 250)
  const searched = Object.values(debounced).some(Boolean)
  const { data: rows, isFetching } = useSearchReceipts(debounced)

  return (
    <Stack gap="lg">
      <PageHeader title="Receipt reprint search" subtitle="Find a past payment, advance deposit, refund, or advance refund and print it again." />
      <Card withBorder radius="md">
        <Grid align="end">
          <Grid.Col span={{ base: 12, sm: 3 }}>
            <TextInput label="UHID" placeholder="e.g. UH00123" value={uhid} onChange={(e) => setUhid(e.currentTarget.value)} data-autofocus />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 3 }}>
            <TextInput label="Bill no." value={billNo} onChange={(e) => setBillNo(e.currentTarget.value)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 3 }}>
            <TextInput label="Receipt no." value={receiptNo} onChange={(e) => setReceiptNo(e.currentTarget.value)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 3 }}>
            <DatePickerInput label="Date" placeholder="Any date" value={date} onChange={(v) => setDate(typeof v === 'string' ? v.slice(0, 10) : null)} clearable valueFormat="DD MMM YYYY" />
          </Grid.Col>
        </Grid>
      </Card>

      {!searched && (
        <Alert color="gray" variant="light" icon={<IconSearch />}>
          Enter at least one of UHID, bill no., receipt no., or date to search.
        </Alert>
      )}
      {searched && isFetching && <Loader size="sm" />}
      {searched && !isFetching && (
        <Card withBorder radius="md" p={0}>
          <Table verticalSpacing={8} highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Receipt no.</Table.Th>
                <Table.Th>Kind</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Bill no.</Table.Th>
                <Table.Th className="num">Amount</Table.Th>
                <Table.Th>Received by</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!rows?.length && (
                <Table.Tr>
                  <Table.Td colSpan={8}>
                    <Text c="dimmed" size="sm" ta="center" py="md">
                      No receipts match.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {rows?.map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td>{formatDateTime(r.at)}</Table.Td>
                  <Table.Td ff="monospace">{r.receiptNo}</Table.Td>
                  <Table.Td>
                    <Badge size="sm" variant="light" color={KIND_COLOR[r.kind]}>
                      {KIND_LABEL[r.kind]}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    {r.patientName} <Text span c="dimmed" size="xs">({r.uhid})</Text>
                  </Table.Td>
                  <Table.Td ff="monospace">{r.billNo ?? '—'}</Table.Td>
                  <Table.Td className="num">{r.totalPaise < 0 ? `− ${formatINR(-r.totalPaise)}` : formatINR(r.totalPaise)}</Table.Td>
                  <Table.Td>{r.receivedByName}</Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap" justify="flex-end">
                      <Button size="compact-xs" variant="subtle" leftSection={<IconPrinter size={14} />} component="a" href={`/print/receipt-slip/${r.id}?size=thermal&duplicate=1`} target="_blank">
                        80 mm
                      </Button>
                      <Button size="compact-xs" variant="subtle" leftSection={<IconPrinter size={14} />} component="a" href={`/print/receipt-slip/${r.id}?size=a5&duplicate=1`} target="_blank">
                        A5
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </Stack>
  )
}

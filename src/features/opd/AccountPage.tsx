import { Alert, Badge, Button, Card, Group, Loader, Stack, Table, Text, Title } from '@mantine/core'
import { IconPrinter, IconReceipt } from '@tabler/icons-react'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { DepositAdvanceModal, RefundAdvanceModal } from './AdvanceModals'
import { patientAgeSex } from './format'
import { useAdvanceBalance, usePatient, usePatientAccount } from './queries'
import { SettlementModal } from './SettlementModal'

const STATUS_COLOR: Record<string, string> = {
  unpaid: 'orange',
  partlyPaid: 'yellow',
  paid: 'teal',
  cancelled: 'gray',
}

/** BUG-035: the one ledger mixes charges and money back, so each line is tagged by kind. */
const LEDGER_COLOR: Record<string, string> = {
  bill: 'blue',
  payment: 'teal',
  refund: 'red',
  advance: 'grape',
  advanceRefund: 'red',
  creditNote: 'teal',
  debitNote: 'orange',
  cancellation: 'gray',
  advanceUse: 'gray',
}

/** P1 §6 screen 4 — the full patient account page: every bill with a live balance, recent
 *  ledger history, and the actions (settle / deposit / refund advance / print statement)
 *  that act on the whole account rather than one bill. */
export function AccountPage() {
  const { id } = useParams()
  const { data: p } = usePatient(id)
  const { data: account, isPending } = usePatientAccount(id)
  const { data: advance } = useAdvanceBalance(id)
  const [settling, setSettling] = useState(false)
  const [depositing, setDepositing] = useState(false)
  const [refunding, setRefunding] = useState(false)

  if (isPending || !p) return <Loader />

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={2} fz="h3">
            {p.name}'s account
          </Title>
          <Text c="dimmed">
            {p.uhid} · {patientAgeSex(p)}
          </Text>
        </div>
        <Group gap="xs">
          <Can permission="opd.settlement.create">
            <Button leftSection={<IconReceipt size={16} />} disabled={!account?.bills.length} onClick={() => setSettling(true)}>
              Settle
            </Button>
          </Can>
          <Can permission="opd.advance.create">
            <Button variant="default" onClick={() => setDepositing(true)}>
              Deposit advance
            </Button>
          </Can>
          <Can permission="opd.advance.create">
            <Button variant="default" disabled={!advance?.advancePaise} onClick={() => setRefunding(true)}>
              Refund advance
            </Button>
          </Can>
          <Can permission="opd.settlement.view">
            <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={`/print/statement/${p.id}`} target="_blank">
              Print statement
            </Button>
          </Can>
        </Group>
      </Group>

      <Group gap="md">
        <Card withBorder radius="md" p="md">
          <Text size="sm" c="dimmed">
            Outstanding
          </Text>
          <Title order={3} c={account && account.outstandingPaise > 0 ? 'orange.8' : undefined}>
            {formatINR(account?.outstandingPaise ?? 0)}
          </Title>
        </Card>
        <Card withBorder radius="md" p="md">
          <Text size="sm" c="dimmed">
            Advance
          </Text>
          <Title order={3} c={account && account.advancePaise > 0 ? 'teal.8' : undefined}>
            {formatINR(account?.advancePaise ?? 0)}
          </Title>
        </Card>
      </Group>

      <Card withBorder radius="md" p={0}>
        <Text fw={600} p="sm">
          Bills with a balance
        </Text>
        <Table verticalSpacing={8} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Date</Table.Th>
              <Table.Th>Bill no.</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th className="num">Net</Table.Th>
              <Table.Th className="num">Paid</Table.Th>
              <Table.Th className="num">Balance</Table.Th>
              <Table.Th className="num">Billed to panel</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!account?.bills.length && (
              <Table.Tr>
                <Table.Td colSpan={7}>
                  <Text c="dimmed" ta="center" py="md">
                    No bills with an outstanding balance.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {account?.bills.map((b) => (
              <Table.Tr key={b.billId}>
                <Table.Td>{formatDateTime(b.date)}</Table.Td>
                <Table.Td ff="monospace">{b.billNo}</Table.Td>
                <Table.Td>
                  <Badge size="sm" color={STATUS_COLOR[b.status] ?? 'gray'} variant="light">
                    {b.status}
                  </Badge>
                </Table.Td>
                <Table.Td className="num">{formatINR(b.patientNet + b.adjustments)}</Table.Td>
                <Table.Td className="num">{formatINR(b.paid)}</Table.Td>
                <Table.Td className="num" fw={600}>
                  {formatINR(b.balance)}
                </Table.Td>
                <Table.Td className="num">{b.panelPaise ? formatINR(b.panelPaise) : '—'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Card withBorder radius="md" p={0}>
        <Text fw={600} p="sm">
          Recent activity
        </Text>
        {!account?.recent.length ? (
          <Alert m="sm" color="gray" variant="light">
            Nothing recorded yet.
          </Alert>
        ) : (
          <Table verticalSpacing={8}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Activity</Table.Th>
                <Table.Th className="num">Amount</Table.Th>
                <Table.Th className="num">Balance</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {account.recent.map((l, i) => (
                <Table.Tr key={`${l.at}-${i}`}>
                  <Table.Td>{formatDateTime(l.at)}</Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Badge size="sm" variant="light" color={LEDGER_COLOR[l.kind] ?? 'gray'}>
                        {l.label}
                      </Badge>
                      <Text size="sm">{l.summary}</Text>
                    </Group>
                  </Table.Td>
                  <Table.Td className="num" c={l.amountPaise < 0 ? 'teal.8' : l.amountPaise > 0 ? 'red.8' : 'dimmed'}>
                    {l.amountPaise === 0 ? '—' : l.amountPaise < 0 ? `−${formatINR(-l.amountPaise)}` : formatINR(l.amountPaise)}
                  </Table.Td>
                  <Table.Td className="num" fw={600}>
                    {formatINR(l.balancePaise)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      {settling && account && <SettlementModal patientId={p.id} patientName={p.name} bills={account.bills} onClose={() => setSettling(false)} />}
      {depositing && <DepositAdvanceModal patientId={p.id} patientName={p.name} onClose={() => setDepositing(false)} />}
      {refunding && <RefundAdvanceModal patientId={p.id} patientName={p.name} advancePaise={advance?.advancePaise ?? 0} onClose={() => setRefunding(false)} />}
    </Stack>
  )
}

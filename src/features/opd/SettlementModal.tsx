import { ActionIcon, Button, Checkbox, Group, Modal, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core'
import { IconCheck, IconPrinter, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { Can } from '@/auth/Can'
import { MoneyInput } from '@/components/MoneyInput'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { Receipt } from '@/types/opd'
import type { PatientAccountBill } from '@/api/ledger'
import { useValueList } from '../masters/queries'
import { useSettle } from './queries'

/** P1 §5.3/§6 screen 5 — pick bills to settle (oldest first) with one payment, any excess
 *  optionally parked in the patient's advance. Mirrors `PaymentModal`'s payment-lines UI. */
export function SettlementModal({ patientId, patientName, bills, onClose }: { patientId: string; patientName: string; bills: PatientAccountBill[]; onClose: () => void }) {
  const { data: modes } = useValueList('paymentMode')
  const settleMut = useSettle()
  const [selected, setSelected] = useState<Record<string, number>>({})
  const [rows, setRows] = useState<{ mode: string; amountPaise: number; reference: string }[]>([{ mode: 'cash', amountPaise: 0, reference: '' }])
  const [toAdvancePaise, setToAdvancePaise] = useState<number | undefined>(undefined)
  const [result, setResult] = useState<Receipt | null>(null)

  const allocationsTotal = Object.values(selected).reduce((s, v) => s + (v || 0), 0)
  const entered = rows.reduce((s, r) => s + (r.amountPaise || 0), 0)
  const required = allocationsTotal + (toAdvancePaise || 0)
  const needsRef = (m: string) => !!modes?.find((x) => x.code === m)?.meta.needsReference

  const toggle = (b: PatientAccountBill) =>
    setSelected((s) => {
      const next = { ...s }
      if (b.billId in next) delete next[b.billId]
      else next[b.billId] = b.balance
      return next
    })

  const fillPaymentToAllocations = () => setRows((rs) => (rs.length === 1 && rs[0] ? [{ ...rs[0], amountPaise: allocationsTotal }] : rs))

  const submit = () =>
    settleMut.mutate(
      {
        patientId,
        input: {
          allocations: Object.entries(selected).map(([billId, amountPaise]) => ({ billId, amountPaise })),
          lines: rows.filter((r) => r.amountPaise > 0).map((r) => ({ mode: r.mode, amountPaise: r.amountPaise, reference: r.reference || undefined })),
          ...(toAdvancePaise ? { toAdvancePaise } : {}),
        },
      },
      {
        onSuccess: (r) => {
          setResult(r)
          notifySaved(`Receipt ${r.receiptNo}: ${formatINR(r.totalPaise)} settled.`)
        },
        onError: (e) => showApiError(e),
      },
    )

  if (result)
    return (
      <Modal opened onClose={onClose} title="Settlement complete" centered>
        <Stack align="center">
          <IconCheck size={40} color="var(--mantine-color-teal-6)" />
          <Title order={2}>{formatINR(result.totalPaise)}</Title>
          <Text ff="monospace">{result.receiptNo}</Text>
          <Group>
            <Can permission="opd.settlement.view">
              <Button leftSection={<IconPrinter size={16} />} component="a" href={`/print/statement/${patientId}?autoprint=1`} target="_blank" data-autofocus>
                Print statement
              </Button>
            </Can>
            <Button variant="subtle" onClick={onClose}>
              Done
            </Button>
          </Group>
        </Stack>
      </Modal>
    )

  return (
    <Modal opened onClose={onClose} title={`Settle · ${patientName}`} size="lg">
      <Stack>
        <Table verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              <Table.Th>Date</Table.Th>
              <Table.Th>Bill no.</Table.Th>
              <Table.Th className="num">Balance</Table.Th>
              <Table.Th className="num">Amount</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {bills.map((b) => (
              <Table.Tr key={b.billId}>
                <Table.Td>
                  <Checkbox checked={b.billId in selected} onChange={() => toggle(b)} aria-label={`Settle ${b.billNo}`} />
                </Table.Td>
                <Table.Td>{formatDateTime(b.date)}</Table.Td>
                <Table.Td ff="monospace">{b.billNo}</Table.Td>
                <Table.Td className="num">{formatINR(b.balance)}</Table.Td>
                <Table.Td className="num">
                  {b.billId in selected && (
                    <MoneyInput
                      value={selected[b.billId]}
                      onChange={(v) => setSelected((s) => ({ ...s, [b.billId]: Math.min(v ?? 0, b.balance) }))}
                      w={120}
                      size="xs"
                    />
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>

        <Group justify="space-between">
          <Text fw={600}>Settling {formatINR(allocationsTotal)}</Text>
          <Button variant="subtle" size="xs" onClick={fillPaymentToAllocations} disabled={allocationsTotal === 0}>
            Fill payment to match
          </Button>
        </Group>

        {rows.map((r, i) => (
          <Group key={i} align="flex-end" wrap="nowrap">
            <Select
              label={i === 0 ? 'Mode' : undefined}
              data={(modes ?? []).map((m) => ({ value: m.code, label: m.label }))}
              value={r.mode}
              onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, mode: v ?? 'cash' } : x)))}
              allowDeselect={false}
              w={180}
            />
            <MoneyInput label={i === 0 ? 'Amount' : undefined} value={r.amountPaise} onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, amountPaise: v ?? 0 } : x)))} w={140} />
            {needsRef(r.mode) && (
              <TextInput
                label={i === 0 || needsRef(r.mode) ? 'Reference (UTR / approval code)' : undefined}
                value={r.reference}
                onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, reference: e.currentTarget.value } : x)))}
                style={{ flex: 1 }}
                withAsterisk
              />
            )}
            {rows.length > 1 && (
              <ActionIcon variant="subtle" color="red" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Remove payment line" mb={4}>
                <IconTrash size={14} />
              </ActionIcon>
            )}
          </Group>
        ))}
        <Button variant="subtle" size="xs" onClick={() => setRows((rs) => [...rs, { mode: 'upi', amountPaise: 0, reference: '' }])} style={{ alignSelf: 'flex-start' }}>
          Split payment
        </Button>

        <MoneyInput label="Keep extra as advance (optional)" value={toAdvancePaise} onChange={setToAdvancePaise} w={220} />

        {entered !== required && (entered > 0 || required > 0) && (
          <Text size="sm" c="red">
            Payment total {formatINR(entered)} must equal bills settled {formatINR(allocationsTotal)}
            {toAdvancePaise ? ` + ${formatINR(toAdvancePaise)} to advance` : ''}.
          </Text>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            loading={settleMut.isPending}
            disabled={
              Object.keys(selected).length === 0 ||
              entered !== required ||
              entered === 0 ||
              rows.some((r) => r.amountPaise > 0 && needsRef(r.mode) && !r.reference)
            }
          >
            Settle {formatINR(allocationsTotal)}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

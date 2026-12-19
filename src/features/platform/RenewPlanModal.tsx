import { Alert, Button, Divider, Group, Modal, NumberInput, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { IconCalendarCheck } from '@tabler/icons-react'
import { useState } from 'react'
import { showApiError, notifySaved } from '@/lib/apiErrors'
import { formatDate } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { ClinicSummary } from '@/types/clinic'
import { planLabel } from '@/types/clinic'
import { PAYMENT_MODES, renewedUntil } from '@/types/plans'
import { PlanSelect } from '@/features/plans/PlanSelect'
import { useAllPlans } from '@/features/plans/queries'
import { PlanStatusLine } from '@/features/plans/planStatus'
import { useRenewClinic, useRenewals } from './queries'

/**
 * 19-Dec (subscription phase 2): the platform team records a payment a clinic made (UPI, bank
 * transfer, cheque…) and the plan runs on for the months paid for — from the end date, or from
 * today if that has passed. A paying trial clinic moves to the plan it bought.
 */
export function RenewPlanModal({ clinic, onClose }: { clinic: ClinicSummary | null; onClose: () => void }) {
  return (
    <Modal opened={!!clinic} onClose={onClose} title={clinic ? `Renew ${clinic.name}` : ''} size="lg">
      {clinic && <RenewForm key={clinic.id} clinic={clinic} onClose={onClose} />}
    </Modal>
  )
}

function RenewForm({ clinic, onClose }: { clinic: ClinicSummary; onClose: () => void }) {
  const renew = useRenewClinic()
  const { data: history } = useRenewals(clinic.id)
  const { data: catalogue } = useAllPlans()
  const nameOf = (key: string) => catalogue?.plans.find((p) => p.key === key)?.name ?? planLabel(key)
  const [months, setMonths] = useState<number | ''>(12)
  const [plan, setPlan] = useState<string | undefined>(clinic.plan === 'trial' ? undefined : clinic.plan)
  const [amount, setAmount] = useState<number | ''>('')
  const [mode, setMode] = useState<string | null>('UPI')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')

  // Suggested amount: the plan's monthly list price × months (GST extra); the team can change it.
  const planKey = plan ?? clinic.plan
  const price = catalogue?.plans.find((p) => p.key === planKey)?.pricePaise ?? 0
  const suggested = typeof months === 'number' && price ? (price * months) / 100 : ''
  const until = typeof months === 'number' && months > 0 ? renewedUntil(clinic.planStatus?.expiresAt ?? null, months) : null
  const needsPlan = clinic.plan === 'trial' && !plan

  const save = () => {
    if (typeof months !== 'number') return
    const rupees = amount === '' ? suggested || 0 : amount
    renew.mutate(
      { id: clinic.id, input: { months, plan: plan && plan !== clinic.plan ? plan : undefined, amountPaise: Math.round(Number(rupees) * 100), mode: mode ?? '', reference, note } },
      {
        onSuccess: (r) => {
          notifySaved(`${clinic.name} renewed until ${formatDate(r.clinic.planStatus!.expiresAt!)}.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  }

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm">
          Now: <b>{nameOf(clinic.plan)}</b>
        </Text>
        <PlanStatusLine status={clinic.planStatus} />
      </Group>
      <Group grow align="flex-start">
        <NumberInput label="Months paid for" min={1} max={36} allowDecimal={false} value={months} onChange={(v) => setMonths(v === '' ? '' : Number(v))} data-autofocus />
        <PlanSelect value={plan ?? clinic.plan} onChange={setPlan} label="Plan" description={clinic.plan === 'trial' ? 'Choose the plan they bought' : 'Change only if they upgrade'} />
      </Group>
      <Group grow align="flex-start">
        <NumberInput
          label="Amount received (₹)"
          description={suggested ? `List price ${formatINR(price)}/month × ${months} = ${formatINR(Math.round(Number(suggested) * 100))}, GST extra` : undefined}
          placeholder={suggested ? String(suggested) : '0'}
          min={0}
          decimalScale={2}
          thousandSeparator=","
          value={amount}
          onChange={(v) => setAmount(v === '' ? '' : Number(v))}
        />
        <Select label="Paid by" data={[...PAYMENT_MODES]} value={mode} onChange={setMode} allowDeselect={false} />
      </Group>
      <Group grow>
        <TextInput label="Reference" placeholder="UTR, cheque or invoice no." value={reference} onChange={(e) => setReference(e.currentTarget.value)} maxLength={60} />
        <TextInput label="Note" value={note} onChange={(e) => setNote(e.currentTarget.value)} maxLength={200} />
      </Group>
      {until && (
        <Alert color="teal" variant="light" icon={<IconCalendarCheck />}>
          The plan will run until <b>{formatDate(until)}</b>. A read-only clinic works again straight away.
        </Alert>
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} loading={renew.isPending} disabled={!until || needsPlan}>
          Record payment and renew
        </Button>
      </Group>

      <Divider label="Payments recorded" labelPosition="left" />
      {!history?.length ? (
        <Text size="sm" c="dimmed">
          None yet.
        </Text>
      ) : (
        <Table striped withTableBorder fz="sm" aria-label="Payments recorded">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Recorded</Table.Th>
              <Table.Th>Plan</Table.Th>
              <Table.Th>Months</Table.Th>
              <Table.Th ta="right">Amount</Table.Th>
              <Table.Th>Paid by</Table.Th>
              <Table.Th>Runs until</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {history.map((r) => (
              <Table.Tr key={r.id}>
                <Table.Td>
                  {formatDate(r.createdAt)}
                  <Text size="xs" c="dimmed">
                    {r.recordedBy}
                  </Text>
                </Table.Td>
                <Table.Td>{nameOf(r.plan)}</Table.Td>
                <Table.Td>{r.months}</Table.Td>
                <Table.Td ta="right">{formatINR(r.amountPaise)}</Table.Td>
                <Table.Td>
                  {r.mode}
                  {r.reference && (
                    <Text size="xs" c="dimmed">
                      {r.reference}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{formatDate(r.expiresAt)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}

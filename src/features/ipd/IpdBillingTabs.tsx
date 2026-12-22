import { ActionIcon, Alert, Anchor, Badge, Button, Card, Group, Modal, MultiSelect, NumberInput, Select, SimpleGrid, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core'
import { IconPrinter, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addCharge, cancelCharge, orderInvestigations } from '@/api/ipd'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDate, formatDateTime } from '@/lib/dates'
import { formatINR, rupeesToPaise } from '@/lib/money'
import { CHARGE_SOURCE_LABELS, type AdmissionView, type ChargeLine } from '@/types/ipd'
import { ipdBillPrintPath, nowLocal } from './ipdLib'
import { useInvestigations, useIpdMutation, useIpdServices, useRunningBill } from './queries'

type Props = { a: AdmissionView }
const isOpen = (a: AdmissionView) => a.status === 'admitted' || a.status === 'dischargeAdvised'

function CancelCharge({ c }: { c: ChargeLine }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const m = useIpdMutation((v: { id: string; reason: string }) => cancelCharge(v.id, v.reason))
  return (
    <>
      <Tooltip label="Cancel this charge">
        <ActionIcon variant="subtle" color="red" size="sm" onClick={() => setOpen(true)} aria-label={`Cancel ${c.name}`}>
          <IconX size={14} />
        </ActionIcon>
      </Tooltip>
      {open && (
        <Modal opened onClose={() => setOpen(false)} title={`Cancel ${c.name}`}>
          <Stack gap="sm">
            <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
            <Group justify="flex-end">
              <Button
                color="red"
                disabled={reason.trim().length < 3}
                loading={m.isPending}
                onClick={() =>
                  m.mutate(
                    { id: c.id, reason: reason.trim() },
                    {
                      onSuccess: () => {
                        notifySaved('Charge cancelled.')
                        setOpen(false)
                      },
                      onError: (e) => showApiError(e),
                    },
                  )
                }
              >
                Cancel charge
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  )
}

function ChargeTable({ rows, canCancel, label }: { rows: ChargeLine[]; canCancel: boolean; label: string }) {
  return (
    <Table.ScrollContainer minWidth={800}>
      <Table verticalSpacing={4} fz="sm" aria-label={label}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Date</Table.Th>
            <Table.Th>Item</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th ta="right">Qty</Table.Th>
            <Table.Th ta="right">Rate</Table.Th>
            <Table.Th ta="right">Amount</Table.Th>
            <Table.Th>Doctor / by</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!rows.length && (
            <Table.Tr>
              <Table.Td colSpan={8}>
                <Text c="dimmed" ta="center" size="sm">
                  Nothing yet.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {rows.map((c) => (
            <Table.Tr key={c.id} style={c.status === 'cancelled' ? { textDecoration: 'line-through', opacity: 0.55 } : undefined}>
              <Table.Td>{formatDateTime(c.at)}</Table.Td>
              <Table.Td>
                {c.name}
                {c.cancelReason && (
                  <Text size="xs" c="red">
                    Cancelled: {c.cancelReason}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>{CHARGE_SOURCE_LABELS[c.source]}</Table.Td>
              <Table.Td ta="right">{c.qty}</Table.Td>
              <Table.Td ta="right">{formatINR(c.ratePaise)}</Table.Td>
              <Table.Td ta="right">{formatINR(c.amountPaise)}</Table.Td>
              <Table.Td>
                <Text size="xs">{c.doctorName || c.byName}</Text>
              </Table.Td>
              <Table.Td>{canCancel && c.status === 'active' && ['service', 'procedure', 'investigation'].includes(c.source) && <CancelCharge c={c} />}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

function Tile({ label, v, color }: { label: string; v: string; color?: string }) {
  return (
    <Card withBorder radius="sm" p="xs">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={700} c={color}>
        {v}
      </Text>
    </Card>
  )
}

/** Billing frame: everything charged so far, bed days, advance and the final bill. */
export function BillingTab({ a }: Props) {
  const { data: b } = useRunningBill(a.id)
  const canCancel = useCan('ipd.services.cancel')
  if (!b) return null
  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Tile label="Billed so far" v={formatINR(b.totalPaise)} />
        <Tile label="Advance with us" v={formatINR(b.advancePaise)} color={b.advancePaise > 0 ? 'teal' : undefined} />
        <Tile label="Payer" v={b.payerName} />
        <Tile
          label="Final bill"
          v={b.finalBill ? `${b.finalBill.billNo} · ${b.finalBill.cleared ? 'cleared' : `${formatINR(b.finalBill.balancePaise)} due`}` : 'Not made yet'}
          color={b.finalBill ? (b.finalBill.cleared ? 'teal' : 'red') : undefined}
        />
      </SimpleGrid>
      <Group gap="xs">
        {b.bySource.map((s) => (
          <Badge key={s.source} variant="light" size="lg">
            {CHARGE_SOURCE_LABELS[s.source]}: {formatINR(s.amountPaise)}
          </Badge>
        ))}
        <Button size="xs" variant="default" leftSection={<IconPrinter size={14} />} component="a" href={ipdBillPrintPath(a.id)} target="_blank" ml="auto">
          Interim bill
        </Button>
        <Anchor component={Link} to={`/opd/patients/${a.patient.id}/account`} size="sm">
          Take an advance (patient account)
        </Anchor>
      </Group>
      <Text fw={600}>Bed charges</Text>
      <Table verticalSpacing={4} fz="sm" aria-label="Bed charges">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Ward</Table.Th>
            <Table.Th>From</Table.Th>
            <Table.Th>To</Table.Th>
            <Table.Th>Service</Table.Th>
            <Table.Th ta="right">Days</Table.Th>
            <Table.Th ta="right">Rate</Table.Th>
            <Table.Th ta="right">Amount</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {b.bedDays.map((d, i) => (
            <Table.Tr key={i}>
              <Table.Td>{d.wardName}</Table.Td>
              <Table.Td>{formatDate(d.from)}</Table.Td>
              <Table.Td>{formatDate(d.to)}</Table.Td>
              <Table.Td c={d.serviceId ? undefined : 'orange'}>{d.serviceName}</Table.Td>
              <Table.Td ta="right">{d.days}</Table.Td>
              <Table.Td ta="right">{formatINR(d.ratePaise)}</Table.Td>
              <Table.Td ta="right">{formatINR(d.amountPaise)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed">
        Each day is charged at the ward the patient was on that day; the day of discharge is not charged.
      </Text>
      <Text fw={600}>Services, medicines and procedures</Text>
      <ChargeTable rows={b.charges} canCancel={canCancel && !b.locked} label="All charges" />
    </Stack>
  )
}

/** IPD services or minor procedures, prescribed by the doctor, charged at the payer's tariff. */
export function ServicesTab({ a, source }: Props & { source: 'service' | 'procedure' }) {
  const canAdd = useCan('ipd.services.create')
  const canCancel = useCan('ipd.services.cancel')
  const { data: b } = useRunningBill(a.id)
  const { data: services } = useIpdServices(canAdd)
  const [f, setF] = useState({ serviceId: null as string | null, qty: 1, rate: '' as string | number, doctorName: a.doctorName, note: '', at: nowLocal() })
  const m = useIpdMutation((v: Parameters<typeof addCharge>[1]) => addCharge(a.id, v))
  const list = (services ?? []).filter((s) => s.group !== 'investigation' && (source === 'procedure' ? s.group === 'procedure' || s.group === 'package' : s.group !== 'procedure'))
  const svc = list.find((s) => s.id === f.serviceId)
  const locked = !isOpen(a) || !!b?.locked
  const rows = (b?.charges ?? []).filter((c) => c.source === source)
  return (
    <Stack gap="sm">
      {canAdd && !locked && (
        <Group align="flex-end" p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }}>
          <Select
            label={source === 'procedure' ? 'Procedure' : 'Service'}
            data={list.map((s) => ({ value: s.id, label: `${s.name}${s.openPrice ? '' : ` · ${formatINR(s.defaultRatePaise)}`}` }))}
            value={f.serviceId}
            onChange={(v) => setF({ ...f, serviceId: v })}
            searchable
            w={340}
          />
          <NumberInput label="Qty" min={1} max={999} value={f.qty} onChange={(v) => setF({ ...f, qty: Number(v) || 1 })} w={80} />
          {svc?.openPrice && <NumberInput label="Rate (₹)" withAsterisk min={0} value={f.rate} onChange={(v) => setF({ ...f, rate: v })} w={120} />}
          <TextInput label="Advised by" value={f.doctorName} onChange={(e) => setF({ ...f, doctorName: e.currentTarget.value })} w={180} />
          <TextInput type="datetime-local" label="Given at" value={f.at} onChange={(e) => setF({ ...f, at: e.currentTarget.value })} />
          <Button
            loading={m.isPending}
            disabled={!f.serviceId || (svc?.openPrice && f.rate === '')}
            onClick={() =>
              m.mutate(
                { serviceId: f.serviceId!, qty: f.qty, source, doctorName: f.doctorName, at: f.at, ...(svc?.openPrice ? { ratePaise: rupeesToPaise(Number(f.rate)) ?? 0 } : {}) },
                {
                  onSuccess: (c) => {
                    notifySaved(`${c.name} charged.`)
                    setF({ ...f, serviceId: null, qty: 1, rate: '' })
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Add
          </Button>
        </Group>
      )}
      {locked && b?.finalBill && <Alert color="gray">The final bill {b.finalBill.billNo} is made: no more charges.</Alert>}
      <ChargeTable rows={rows} canCancel={canCancel && !locked} label={source === 'procedure' ? 'Minor procedures' : 'IPD services'} />
    </Stack>
  )
}

/** Lab / radiology prescription and the investigation status (reports print from here). */
export function InvestigationsTab({ a }: Props) {
  const canOrder = useCan('ipd.investigations.create')
  const canCollect = useCan('lab.collection.view')
  const { data: services } = useIpdServices(canOrder)
  const { data: rows } = useInvestigations(a.id)
  const { data: b } = useRunningBill(a.id)
  const [ids, setIds] = useState<string[]>([])
  const m = useIpdMutation((v: { serviceIds: string[]; doctorName: string }) => orderInvestigations(a.id, v))
  const locked = !isOpen(a) || !!b?.locked
  const tests = (services ?? []).filter((s) => s.group === 'investigation')
  return (
    <Stack gap="sm">
      {canOrder && !locked && (
        <Group align="flex-end" p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }}>
          <MultiSelect
            label="Lab / radiology tests"
            data={tests.map((s) => ({ value: s.id, label: `${s.name} · ${formatINR(s.defaultRatePaise)}` }))}
            value={ids}
            onChange={setIds}
            searchable
            style={{ flex: 1 }}
          />
          <Button
            loading={m.isPending}
            disabled={!ids.length}
            onClick={() =>
              m.mutate(
                { serviceIds: ids, doctorName: a.doctorName },
                {
                  onSuccess: () => {
                    notifySaved('Sent to the lab / radiology.')
                    setIds([])
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Prescribe
          </Button>
        </Group>
      )}
      <Group gap="sm">
        <Text size="xs" c="dimmed">
          Tests go straight to the department; they are charged on the IPD bill.
        </Text>
        {canCollect && (
          <Anchor component={Link} to="/lab/collection" size="sm">
            Sample collection
          </Anchor>
        )}
        {rows?.some((r) => r.kind === 'lab' && r.ready) && (
          <Anchor href={`/print/lab-report/${a.visitId}`} target="_blank" size="sm">
            Print lab report
          </Anchor>
        )}
      </Group>
      <Table verticalSpacing={4} fz="sm" aria-label="Investigations">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Ordered</Table.Th>
            <Table.Th>Test</Table.Th>
            <Table.Th>Department</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!rows?.length && (
            <Table.Tr>
              <Table.Td colSpan={5}>
                <Text c="dimmed" ta="center" size="sm">
                  No tests yet.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
          {rows?.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td>{formatDateTime(r.orderedAt)}</Table.Td>
              <Table.Td>{r.name}</Table.Td>
              <Table.Td>{r.kind === 'lab' ? 'Laboratory' : 'Radiology'}</Table.Td>
              <Table.Td>
                <Badge size="sm" variant="light" color={r.ready ? 'teal' : r.status === 'cancelled' ? 'gray' : 'blue'}>
                  {r.statusLabel}
                </Badge>
              </Table.Td>
              <Table.Td>
                {r.kind === 'rad' && r.ready && (
                  <Anchor href={`/print/rad-report/${r.id}`} target="_blank" size="sm">
                    Report
                  </Anchor>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}

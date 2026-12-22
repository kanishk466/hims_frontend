import { ActionIcon, Alert, Anchor, Badge, Button, Card, Combobox, Group, NumberInput, Select, SimpleGrid, Stack, Text, TextInput, Textarea, Title, useCombobox } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconPrinter, IconSearch, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { adviseDischarge, discharge, makeFinalBill, saveSummary, setDiagnosis, withdrawAdvice } from '@/api/ipd'
import { useCan } from '@/auth/useCan'
import { useValueList } from '@/features/masters/queries'
import { useIcdSearch } from '@/features/opd/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { DISCHARGE_TYPES, DISCHARGE_TYPE_LABELS, type AdmissionView, type DiagnosisEntry, type DischargeSummary, type DischargeType } from '@/types/ipd'
import { dischargePrintPath, nowLocal } from './ipdLib'
import { useIpdMutation, useRunningBill } from './queries'

const isOpen = (a: AdmissionView) => a.status === 'admitted' || a.status === 'dischargeAdvised'
type SummaryBody = Omit<DischargeSummary, 'updatedBy' | 'updatedAt'>

/** Final diagnosis (ICD-10, or free text). */
export function DiagnosisCard({ a }: { a: AdmissionView }) {
  const can = useCan('ipd.diagnosis.edit')
  const [list, setList] = useState<DiagnosisEntry[]>(a.finalDiagnosis)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const { data: hits } = useIcdSearch(can ? debounced : '')
  const combobox = useCombobox()
  const m = useIpdMutation((d: DiagnosisEntry[]) => setDiagnosis(a.id, d))
  const ro = !can || !isOpen(a)
  const add = (d: DiagnosisEntry) => {
    if (!list.some((x) => x.name === d.name)) setList([...list, { ...d, primary: list.length === 0 }])
    setQ('')
    combobox.closeDropdown()
  }
  const options = (hits ?? []).filter((h) => !list.some((d) => d.code === h.code)).slice(0, 10)
  const pick = (code: string) => {
    const h = options.find((o) => o.code === code)
    if (h) add({ code: h.code, name: h.name, primary: false })
  }
  return (
    <Card withBorder radius="md">
      <Title order={5} mb="xs">
        Final diagnosis
      </Title>
      <Stack gap={6}>
        {list.map((d, i) => (
          <Group key={`${d.code}${d.name}`} gap="xs">
            {d.code && <Badge variant="outline">{d.code}</Badge>}
            <Text size="sm">{d.name}</Text>
            {d.primary ? (
              <Badge size="xs">Primary</Badge>
            ) : (
              !ro && (
                <Anchor size="xs" onClick={() => setList(list.map((x, k) => ({ ...x, primary: k === i })))}>
                  Make primary
                </Anchor>
              )
            )}
            {!ro && (
              <ActionIcon variant="subtle" size="sm" color="red" onClick={() => setList(list.filter((_, k) => k !== i))} aria-label={`Remove ${d.name}`}>
                <IconX size={12} />
              </ActionIcon>
            )}
          </Group>
        ))}
        {!list.length && (
          <Text size="sm" c="dimmed">
            Not entered yet.
          </Text>
        )}
        {!ro && (
          <Group align="flex-end">
            <Combobox store={combobox} onOptionSubmit={pick}>
              <Combobox.Target>
                <TextInput
                  leftSection={<IconSearch size={14} />}
                  placeholder="ICD-10 code or words"
                  value={q}
                  onChange={(e) => {
                    setQ(e.currentTarget.value)
                    combobox.openDropdown()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !options.length && q.trim().length >= 3) {
                      e.preventDefault()
                      add({ code: '', name: q.trim(), primary: false })
                    }
                  }}
                  w={360}
                  aria-label="Find a diagnosis"
                />
              </Combobox.Target>
              <Combobox.Dropdown hidden={!options.length}>
                <Combobox.Options>
                  {options.map((o) => (
                    <Combobox.Option key={o.code} value={o.code}>
                      {o.code} · {o.name}
                    </Combobox.Option>
                  ))}
                </Combobox.Options>
              </Combobox.Dropdown>
            </Combobox>
            <Button loading={m.isPending} disabled={!list.length} onClick={() => m.mutate(list, { onSuccess: () => notifySaved('Final diagnosis saved.'), onError: (e) => showApiError(e) })}>
              Save diagnosis
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  )
}

function AdviceCard({ a }: { a: AdmissionView }) {
  const can = useCan('ipd.discharge.create')
  const [type, setType] = useState<DischargeType>(a.dischargeAdvice?.type ?? 'normal')
  const [expectedAt, setExpected] = useState(a.dischargeAdvice?.expectedAt ?? nowLocal())
  const [remarks, setRemarks] = useState(a.dischargeAdvice?.remarks ?? '')
  const m = useIpdMutation((v: { type: DischargeType; expectedAt: string; remarks: string }) => adviseDischarge(a.id, v))
  const w = useIpdMutation(() => withdrawAdvice(a.id))
  return (
    <Card withBorder radius="md">
      <Title order={5} mb="xs">
        Discharge advice
      </Title>
      {a.dischargeAdvice && (
        <Alert color="orange" mb="xs" p="xs">
          {a.dischargeAdvice.typeLabel}, expected {a.dischargeAdvice.expectedAt.replace('T', ' ')} · advised by {a.dischargeAdvice.advisedBy}
          {a.dischargeAdvice.remarks ? ` · ${a.dischargeAdvice.remarks}` : ''}
        </Alert>
      )}
      {can && isOpen(a) && !(a.finalBill && a.finalBill.status !== 'cancelled') && (
        <Stack gap="xs">
          <Group grow align="flex-end">
            <Select
              label="Discharge type"
              data={DISCHARGE_TYPES.map((t) => ({ value: t, label: DISCHARGE_TYPE_LABELS[t] }))}
              value={type}
              onChange={(v) => setType((v ?? 'normal') as DischargeType)}
              allowDeselect={false}
            />
            <TextInput type="datetime-local" label="Expected discharge" value={expectedAt} onChange={(e) => setExpected(e.currentTarget.value)} />
          </Group>
          <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
          <Group justify="flex-end">
            {a.status === 'dischargeAdvised' && (
              <Button variant="subtle" color="gray" loading={w.isPending} onClick={() => w.mutate(undefined, { onSuccess: () => notifySaved('Advice withdrawn.'), onError: (e) => showApiError(e) })}>
                Withdraw advice
              </Button>
            )}
            <Button loading={m.isPending} onClick={() => m.mutate({ type, expectedAt, remarks }, { onSuccess: () => notifySaved('Discharge advised.'), onError: (e) => showApiError(e) })}>
              {a.status === 'dischargeAdvised' ? 'Update advice' : 'Advise discharge'}
            </Button>
          </Group>
        </Stack>
      )}
    </Card>
  )
}

const SUMMARY_FIELDS: { key: keyof SummaryBody; label: string }[] = [
  { key: 'presentingComplaints', label: 'Presenting complaints' },
  { key: 'history', label: 'History' },
  { key: 'examination', label: 'Examination at admission' },
  { key: 'investigations', label: 'Significant investigations' },
  { key: 'course', label: 'Course in hospital' },
  { key: 'procedures', label: 'Procedures / surgery done' },
  { key: 'conditionAtDischarge', label: 'Condition at discharge' },
  { key: 'medications', label: 'Medicines on discharge' },
  { key: 'advice', label: 'Advice' },
  { key: 'followUp', label: 'Follow-up' },
]

function SummaryCard({ a }: { a: AdmissionView }) {
  const can = useCan(['ipd.diagnosis.edit', 'ipd.discharge.create'])
  const canPrint = useCan('ipd.discharge.print')
  const [s, setS] = useState<SummaryBody>(Object.fromEntries(SUMMARY_FIELDS.map((f) => [f.key, a.dischargeSummary?.[f.key] ?? ''])) as SummaryBody)
  const m = useIpdMutation((v: SummaryBody) => saveSummary(a.id, v))
  const ro = !can || a.status === 'cancelled'
  return (
    <Card withBorder radius="md">
      <Group justify="space-between" mb="xs">
        <Title order={5}>Discharge summary</Title>
        {canPrint && (
          <Button size="xs" variant="default" leftSection={<IconPrinter size={14} />} component="a" href={dischargePrintPath(a.id)} target="_blank">
            Print summary
          </Button>
        )}
      </Group>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        {SUMMARY_FIELDS.map((f) => (
          <Textarea key={f.key} label={f.label} autosize minRows={2} readOnly={ro} value={s[f.key]} onChange={(e) => setS({ ...s, [f.key]: e.currentTarget.value })} />
        ))}
      </SimpleGrid>
      {a.dischargeSummary?.updatedBy && (
        <Text size="xs" c="dimmed" mt={4}>
          Last saved by {a.dischargeSummary.updatedBy} on {formatDateTime(a.dischargeSummary.updatedAt!)}
        </Text>
      )}
      {!ro && (
        <Group justify="flex-end" mt="xs">
          <Button loading={m.isPending} onClick={() => m.mutate(s, { onSuccess: () => notifySaved('Discharge summary saved.'), onError: (e) => showApiError(e) })}>
            Save summary
          </Button>
        </Group>
      )}
    </Card>
  )
}

function FinalBillCard({ a }: { a: AdmissionView }) {
  const canBill = useCan('ipd.billing.create')
  const canDischarge = useCan('ipd.discharge.create')
  const { data: b } = useRunningBill(a.id)
  const { data: reasons } = useValueList('discountReason')
  const [discountPercent, setDiscount] = useState(0)
  const [discountReason, setReason] = useState<string | null>(null)
  const fb = useIpdMutation((v: { discountPercent: number; discountReason?: string }) => makeFinalBill(a.id, v))
  const dis = useIpdMutation(() => discharge(a.id))
  const billed = a.finalBill && a.finalBill.status !== 'cancelled' ? a.finalBill : null
  return (
    <Card withBorder radius="md">
      <Title order={5} mb="xs">
        Final bill and discharge
      </Title>
      {a.status === 'discharged' ? (
        <Alert color="teal">
          Discharged on {formatDateTime(a.dischargedAt!)} by {a.dischargedByName}.
        </Alert>
      ) : (
        <Stack gap="xs">
          <Text size="sm">
            Billed so far: <b>{b ? formatINR(b.totalPaise) : '…'}</b>
            {b && b.advancePaise > 0 ? ` · advance with us ${formatINR(b.advancePaise)} (used at the cashier)` : ''}
          </Text>
          {a.pendingIndents > 0 && (
            <Alert color="orange" p="xs">
              {a.pendingIndents} medication order(s) still open: issue or cancel them before the final bill.
            </Alert>
          )}
          {!billed && canBill && a.status === 'dischargeAdvised' && (
            <Group align="flex-end">
              <NumberInput label="Discount %" min={0} max={100} value={discountPercent} onChange={(v) => setDiscount(Number(v) || 0)} w={110} />
              {discountPercent > 0 && (
                <Select label="Discount reason" withAsterisk data={(reasons ?? []).map((r) => ({ value: r.label, label: r.label }))} value={discountReason} onChange={setReason} w={220} />
              )}
              <Button
                loading={fb.isPending}
                disabled={discountPercent > 0 && !discountReason}
                onClick={() =>
                  fb.mutate(
                    { discountPercent, ...(discountReason ? { discountReason } : {}) },
                    { onSuccess: (x) => notifySaved(`Final bill ${x.finalBill?.billNo ?? ''} made: collect it at billing.`), onError: (e) => showApiError(e) },
                  )
                }
              >
                Make final bill
              </Button>
            </Group>
          )}
          {!billed && a.status === 'admitted' && (
            <Text size="sm" c="dimmed">
              The final bill is made after the doctor advises discharge.
            </Text>
          )}
          {billed && (
            <Group gap="sm">
              <Badge size="lg" variant="light" color={billed.cleared ? 'teal' : 'red'}>
                Bill {billed.billNo}: {formatINR(billed.netPaise)} · paid {formatINR(billed.paidPaise)}
                {billed.cleared ? ' · cleared' : ` · ${formatINR(billed.balancePaise)} due`}
              </Badge>
              {!billed.cleared && (
                <Anchor component={Link} to="/opd/billing" size="sm">
                  Collect at billing
                </Anchor>
              )}
            </Group>
          )}
          {canDischarge && a.status === 'dischargeAdvised' && (
            <Group justify="flex-end">
              <Button
                color="teal"
                loading={dis.isPending}
                disabled={!a.finalDiagnosis.length || (!!billed && !billed.cleared)}
                onClick={() => dis.mutate(undefined, { onSuccess: () => notifySaved(`${a.patient.name} discharged; the bed is free.`), onError: (e) => showApiError(e) })}
              >
                Discharge patient
              </Button>
            </Group>
          )}
          {a.status === 'dischargeAdvised' && !a.finalDiagnosis.length && (
            <Text size="xs" c="orange">
              Enter the final diagnosis before discharge.
            </Text>
          )}
        </Stack>
      )}
    </Card>
  )
}

/** Final diagnosis → discharge advice → summary → final bill → discharge. */
export function DischargeTab({ a }: { a: AdmissionView }) {
  return (
    <Stack gap="md">
      <DiagnosisCard key={`d${a.finalDiagnosis.length}`} a={a} />
      <AdviceCard key={`a${a.status}`} a={a} />
      <SummaryCard key={`s${a.dischargeSummary?.updatedAt ?? ''}`} a={a} />
      <FinalBillCard a={a} />
    </Stack>
  )
}

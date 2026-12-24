import { Alert, Badge, Button, Card, Checkbox, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, Textarea, TextInput } from '@mantine/core'
import { IconAdjustments, IconRefresh, IconShieldCheck } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { markFindingOk, reopenFinding, runRevenueCheck, saveRevenueSettings } from '@/api/revenue'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { Finding, FindingStatus, RevenueKind, RevenueOverview } from '@/types/revenue'
import { useFindings, useRevenueMutation, useRevenueOverview } from './queries'

export const KIND_LABELS: Record<RevenueKind, string> = { leak: 'Not billed', due: 'Not collected', review: 'To review' }
const KIND_COLORS: Record<RevenueKind, string> = { leak: 'red', due: 'orange', review: 'grape' }
/** A check older than this runs again when the screen opens. */
const STALE_MS = 30 * 60_000

/** Where "Fix" opens, and what it says. */
export function fixLink(f: Finding): { to: string; label: string } | null {
  const l = f.link
  if (!l) return null
  switch (l.kind) {
    case 'billing':
      return { to: `/opd/billing?visit=${l.id}`, label: 'Bill it' }
    case 'bill':
      return l.visitId ? { to: `/opd/billing?visit=${l.visitId}${f.kind === 'due' ? `&pay=${l.id}` : ''}`, label: f.kind === 'due' ? 'Collect' : 'Open bill' } : null
    case 'pharmacy':
      return { to: '/pharmacy/sales', label: f.kind === 'due' ? 'Collect' : 'Open sales' }
    case 'ipd':
      return { to: `/ipd/patients/${l.id}`, label: f.kind === 'leak' ? 'Open running bill' : 'Open patient' }
    case 'ot':
      return { to: `/ot/cases/${l.id}`, label: 'Open OT case' }
    case 'credit':
      return { to: '/credit/generate', label: 'Invoice it' }
  }
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <Card withBorder radius="md" p="md">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text size="xl" fw={700} c={color}>
        {value}
      </Text>
      <Text size="xs" c="dimmed">
        {sub}
      </Text>
    </Card>
  )
}

function SettingsModal({ overview, onClose }: { overview: RevenueOverview; onClose: () => void }) {
  const [muted, setMuted] = useState<string[]>(overview.settings.mutedRules)
  const [discount, setDiscount] = useState<number | string>(overview.settings.discountPercent)
  const [refund, setRefund] = useState<number | string>(overview.settings.refundPaise / 100)
  const save = useRevenueMutation(saveRevenueSettings)
  const submit = () =>
    save.mutate(
      { mutedRules: muted, discountPercent: Number(discount) || 0, refundPaise: Math.round((Number(refund) || 0) * 100) },
      {
        onSuccess: () => {
          notifySaved('Revenue guard rules saved')
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title="Revenue guard rules" size="lg">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Turn off a rule your hospital does not need (for example, doctor visits included in the bed charge).
        </Text>
        {overview.rules.map((r) => (
          <Checkbox
            key={r.rule}
            checked={!muted.includes(r.rule)}
            onChange={(e) => setMuted((m) => (e.currentTarget.checked ? m.filter((x) => x !== r.rule) : [...m, r.rule]))}
            label={
              <Group gap={6}>
                {r.label}
                <Badge size="xs" variant="light" color={KIND_COLORS[r.kind]}>
                  {KIND_LABELS[r.kind]}
                </Badge>
              </Group>
            }
            description={r.description}
          />
        ))}
        <Group grow>
          <NumberInput label="Flag discounts from" suffix="%" min={1} max={100} value={discount} onChange={setDiscount} />
          <NumberInput label="Flag refunds from" prefix="₹" min={1} thousandSeparator="," value={refund} onChange={setRefund} />
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function OkModal({ finding, onClose }: { finding: Finding; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ok = useRevenueMutation((r: string) => markFindingOk(finding.id, r))
  const submit = () => {
    if (reason.trim().length < 3) return setError('Say why this is OK')
    ok.mutate(reason.trim(), {
      onSuccess: () => {
        notifySaved('Marked OK')
        onClose()
      },
      onError: (e) => showApiError(e),
    })
  }
  return (
    <Modal opened onClose={onClose} title="Mark as OK">
      <Stack gap="sm">
        <Text size="sm">
          <b>{finding.title}</b> · {finding.patientName}
        </Text>
        <Text size="sm" c="dimmed">
          It will not be flagged again. Everyone with the revenue guard sees who marked it and why.
        </Text>
        <Textarea
          label="Why is this OK?"
          placeholder="e.g. free camp patient, approved by MD"
          autosize
          minRows={2}
          maxLength={300}
          value={reason}
          error={error}
          onChange={(e) => {
            setReason(e.currentTarget.value)
            setError(null)
          }}
          data-autofocus
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={ok.isPending}>
            Mark OK
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/**
 * Revenue guard (23-Dec): money earned but not billed, bills not collected, and bills to look at
 * again, from the hospital's own data. "Fix" opens the screen where staff bill or collect it;
 * the next check closes the finding and counts what was recovered.
 */
export function RevenueGuardPage() {
  const canEdit = useCan('revenue.guard.edit')
  const { data: ov } = useRevenueOverview()
  const [status, setStatus] = useState<FindingStatus>('open')
  const [kind, setKind] = useState<RevenueKind | 'all'>('all')
  const [rule, setRule] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const { data: list, isLoading } = useFindings({ status, kind: kind === 'all' ? undefined : kind, rule: rule ?? undefined, q: q.trim() || undefined })
  const run = useRevenueMutation(runRevenueCheck)
  const reopen = useRevenueMutation(reopenFinding)
  const [okFor, setOkFor] = useState<Finding | null>(null)
  const [settings, setSettings] = useState(false)

  const check = () =>
    run.mutate(undefined, {
      onSuccess: (r) =>
        notifySaved(r.opened || r.fixed ? `Checked: ${r.opened} new, ${r.fixed} fixed${r.recoveredPaise ? ` (${formatINR(r.recoveredPaise)} recovered)` : ''}` : 'Checked: nothing new'),
      onError: (e) => showApiError(e),
    })
  // An old (or no) check runs by itself once when the screen opens.
  const autoRan = useRef(false)
  useEffect(() => {
    if (!ov || autoRan.current) return
    autoRan.current = true
    if (!ov.lastRunAt || Date.now() - new Date(ov.lastRunAt).getTime() > STALE_MS) run.mutate(undefined, { onError: (e) => showApiError(e) })
  }, [ov, run])

  const ruleOptions = (ov?.byRule ?? [])
    .filter((r) => !ov?.settings.mutedRules.includes(r.rule))
    .map((r) => ({ value: r.rule, label: status === 'open' && r.count ? `${r.label} (${r.count})` : r.label }))
  const total = (list ?? []).reduce((t, f) => t + (status === 'fixed' ? f.recoveredPaise : f.amountPaise), 0)

  return (
    <Stack gap="lg">
      <PageHeader
        title="Revenue guard"
        meta={
          ov?.lastRunAt ? (
            <>
              Last checked {formatDateTime(ov.lastRunAt)}
              {ov.lastRunByName ? ` by ${ov.lastRunByName}` : ''} · looks back {ov.windowDays} days
            </>
          ) : run.isPending ? (
            'Checking…'
          ) : (
            'Not checked yet'
          )
        }
        actions={
          <Group gap="xs">
            {canEdit && ov && (
              <Button variant="default" leftSection={<IconAdjustments size={16} />} onClick={() => setSettings(true)}>
                Rules
              </Button>
            )}
            <Button leftSection={<IconRefresh size={16} />} onClick={check} loading={run.isPending}>
              Check now
            </Button>
          </Group>
        }
      />

      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }}>
        <Stat label="Not billed" value={ov ? formatINR(ov.kinds.leak.amountPaise) : '…'} sub={ov ? `${ov.kinds.leak.count} open` : ''} color="red" />
        <Stat label="Not collected" value={ov ? formatINR(ov.kinds.due.amountPaise) : '…'} sub={ov ? `${ov.kinds.due.count} bills` : ''} color="orange" />
        <Stat label="To review" value={ov ? String(ov.kinds.review.count) : '…'} sub={ov ? `${formatINR(ov.kinds.review.amountPaise)} in discounts, refunds…` : ''} color="grape" />
        <Stat label="Recovered this month" value={ov ? formatINR(ov.thisMonth.recoveredPaise) : '…'} sub={ov ? `${ov.thisMonth.fixed} fixed` : ''} color="teal" />
      </SimpleGrid>

      <Group gap="sm" align="flex-end" wrap="wrap">
        <SegmentedControl
          value={status}
          onChange={(v) => setStatus(v as FindingStatus)}
          data={[
            { value: 'open', label: 'Open' },
            { value: 'fixed', label: 'Fixed' },
            { value: 'ok', label: 'Marked OK' },
          ]}
        />
        <SegmentedControl
          value={kind}
          onChange={(v) => {
            setKind(v as RevenueKind | 'all')
            setRule(null)
          }}
          data={[{ value: 'all', label: 'All' }, ...(['leak', 'due', 'review'] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }))]}
        />
        <Select
          placeholder="Every rule"
          aria-label="Rule"
          clearable
          w={260}
          value={rule}
          onChange={setRule}
          data={kind === 'all' ? ruleOptions : ruleOptions.filter((o) => ov?.byRule.find((r) => r.rule === o.value)?.kind === kind)}
        />
        <TextInput placeholder="Patient, UHID, bill…" aria-label="Search" w={220} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </Group>

      {ov && status === 'open' && !isLoading && list?.length === 0 && !q && !rule && kind === 'all' && (
        <Alert color="teal" icon={<IconShieldCheck size={18} />} title="Nothing leaking">
          Every order, consultation, bed day and surgery in the last {ov.windowDays} days is billed, and no bill is waiting.
        </Alert>
      )}

      <Card withBorder radius="md" p={0}>
        <Table.ScrollContainer minWidth={900}>
          <Table striped verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>What</Table.Th>
                <Table.Th ta="right">{status === 'fixed' ? 'Recovered' : 'Amount'}</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text c="dimmed" size="sm">
                      Loading…
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {!isLoading && list?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text c="dimmed" size="sm">
                      {status === 'open' ? 'No open findings.' : status === 'fixed' ? 'Nothing fixed yet.' : 'Nothing marked OK.'}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {(list ?? []).map((f) => {
                const fix = fixLink(f)
                return (
                  <Table.Tr key={f.id}>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{formatDay(f.refDate)}</Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {f.patientName}
                      </Text>
                      {f.uhid && (
                        <Text size="xs" c="dimmed">
                          {f.uhid}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Group gap={6} wrap="nowrap" align="flex-start">
                        <Badge size="xs" variant="light" color={KIND_COLORS[f.kind]} style={{ flexShrink: 0, marginTop: 3 }}>
                          {f.ruleLabel}
                        </Badge>
                        <div>
                          <Text size="sm" fw={500}>
                            {f.title}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {f.detail}
                          </Text>
                          {f.status === 'ok' && (
                            <Text size="xs" c="teal">
                              OK by {f.okByName}: {f.okReason}
                            </Text>
                          )}
                          {f.status === 'fixed' && f.closedAt && (
                            <Text size="xs" c="teal">
                              Fixed {formatDateTime(f.closedAt)}
                            </Text>
                          )}
                        </div>
                      </Group>
                    </Table.Td>
                    <Table.Td ta="right" fw={600} style={{ whiteSpace: 'nowrap' }}>
                      {status === 'fixed' ? (f.recoveredPaise ? formatINR(f.recoveredPaise) : '—') : f.amountPaise ? formatINR(f.amountPaise) : '—'}
                    </Table.Td>
                    <Table.Td>
                      <Group gap={6} justify="flex-end" wrap="nowrap">
                        {f.status === 'open' && fix && (
                          <Button size="xs" component={Link} to={fix.to}>
                            {fix.label}
                          </Button>
                        )}
                        {f.status === 'open' && canEdit && (
                          <Button size="xs" variant="default" onClick={() => setOkFor(f)}>
                            OK
                          </Button>
                        )}
                        {f.status === 'ok' && canEdit && (
                          <Button size="xs" variant="default" loading={reopen.isPending && reopen.variables === f.id} onClick={() => reopen.mutate(f.id, { onError: (e) => showApiError(e) })}>
                            Open again
                          </Button>
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                )
              })}
              {!!list?.length && total > 0 && (
                <Table.Tr>
                  <Table.Td colSpan={3} fw={700}>
                    Total ({list.length})
                  </Table.Td>
                  <Table.Td ta="right" fw={700}>
                    {formatINR(total)}
                  </Table.Td>
                  <Table.Td />
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>

      {okFor && <OkModal finding={okFor} onClose={() => setOkFor(null)} />}
      {settings && ov && <SettingsModal overview={ov} onClose={() => setSettings(false)} />}
    </Stack>
  )
}

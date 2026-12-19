import { Badge, Group, Text } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { formatDate } from '@/lib/dates'
import type { PlanState, PlanStatus } from '@/types/plans'

/** 19-Dec: how each state of the paid period is named and coloured. */
const PLAN_STATE_META: Record<PlanState, { label: string; color: string }> = {
  active: { label: 'Active', color: 'teal' },
  expiring: { label: 'Ending soon', color: 'yellow' },
  grace: { label: 'In grace', color: 'orange' },
  readOnly: { label: 'Read-only', color: 'red' },
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/** One line for Platform → Clinics: when the plan ends and where the clinic stands. */
export function PlanStatusLine({ status }: { status: PlanStatus | undefined }) {
  if (!status?.expiresAt) {
    return (
      <Text size="xs" c="dimmed">
        No end date
      </Text>
    )
  }
  const meta = PLAN_STATE_META[status.state]
  const detail =
    status.state === 'grace' ? `read-only in ${days(status.daysLeft ?? 0)}` : status.state === 'readOnly' ? `since ${formatDate(status.graceEndsAt!)}` : `${days(status.daysLeft ?? 0)} left`
  return (
    <Group gap={6} wrap="nowrap">
      <Text size="xs" c="dimmed">
        {status.state === 'grace' || status.state === 'readOnly' ? 'Ended' : 'Ends'} {formatDate(status.expiresAt)} · {detail}
      </Text>
      {status.state !== 'active' && (
        <Badge size="xs" color={meta.color} variant="light">
          {meta.label}
        </Badge>
      )}
    </Group>
  )
}

/** "Plan ends on" in the Edit clinic forms; empty = no end date. */
export function PlanEndDateField({ value, onChange, error }: { value: string | null | undefined; onChange: (v: string | null) => void; error?: string }) {
  return (
    <DatePickerInput
      label="Plan ends on"
      description="Last paid day; empty = no end date"
      placeholder="No end date"
      valueFormat="DD-MM-YYYY"
      clearable
      clearButtonProps={{ 'aria-label': 'Clear plan end date' }}
      value={value ?? null}
      onChange={(v) => onChange(v ? String(v).slice(0, 10) : null)}
      error={error}
    />
  )
}

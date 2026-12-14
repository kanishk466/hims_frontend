import { Badge, Box, Group, Select, Text, TextInput, Tooltip } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { DateRange } from '@/features/pharmacy/shared'
import { formatDateTime } from '@/lib/dates'
import { LAB_STATUS_COLORS, LAB_STATUS_LABELS, type LabFlag, type LabPatient, type LabRequestStatus } from '@/types/lab'
import { FLAG_LABEL, flagColor, vialColor } from './lib'
import { useLabLists } from './queries'

/** A coloured vial dot with the container's name (Lavender = EDTA…). */
export function Vial({ container, withLabel }: { container: string; withLabel?: boolean }) {
  const { data: lists } = useLabLists()
  const c = lists?.containers.find((x) => x.code === container)
  const dot = (
    <Box
      component="span"
      aria-label={c?.label ?? container}
      style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 7, background: vialColor(c?.color), border: '1px solid var(--mantine-color-dark-2)', flex: 'none' }}
    />
  )
  if (!withLabel) return <Tooltip label={c?.label ?? container}>{dot}</Tooltip>
  return (
    <Group gap={6} wrap="nowrap">
      {dot}
      <Text size="sm">{c?.label ?? container}</Text>
    </Group>
  )
}

export function LabStatusBadge({ status, hold }: { status: LabRequestStatus; hold?: boolean }) {
  return (
    <Group gap={4} wrap="nowrap">
      <Badge variant="light" color={LAB_STATUS_COLORS[status]}>
        {LAB_STATUS_LABELS[status]}
      </Badge>
      {hold && (
        <Badge variant="filled" color="yellow">
          Hold
        </Badge>
      )}
    </Group>
  )
}

export function FlagBadge({ flag }: { flag: LabFlag }) {
  if (!flag) return null
  return (
    <Badge size="sm" variant={flag === 'LL' || flag === 'HH' ? 'filled' : 'light'} color={flagColor(flag)}>
      {FLAG_LABEL[flag]}
    </Badge>
  )
}

export function PatientCell({ p }: { p: LabPatient }) {
  return (
    <div>
      <Text size="sm" fw={500}>
        {p.name}
      </Text>
      <Text size="xs" c="dimmed">
        {p.uhid} · {p.ageText} / {p.gender}
      </Text>
    </div>
  )
}

export function SectionName({ code }: { code: string }) {
  const { data: lists } = useLabLists()
  return <>{lists?.sections.find((s) => s.code === code)?.label ?? code}</>
}

/** Turn-around: received + promised minutes, shown against the clock. */
export function TatBadge({ due, done }: { due: string | null; done?: string | null }) {
  const [now] = useState(() => Date.now())
  if (!due) return null
  const late = (done ? new Date(done).getTime() : now) > new Date(due).getTime()
  return (
    <Tooltip label={`Due by ${formatDateTime(due)}`}>
      <Badge size="sm" variant={late ? 'filled' : 'light'} color={late ? 'red' : 'green'}>
        {late ? 'Beyond TAT' : 'Within TAT'}
      </Badge>
    </Tooltip>
  )
}

/** Filters shared by the lab lists: dates (when they apply), section, search. */
export function LabFilters({
  range,
  onRange,
  section,
  onSection,
  q,
  onQ,
  children,
}: {
  range?: { from: string; to: string }
  onRange?: (r: { from: string; to: string }) => void
  section: string | null
  onSection: (s: string | null) => void
  q: string
  onQ: (q: string) => void
  children?: React.ReactNode
}) {
  const { data: lists } = useLabLists()
  return (
    <Group gap="sm" align="flex-end" wrap="wrap">
      {children}
      {range && onRange && <DateRange from={range.from} to={range.to} onChange={onRange} />}
      <Select label="Section" placeholder="All" data={(lists?.sections ?? []).map((s) => ({ value: s.code, label: s.label }))} value={section} onChange={onSection} clearable w={180} />
      <TextInput label="Search" placeholder="Name, UHID, mobile or sample no." leftSection={<IconSearch size={14} />} value={q} onChange={(e) => onQ(e.currentTarget.value)} w={260} />
    </Group>
  )
}

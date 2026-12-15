import { Badge, Group, Select, Text, TextInput, Tooltip } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { lazy, useState } from 'react'
import { DateRange } from '@/features/pharmacy/shared'
import { formatDateTime } from '@/lib/dates'
import { RAD_REPORT, RAD_STATUS, type RadPatient, type RadReportStatus, type RadStatus } from '@/types/radiology'
import { useRadLists } from './queries'

/** The report editor, loaded only when a screen shows it. */
export const LazyRichEditor = lazy(() => import('./RichEditor'))

export function RadStatusBadge({ status, portable }: { status: RadStatus; portable?: boolean }) {
  return (
    <Group gap={4} wrap="nowrap">
      <Badge variant="light" color={RAD_STATUS[status].color}>
        {RAD_STATUS[status].label}
      </Badge>
      {portable && (
        <Badge variant="outline" color="indigo" size="sm">
          Portable
        </Badge>
      )}
    </Group>
  )
}

export function ReportBadge({ status, hold }: { status: RadReportStatus; hold?: boolean }) {
  return (
    <Group gap={4} wrap="nowrap">
      <Badge variant="light" color={RAD_REPORT[status].color}>
        {RAD_REPORT[status].label}
      </Badge>
      {hold && (
        <Badge variant="filled" color="yellow">
          Hold
        </Badge>
      )}
    </Group>
  )
}

export function PatientCell({ p }: { p: RadPatient }) {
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
  const { data: lists } = useRadLists()
  return <>{lists?.sections.find((s) => s.code === code)?.label ?? code}</>
}

/** Turn-around: patient in + promised minutes, against the clock (or the approval time). */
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

/** Filters shared by the radiology lists: dates (when they apply), section, search. */
export function RadFilters({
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
  const { data: lists } = useRadLists()
  return (
    <Group gap="sm" align="flex-end" wrap="wrap">
      {children}
      {range && onRange && <DateRange from={range.from} to={range.to} onChange={onRange} />}
      <Select label="Section" placeholder="All" data={(lists?.sections ?? []).map((s) => ({ value: s.code, label: s.label }))} value={section} onChange={onSection} clearable w={180} />
      <TextInput label="Search" placeholder="Name, UHID, mobile or accession no." leftSection={<IconSearch size={14} />} value={q} onChange={(e) => onQ(e.currentTarget.value)} w={260} />
    </Group>
  )
}

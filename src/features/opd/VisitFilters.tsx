import { Badge, Button, Card, Group, SegmentedControl, Select, Text, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconFilterOff } from '@tabler/icons-react'
import type { VisitSearch } from '@/api/visits'
import { TRIAGE_COLOR, TRIAGE_LABEL } from '@/lib/opd/triage'
import type { TriageCode } from '@/types/opd'
import { useDepartments, useDoctors } from '../masters/queries'

const toYmd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : undefined

/**
 * Client change request (28-Nov): filters for the Vitals and Doctor workbench screens. Dates are
 * the visit (bill) date. The status filter is the vitals status on the Vitals screen and the
 * consultation status on the workbench ("Review" = follow-up visits).
 */
export function VisitFilters({ value, onChange, mode, defaults }: { value: VisitSearch; onChange: (v: VisitSearch) => void; mode: 'vitals' | 'workbench'; defaults: VisitSearch }) {
  const { data: departments } = useDepartments()
  const { data: allDoctors } = useDoctors()
  const doctors = value.departmentId ? allDoctors?.filter((d) => d.departmentId === value.departmentId) : allDoctors
  const set = (patch: Partial<VisitSearch>) => onChange({ ...value, ...patch })
  const text = (k: 'uhid' | 'mobile' | 'name') => (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.currentTarget.value || undefined })
  const status = mode === 'vitals' ? (value.vitals ?? 'all') : (value.consult ?? 'all')
  return (
    <Card withBorder radius="md" p="sm">
      <Group gap="sm" align="flex-end">
        <DatePickerInput label="From date" valueFormat="DD-MM-YYYY" value={value.from ?? null} onChange={(d) => set({ from: toYmd(d) })} maxDate={value.to ? new Date(value.to) : undefined} w={140} size="xs" />
        <DatePickerInput label="To date" valueFormat="DD-MM-YYYY" value={value.to ?? null} onChange={(d) => set({ to: toYmd(d) })} minDate={value.from ? new Date(value.from) : undefined} w={140} size="xs" />
        <Select
          label="Department"
          placeholder="All"
          size="xs"
          w={170}
          clearable
          searchable
          data={(departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
          value={value.departmentId ?? null}
          onChange={(v) => set({ departmentId: v ?? undefined, doctorId: v && value.doctorId && allDoctors?.find((d) => d.id === value.doctorId)?.departmentId !== v ? undefined : value.doctorId })}
        />
        <Select label="Doctor name" placeholder="All" size="xs" w={190} clearable searchable data={(doctors ?? []).map((d) => ({ value: d.id, label: d.name }))} value={value.doctorId ?? null} onChange={(v) => set({ doctorId: v ?? undefined })} />
        <TextInput label="Patient UHID" size="xs" w={140} value={value.uhid ?? ''} onChange={text('uhid')} />
        <TextInput label="Patient contact" size="xs" w={130} inputMode="numeric" value={value.mobile ?? ''} onChange={text('mobile')} />
        <TextInput label="Patient name" size="xs" w={160} value={value.name ?? ''} onChange={text('name')} />
        {mode === 'vitals' && (
          <Select
            label="Triage code"
            placeholder="All"
            size="xs"
            w={160}
            clearable
            data={(Object.keys(TRIAGE_LABEL) as TriageCode[]).map((t) => ({ value: t, label: TRIAGE_LABEL[t] }))}
            value={value.triage ?? null}
            onChange={(v) => set({ triage: (v as TriageCode | null) ?? undefined })}
          />
        )}
        <div>
          <Text size="xs" fw={500} mb={4}>
            Status
          </Text>
          {mode === 'vitals' ? (
            <SegmentedControl
              size="xs"
              aria-label="Vitals status"
              value={status}
              onChange={(v) => set({ vitals: v === 'all' ? undefined : (v as 'pending' | 'done') })}
              data={[
                { value: 'all', label: 'All' },
                { value: 'pending', label: 'Pending' },
                { value: 'done', label: 'Completed' },
              ]}
            />
          ) : (
            <SegmentedControl
              size="xs"
              aria-label="Consultation status"
              value={status}
              onChange={(v) => set({ consult: v === 'all' ? undefined : (v as 'pending' | 'completed' | 'review') })}
              data={[
                { value: 'all', label: 'All' },
                { value: 'pending', label: 'Pending' },
                { value: 'completed', label: 'Completed' },
                { value: 'review', label: 'Review' },
              ]}
            />
          )}
        </div>
        <Button size="xs" variant="subtle" color="gray" leftSection={<IconFilterOff size={14} />} onClick={() => onChange(defaults)}>
          Clear
        </Button>
      </Group>
    </Card>
  )
}

export function TriageBadge({ triage }: { triage?: TriageCode | null }) {
  if (!triage) return null
  return (
    <Badge size="xs" color={TRIAGE_COLOR[triage]} variant="filled" title={TRIAGE_LABEL[triage]} style={{ flexShrink: 0 }}>
      {triage}
    </Badge>
  )
}

import { Badge, Group, Select, Text, type SelectProps } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { useState } from 'react'
import { useSession } from '@/auth/queries'
import { useDrugs } from '@/features/masters/queries'
import { formatDay } from '@/lib/dates'
import type { Drug } from '@/types/masters'
import { REQUISITION_STATUS_COLORS, REQUISITION_STATUS_LABELS, STOCK_STATUS_COLORS, STOCK_STATUS_LABELS, type RequisitionStatus, type StockStatus } from '@/types/pharmacy'
import { itemLabel, useScopedStores } from './lib'
import { useLocations } from './queries'

export function StoreSelect({ value, onChange, ...rest }: { value: string | null; onChange: (id: string | null) => void } & Omit<SelectProps, 'value' | 'onChange' | 'data'>) {
  const stores = useScopedStores()
  return <Select label="Store" data={(stores ?? []).map((s) => ({ value: s.id, label: s.name }))} value={value} onChange={onChange} allowDeselect={false} w={200} {...rest} />
}

/** Roles (and store roles) that can hold stock (role-wise stores, 12-Dec). `exclude` hides e.g. the issuing store. */
export function LocationSelect({
  value,
  onChange,
  exclude,
  onlyDepartments,
  ...rest
}: { value: string | null; onChange: (id: string | null) => void; exclude?: string | null; onlyDepartments?: boolean } & Omit<SelectProps, 'value' | 'onChange' | 'data'>) {
  const { data } = useLocations()
  const rows = (data ?? []).filter((l) => l.id !== exclude && (!onlyDepartments || l.type !== 'pharmacy'))
  return <Select label="Role" searchable data={rows.map((l) => ({ value: l.id, label: l.name }))} value={value} onChange={onChange} w={240} {...rest} />
}

/**
 * The role a requisition is raised as (role-wise, 12-Dec): one of the user's own roles. Starts
 * with the role chosen in "Working as" (or the only one), and can be changed among the user's roles.
 */
export function MyRoleSelect({ value, onChange, ...rest }: { value: string | null; onChange: (id: string | null) => void } & Omit<SelectProps, 'value' | 'onChange' | 'data'>) {
  const { data: session } = useSession()
  const roles = session?.roles ?? []
  return <Select label="Requesting role" data={roles.map((r) => ({ value: r.id, label: r.name }))} value={value} onChange={onChange} allowDeselect={false} w={240} {...rest} />
}


/** Search the item master (any type). Reports the picked item with its unit. */
export function ItemSearch({
  onPick,
  label = 'Add item',
  placeholder = 'Type 2+ letters of the name, generic or code',
  ...rest
}: { onPick: (d: Drug) => void; label?: string; placeholder?: string } & Omit<SelectProps, 'value' | 'onChange' | 'data'>) {
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const { data } = useDrugs({ q: debounced, pageSize: 20 })
  const items = debounced.trim().length >= 2 ? (data?.items ?? []) : []
  return (
    <Select
      label={label}
      placeholder={placeholder}
      searchable
      searchValue={q}
      onSearchChange={setQ}
      data={items.map((d) => ({ value: d.id, label: `${itemLabel(d)}${d.code ? ` · ${d.code}` : ''} (${d.unit})` }))}
      value={null}
      filter={({ options }) => options}
      nothingFoundMessage={debounced.trim().length >= 2 ? 'No item found' : undefined}
      onChange={(id) => {
        const d = items.find((x) => x.id === id)
        if (d) {
          onPick(d)
          setQ('')
        }
      }}
      {...rest}
    />
  )
}

export function StockStatusBadge({ status }: { status: StockStatus }) {
  return (
    <Badge size="sm" variant="light" color={STOCK_STATUS_COLORS[status]}>
      {STOCK_STATUS_LABELS[status]}
    </Badge>
  )
}

export function RequisitionStatusBadge({ status }: { status: RequisitionStatus }) {
  return (
    <Badge size="sm" variant="light" color={REQUISITION_STATUS_COLORS[status]}>
      {REQUISITION_STATUS_LABELS[status]}
    </Badge>
  )
}

/** "31-03-2027" in red when expired, orange within 90 days. */
export function ExpiryText({ expiry, today }: { expiry: string; today: string }) {
  const days = Math.round((Date.parse(expiry) - Date.parse(today)) / 86_400_000)
  return (
    <Group gap={4} wrap="nowrap">
      <Text size="sm" c={days < 0 ? 'red' : days <= 90 ? 'orange' : undefined}>
        {formatDay(expiry)}
      </Text>
      {days < 0 && (
        <Badge size="xs" color="red">
          Expired
        </Badge>
      )}
    </Group>
  )
}

/** From–to date filter (IST calendar dates). */
export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (r: { from: string; to: string }) => void }) {
  const day = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : null)
  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      <DatePickerInput
        label="From"
        value={from}
        onChange={(v) => {
          const d = day(v)
          if (d) onChange({ from: d, to: d > to ? d : to })
        }}
        valueFormat="DD MMM YYYY"
        w={150}
      />
      <DatePickerInput
        label="To"
        value={to}
        onChange={(v) => {
          const d = day(v)
          if (d) onChange({ from: d < from ? d : from, to: d })
        }}
        valueFormat="DD MMM YYYY"
        w={150}
      />
    </Group>
  )
}

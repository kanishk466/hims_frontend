/**
 * Renders a form template's sections and fields (spec §7.1). Stateless: the caller owns the values
 * (see useFormResponse) and gets every change as a partial patch.
 *
 * Visibility and calculated values come from the shared DSL in lib/forms/formSchema, the same
 * functions the server uses. Nothing here decides whether a value is allowed. That is the
 * server's job, reported back through `fieldErrors`.
 */
import {
  ActionIcon,
  Autocomplete,
  Button,
  Card,
  Checkbox,
  Group,
  NumberInput,
  Radio,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  TagsInput,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core'
import { IconPlus, IconX } from '@tabler/icons-react'
import { useMemo } from 'react'
import { computeFields, resolveVisibility, type Field, type FormSchema, type Section, type TableColumn } from '@/lib/forms/formSchema'

type Option = { value: string; label: string }
type Values = Record<string, unknown>

export interface FormRendererProps {
  schema: FormSchema
  values: Values
  onChange: (patch: Values) => void
  readOnly?: boolean
  /** Server field errors, keyed by field key (or "<field>.<row>" for yesNoRows). */
  fieldErrors?: Record<string, string>
}

export function FormRenderer({ schema, values, onChange, readOnly = false, fieldErrors = {} }: FormRendererProps) {
  const visibility = useMemo(() => resolveVisibility(schema, values), [schema, values])
  const calculated = useMemo(() => computeFields(schema, values), [schema, values])

  return (
    <Stack gap="md">
      {schema.sections.map((section) => {
        if (!visibility.sections.has(section.key)) return null
        return (
          <SectionCard key={section.key} section={section} visibleKeys={visibility.fields} values={values} calculated={calculated} onChange={onChange} readOnly={readOnly} fieldErrors={fieldErrors} />
        )
      })}
    </Stack>
  )
}

interface SectionCardProps {
  section: Section
  visibleKeys: ReadonlySet<string>
  values: Values
  calculated: Values
  onChange: (patch: Values) => void
  readOnly: boolean
  fieldErrors: Record<string, string>
}

function SectionCard({ section, visibleKeys, values, calculated, onChange, readOnly, fieldErrors }: SectionCardProps) {
  const fields = section.fields.filter((f) => visibleKeys.has(f.key))
  // BUG-018: a section whose only field carries the same label would show it twice.
  const title = section.fields.length === 1 && section.fields[0]?.label === section.title ? '' : section.title
  const showPreset = !!section.normalPreset && !readOnly
  return (
    <Card withBorder padding="md" data-section={section.key}>
      {(title || showPreset) && (
        <Group justify="space-between" mb="sm">
          {title ? <Title order={5}>{title}</Title> : <span />}
          {showPreset && (
            <Button size="xs" variant="light" onClick={() => onChange(section.normalPreset ?? {})}>
              All normal
            </Button>
          )}
        </Group>
      )}
      <SimpleGrid cols={section.columns ?? 1} spacing="sm" verticalSpacing="sm">
        {fields.map((field) => (
          <div key={field.key} style={isWide(field) ? { gridColumn: '1 / -1' } : undefined}>
            <FieldInput
              field={field}
              value={values[field.key]}
              calculated={calculated[field.key]}
              onChange={(v) => onChange({ [field.key]: v })}
              onChangeRaw={onChange}
              readOnly={readOnly}
              error={fieldErrors[field.key]}
              rowErrors={fieldErrors}
            />
          </div>
        ))}
      </SimpleGrid>
    </Card>
  )
}

/** Fields that need the full width of a multi-column section. */
function isWide(field: Field): boolean {
  return field.type === 'yesNoRows' || field.type === 'table' || field.type === 'textarea' || field.type === 'checklist' || field.type === 'info'
}

interface FieldInputProps {
  field: Field
  value: unknown
  calculated: unknown
  onChange: (value: unknown) => void
  onChangeRaw: (patch: Values) => void
  readOnly: boolean
  error?: string
  rowErrors: Record<string, string>
}

/** Empty inputs are stored as null, so the server's type check sees "no value", not an invalid date or number. */
const orNull = <T,>(v: T | '' | null | undefined): T | null => (v === '' || v === undefined ? null : v)

function FieldInput({ field, value, calculated, onChange, onChangeRaw, readOnly, error, rowErrors }: FieldInputProps) {
  const common = { label: field.label, required: field.required, description: field.help, error, disabled: readOnly }

  switch (field.type) {
    case 'text':
      return <TextInput {...common} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.currentTarget.value)} />

    case 'textarea':
      return <Textarea {...common} autosize minRows={2} maxRows={8} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.currentTarget.value)} />

    case 'number':
      return (
        <NumberInput
          {...common}
          value={typeof value === 'number' ? value : ''}
          onChange={(v) => onChange(typeof v === 'number' ? v : null)}
          min={field.min}
          max={field.max}
          decimalScale={field.decimals}
          suffix={field.unit ? ` ${field.unit}` : undefined}
        />
      )

    case 'date':
      return <TextInput {...common} type="date" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(orNull(e.currentTarget.value))} />

    case 'select':
      return field.allowOther ? (
        <OtherTextAutocomplete field={field} value={value} onChange={onChange} common={common} />
      ) : (
        <Select {...common} data={field.options} value={typeof value === 'string' ? value : null} onChange={(v) => onChange(orNull(v))} clearable searchable />
      )

    case 'radio':
      return (
        <Radio.Group
          label={field.label}
          description={field.help}
          required={field.required}
          error={error}
          value={typeof value === 'string' && field.options.some((o) => o.value === value) ? value : ''}
          onChange={(v) => onChange(orNull(v))}
        >
          <Stack gap={4} mt={4}>
            {field.options.map((o) => (
              <Radio key={o.value} value={o.value} label={o.label} disabled={readOnly} />
            ))}
          </Stack>
          {field.allowOther && (
            <TextInput
              mt="xs"
              size="sm"
              placeholder="Other (type to specify)"
              aria-label={`${field.label}: other`}
              disabled={readOnly}
              value={typeof value === 'string' && !field.options.some((o) => o.value === value) ? value : ''}
              onChange={(e) => onChange(orNull(e.currentTarget.value))}
            />
          )}
        </Radio.Group>
      )

    case 'checklist': {
      const list = Array.isArray(value) ? (value as string[]) : []
      const optionValues = new Set(field.options.map((o) => o.value))
      const selected = list.filter((v) => optionValues.has(v))
      const extras = list.filter((v) => !optionValues.has(v))
      return (
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            {field.label}
            {field.required ? ' *' : ''}
          </Text>
          {field.help && (
            <Text size="xs" c="dimmed">
              {field.help}
            </Text>
          )}
          <Checkbox.Group value={selected} onChange={(vs) => onChange([...vs, ...extras])}>
            <SimpleGrid cols={2} spacing={4}>
              {field.options.map((o) => (
                <Checkbox key={o.value} value={o.value} label={o.label} disabled={readOnly} />
              ))}
            </SimpleGrid>
          </Checkbox.Group>
          {field.allowOther && (
            <TagsInput size="sm" placeholder="Other (type and press Enter)" aria-label={`${field.label}: other`} disabled={readOnly} value={extras} onChange={(ex) => onChange([...selected, ...ex])} />
          )}
          {error && (
            <Text size="xs" c="red">
              {error}
            </Text>
          )}
        </Stack>
      )
    }

    case 'yesNoRows':
      return <YesNoRows field={field} value={value} onChangeRaw={onChangeRaw} readOnly={readOnly} rowErrors={rowErrors} />

    case 'table':
      return <TableField field={field} value={value} onChange={onChange} readOnly={readOnly} error={error} />

    case 'computed': {
      let display = ''
      if (calculated !== null && calculated !== undefined) {
        if (typeof calculated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(calculated)) {
          const [y, m, d] = calculated.split('-')
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
          display = `${d}-${months[Number(m) - 1]}-${y}`
        } else {
          display = String(calculated)
        }
      }
      return <TextInput label={field.label} description={field.help ?? 'Calculated'} readOnly value={display} />
    }

    case 'info':
      return (
        <Text size="sm" c="dimmed">
          {field.text}
        </Text>
      )
  }
}

/** Select with free text: the typed text is stored as-is when it is not one of the options. */
function OtherTextAutocomplete({
  field,
  value,
  onChange,
  common,
}: {
  field: Extract<Field, { type: 'select' }>
  value: unknown
  onChange: (value: unknown) => void
  common: { label: string; required?: boolean; description?: string; error?: string; disabled: boolean }
}) {
  const current = typeof value === 'string' ? value : ''
  const labelOf = (v: string) => field.options.find((o) => o.value === v)?.label ?? v
  return (
    <Autocomplete
      {...common}
      data={field.options.map((o) => o.label)}
      value={labelOf(current)}
      onChange={(text) => {
        const match = field.options.find((o) => o.label === text)
        onChange(orNull(match ? match.value : text))
      }}
    />
  )
}

/** Status per row with details and comment only for a positive answer (spec §7.1). */
function YesNoRows({
  field,
  value,
  onChangeRaw,
  readOnly,
  rowErrors,
}: {
  field: Extract<Field, { type: 'yesNoRows' }>
  value: unknown
  onChangeRaw: (patch: Values) => void
  readOnly: boolean
  rowErrors: Record<string, string>
}) {
  const rows = (value && typeof value === 'object' ? value : {}) as Record<string, { status?: string; details?: string; comment?: string }>
  const statusOptions: Option[] = field.statusOptions ?? [
    { value: 'No', label: 'No' },
    { value: 'Yes', label: 'Yes' },
  ]
  const negative = statusOptions[0]!.value

  const write = (rowKey: string, next: { status?: string; details?: string; comment?: string }) => {
    onChangeRaw({ [field.key]: { ...rows, [rowKey]: next } })
  }

  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {field.label}
        {field.required ? ' *' : ''}
      </Text>
      <Table withTableBorder withColumnBorders verticalSpacing={4} horizontalSpacing="xs" fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Item</Table.Th>
            <Table.Th w={140}>Status</Table.Th>
            {field.details && <Table.Th>Details</Table.Th>}
            {field.comment && <Table.Th>Comment</Table.Th>}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {field.rows.map((row) => {
            const r = rows[row.value] ?? {}
            const positive = !!r.status && r.status !== negative
            const rowError = rowErrors[`${field.key}.${row.value}`]
            return (
              <Table.Tr key={row.value} data-row={row.value}>
                <Table.Td>
                  {row.label}
                  {rowError && (
                    <Text size="xs" c="red">
                      {rowError}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <SegmentedControl
                    size="xs"
                    fullWidth
                    aria-label={`${row.label} status`}
                    disabled={readOnly}
                    data={statusOptions}
                    value={r.status ?? ''}
                    onChange={(s) => write(row.value, s === negative ? { status: s } : { ...r, status: s })}
                  />
                </Table.Td>
                {field.details && (
                  <Table.Td>
                    {positive && (
                      <TextInput
                        size="xs"
                        aria-label={`${row.label} details`}
                        disabled={readOnly}
                        value={r.details ?? ''}
                        onChange={(e) => write(row.value, { ...r, details: e.currentTarget.value || undefined })}
                      />
                    )}
                  </Table.Td>
                )}
                {field.comment && (
                  <Table.Td>
                    {positive && (
                      <TextInput
                        size="xs"
                        aria-label={`${row.label} comment`}
                        disabled={readOnly}
                        value={r.comment ?? ''}
                        onChange={(e) => write(row.value, { ...r, comment: e.currentTarget.value || undefined })}
                      />
                    )}
                  </Table.Td>
                )}
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}

type TableRow = Record<string, unknown> & { row?: string }

/**
 * A table field (Doctor Module doc: ADR drug list, immunization chart, diabetic chart, echo).
 * Fixed rows show their label (and group heading) in the first column; free rows can be added
 * and removed. The value is an array of row objects; a fixed row is stored only once touched.
 */
function TableField({ field, value, onChange, readOnly, error }: { field: Extract<Field, { type: 'table' }>; value: unknown; onChange: (v: unknown) => void; readOnly: boolean; error?: string }) {
  const stored = (Array.isArray(value) ? value : []) as TableRow[]
  const fixed = field.rows
  const shown: { key: string; label?: string; group?: string; data: TableRow }[] = fixed
    ? fixed.map((r) => ({ key: r.value, label: r.label, group: r.group, data: stored.find((x) => x.row === r.value) ?? { row: r.value } }))
    : stored.map((d, i) => ({ key: String(i), data: d }))
  const max = fixed ? fixed.length : (field.maxRows ?? 100)

  const emit = (rows: TableRow[]) => {
    const kept = rows.filter((r) => field.columns.some((c) => r[c.key] !== undefined && r[c.key] !== null && r[c.key] !== '' && r[c.key] !== false))
    onChange(kept.length ? kept : null)
  }
  const setCell = (index: number, col: TableColumn, cell: unknown) => {
    const next = shown.map((r) => ({ ...r.data }))
    next[index]![col.key] = cell
    if (fixed) emit(next)
    else onChange(next)
  }
  const addRow = () => onChange([...stored, {}])
  const removeRow = (i: number) => emit(stored.filter((_, j) => j !== i))

  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {field.label}
        {field.required ? ' *' : ''}
      </Text>
      {field.help && (
        <Text size="xs" c="dimmed">
          {field.help}
        </Text>
      )}
      <Table.ScrollContainer minWidth={Math.min(1400, 80 + field.columns.length * 130)} type="native">
        <Table withTableBorder withColumnBorders verticalSpacing={4} horizontalSpacing="xs" fz="sm">
          <Table.Thead>
            <Table.Tr>
              {fixed ? <Table.Th>Item</Table.Th> : <Table.Th w={36}>#</Table.Th>}
              {field.columns.map((c) => (
                <Table.Th key={c.key}>{c.label}</Table.Th>
              ))}
              {!fixed && !readOnly && <Table.Th w={36} />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((r, i) => {
              const heading = r.group && (i === 0 || shown[i - 1]!.group !== r.group) ? r.group : undefined
              const name = r.label ?? `${field.label} ${i + 1}`
              return [
                heading && (
                  <Table.Tr key={`g-${r.key}`}>
                    <Table.Td colSpan={field.columns.length + 1}>
                      <Text size="xs" fw={700} ta="center">
                        {heading}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ),
                <Table.Tr key={r.key}>
                  <Table.Td>{r.label ?? i + 1}</Table.Td>
                  {field.columns.map((c) => (
                    <Table.Td key={c.key}>
                      <TableCell column={c} value={r.data[c.key]} label={`${c.label}, ${name}`} readOnly={readOnly} onChange={(v) => setCell(i, c, v)} />
                    </Table.Td>
                  ))}
                  {!fixed && !readOnly && (
                    <Table.Td>
                      <ActionIcon variant="subtle" color="gray" aria-label={`Remove ${name}`} onClick={() => removeRow(i)}>
                        <IconX size={14} />
                      </ActionIcon>
                    </Table.Td>
                  )}
                </Table.Tr>,
              ]
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {!fixed && !readOnly && stored.length < max && (
        <Group>
          <Button size="compact-sm" variant="light" leftSection={<IconPlus size={14} />} onClick={addRow}>
            Add row
          </Button>
        </Group>
      )}
      {error && (
        <Text size="xs" c="red">
          {error}
        </Text>
      )}
    </Stack>
  )
}

function TableCell({ column: c, value, label, readOnly, onChange }: { column: TableColumn; value: unknown; label: string; readOnly: boolean; onChange: (v: unknown) => void }) {
  switch (c.type) {
    case 'text':
      return <TextInput size="xs" aria-label={label} disabled={readOnly} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.currentTarget.value || null)} />
    case 'number':
      return <NumberInput size="xs" aria-label={label} disabled={readOnly} hideControls value={typeof value === 'number' ? value : ''} onChange={(v) => onChange(typeof v === 'number' ? v : null)} />
    case 'date':
      return <TextInput size="xs" type="date" aria-label={label} disabled={readOnly} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.currentTarget.value || null)} />
    case 'checkbox':
      return <Checkbox aria-label={label} disabled={readOnly} checked={value === true} onChange={(e) => onChange(e.currentTarget.checked || null)} />
    case 'select':
      return <Select size="xs" aria-label={label} disabled={readOnly} clearable data={c.options ?? []} value={typeof value === 'string' ? value : null} onChange={(v) => onChange(v ?? null)} />
  }
}

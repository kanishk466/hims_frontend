import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { ActionIcon, Autocomplete, Badge, Button, Card, Divider, Grid, Group, Menu, Modal, NumberInput, Pagination, SegmentedControl, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core'
import { toFormValues } from '@/lib/formValues'
import { useDebouncedValue } from '@mantine/hooks'
import { IconAlertTriangle, IconDots, IconFileSpreadsheet, IconPencil, IconPlus, IconRestore, IconSearch, IconTrash } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { confirmDeactivate } from '@/components/confirmDeactivate'
import { ExcelImportModal } from '@/components/ExcelImportModal'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { matchImportOption, parseImportBool, type ImportColumn } from '@/lib/excelImport'
import { DRUG_SCHEDULE_LABELS, DRUG_SCHEDULES, drugInputSchema, ITEM_GST_RATES, ITEM_TYPE_LABELS, ITEM_TYPES, ITEM_UNITS, type Drug, type DrugInput, type ItemType } from '@/types/masters'
import type { ValueListItem } from '@/types/valueLists'
import { OPTICAL_CATEGORIES } from '@/types/optical'
import { useDrugs, useGenerics, useSaveDrug, useSetDrugActive, useValueList } from './queries'
import { useManufacturers } from '../pharmacy/queries'

const SCHEDULE_COLORS: Record<string, string> = { none: 'gray', H: 'blue', H1: 'orange', X: 'red' }

const DRUG_IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'brand', header: 'Brand', example: 'Dolo' },
  { key: 'generic', header: 'Generic (salt)', example: 'Paracetamol' },
  { key: 'strength', header: 'Strength', example: '650 mg' },
  { key: 'form', header: 'Form', example: 'Tablet' },
  { key: 'manufacturer', header: 'Manufacturer (optional)', example: 'Micro Labs' },
  { key: 'drugClass', header: 'Class (optional)', example: 'Analgesic' },
  { key: 'schedule', header: 'Schedule (none/H/H1/X)', example: 'none' },
  { key: 'highAlert', header: 'High-alert (Yes/No)', example: 'No' },
  { key: 'itemType', header: 'Type (Medicine/Consumable/General, optional)', example: 'Medicine' },
  { key: 'code', header: 'Item code (optional)', example: 'DOLO650' },
  { key: 'unit', header: 'Unit (optional)', example: 'Tablet' },
  { key: 'packSize', header: 'Pack size (optional)', example: '15' },
  { key: 'hsnCode', header: 'HSN (optional)', example: '3004' },
  { key: 'gstPercent', header: 'GST % (optional)', example: '12' },
]

/** Build a drug create-input from one imported row's text, or an error for that row. */
function drugRowToInput(values: Record<string, string>, forms: ValueListItem[]): { input: DrugInput } | { error: string } {
  const form = matchImportOption(
    values.form ?? '',
    forms.map((f) => ({ value: f.code, label: f.label })),
  )
  const itemType = (matchImportOption(values.itemType || 'medicine', ITEM_TYPES.map((t) => ({ value: t, label: ITEM_TYPE_LABELS[t] }))) || 'medicine') as ItemType
  if (!form && itemType === 'medicine') return { error: `Unknown dosage form "${values.form}"` }
  const schedule = matchImportOption(
    values.schedule ?? 'none',
    DRUG_SCHEDULES.map((s) => ({ value: s, label: DRUG_SCHEDULE_LABELS[s] })),
  )
  const candidate = {
    brand: values.brand ?? '',
    generic: values.generic ?? '',
    strength: values.strength ?? '',
    form: form || '',
    itemType,
    code: values.code ?? '',
    unit: values.unit || undefined,
    packSize: values.packSize ? Number(values.packSize) : undefined,
    hsnCode: values.hsnCode ?? '',
    gstPercent: values.gstPercent ? Number(values.gstPercent) : undefined,
    manufacturer: values.manufacturer ?? '',
    drugClass: values.drugClass ?? '',
    schedule: schedule || 'none',
    highAlert: parseImportBool(values.highAlert ?? ''),
  }
  const parsed = drugInputSchema.safeParse(candidate)
  return parsed.success ? { input: parsed.data } : { error: parsed.error.issues[0]?.message ?? 'Invalid row' }
}

export function DrugsPage() {
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const [schedule, setSchedule] = useState<string | null>(null)
  const [itemType, setItemType] = useState<string>('all')
  const [showInactive, setShowInactive] = useState(false)
  const [page, setPage] = useState(1)
  const { data } = useDrugs({ q: debounced, schedule: schedule ?? undefined, itemType: itemType === 'all' ? undefined : itemType, includeInactive: showInactive, page })
  const { data: forms } = useValueList('dosageForm')
  const setActive = useSetDrugActive()
  const canEdit = useCan('masters.drugs.edit')
  const canCancel = useCan('masters.drugs.cancel')
  const [modal, setModal] = useState<{ open: boolean; drug: Drug | null }>({ open: false, drug: null })
  const [importOpen, setImportOpen] = useState(false)
  const saveDrug = useSaveDrug()
  const formLabel = (code: string) => forms?.find((f) => f.code === code)?.label ?? code
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  const toggle = (d: Drug) => {
    const run = () => setActive.mutate({ id: d.id, active: !d.active }, { onSuccess: () => notifySaved(`${d.brand} ${d.active ? 'deactivated' : 'reactivated'}.`), onError: (e) => showApiError(e) })
    if (d.active) confirmDeactivate(d.brand, 'Doctors will no longer find it when prescribing.', run)
    else run()
  }

  return (
    <Stack gap="lg">
      <PageHeader
        title="Items"
        actions={
          <Can permission="masters.drugs.create">
            <Group gap="xs">
              <Button variant="default" leftSection={<IconFileSpreadsheet size={16} />} onClick={() => setImportOpen(true)}>
                Import from Excel
              </Button>
              <Button leftSection={<IconPlus size={16} />} onClick={() => setModal({ open: true, drug: null })}>
                Add item
              </Button>
            </Group>
          </Can>
        }
      />
      <Card withBorder radius="md" p={0}>
        <Group p="sm" justify="space-between">
          <Group gap="sm">
            <SegmentedControl
              value={itemType}
              onChange={(v) => {
                setItemType(v)
                setPage(1)
              }}
              data={[{ value: 'all', label: 'All' }, ...ITEM_TYPES.map((t) => ({ value: t, label: ITEM_TYPE_LABELS[t] }))]}
              aria-label="Item type"
            />
            <TextInput
              placeholder="Search name, generic, code or barcode"
              leftSection={<IconSearch size={16} />}
              value={q}
              onChange={(e) => {
                setQ(e.currentTarget.value)
                setPage(1)
              }}
              w={280}
              aria-label="Search drugs"
              autoFocus
            />
            <Select
              placeholder="All schedules"
              data={[...DRUG_SCHEDULES.map((s) => ({ value: s, label: DRUG_SCHEDULE_LABELS[s] })), { value: 'highAlert', label: 'High-alert only' }]}
              value={schedule}
              onChange={(v) => {
                setSchedule(v)
                setPage(1)
              }}
              clearable
              w={190}
              aria-label="Filter by schedule"
            />
          </Group>
          <Group gap="md">
            <Switch label="Show inactive" checked={showInactive} onChange={(e) => setShowInactive(e.currentTarget.checked)} />
            <Text size="sm" c="dimmed">
              {data ? `${data.total} items` : ''}
            </Text>
          </Group>
        </Group>
        <Table.ScrollContainer minWidth={900}>
          <Table highlightOnHover verticalSpacing={8}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Code</Table.Th>
                <Table.Th>Brand</Table.Th>
                <Table.Th>Generic</Table.Th>
                <Table.Th>Strength</Table.Th>
                <Table.Th>Form</Table.Th>
                <Table.Th>Unit / pack</Table.Th>
                <Table.Th>GST</Table.Th>
                <Table.Th>Manufacturer</Table.Th>
                <Table.Th>Schedule</Table.Th>
                <Table.Th w={50} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data?.items.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={10}>
                    <Text c="dimmed" ta="center" py="lg">
                      No items match “{q}”.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.items.map((d) => (
                <Table.Tr key={d.id} style={d.active ? undefined : { opacity: 0.6 }}>
                  <Table.Td>
                    <Text size="sm" c="dimmed">
                      {d.code}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={6}>
                      <Text size="sm" fw={600}>
                        {d.brand}
                      </Text>
                      {d.itemType !== 'medicine' && (
                        <Badge size="xs" variant="light" color="gray">
                          {ITEM_TYPE_LABELS[d.itemType]}
                        </Badge>
                      )}
                      {d.highAlert && (
                        <Badge size="xs" color="red" variant="filled" leftSection={<IconAlertTriangle size={10} />}>
                          High alert
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{d.generic}</Text>
                    {d.drugClass && (
                      <Text size="xs" c="dimmed">
                        {d.drugClass}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{d.strength}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{d.form ? formLabel(d.form) : ''}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {d.unit}
                      {d.packSize > 1 ? ` × ${d.packSize}` : ''}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{d.gstPercent}%</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c="dimmed">
                      {d.manufacturer}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {d.schedule !== 'none' && (
                      <Badge size="sm" variant="light" color={SCHEDULE_COLORS[d.schedule]}>
                        {d.schedule}
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {(canEdit || canCancel) && (
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon variant="subtle" color="gray" aria-label={`Actions for ${d.brand}`}>
                            <IconDots size={18} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          {canEdit && (
                            <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setModal({ open: true, drug: d })}>
                              Edit
                            </Menu.Item>
                          )}
                          {d.active && canCancel && (
                            <Menu.Item leftSection={<IconTrash size={16} />} color="red" onClick={() => toggle(d)}>
                              Deactivate
                            </Menu.Item>
                          )}
                          {!d.active && canEdit && (
                            <Menu.Item leftSection={<IconRestore size={16} />} onClick={() => toggle(d)}>
                              Reactivate
                            </Menu.Item>
                          )}
                        </Menu.Dropdown>
                      </Menu>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {pages > 1 && (
          <Group justify="center" p="sm">
            <Pagination total={pages} value={page} onChange={setPage} size="sm" />
          </Group>
        )}
      </Card>
      <DrugFormModal opened={modal.open} drug={modal.drug} onClose={() => setModal({ open: false, drug: null })} />
      <ExcelImportModal<DrugInput>
        opened={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import items from Excel"
        templateFilename="items-template.xlsx"
        columns={DRUG_IMPORT_COLUMNS}
        toInput={(values) => drugRowToInput(values, forms ?? [])}
        importRow={(input) => saveDrug.mutateAsync({ input })}
      />
    </Stack>
  )
}

const blank: DrugInput = {
  brand: '',
  generic: '',
  strength: '',
  form: 'TABLET',
  manufacturer: '',
  drugClass: '',
  schedule: 'H',
  highAlert: false,
  itemType: 'medicine',
  code: '',
  unit: 'Tablet',
  packSize: 10,
  hsnCode: '3004',
  gstPercent: 12,
  barcode: '',
  rackName: '',
  shelfName: '',
  purchaseUnit: 'Strip',
  manufacturerId: null,
  isExpirable: true,
  stockType: 'drug',
  purchaseGstPercent: null,
  saleTaxInclusive: true,
  soldAsOne: false,
  isCssd: false,
  isLaundry: false,
  isConsumable: false,
  atcCode: '',
}
/** Defaults for a new optical item: counted in pieces, GST 12%, no expiry, not a drug. */
const OPTICAL_DEFAULTS: Partial<DrugInput> = { form: '', generic: '', strength: '', schedule: 'none', unit: 'Piece', purchaseUnit: 'Piece', packSize: 1, hsnCode: '9003', gstPercent: 12, isExpirable: false, stockType: 'nonConsumable' }
/** HSN of each optical category: frames 9003, lenses 9001, sunglasses 9004. */
type OpticalCategory = (typeof OPTICAL_CATEGORIES)[number]
const OPTICAL_HSN: Record<OpticalCategory, string> = { Frame: '9003', Lens: '9001', Sunglass: '9004', 'Contact lens': '9001', Accessory: '9003' }
const TEXT_FIELDS = ['manufacturer', 'drugClass', 'code', 'hsnCode', 'barcode', 'rackName', 'shelfName', 'purchaseUnit', 'atcCode'] as const
/** Store Item Master (13-Dec): yes/no flags. */
const FLAGS = [
  { name: 'isExpirable', label: 'Is expirable', description: 'Has an expiry date; off = a GRN needs no expiry' },
  { name: 'soldAsOne', label: 'Sold as quantity 1', description: 'A package or kit: one on a bill' },
  { name: 'isConsumable', label: 'Is consume', description: 'Used up by a department, not returned' },
  { name: 'isCssd', label: 'Is CSSD', description: 'Central Sterile Supply Department item' },
  { name: 'isLaundry', label: 'Is laundry', description: 'Laundry stock' },
] as const

function DrugFormModal({ opened, onClose, drug }: { opened: boolean; onClose: () => void; drug: Drug | null }) {
  const save = useSaveDrug()
  const { data: generics } = useGenerics()
  const { data: makers } = useManufacturers()
  const { data: forms } = useValueList('dosageForm')
  const { register, control, handleSubmit, reset, setError, setValue, formState } = useForm<DrugInput>({ resolver: zodResolverFor(drugInputSchema) })
  useEffect(() => {
    if (opened) reset(drug ? toFormValues<DrugInput>({ ...blank, ...drug }, [...TEXT_FIELDS]) : blank)
  }, [opened, drug, reset])
  const e = formState.errors
  const type = useWatch({ control, name: 'itemType' }) ?? 'medicine'
  const isMedicine = type === 'medicine'
  const isOptical = type === 'optical'
  // A new optical item starts with optical defaults, not a medicine's (strip of 10 tablets, HSN 3004, expiry).
  useEffect(() => {
    if (!opened || drug || !isOptical) return
    for (const [k, v] of Object.entries(OPTICAL_DEFAULTS)) setValue(k as keyof DrugInput, v as never)
  }, [opened, drug, isOptical, setValue])

  const onSubmit = handleSubmit((input) => {
    if (input.itemType === 'optical' && !input.form) return setError('form', { message: 'Choose the category' })
    return save.mutate(
      { id: drug?.id, input },
      {
        onSuccess: (d) => {
          notifySaved(`${d.brand} saved.`)
          onClose()
        },
        onError: (err) => showApiError(err, setError),
      },
    )
  })

  return (
    <Modal opened={opened} onClose={onClose} title={drug ? `Edit ${drug.brand}` : 'Add item'} size="xl">
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Controller
            control={control}
            name="itemType"
            render={({ field }) => (
              <SegmentedControl
                aria-label="Item type"
                value={field.value ?? 'medicine'}
                onChange={field.onChange}
                data={ITEM_TYPES.map((t) => ({ value: t, label: ITEM_TYPE_LABELS[t] }))}
              />
            )}
          />
          <Grid gap="sm">
            <Grid.Col span={{ base: 12, sm: 6 }}>
              <TextInput label={isMedicine ? 'Brand name' : 'Item name'} placeholder={isMedicine ? 'e.g. Dolo 650' : isOptical ? 'e.g. Titan full rim frame' : 'e.g. Surgical gloves'} withAsterisk data-autofocus {...register('brand')} error={e.brand?.message} />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 6 }} display={isOptical ? 'none' : undefined}>
              <Controller
                control={control}
                name="generic"
                render={({ field, fieldState }) => (
                  <Autocomplete label="Generic (salt)" placeholder="e.g. Paracetamol" withAsterisk={isMedicine} data={generics ?? []} limit={8} value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4 }} display={isOptical ? 'none' : undefined}>
              <TextInput label="Strength" placeholder="500 mg" withAsterisk={isMedicine} {...register('strength')} error={e.strength?.message} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 4 }}>
              <Controller
                control={control}
                name="form"
                render={({ field, fieldState }) => (
                  <Select
                    label={isOptical ? 'Category' : 'Form'}
                    description={isOptical ? 'Optical booking lists items by this' : undefined}
                    withAsterisk={isMedicine || isOptical}
                    clearable={!isMedicine}
                    searchable
                    // Optical items are grouped as Frame / Lens / Sunglass…, not by dosage form.
                    data={isOptical ? OPTICAL_CATEGORIES.map((c) => ({ value: c, label: c })) : (forms ?? []).map((f) => ({ value: f.code, label: f.label }))}
                    allowDeselect={false}
                    value={field.value || null}
                    onChange={(v) => {
                      field.onChange(v ?? '')
                      if (isOptical && v && !drug) setValue('hsnCode', OPTICAL_HSN[v as OpticalCategory] ?? '9003')
                    }}
                    error={fieldState.error?.message}
                  />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 4 }} display={isOptical ? 'none' : undefined}>
              <Controller
                control={control}
                name="schedule"
                render={({ field }) => <Select label="Schedule" data={DRUG_SCHEDULES.map((s) => ({ value: s, label: DRUG_SCHEDULE_LABELS[s] }))} allowDeselect={false} {...field} />}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 6 }}>
              <Controller
                control={control}
                name="manufacturerId"
                render={({ field }) => (
                  <Select
                    label="Manufacturer"
                    description="From the Manufacturer master"
                    searchable
                    clearable
                    data={(makers ?? []).map((m) => ({ value: m.id, label: m.name }))}
                    value={field.value ?? null}
                    onChange={(v) => {
                      field.onChange(v)
                      setValue('manufacturer', makers?.find((m) => m.id === v)?.name ?? '')
                    }}
                  />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 6 }}>
              <TextInput label="Class" placeholder="e.g. Antibiotic" {...register('drugClass')} />
            </Grid.Col>
            <Grid.Col span={12}>
              <Divider label="Pharmacy" labelPosition="left" />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <TextInput label="Item code" placeholder="e.g. DOLO650" {...register('code')} error={e.code?.message} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="stockType"
                render={({ field }) => (
                  <Select
                    label="Stock type"
                    data={[
                      { value: 'drug', label: 'Drug' },
                      { value: 'consumable', label: 'Consumable' },
                      { value: 'nonConsumable', label: 'Non-consumable' },
                    ]}
                    allowDeselect={false}
                    value={field.value ?? 'drug'}
                    onChange={(v) => field.onChange(v ?? 'drug')}
                  />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="purchaseUnit"
                render={({ field }) => <Autocomplete label="Purchase unit" description="Bought in" data={['Box', 'Strip', 'Carton', 'Pack', 'Bottle', 'Vial']} value={field.value ?? ''} onChange={field.onChange} />}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="unit"
                render={({ field }) => (
                  <Autocomplete label="Sale unit" description="Sold and counted in" data={[...ITEM_UNITS]} value={field.value ?? ''} onChange={field.onChange} />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="packSize"
                render={({ field, fieldState }) => (
                  <NumberInput label="Issue factor" description="Sale units in one purchase unit" min={1} allowDecimal={false} value={field.value ?? ''} onChange={(v) => field.onChange(typeof v === 'number' ? v : undefined)} error={fieldState.error?.message} />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="purchaseGstPercent"
                render={({ field }) => (
                  <Select
                    label="Default purchase GST"
                    placeholder="Same as sale"
                    clearable
                    data={ITEM_GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))}
                    value={field.value == null ? null : String(field.value)}
                    onChange={(v) => field.onChange(v === null ? null : Number(v))}
                  />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="saleTaxInclusive"
                render={({ field }) => (
                  <Select
                    label="Sale GST type"
                    data={[
                      { value: 'inclusive', label: 'Inclusive (in MRP)' },
                      { value: 'exclusive', label: 'Exclusive (added)' },
                    ]}
                    allowDeselect={false}
                    value={field.value === false ? 'exclusive' : 'inclusive'}
                    onChange={(v) => field.onChange(v !== 'exclusive')}
                  />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <TextInput label="ATC code" placeholder="e.g. N02BE01" {...register('atcCode')} error={e.atcCode?.message} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <Controller
                control={control}
                name="gstPercent"
                render={({ field }) => (
                  <Select
                    label="GST"
                    data={ITEM_GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))}
                    allowDeselect={false}
                    value={field.value === undefined ? null : String(field.value)}
                    onChange={(v) => field.onChange(v === null ? undefined : Number(v))}
                  />
                )}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <TextInput label="HSN code" {...register('hsnCode')} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <TextInput label="Barcode" {...register('barcode')} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <TextInput label="Rack" {...register('rackName')} />
            </Grid.Col>
            <Grid.Col span={{ base: 6, sm: 3 }}>
              <TextInput label="Shelf" {...register('shelfName')} />
            </Grid.Col>
            {FLAGS.map((f) => (
              <Grid.Col key={f.name} span={{ base: 12, sm: 6 }}>
                <Controller
                  control={control}
                  name={f.name}
                  render={({ field }) => <Switch label={f.label} description={f.description} checked={field.value ?? f.name === 'isExpirable'} onChange={(ev) => field.onChange(ev.currentTarget.checked)} />}
                />
              </Grid.Col>
            ))}
            <Grid.Col span={12}>
              <Controller
                control={control}
                name="highAlert"
                render={({ field }) => (
                  <Switch
                    label="High-alert drug"
                    description="Insulin, anticoagulants, opioids… the doctor sees a warning when prescribing"
                    checked={field.value}
                    onChange={(ev) => field.onChange(ev.currentTarget.checked)}
                  />
                )}
              />
            </Grid.Col>
          </Grid>
          <FormErrorSummary errors={formState.errors} />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

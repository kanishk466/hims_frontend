import { ActionIcon, Badge, Button, Card, Grid, Group, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconPlus, IconStar, IconTrash } from '@tabler/icons-react'
import { useFieldArray, useWatch, type Control, type FieldErrors, type UseFormGetValues, type UseFormSetValue } from 'react-hook-form'
import { PANEL_TYPE_LABELS } from '@/types/masters'
import type { PatientInput } from '@/types/opd'

const ymd = (d: Date | string | null) => (d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : '')
const today = () => ymd(new Date())

interface Props {
  control: Control<PatientInput>
  setValue: UseFormSetValue<PatientInput>
  getValues: UseFormGetValues<PatientInput>
  errors: FieldErrors<PatientInput>
  panels: { id: string; name: string; type: string; active?: boolean }[]
  /** Validate again on change once the form was submitted. */
  validate: boolean
}

/**
 * Multiple panels (17-Dec): the patient's other panels (an employer and an insurer, two
 * policies…), each with its card. One of them can be made the default: it swaps with the panel
 * above, which every screen picks first.
 */
export function OtherPanelsFields({ control, setValue, getValues, errors, panels, validate }: Props) {
  const { fields, append, remove, update } = useFieldArray({ control, name: 'otherPanels' })
  const [defaultId, rows] = useWatch({ control, name: ['panelId', 'otherPanels'] })
  const taken = new Set([defaultId, ...(rows ?? []).map((r) => r.panelId)].filter(Boolean))
  const opts = { shouldDirty: true, shouldValidate: validate }
  const rowErrors = errors.otherPanels as unknown as (Record<string, { message?: string }> | undefined)[] & { message?: string; root?: { message?: string } }

  const makeDefault = (i: number) => {
    const row = getValues(`otherPanels.${i}`)
    if (!row) return
    const was = getValues(['panelId', 'panelCardNo', 'panelPolicyNo', 'panelCardName', 'panelCardExpiry'])
    setValue('panelType', null, opts)
    setValue('panelId', row.panelId, opts)
    setValue('panelCardNo', row.cardNo, opts)
    setValue('panelPolicyNo', row.policyNo ?? '', opts)
    setValue('panelCardName', row.cardName ?? '', opts)
    setValue('panelCardExpiry', row.cardExpiry ?? null, opts)
    update(i, { panelId: was[0] ?? '', cardNo: was[1] ?? '', policyNo: was[2] ?? '', cardName: was[3] ?? '', cardExpiry: was[4] ?? null })
  }

  if (!defaultId && !fields.length) return null
  return (
    <Stack gap="sm">
      {fields.map((f, i) => {
        const row = rows?.[i]
        const err = rowErrors?.[i]
        const expired = !!row?.cardExpiry && row.cardExpiry < today()
        const data = panels
          .filter((p) => (p.active !== false && !taken.has(p.id)) || p.id === row?.panelId)
          .map((p) => ({ value: p.id, label: `${p.name} · ${PANEL_TYPE_LABELS[p.type as keyof typeof PANEL_TYPE_LABELS] ?? p.type}${p.active === false ? ' (inactive)' : ''}` }))
        return (
          <Card key={f.id} withBorder radius="sm" p="sm" bg="var(--mantine-color-gray-0)">
            <Group justify="space-between" mb={6}>
              <Group gap={6}>
                <Text size="sm" fw={600}>
                  Panel {i + 2}
                </Text>
                {expired && (
                  <Badge size="xs" color="red" variant="light">
                    Card expired
                  </Badge>
                )}
              </Group>
              <Group gap={4}>
                <Tooltip label="Make this the default panel (picked first at check-in, billing and pharmacy)">
                  <Button size="compact-xs" variant="subtle" leftSection={<IconStar size={12} />} onClick={() => makeDefault(i)} disabled={!row?.panelId}>
                    Make default
                  </Button>
                </Tooltip>
                <ActionIcon variant="subtle" color="red" aria-label={`Remove panel ${i + 2}`} onClick={() => remove(i)}>
                  <IconTrash size={14} />
                </ActionIcon>
              </Group>
            </Group>
            <Grid gap="sm">
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <Select
                  label="Panel"
                  withAsterisk
                  placeholder="Choose"
                  searchable
                  data={data}
                  value={row?.panelId || null}
                  onChange={(v) => setValue(`otherPanels.${i}.panelId`, v ?? '', opts)}
                  error={err?.panelId?.message}
                  aria-label={`Panel ${i + 2}`}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <TextInput
                  label="Card no."
                  withAsterisk
                  value={row?.cardNo ?? ''}
                  onChange={(e) => setValue(`otherPanels.${i}.cardNo`, e.currentTarget.value, opts)}
                  error={err?.cardNo?.message}
                  aria-label={`Card no. of panel ${i + 2}`}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <TextInput label="Policy no." value={row?.policyNo ?? ''} onChange={(e) => setValue(`otherPanels.${i}.policyNo`, e.currentTarget.value, opts)} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <TextInput label="Name on card" value={row?.cardName ?? ''} onChange={(e) => setValue(`otherPanels.${i}.cardName`, e.currentTarget.value, opts)} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <DatePickerInput
                  label="Card expiry"
                  valueFormat="DD-MM-YYYY"
                  clearable
                  value={row?.cardExpiry || null}
                  onChange={(d) => setValue(`otherPanels.${i}.cardExpiry`, ymd(d) || null, opts)}
                />
              </Grid.Col>
            </Grid>
          </Card>
        )
      })}
      {(rowErrors?.message || rowErrors?.root?.message) && (
        <Text size="xs" c="red">
          {rowErrors.message ?? rowErrors.root?.message}
        </Text>
      )}
      {defaultId && fields.length < 5 && (
        <Group>
          <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} onClick={() => append({ panelId: '', cardNo: '', policyNo: '', cardName: '', cardExpiry: null })}>
            Add another panel
          </Button>
          {!fields.length && (
            <Text size="xs" c="dimmed">
              For a patient with more than one panel (an employer and an insurer, two policies…).
            </Text>
          )}
        </Group>
      )}
    </Stack>
  )
}

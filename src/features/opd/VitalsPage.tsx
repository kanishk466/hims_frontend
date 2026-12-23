import { Alert, Badge, Button, Card, Checkbox, Divider, Grid, Group, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, UnstyledButton } from '@mantine/core'
import { useDebouncedValue, useHotkeys } from '@mantine/hooks'
import { IconAlertTriangle } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDmy } from '@/lib/forms/render'
import { formatTime, todayIST } from '@/lib/dates'
import { suggestTriage, todayFilters, TRIAGE_LABEL } from '@/lib/opd/triage'
import { bmi, vitalFlags } from '@/lib/opd/vitals'
import { DANGER_SIGN_LABELS, HIGH_RISK_SIGN_LABELS, MUAC_LABELS } from '@/lib/opd/vitalsExtra'
import type { VisitSearch } from '@/api/visits'
import { BLOOD_GROUPS, TRIAGE_CODES, type TriageCode, type Vitals, type VitalsExtra, type VitalsInput, type VisitRow } from '@/types/opd'
import { yearsSince } from './format'
import { PatientBadge } from './PatientBadge'
import { useSaveVitals, useVisit, useVisitSearch, useVitals } from './queries'
import { TriageBadge, VisitFilters } from './VisitFilters'
import { VisitFlow } from './VisitFlow'
import { VisitStatusBadge } from './VisitStatusBadge'
import { useSplitPanes } from '@/lib/useSplitPanes'

const VITALS_DEFAULTS = todayFilters({ vitals: 'pending' })

/** OPD-06: the nurse records vitals; out-of-range values are highlighted for the doctor. */
export function VitalsPage() {
  // Each pane scrolls on its own on a wide screen.
  const { ref: panesRef, pane } = useSplitPanes()
  const [params, setParams] = useSearchParams()
  const visitId = params.get('visit')
  // Client change (28-Nov): date range, department, doctor, patient, triage and status filters.
  // The default is today's patients still waiting for vitals: the nurse's worklist.
  const [filters, setFilters] = useState<VisitSearch>(VITALS_DEFAULTS)
  const [query] = useDebouncedValue(filters, 300)
  const { data: found } = useVisitSearch(query, 5000)
  const visits = found?.rows
  const open = useMemo(() => [...(visits ?? [])].sort((a, b) => b.date.localeCompare(a.date) || Number(a.hasVitals) - Number(b.hasVitals) || a.checkedInAt.localeCompare(b.checkedInAt)), [visits])
  // The visit picked stays open even when a filter (e.g. Pending) no longer lists it.
  const { data: pickedVisit } = useVisit(visitId)
  const selected = (visits ?? []).find((v) => v.id === visitId) ?? pickedVisit
  const nextWaiting = (afterId: string) => open.find((v) => !v.hasVitals && v.id !== afterId && ['checkedIn', 'billed', 'vitalsDone', 'inConsultation'].includes(v.status))
  const multiDay = query.from !== query.to

  return (
    <Stack gap="lg">
      <PageHeader title="Vitals" />
      <VisitFilters mode="vitals" value={filters} onChange={setFilters} defaults={VITALS_DEFAULTS} />
      <Grid ref={panesRef} gap="lg">
        <Grid.Col style={pane} span={{ base: 12, md: 4 }}>
          <Card withBorder radius="md" p={0}>
            <Text size="sm" fw={600} px="sm" py={8}>
              Patients ({open.length}
              {found?.truncated ? '+, narrow the filters' : ''})
            </Text>
            <Stack gap={0}>
              {!found && (
                <Text c="dimmed" ta="center" py="lg" size="sm">
                  Loading…
                </Text>
              )}
              {found && open.length === 0 && (
                <Text c="dimmed" ta="center" py="lg" size="sm">
                  {filters.vitals === 'pending' && filters.from === todayIST() && filters.to === todayIST() ? 'No patients waiting.' : 'No patients match these filters.'}
                </Text>
              )}
              {open.map((v) => (
                <UnstyledButton
                  key={v.id}
                  onClick={() => setParams({ visit: v.id })}
                  px="sm"
                  py={8}
                  style={{ borderTop: '1px solid var(--app-divider)', background: v.id === visitId ? 'var(--mantine-primary-color-light)' : undefined }}
                >
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap">
                      <Text fw={700} w={26} ta="right">
                        {v.token}
                      </Text>
                      <div>
                        <Text size="sm" fw={500}>
                          {v.patient.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {multiDay ? `${formatDmy(v.date)} · ` : ''}
                          {v.patient.uhid} · {v.doctorName} · in at {formatTime(v.checkedInAt)}
                        </Text>
                      </div>
                    </Group>
                    <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                      <TriageBadge triage={v.triage} />
                      {v.hasVitals ? (
                        <Badge size="xs" color="teal" variant="light" style={{ flexShrink: 0 }}>
                          done
                        </Badge>
                      ) : (
                        <Badge size="xs" color="orange" variant="light" style={{ flexShrink: 0 }}>
                          needs vitals
                        </Badge>
                      )}
                    </Group>
                  </Group>
                </UnstyledButton>
              ))}
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col style={pane} span={{ base: 12, md: 8 }}>
          {selected ? (
            <VitalsForm
              key={selected.id}
              visit={selected}
              onSaved={() => {
                const next = nextWaiting(selected.id)
                setParams(next ? { visit: next.id } : {})
              }}
            />
          ) : (
            <Card withBorder radius="md" py="xl">
              <Text c="dimmed" ta="center">
                Pick a patient on the left.
              </Text>
            </Card>
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

type Field = { key: keyof VitalsInput; label: string; unit: string; decimals?: number }
const FIELDS: Field[] = [
  { key: 'bpSys', label: 'BP systolic', unit: 'mmHg' },
  { key: 'bpDia', label: 'BP diastolic', unit: 'mmHg' },
  { key: 'pulse', label: 'Pulse', unit: '/min' },
  { key: 'tempF', label: 'Temperature', unit: '°F', decimals: 1 },
  { key: 'spo2', label: 'SpO₂', unit: '%' },
  { key: 'rr', label: 'Respiratory rate', unit: '/min' },
  { key: 'weightKg', label: 'Weight', unit: 'kg', decimals: 1 },
  { key: 'heightCm', label: 'Height', unit: 'cm' },
  { key: 'painScore', label: 'Pain score', unit: '0–10' },
  { key: 'sugar', label: 'Blood sugar (random)', unit: 'mg/dL' },
]

function VitalsForm({ visit, onSaved }: { visit: VisitRow; onSaved: () => void }) {
  const { data: existing, isPending } = useVitals(visit.id)
  if (isPending) return null
  return <VitalsFormInner key={existing?.id ?? 'new'} visit={visit} existing={existing ?? null} onSaved={onSaved} />
}

function VitalsFormInner({ visit, existing, onSaved }: { visit: VisitRow; existing: Vitals | null; onSaved: () => void }) {
  const save = useSaveVitals()
  const allowed = useCan(existing ? 'opd.vitals.edit' : 'opd.vitals.create')
  // BUG-079: the server refuses vitals on a closed visit; show them read-only instead of a failing form.
  const closed = ['completed', 'cancelled', 'noShow'].includes(visit.status)
  const canEdit = allowed && !closed
  const [v, setV] = useState<Partial<VitalsInput>>(() => (existing ? editableVitals(existing) : {}))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const age = yearsSince(visit.patient.dob, todayIST())
  const b = bmi(v.weightKg, v.heightCm)
  const flags = vitalFlags({ ...v, bmi: b }, age)
  const flagOf = (k: string) => flags.find((f) => f.field === k)

  const submit = () => {
    setErrors({})
    save.mutate(
      { visitId: visit.id, input: v as VitalsInput },
      {
        onSuccess: () => {
          notifySaved(`Vitals saved for token ${visit.token}. The doctor sees them now.`)
          onSaved()
        },
        onError: (e) => (isApiError(e) && e.fieldErrors ? setErrors(e.fieldErrors) : showApiError(e)),
      },
    )
  }
  useHotkeys([['mod+S', submit]], [])

  return (
    <Card withBorder radius="md">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        noValidate
      >
        <Stack>
          <Group justify="space-between">
            <PatientBadge patient={visit.patient} size="lg" />
            <Stack gap={2} align="flex-end">
              <Text size="sm">
                Token <b>{visit.token}</b> · {visit.doctorName}
              </Text>
              <VisitStatusBadge status={visit.status} />
            </Stack>
          </Group>
          <VisitFlow visit={visit} here="vitals" />
          {existing && (
            <Text size="xs" c="dimmed">
              Recorded by {existing.recordedByName} at {formatTime(existing.recordedAt)}
              {canEdit ? '. You can correct them.' : closed ? '. The visit is closed, so they can no longer be changed.' : '.'}
            </Text>
          )}
          {!existing && closed && (
            <Text size="sm" c="dimmed">
              No vitals were recorded, and the visit is closed.
            </Text>
          )}
          <Grid gap="sm">
            {FIELDS.map((f, i) => {
              const flag = flagOf(f.key)
              return (
                <Grid.Col key={f.key} span={{ base: 6, sm: 4, md: 3 }}>
                  <NumberInput
                    label={f.label}
                    suffix={` ${f.unit}`}
                    decimalScale={f.decimals ?? 0}
                    hideControls
                    data-autofocus={i === 0 || undefined}
                    autoFocus={i === 0}
                    value={(v[f.key] as number | undefined) ?? ''}
                    onChange={(x) => setV((s) => ({ ...s, [f.key]: x === '' ? undefined : Number(x) }))}
                    error={errors[f.key] ?? (flag ? flag.text : undefined)}
                    styles={
                      flag && !errors[f.key]
                        ? { input: { borderColor: 'var(--mantine-color-orange-5)', background: 'var(--mantine-color-orange-light)' }, error: { color: 'var(--mantine-color-orange-light-color)' } }
                        : undefined
                    }
                    readOnly={!canEdit}
                  />
                </Grid.Col>
              )
            })}
            <Grid.Col span={{ base: 6, sm: 4, md: 3 }}>
              <TextInput label="BMI" value={b ? String(b) : ''} readOnly description="Calculated" error={flagOf('bmi')?.text} />
            </Grid.Col>
          </Grid>
          <TextInput
            label="Notes"
            placeholder="e.g. Patient anxious, BP repeated after 5 minutes"
            value={v.notes ?? ''}
            onChange={(e) => {
              const notes = e.currentTarget.value
              setV((s) => ({ ...s, notes }))
            }}
            readOnly={!canEdit}
          />
          <TriageInput value={v.extra?.triage} extra={v.extra ?? undefined} readOnly={!canEdit} onChange={(triage) => setV((s) => ({ ...s, extra: { ...(s.extra ?? {}), triage } }))} />
          <ExtraVitals value={v.extra ?? {}} onChange={(extra) => setV((s) => ({ ...s, extra }))} female={visit.patient.gender === 'F'} readOnly={!canEdit} errors={errors} />
          {flags.length > 0 && (
            <Alert color="orange" icon={<IconAlertTriangle />} p="xs">
              Out of range: {[...new Set(flags.map((f) => f.text))].join(', ')}. The doctor will see these highlighted.
            </Alert>
          )}
          {age < 12 && (
            <Text size="xs" c="dimmed">
              Child: only SpO₂, temperature and sugar are checked against ranges.
            </Text>
          )}
          {canEdit && (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                Enter or Ctrl+S saves and opens the next patient
              </Text>
              <Button type="submit" size="md" loading={save.isPending}>
                Save vitals
              </Button>
            </Group>
          )}
        </Stack>
      </form>
    </Card>
  )
}

/**
 * BUG-074: the API sends null for a reading that was not taken. The form keeps only the fields it
 * edits, with nulls dropped, so a correction sends back "not taken" rather than null.
 */
function editableVitals(saved: Vitals): Partial<VitalsInput> {
  const out: Partial<VitalsInput> = {}
  for (const f of FIELDS) {
    const x = saved[f.key]
    if (x !== null && x !== undefined) (out as Record<string, unknown>)[f.key] = x
  }
  if (saved.notes) out.notes = saved.notes
  if (saved.extra) out.extra = saved.extra
  return out
}

/** Client change (28-Nov): the triage code, with the code the danger/high-risk signs suggest. */
function TriageInput({ value, extra, readOnly, onChange }: { value: TriageCode | undefined; extra: VitalsExtra | undefined; readOnly: boolean; onChange: (t: TriageCode | undefined) => void }) {
  const suggestion = suggestTriage(extra)
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        Triage code
      </Text>
      <Group gap="sm">
        <SegmentedControl
          size="xs"
          aria-label="Triage code"
          value={value ?? ''}
          onChange={(t) => onChange(t as TriageCode)}
          readOnly={readOnly}
          data={TRIAGE_CODES.map((t) => ({ value: t, label: TRIAGE_LABEL[t] }))}
          color={value === 'red' ? 'red' : value === 'yellow' ? 'yellow' : value === 'green' ? 'green' : undefined}
        />
        {!readOnly && value !== suggestion.code && (
          <Button size="compact-xs" variant="subtle" onClick={() => onChange(suggestion.code)}>
            Use suggested: {TRIAGE_LABEL[suggestion.code]} ({suggestion.why})
          </Button>
        )}
        {!readOnly && value && (
          <Button size="compact-xs" variant="subtle" color="gray" onClick={() => onChange(undefined)}>
            Clear
          </Button>
        )}
      </Group>
    </Stack>
  )
}

const yesNoData = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
]

/** Doctor Module doc, Physical Examination: GCS, MUAC, blood group, signs, habits, LMP, pregnancy, vaccination. */
function ExtraVitals({ value: x, onChange, female, readOnly, errors }: { value: VitalsExtra; onChange: (x: VitalsExtra) => void; female: boolean; readOnly: boolean; errors: Record<string, string> }) {
  const set = (patch: Partial<VitalsExtra>) => onChange({ ...x, ...patch })
  const bool = (b: boolean | undefined) => (b === undefined ? '' : b ? 'yes' : 'no')
  return (
    <Stack gap="sm">
      <Divider label="More readings" labelPosition="left" />
      <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="sm">
        <NumberInput
          label="GCS"
          suffix=" /15"
          hideControls
          min={3}
          max={15}
          value={x.gcs ?? ''}
          onChange={(n) => set({ gcs: n === '' ? undefined : Number(n) })}
          error={errors['extra.gcs']}
          readOnly={readOnly}
        />
        <Select
          label="MUAC"
          placeholder="Not measured"
          clearable
          data={Object.entries(MUAC_LABELS).map(([value, label]) => ({ value, label }))}
          value={x.muac ?? null}
          onChange={(m) => set({ muac: (m ?? undefined) as VitalsExtra['muac'] })}
          readOnly={readOnly}
        />
        <Select
          label="Blood group"
          placeholder="Not known"
          clearable
          data={[...BLOOD_GROUPS]}
          value={x.bloodGroup ?? null}
          onChange={(b) => set({ bloodGroup: (b ?? undefined) as VitalsExtra['bloodGroup'] })}
          readOnly={readOnly}
        />
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Alcohol
          </Text>
          <SegmentedControl size="xs" data={yesNoData} value={bool(x.alcohol)} onChange={(a) => set({ alcohol: a === 'yes' })} readOnly={readOnly} />
        </Stack>
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Smoking
          </Text>
          <SegmentedControl size="xs" data={yesNoData} value={bool(x.smoking)} onChange={(a) => set({ smoking: a === 'yes' })} readOnly={readOnly} />
        </Stack>
      </SimpleGrid>
      <Checkbox.Group label="Danger signs" value={x.dangerSigns ?? []} onChange={(d) => set({ dangerSigns: d as VitalsExtra['dangerSigns'] })} readOnly={readOnly}>
        <Group gap="md" mt={4}>
          {Object.entries(DANGER_SIGN_LABELS).map(([value, label]) => (
            <Checkbox key={value} value={value} label={label} />
          ))}
        </Group>
      </Checkbox.Group>
      <Checkbox.Group label="High-risk signs" value={x.highRiskSigns ?? []} onChange={(d) => set({ highRiskSigns: d as VitalsExtra['highRiskSigns'] })} readOnly={readOnly}>
        <Group gap="md" mt={4}>
          {Object.entries(HIGH_RISK_SIGN_LABELS).map(([value, label]) => (
            <Checkbox key={value} value={value} label={label} />
          ))}
        </Group>
      </Checkbox.Group>
      {female && (
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
          <Stack gap={4}>
            <TextInput
              type="date"
              label="Last menstrual period"
              value={x.lmp ?? ''}
              disabled={x.lmpUnknown}
              onChange={(e) => set({ lmp: e.currentTarget.value || undefined })}
              error={errors['extra.lmp']}
              readOnly={readOnly}
            />
            <Checkbox
              size="xs"
              label="Unknown"
              checked={!!x.lmpUnknown}
              onChange={(e) => set({ lmpUnknown: e.currentTarget.checked || undefined, lmp: e.currentTarget.checked ? undefined : x.lmp })}
              readOnly={readOnly}
            />
          </Stack>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Pregnant
            </Text>
            <SegmentedControl size="xs" data={yesNoData} value={x.pregnant ?? ''} onChange={(p) => set({ pregnant: p as VitalsExtra['pregnant'] })} readOnly={readOnly} />
          </Stack>
          <Select
            label="Pregnancy"
            placeholder="Reported or tested"
            clearable
            data={[
              { value: 'reported', label: 'Reported' },
              { value: 'tested', label: 'Tested' },
            ]}
            value={x.pregnancyBasis ?? null}
            onChange={(b) => set({ pregnancyBasis: (b ?? undefined) as VitalsExtra['pregnancyBasis'] })}
            readOnly={readOnly}
          />
        </SimpleGrid>
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Vaccinations up to date
          </Text>
          <SegmentedControl
            size="xs"
            data={[{ value: 'unknown', label: 'Unknown' }, ...yesNoData]}
            value={x.vaccination ?? ''}
            onChange={(a) => set({ vaccination: a as VitalsExtra['vaccination'] })}
            readOnly={readOnly}
          />
        </Stack>
        <TextInput
          label="Vaccination note"
          placeholder="e.g. Booster due"
          value={x.vaccinationNote ?? ''}
          onChange={(e) => set({ vaccinationNote: e.currentTarget.value || undefined })}
          readOnly={readOnly}
        />
      </SimpleGrid>
    </Stack>
  )
}

import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import {
  Alert,
  Autocomplete,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  NumberInput,
  PasswordInput,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  UnstyledButton,
} from '@mantine/core'
import { toFormValues } from '@/lib/formValues'
import { DatePickerInput } from '@mantine/dates'
import { useHotkeys } from '@mantine/hooks'
import { modals } from '@mantine/modals'
import { IconAlertTriangle, IconShieldCheck } from '@tabler/icons-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { isApiError } from '@/api/client'
import { captureBiometric, uploadPatientDocument } from '@/api/patients'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { todayIST } from '@/lib/dates'
import { patientFormSchema, patientInputSchema, type Patient, type PatientBrief, type PatientDocument, type PatientInput } from '@/types/opd'
import { usePanels, useValueList } from '../masters/queries'
import { ageParts, dobFromParts, formatAgeParts, genderForTitle } from './format'
import { OtherPanelsFields } from './OtherPanelsFields'
import { PanelCardFields } from './PanelCardFields'
import { PatientBadge } from './PatientBadge'
import { BiometricCapture, DocumentsSection, PhotoCapture, type PendingDoc } from './PatientMedia'
import { useConfirmTemporaryPatient, useRemovePatientDocument, useSavePatient } from './queries'

interface Props {
  /** null = register a new patient */
  patient: (Patient & { documents?: PatientDocument[] }) | null
  /** Text typed in the search box: used to prefill name or mobile. */
  prefill?: string
  onSaved: (p: Patient) => void
  /** The user chose an existing patient from the duplicate warning. */
  onOpenExisting?: (p: PatientBrief) => void
  onCancel: () => void
  /** Values to start a new registration with (e.g. a guest appointment's basic details, or a family member's shared contact). */
  initial?: Partial<PatientInput>
  /** Registering a member of this patient's family (same mobile). */
  familyOf?: Pick<PatientBrief, 'id' | 'uhid' | 'name'>
}

const CHRONIC = ['Hypertension', 'Type 2 diabetes', 'Asthma', 'COPD', 'Hypothyroidism', 'Heart disease', 'Chronic kidney disease', 'Epilepsy', 'Osteoarthritis of knee', 'Pregnancy']

const COUNTRIES = [
  'Afghanistan',
  'Australia',
  'Bahrain',
  'Bangladesh',
  'Bhutan',
  'Canada',
  'China',
  'Egypt',
  'Ethiopia',
  'France',
  'Germany',
  'Indonesia',
  'Iran',
  'Iraq',
  'Japan',
  'Kenya',
  'Kuwait',
  'Malaysia',
  'Maldives',
  'Mauritius',
  'Myanmar',
  'Nepal',
  'Netherlands',
  'New Zealand',
  'Nigeria',
  'Oman',
  'Pakistan',
  'Philippines',
  'Qatar',
  'Russia',
  'Saudi Arabia',
  'Singapore',
  'South Africa',
  'South Korea',
  'Sri Lanka',
  'Sudan',
  'Tanzania',
  'Thailand',
  'Uganda',
  'United Arab Emirates',
  'United Kingdom',
  'United States',
  'Uzbekistan',
  'Vietnam',
  'Yemen',
]

const toYmd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : ''

/** Patient fields the server may send as null; they must reach the form as ''. */
const PATIENT_TEXT_KEYS = [
  'altMobile',
  'email',
  'addressLine',
  'city',
  'pinCode',
  'idProofNo',
  'abhaNumber',
  'guardianName',
  'passportNo',
  'country',
  'permanentAddress',
  'emergencyName',
  'emergencyMobile',
  'emergencyAddress',
  'panelCardNo',
  'panelPolicyNo',
  'panelCardName',
  'guardianMobile',
  'birthPlace',
  'identityMark1',
  'identityMark2',
  'remarks',
] as const

/** Only these go back to the server (a fetched patient also carries id, uhid, visits…). */
const INPUT_KEYS = Object.keys(patientInputSchema.shape) as (keyof PatientInput)[]

function blank(prefill = ''): PatientInput {
  const digits = prefill.replace(/\D/g, '')
  return {
    salutation: undefined,
    name: digits.length >= 6 ? '' : prefill,
    gender: undefined as unknown as PatientInput['gender'],
    dob: '',
    dobApprox: true,
    mobile: digits.length === 10 ? digits : '',
    altMobile: '',
    email: '',
    addressLine: '',
    city: '',
    pinCode: '',
    bloodGroup: null,
    idProofType: null,
    idProofNo: '',
    abhaNumber: '',
    guardianName: '',
    guardianRelation: null,
    referralSource: null,
    category: 'general',
    allergies: [],
    chronicConditions: [],
    isInternational: false,
    passportNo: '',
    country: '',
    permanentAddress: '',
    emergencyName: '',
    emergencyMobile: '',
    emergencyAddress: '',
    panelId: null,
    panelCardNo: '',
    panelType: null,
    panelPolicyNo: '',
    panelCardName: '',
    panelCardExpiry: null,
    otherPanels: [],
    guardianMobile: '',
    birthPlace: '',
    religion: null,
    language: null,
    identityMark1: '',
    identityMark2: '',
    remarks: '',
    addressCountry: 'India',
  }
}

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card withBorder radius="md" p="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Text fw={600} size="sm">
            {title}
          </Text>
          {right}
        </Group>
        {children}
      </Stack>
    </Card>
  )
}

/**
 * Patient registration (OPD-01, reworked 11-Dec): full screen, every section visible —
 * demographics with a live age, contact, international details, emergency contact, the
 * patient's own panel, ID and medical details — with photo, documents and a simulated
 * biometric on the side. Duplicates are blocked: someone who may approve registrations can
 * allow one; anyone else needs a supervisor's PIN.
 *
 * Pure form content used by RegisterPatientPage, EditPatientPage, CheckInRegisterPage,
 * GuestArrivalModal and IdentifyEmergencyPatientPage.
 */
export function PatientForm({ patient, prefill, onSaved, onOpenExisting, onCancel, initial, familyOf }: Props) {
  const saveRegular = useSavePatient()
  const confirmTemp = useConfirmTemporaryPatient()
  const removeDoc = useRemovePatientDocument()
  const qc = useQueryClient()
  const canApprove = useCan('opd.registration.approve')
  // An emergency record being identified gets a normal UHID instead of a plain edit.
  const identifying = !!patient?.temporary
  const [uploading, setUploading] = useState(false)
  const save = {
    isPending: saveRegular.isPending || confirmTemp.isPending || uploading,
    mutate: (vars: { id?: string; input: PatientInput }, opts: { onSuccess: (p: Patient) => void; onError: (e: unknown) => void }) =>
      identifying ? confirmTemp.mutate({ id: vars.id!, input: vars.input }, opts) : saveRegular.mutate(vars, opts),
  }
  const today = todayIST()
  const [dups, setDups] = useState<PatientBrief[] | null>(null)
  const [supOpen, setSupOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [docs, setDocs] = useState<PendingDoc[]>([])
  const [bioPending, setBioPending] = useState(false)
  const { data: salutations } = useValueList('salutation')
  const { data: categories } = useValueList('patientCategory')
  const { data: bloodGroups } = useValueList('bloodGroup')
  const { data: idProofs } = useValueList('idProof')
  const { data: relations } = useValueList('relation')
  const { data: referrals } = useValueList('referralSource')
  const { data: allergies } = useValueList('allergy')
  const { data: religions } = useValueList('religion')
  const { data: languages } = useValueList('language')
  const { data: panels } = usePanels()
  const { register, control, handleSubmit, reset, setError, setValue, getValues, formState } = useForm<PatientInput>({ resolver: zodResolverFor(patientFormSchema) })
  const [dob, dobApprox, isInternational, panelId, panelType, panelCardNo, panelPolicyNo, panelCardName, panelCardExpiry] = useWatch({
    control,
    name: ['dob', 'dobApprox', 'isInternational', 'panelId', 'panelType', 'panelCardNo', 'panelPolicyNo', 'panelCardName', 'panelCardExpiry'],
  })
  const e = formState.errors
  const dirty = useRef(false)
  dirty.current = formState.isDirty

  useEffect(() => {
    // BUG-038: don't clear a field the user already typed while the defaults were still settling.
    if (dirty.current) return
    // Optional string fields come back `null` from the API when unset, but the schema only
    // accepts a string; filter those nulls out so blank()'s own "" defaults show through.
    const nonNull = patient ? (Object.fromEntries(Object.entries(patient).filter(([k, v]) => v !== null && (INPUT_KEYS as string[]).includes(k))) as Partial<PatientInput>) : null
    // Multiple panels (17-Dec): the other panels' empty details come back null too.
    const otherPanels = (patient?.otherPanels ?? []).map((x) => ({
      panelId: x.panelId,
      cardNo: x.cardNo ?? '',
      policyNo: x.policyNo ?? '',
      cardName: x.cardName ?? '',
      cardExpiry: x.cardExpiry ?? null,
    }))
    reset(patient ? toFormValues<PatientInput>({ ...blank(), ...nonNull, otherPanels, name: patient.temporary ? '' : patient.name }, PATIENT_TEXT_KEYS) : { ...blank(prefill), ...initial })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient?.id, prefill])

  /** Photo, documents and the biometric go up once the patient exists. */
  const uploadExtras = async (p: Patient) => {
    if (!photo && !docs.length && !bioPending) return
    setUploading(true)
    const failed: string[] = []
    try {
      if (photo) await uploadPatientDocument(p.id, 'photo', photo, 'photo.jpg').catch(() => failed.push('photo'))
      for (const d of docs) await uploadPatientDocument(p.id, d.kind, d.file, d.file.name).catch(() => failed.push(d.file.name))
      if (bioPending) await captureBiometric(p.id).catch(() => failed.push('biometric'))
    } finally {
      setUploading(false)
      void qc.invalidateQueries({ queryKey: ['patient'] })
      void qc.invalidateQueries({ queryKey: ['patients'] })
    }
    setPhoto(null)
    setDocs([])
    setBioPending(false)
    if (failed.length) showApiError(new Error(`Patient saved, but these could not be uploaded: ${failed.join(', ')}. Open the patient and try again.`))
  }

  const submit = (extra: Pick<PatientInput, 'confirmNotDuplicate' | 'supervisorOverride'> = {}) =>
    handleSubmit((input) =>
      save.mutate(
        { id: patient?.id, input: { ...input, ...extra, ...(familyOf && !patient ? { familyOf: familyOf.id } : {}) } },
        {
          onSuccess: async (p) => {
            await uploadExtras(p)
            notifySaved(identifying ? `Identified. New UHID ${p.uhid}` : patient ? 'Patient details saved.' : `Registered. UHID ${p.uhid}`)
            setDups(null)
            setSupOpen(false)
            onSaved(p)
          },
          onError: (err) => {
            if (isApiError(err) && err.code === 'possible_duplicate') setDups(err.details as PatientBrief[])
            else if (isApiError(err) && supOpen && (err.fieldErrors?.pin || err.status === 401 || err.status === 403)) showApiError(err, undefined, 'Supervisor override')
            else showApiError(err, setError)
          },
        },
      ),
    )()

  useHotkeys([['mod+S', () => submit()]], [])
  const age = dob ? ageParts(dob, today) : null
  const setAge = (part: 'years' | 'months' | 'days', v: string | number) => {
    const current = age ?? { years: 0, months: 0, days: 0 }
    const next = { ...current, [part]: v === '' || v === undefined ? 0 : Number(v) }
    setValue('dob', dobFromParts(next.years, next.months, next.days, today), { shouldValidate: formState.isSubmitted, shouldDirty: true })
    setValue('dobApprox', true)
  }

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        submit()
      }}
      noValidate
    >
      <Stack>
        {familyOf && !patient && (
          <Alert color="blue" variant="light" title={`Family member of ${familyOf.name} (${familyOf.uhid})`}>
            Contact number, address and emergency contact are filled in from the family. Change anything that differs.
          </Alert>
        )}
        {dups && (
          <Alert color="red" icon={<IconAlertTriangle />} title="This patient is already registered">
            <Stack gap="xs">
              <Text size="sm">A patient with the same details (mobile, name and age, or the same passport / ID / ABHA number) exists. Open the existing record instead of registering again.</Text>
              {dups.map((d) => (
                <UnstyledButton
                  key={d.id}
                  onClick={() => {
                    setDups(null)
                    onOpenExisting?.(d)
                  }}
                  p="xs"
                  style={{ border: '1px solid var(--mantine-color-red-3)', borderRadius: 8, background: 'var(--mantine-color-body)' }}
                >
                  <Group justify="space-between">
                    <PatientBadge patient={d} />
                    <Text size="sm" c="teal.8" fw={600}>
                      Use this patient
                    </Text>
                  </Group>
                </UnstyledButton>
              ))}
              {canApprove ? (
                <Group>
                  <Button variant="default" size="xs" color="red" onClick={() => submit({ confirmNotDuplicate: true })} loading={save.isPending}>
                    Different person: register anyway
                  </Button>
                </Group>
              ) : supOpen ? (
                <Group align="flex-end" gap="xs">
                  <TextInput size="xs" label="Supervisor username" value={supUsername} onChange={(ev) => setSupUsername(ev.currentTarget.value)} autoComplete="off" />
                  <PasswordInput size="xs" label="PIN" value={supPin} onChange={(ev) => setSupPin(ev.currentTarget.value)} autoComplete="off" w={120} />
                  <Button
                    size="xs"
                    leftSection={<IconShieldCheck size={14} />}
                    disabled={!supUsername.trim() || !supPin.trim()}
                    loading={save.isPending}
                    onClick={() => submit({ supervisorOverride: { username: supUsername.trim(), pin: supPin.trim() } })}
                  >
                    Allow and register
                  </Button>
                </Group>
              ) : (
                <Group>
                  <Button variant="default" size="xs" onClick={() => setSupOpen(true)}>
                    Different person: ask a supervisor
                  </Button>
                </Group>
              )}
            </Stack>
          </Alert>
        )}

        <Grid gap="md">
          <Grid.Col span={{ base: 12, lg: 9 }}>
            <Stack gap="md">
              <Section title="Patient">
                <Grid gap="sm">
                  <Grid.Col span={{ base: 4, sm: 2 }}>
                    <Controller
                      control={control}
                      name="salutation"
                      render={({ field, fieldState }) => (
                        <Select
                          label="Title"
                          withAsterisk
                          error={fieldState.error?.message}
                          data={(salutations ?? []).map((s) => ({ value: s.code, label: s.label }))}
                          clearable
                          value={field.value || null}
                          onChange={(v) => {
                            field.onChange(v ?? undefined)
                            // Mr → male, Mrs / Ms → female; any other title, the user chooses.
                            const label = salutations?.find((s) => s.code === v)?.label ?? v
                            const g = genderForTitle(label)
                            if (g) setValue('gender', g, { shouldValidate: formState.isSubmitted, shouldDirty: true })
                          }}
                        />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 8, sm: 6 }}>
                    <TextInput label="Full name" withAsterisk data-autofocus {...register('name')} error={e.name?.message} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <Controller
                      control={control}
                      name="gender"
                      render={({ field, fieldState }) => (
                        <Stack gap={4}>
                          <Text size="sm" fw={500}>
                            Gender
                          </Text>
                          <SegmentedControl
                            className="app-required-line"
                            fullWidth
                            data={[
                              { value: 'M', label: 'Male' },
                              { value: 'F', label: 'Female' },
                              { value: 'O', label: 'Other' },
                            ]}
                            value={field.value ?? ''}
                            onChange={field.onChange}
                            aria-label="Gender"
                          />
                          {fieldState.error && (
                            <Text size="xs" c="red">
                              Choose gender
                            </Text>
                          )}
                        </Stack>
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 4, sm: 2 }}>
                    <NumberInput label="Age: years" withAsterisk min={0} max={120} allowDecimal={false} allowNegative={false} value={age ? age.years : ''} onChange={(v) => setAge('years', v)} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 4, sm: 2 }}>
                    <NumberInput label="Months" min={0} max={11} allowDecimal={false} allowNegative={false} value={age ? age.months : ''} onChange={(v) => setAge('months', v)} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 4, sm: 2 }}>
                    <NumberInput label="Days" min={0} max={30} allowDecimal={false} allowNegative={false} value={age ? age.days : ''} onChange={(v) => setAge('days', v)} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Controller
                      control={control}
                      name="dob"
                      render={({ field, fieldState }) => (
                        <DatePickerInput
                          label="or date of birth"
                          valueFormat="DD-MM-YYYY"
                          maxDate={new Date()}
                          value={field.value || null}
                          onChange={(d) => {
                            field.onChange(toYmd(d))
                            setValue('dobApprox', false)
                          }}
                          error={fieldState.error?.message}
                          description={dob ? (dobApprox ? 'Approximate (from age)' : 'Exact') : ' '}
                        />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Stack gap={2} pt={4}>
                      <Text size="sm" fw={500}>
                        Age today
                      </Text>
                      <Text size="lg" fw={600} data-testid="age-today">
                        {age ? formatAgeParts(age) : '—'}
                      </Text>
                      <Text size="xs" c="dimmed">
                        Counted from the date of birth, every day
                      </Text>
                    </Stack>
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <TextInput
                      label="Mobile number"
                      withAsterisk
                      inputMode="numeric"
                      maxLength={10}
                      description="One number can be shared by family members"
                      {...register('mobile')}
                      error={e.mobile?.message}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <Controller
                      control={control}
                      name="category"
                      render={({ field }) => (
                        <Select label="Patient category" mt={{ sm: 18 }} data={(categories ?? []).map((c) => ({ value: c.code, label: c.label }))} allowDeselect={false} {...field} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <Controller
                      control={control}
                      name="allergies"
                      render={({ field }) => (
                        <TagsInput label="Allergies" mt={{ sm: 18 }} placeholder="Type or pick" data={(allergies ?? []).map((a) => a.label)} value={field.value} onChange={field.onChange} clearable />
                      )}
                    />
                  </Grid.Col>
                </Grid>
              </Section>

              <Grid gap="md">
                <Grid.Col span={{ base: 12, md: 6 }}>
                  <Section title="Contact & address">
                    <Grid gap="sm">
                      <Grid.Col span={12}>
                        <TextInput label="Address" {...register('addressLine')} />
                      </Grid.Col>
                      <Grid.Col span={{ base: 12, sm: 6 }}>
                        <TextInput label="City" {...register('city')} />
                      </Grid.Col>
                      <Grid.Col span={{ base: 6, sm: 3 }}>
                        <TextInput label="PIN code" maxLength={6} {...register('pinCode')} error={e.pinCode?.message} />
                      </Grid.Col>
                      <Grid.Col span={{ base: 6, sm: 3 }}>
                        <Controller
                          control={control}
                          name="addressCountry"
                          render={({ field }) => <Autocomplete label="Country" data={['India', ...COUNTRIES]} value={field.value ?? ''} onChange={field.onChange} limit={8} />}
                        />
                      </Grid.Col>
                      <Grid.Col span={{ base: 12, sm: 6 }}>
                        <TextInput label="Alternate mobile" maxLength={10} {...register('altMobile')} error={e.altMobile?.message} />
                      </Grid.Col>
                      <Grid.Col span={{ base: 12, sm: 6 }}>
                        <TextInput label="Email" {...register('email')} error={e.email?.message} />
                      </Grid.Col>
                    </Grid>
                  </Section>
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 6 }}>
                  <Section title="Emergency contact">
                    <Grid gap="sm">
                      <Grid.Col span={{ base: 12, sm: 7 }}>
                        <TextInput label="Name" {...register('emergencyName')} />
                      </Grid.Col>
                      <Grid.Col span={{ base: 12, sm: 5 }}>
                        <TextInput label="Contact number" inputMode="numeric" maxLength={10} {...register('emergencyMobile')} error={e.emergencyMobile?.message} />
                      </Grid.Col>
                      <Grid.Col span={12}>
                        <Textarea label="Address" autosize minRows={2} {...register('emergencyAddress')} />
                      </Grid.Col>
                    </Grid>
                  </Section>
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 6 }}>
                  <Section
                    title="International patient"
                    right={
                      <Controller
                        control={control}
                        name="isInternational"
                        render={({ field }) => (
                          <Switch label={field.value ? 'Yes' : 'No'} checked={!!field.value} onChange={(ev) => field.onChange(ev.currentTarget.checked)} aria-label="Is international patient" />
                        )}
                      />
                    }
                  >
                    {isInternational ? (
                      <Grid gap="sm">
                        <Grid.Col span={{ base: 12, sm: 6 }}>
                          <TextInput label="Passport number" withAsterisk {...register('passportNo')} error={e.passportNo?.message} />
                        </Grid.Col>
                        <Grid.Col span={{ base: 12, sm: 6 }}>
                          <Controller
                            control={control}
                            name="country"
                            render={({ field, fieldState }) => (
                              <Autocomplete label="Country" withAsterisk data={COUNTRIES} value={field.value ?? ''} onChange={field.onChange} error={fieldState.error?.message} limit={8} />
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={12}>
                          <Textarea label="Permanent address (home country)" autosize minRows={2} {...register('permanentAddress')} />
                        </Grid.Col>
                      </Grid>
                    ) : (
                      <Text size="xs" c="dimmed">
                        Turn on for a patient from another country: passport, country and permanent address are then asked for.
                      </Text>
                    )}
                  </Section>
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 6 }}>
                  <Section
                    title="Panel"
                    right={
                      !panelId ? (
                        <Badge variant="light" color="gray">
                          Cash
                        </Badge>
                      ) : panelCardExpiry && panelCardExpiry < toYmd(new Date()) ? (
                        <Badge variant="light" color="red">
                          Default card expired
                        </Badge>
                      ) : (
                        <Badge variant="light" color="teal">
                          Default panel
                        </Badge>
                      )
                    }
                  >
                    <PanelCardFields
                      panels={panels ?? []}
                      panelType={panelType}
                      panelId={panelId ?? null}
                      card={{ panelCardNo, panelPolicyNo, panelCardName, panelCardExpiry }}
                      onTypeChange={(t) => setValue('panelType', t, { shouldDirty: true })}
                      onPanelChange={(id) => {
                        setValue('panelId', id, { shouldDirty: true, shouldValidate: formState.isSubmitted })
                        if (!id) for (const k of ['panelCardNo', 'panelPolicyNo', 'panelCardName'] as const) setValue(k, '')
                        if (!id) setValue('panelCardExpiry', null)
                      }}
                      onCardChange={(k, v) => setValue(k, v, { shouldDirty: true, shouldValidate: formState.isSubmitted })}
                      errors={{ panelId: e.panelId?.message, panelCardNo: e.panelCardNo?.message, panelCardExpiry: e.panelCardExpiry?.message }}
                      cardRequired
                    />
                    {/* Multiple panels (17-Dec). */}
                    <OtherPanelsFields control={control} setValue={setValue} getValues={getValues} errors={e} panels={panels ?? []} validate={formState.isSubmitted} />
                  </Section>
                </Grid.Col>
              </Grid>

              <Section title="ID, ABHA and other details">
                <Grid gap="sm">
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Controller
                      control={control}
                      name="idProofType"
                      render={({ field }) => (
                        <Select label="ID proof" data={(idProofs ?? []).map((b) => ({ value: b.code, label: b.label }))} clearable value={field.value ?? null} onChange={field.onChange} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <TextInput label="ID number" {...register('idProofNo')} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <TextInput label="ABHA number" placeholder="91-1234-5678-9012" {...register('abhaNumber')} error={e.abhaNumber?.message} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Controller
                      control={control}
                      name="bloodGroup"
                      render={({ field }) => (
                        <Select label="Blood group" data={(bloodGroups ?? []).map((b) => ({ value: b.code, label: b.label }))} clearable value={field.value ?? null} onChange={field.onChange} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <TextInput label="Guardian / next of kin" withAsterisk {...register('guardianName')} error={e.guardianName?.message} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Controller
                      control={control}
                      name="guardianRelation"
                      render={({ field }) => (
                        <Select label="Relation" data={(relations ?? []).map((b) => ({ value: b.code, label: b.label }))} clearable value={field.value ?? null} onChange={field.onChange} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <TextInput label="Guardian contact" inputMode="numeric" maxLength={10} {...register('guardianMobile')} error={e.guardianMobile?.message} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Controller
                      control={control}
                      name="referralSource"
                      render={({ field }) => (
                        <Select label="Heard of us via" data={(referrals ?? []).map((b) => ({ value: b.code, label: b.label }))} clearable value={field.value ?? null} onChange={field.onChange} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <TextInput label="Birth place" {...register('birthPlace')} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <Controller
                      control={control}
                      name="religion"
                      render={({ field }) => (
                        <Select label="Religion" data={(religions ?? []).map((b) => ({ value: b.code, label: b.label }))} clearable value={field.value ?? null} onChange={field.onChange} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <Controller
                      control={control}
                      name="language"
                      render={({ field }) => (
                        <Select label="Language" data={(languages ?? []).map((b) => ({ value: b.code, label: b.label }))} clearable value={field.value ?? null} onChange={field.onChange} />
                      )}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 6 }}>
                    <TextInput label="Identity mark 1" {...register('identityMark1')} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 6 }}>
                    <TextInput label="Identity mark 2" {...register('identityMark2')} />
                  </Grid.Col>
                  <Grid.Col span={12}>
                    <Controller
                      control={control}
                      name="chronicConditions"
                      render={({ field }) => <TagsInput label="Long-term conditions" data={CHRONIC} value={field.value} onChange={field.onChange} clearable />}
                    />
                  </Grid.Col>
                  <Grid.Col span={12}>
                    <Textarea label="Remarks" autosize minRows={1} {...register('remarks')} />
                  </Grid.Col>
                </Grid>
              </Section>
            </Stack>
          </Grid.Col>

          <Grid.Col span={{ base: 12, lg: 3 }}>
            <Stack gap="md">
              <PhotoCapture patientId={patient?.id} photoDocId={patient?.photoDocId} pending={photo} onChange={setPhoto} />
              <BiometricCapture capturedAt={patient?.biometricCapturedAt} pending={bioPending} onCapture={() => setBioPending(true)} />
              <DocumentsSection
                patientId={patient?.id}
                saved={patient?.documents ?? []}
                pending={docs}
                onAdd={(d) => setDocs((ds) => [...ds, d])}
                onRemovePending={(key) => setDocs((ds) => ds.filter((d) => d.key !== key))}
                onRemoveSaved={
                  patient
                    ? (doc) =>
                        modals.openConfirmModal({
                          title: 'Remove document',
                          children: <Text size="sm">Remove “{doc.name}” from this patient? It stays in the audit log.</Text>,
                          labels: { confirm: 'Remove', cancel: 'Keep' },
                          confirmProps: { color: 'red' },
                          onConfirm: () => removeDoc.mutate({ id: patient.id, docId: doc.id }, { onError: (err) => showApiError(err) }),
                        })
                    : undefined
                }
              />
            </Stack>
          </Grid.Col>
        </Grid>

        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            Ctrl+S or Enter saves
          </Text>
          <FormErrorSummary errors={formState.errors} />
          <Group>
            <Button variant="default" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {patient ? 'Save' : 'Register'}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  )
}

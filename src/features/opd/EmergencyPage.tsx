import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { Alert, Badge, Button, Card, Grid, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Switch, Table, Text, TextInput, Textarea, Title } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import { IconAmbulance, IconBed, IconListDetails, IconPrinter, IconUserCheck, IconUserPlus } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatTime } from '@/lib/dates'
import { admitKnownSchema, emergencyInputSchema, type AdmitKnownInput, type BedOption, type EmergencyInput, type PatientBrief, type VisitRow } from '@/types/opd'
import type { EmergencyContext } from '@/api/emergency'
import { BedPicker } from './BedPicker'
import { PanelCardFields } from './PanelCardFields'
import { PatientBadge } from './PatientBadge'
import { MlcBadge, TempBadge } from './MlcBadge'
import { PatientPicker } from './PatientPicker'
import { patientAgeSex } from './format'
import { useAdmitKnown, useEmergencyContext, useMergeTemporaryPatient, usePatient, useRegisterEmergency } from './queries'
import { VisitStatusBadge } from './VisitStatusBadge'
import { patientPanelCard } from '@/lib/opd/patientPanels'

const blank = (doctorId: string | null): EmergencyInput => ({
  name: '',
  gender: undefined as unknown as EmergencyInput['gender'],
  approxAge: undefined as unknown as number,
  mobile: '',
  broughtBy: '',
  broughtFrom: '',
  complaint: '',
  doctorId: doctorId ?? '',
  payerId: 'cash',
  panelType: null,
  panelCardNo: '',
  panelPolicyNo: '',
  panelCardName: '',
  panelCardExpiry: null,
  bedId: null,
  isMlc: false,
  policeStation: '',
  mlcNo: '',
  officerName: '',
})

/**
 * Casualty (OPD-14): register an unknown or unconscious patient in seconds, straight into the
 * duty doctor's E-token queue; identify the patient later by merging or completing the record.
 */
export function EmergencyPage() {
  const { data: ctx } = useEmergencyContext()
  const canCreate = useCan('opd.emergency.create')
  const location = useLocation()
  const navigate = useNavigate()
  const [done, setDone] = useState<VisitRow | null>(null)
  const [identify, setIdentify] = useState<PatientBrief | null>(() => (location.state as { identifyTemp?: PatientBrief } | null)?.identifyTemp ?? null)
  const [identifyTarget] = useState<PatientBrief | null>(() => (location.state as { identifyTarget?: PatientBrief } | null)?.identifyTarget ?? null)

  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
    // Only on mount: this consumes router state exactly once, not whenever it's re-read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Stack gap="lg">
      <PageHeader
        title="Emergency"
        actions={
          ctx && (
            <Group gap="sm">
              <Text size="sm" c="dimmed">
                On duty:{' '}
                {ctx.doctors
                  .filter((d) => d.onDuty)
                  .map((d) => d.name)
                  .join(', ') || 'nobody now'}
              </Text>
              <Button size="xs" variant="default" leftSection={<IconListDetails size={14} />} component={Link} to="/opd/casualty">
                Casualty list
              </Button>
            </Group>
          )
        }
      />
      {ctx && ctx.doctors.length === 0 && (
        <Alert color="orange" title="Emergency is not set up yet">
          <Stack gap="xs">
            <Text size="sm">Mark a department as “Casualty / emergency” (or tick Emergency / Casualty in Clinic setup → Departments), then add its doctors and duty timings.</Text>
            <Group gap="xs">
              <Can permission="masters.departments.view">
                <Button size="xs" variant="light" component={Link} to="/masters/departments">
                  Open departments
                </Button>
              </Can>
              <Can permission="masters.doctors.view">
                <Button size="xs" variant="subtle" component={Link} to="/masters/doctors">
                  Open doctors
                </Button>
              </Can>
            </Group>
          </Stack>
        </Alert>
      )}
      {/* App modifications (13-Dec): the form takes the full width; the lists come below it. */}
      {canCreate && ctx && ctx.doctors.length > 0 && <EmergencyIntake ctx={ctx} onDone={setDone} />}
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card withBorder radius="md" p={0}>
            <Group justify="space-between" p="sm">
              <Text fw={600}>To identify ({ctx?.toIdentify.length ?? 0})</Text>
              <Text size="xs" c="dimmed">
                Merge with an existing record, or complete the details for a new UHID
              </Text>
            </Group>
            <Table verticalSpacing={8}>
              <Table.Tbody>
                {ctx?.toIdentify.length === 0 && (
                  <Table.Tr>
                    <Table.Td>
                      <Text c="dimmed" size="sm" ta="center" py="xs">
                        Everyone is identified.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {ctx?.toIdentify.map((p) => (
                  <Table.Tr key={p.id}>
                    <Table.Td>
                      <Group gap={6}>
                        <Text size="sm" fw={600}>
                          {p.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {patientAgeSex(p)}
                        </Text>
                        <MlcBadge mlc={p.visit?.mlc} size="xs" />
                      </Group>
                      <Text size="xs" c="dimmed" ff="monospace">
                        {p.uhid} · arrived {formatTime(p.createdAt)}
                        {p.visit ? ` · token ${p.visit.token} · ${p.visit.doctorName}` : ''}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">
                      <Can permission="opd.emergency.edit">
                        <Button size="compact-sm" variant="light" leftSection={<IconUserCheck size={14} />} onClick={() => setIdentify(p)}>
                          Identify
                        </Button>
                      </Can>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card withBorder radius="md" p={0}>
            <Text fw={600} p="sm">
              Casualty today
            </Text>
            <Table verticalSpacing={6} highlightOnHover>
              <Table.Tbody>
                {ctx?.today.length === 0 && (
                  <Table.Tr>
                    <Table.Td>
                      <Text c="dimmed" size="sm" ta="center" py="xs">
                        No emergency patients today.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {ctx &&
                  ctx.today.map((v) => (
                    <Table.Tr key={v.id}>
                      <Table.Td w={50}>
                        <Text fw={800} c="red.7">
                          {v.token}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={6}>
                          <Text size="sm" fw={500}>
                            {v.patient.name}
                          </Text>
                          <TempBadge temporary={v.patient.temporary} size="xs" />
                          <MlcBadge mlc={v.mlc} size="xs" />
                        </Group>
                        <Text size="xs" c="dimmed">
                          {ctx.admissions?.[v.id]?.emgNo ? `${ctx.admissions[v.id]!.emgNo} · ` : ''}
                          {formatTime(v.checkedInAt)} · {v.doctorName}
                          {ctx.admissions?.[v.id]?.payerId && ctx.admissions[v.id]!.payerId !== 'cash' ? ` · ${ctx.admissions[v.id]!.payerName}` : ''}
                        </Text>
                        {ctx.admissions?.[v.id]?.bedLabel && (
                          <Badge size="xs" variant="light" color="grape" leftSection={<IconBed size={10} />}>
                            {ctx.admissions[v.id]!.bedLabel}
                          </Badge>
                        )}
                      </Table.Td>
                      <Table.Td ta="right">
                        <VisitStatusBadge status={v.status} />
                      </Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Card>
        </Grid.Col>
      </Grid>
      {done && <RegisteredModal visit={done} onClose={() => setDone(null)} />}
      {identify && (
        <IdentifyModal
          temp={identify}
          initialTarget={identifyTarget}
          panels={ctx?.panels ?? []}
          currentPayerId={ctx?.toIdentify.find((t) => t.id === identify.id)?.visit?.payerId ?? 'cash'}
          onClose={() => setIdentify(null)}
        />
      )}
    </Stack>
  )
}

/** App modifications (11-Dec): quick registration of an unknown patient, or EMG admission of a registered one. */
function EmergencyIntake({ ctx, onDone }: { ctx: EmergencyContext; onDone: (v: VisitRow) => void }) {
  const [mode, setMode] = useState<'unknown' | 'known'>('unknown')
  return (
    <Card withBorder radius="md" style={{ borderColor: 'var(--mantine-color-red-4)' }}>
      <Stack gap="sm">
        <Group gap="xs">
          <IconAmbulance color="var(--mantine-color-red-6)" />
          <Title order={4}>{mode === 'unknown' ? 'Quick registration' : 'EMG admission: known patient'}</Title>
        </Group>
        <SegmentedControl
          value={mode}
          onChange={(v) => setMode(v as 'unknown' | 'known')}
          data={[
            { value: 'unknown', label: 'New / unknown patient' },
            { value: 'known', label: 'Registered patient' },
          ]}
          aria-label="Patient"
        />
        {mode === 'unknown' ? (
          <EmergencyForm doctors={ctx.doctors} defaultDoctorId={ctx.defaultDoctorId} beds={ctx.beds ?? []} panels={ctx.panels ?? []} onDone={onDone} />
        ) : (
          <KnownPatientAdmission ctx={ctx} onDone={onDone} />
        )}
      </Stack>
    </Card>
  )
}

function KnownPatientAdmission({ ctx, onDone }: { ctx: EmergencyContext; onDone: (v: VisitRow) => void }) {
  const [picked, setPicked] = useState<PatientBrief | null>(null)
  const { data: full } = usePatient(picked?.id)
  const admit = useAdmitKnown()
  const blankAdmit = (p: PatientBrief | null): AdmitKnownInput => ({
    patientId: p?.id ?? '',
    doctorId: ctx.defaultDoctorId ?? '',
    payerId: p?.panelId && (ctx.panels ?? []).some((x) => x.id === p.panelId) ? p.panelId : 'cash',
    panelType: null,
    panelCardNo: '',
    panelPolicyNo: '',
    panelCardName: '',
    panelCardExpiry: null,
    bedId: null,
    broughtBy: '',
    broughtFrom: '',
    complaint: '',
    isMlc: false,
    policeStation: '',
    mlcNo: '',
    officerName: '',
  })
  const { control, register: field, handleSubmit, reset, setError, setValue, formState } = useForm<AdmitKnownInput>({ resolver: zodResolverFor(admitKnownSchema), defaultValues: blankAdmit(null) })
  const [isMlc, payerId, panelType, panelCardNo, panelPolicyNo, panelCardName, panelCardExpiry] = useWatch({
    control,
    name: ['isMlc', 'payerId', 'panelType', 'panelCardNo', 'panelPolicyNo', 'panelCardName', 'panelCardExpiry'],
  })
  const e = formState.errors
  // The patient's own card comes in once their full record has loaded.
  useEffect(() => {
    if (!full || full.id !== picked?.id || !full.panelId) return
    setValue('panelCardNo', full.panelCardNo ?? '')
    setValue('panelPolicyNo', full.panelPolicyNo ?? '')
    setValue('panelCardName', full.panelCardName ?? '')
    setValue('panelCardExpiry', full.panelCardExpiry ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full?.id])

  const pick = (p: PatientBrief) => {
    if (p.temporary) return
    setPicked(p)
    reset(blankAdmit(p))
  }
  const submit = handleSubmit((input) =>
    admit.mutate(input, {
      onSuccess: (v) => {
        setPicked(null)
        reset(blankAdmit(null))
        onDone(v)
      },
      onError: (err) => showApiError(err, setError),
    }),
  )

  if (!picked)
    return (
      <Stack gap="xs">
        <Text size="sm" c="dimmed">
          Search the patient by UHID, mobile or name. Their registered details are used; you add the casualty details.
        </Text>
        <PatientPicker autoFocus onPick={pick} />
      </Stack>
    )

  const item = (label: string, value?: string | null) =>
    value ? (
      <Text size="xs">
        <Text span c="dimmed">
          {label}:
        </Text>{' '}
        {value}
      </Text>
    ) : null

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="sm">
        <Card withBorder p="sm" bg="var(--mantine-color-gray-0)">
          <Group justify="space-between" align="flex-start">
            <PatientBadge patient={picked} />
            <Button size="compact-xs" variant="subtle" onClick={() => setPicked(null)}>
              Change
            </Button>
          </Group>
          {full && (
            <Stack gap={2} mt={6} data-testid="known-patient-details">
              {item('Address', [full.addressLine, full.city, full.pinCode].filter(Boolean).join(', '))}
              {item('Emergency contact', [full.emergencyName, full.emergencyMobile].filter(Boolean).join(', '))}
              {item('Panel', full.panelId ? `${full.panelName ?? 'Panel'}${full.panelCardNo ? ` (${full.panelCardNo})` : ''}` : 'Cash')}
              {item('Blood group', full.bloodGroup)}
              {item('Conditions', full.chronicConditions.join(', '))}
              {item('Last visit', full.visits[0] ? `${full.visits[0].date} · ${full.visits[0].doctorName}` : null)}
            </Stack>
          )}
        </Card>
        <Grid gap="xs">
          <Grid.Col span={6}>
            <Controller
              control={control}
              name="doctorId"
              render={({ field: f }) => (
                <Select
                  label="Duty doctor"
                  withAsterisk
                  data={ctx.doctors.map((d) => ({ value: d.id, label: `${d.name}${d.onDuty ? ' (on duty)' : ''}` }))}
                  value={f.value || null}
                  onChange={(v) => f.onChange(v ?? '')}
                  allowDeselect={false}
                  error={e.doctorId?.message}
                />
              )}
            />
          </Grid.Col>
        </Grid>
        <PanelCardFields
          panels={ctx.panels ?? []}
          panelType={panelType}
          panelId={payerId === 'cash' ? null : payerId}
          card={{ panelCardNo, panelPolicyNo, panelCardName, panelCardExpiry }}
          onTypeChange={(t) => setValue('panelType', t)}
          onPanelChange={(id) => {
            setValue('payerId', id ?? 'cash', { shouldValidate: formState.isSubmitted })
            // Multiple panels (17-Dec): one of the patient's panels brings its card in.
            const card = patientPanelCard(full, id)
            setValue('panelCardNo', card?.cardNo ?? '')
            setValue('panelPolicyNo', card?.policyNo ?? '')
            setValue('panelCardName', card?.cardName ?? '')
            setValue('panelCardExpiry', card?.cardExpiry ?? null)
          }}
          onCardChange={(k, v) => setValue(k, v)}
          errors={{ panelId: e.payerId?.message }}
          span={3}
        />
        <Controller control={control} name="bedId" render={({ field: f }) => <BedPicker beds={ctx.beds ?? []} value={f.value} onChange={f.onChange} error={e.bedId?.message} />} />
        <Group grow align="flex-start">
          <TextInput label="Brought by" placeholder="108 ambulance, relative, police…" {...field('broughtBy')} />
          <TextInput label="What happened" {...field('complaint')} />
        </Group>
        <Textarea label="Brought from (full address)" autosize minRows={2} {...field('broughtFrom')} />
        <Controller
          control={control}
          name="isMlc"
          render={({ field: f }) => <Switch label="Medico-legal case (MLC)" checked={f.value} onChange={(ev) => f.onChange(ev.currentTarget.checked)} color="red" />}
        />
        {isMlc && (
          <Card withBorder bg="var(--mantine-color-red-light)" p="sm">
            <Stack gap="xs">
              <TextInput label="Police station" withAsterisk {...field('policeStation')} error={e.policeStation?.message} />
              <Group grow align="flex-start">
                <TextInput label="MLC number" withAsterisk {...field('mlcNo')} error={e.mlcNo?.message} />
                <TextInput label="Officer (name, buckle no.)" {...field('officerName')} />
              </Group>
            </Stack>
          </Card>
        )}
        <FormErrorSummary errors={formState.errors} />
        <Button type="submit" color="red" size="md" loading={admit.isPending} leftSection={<IconAmbulance size={18} />}>
          Admit to casualty
        </Button>
      </Stack>
    </form>
  )
}

function EmergencyForm({
  doctors,
  defaultDoctorId,
  beds,
  panels,
  onDone,
}: {
  doctors: { id: string; name: string; onDuty: boolean }[]
  defaultDoctorId: string | null
  beds: BedOption[]
  panels: { id: string; name: string; type: string }[]
  onDone: (v: VisitRow) => void
}) {
  const register = useRegisterEmergency()
  const {
    control,
    register: field,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState,
  } = useForm<EmergencyInput>({ resolver: zodResolverFor(emergencyInputSchema), defaultValues: blank(defaultDoctorId) })
  const [isMlc, payerId, panelType, panelCardNo, panelPolicyNo, panelCardName, panelCardExpiry] = useWatch({
    control,
    name: ['isMlc', 'payerId', 'panelType', 'panelCardNo', 'panelPolicyNo', 'panelCardName', 'panelCardExpiry'],
  })
  const e = formState.errors
  const gender = useWatch({ control, name: 'gender' })
  useEffect(() => reset(blank(defaultDoctorId)), [defaultDoctorId, reset])

  const submit = handleSubmit((input) =>
    register.mutate(input, {
      onSuccess: (v) => {
        reset(blank(defaultDoctorId))
        onDone(v)
      },
      onError: (err) => showApiError(err, setError),
    }),
  )
  useHotkeys([['mod+Enter', () => submit()]], [])

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="sm">
        <Grid gap="sm">
          <Grid.Col span={{ base: 12, md: 6, lg: 4 }}>
            <Controller
              control={control}
              name="gender"
              render={({ field: f }) => (
                <Stack gap={4}>
                  <Text size="sm" fw={500}>
                    Gender
                  </Text>
                  <SegmentedControl
                    className="app-required-line"
                    fullWidth
                    value={f.value ?? ''}
                    onChange={f.onChange}
                    // Until a gender is chosen none looks picked (the highlight sat on "Not known").
                    styles={f.value ? undefined : { indicator: { display: 'none' } }}
                    data={[
                      { value: 'M', label: 'Male' },
                      { value: 'F', label: 'Female' },
                      { value: 'O', label: 'Not known' },
                    ]}
                  />
                  {e.gender && (
                    <Text size="xs" c="red">
                      {e.gender.message}
                    </Text>
                  )}
                </Stack>
              )}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, md: 3, lg: 2 }}>
            <Controller
              control={control}
              name="approxAge"
              render={({ field: f }) => (
                <NumberInput
                  label="Approximate age"
                  withAsterisk
                  min={0}
                  max={120}
                  hideControls
                  value={f.value ?? ''}
                  onChange={(v) => f.onChange(typeof v === 'number' ? v : undefined)}
                  error={e.approxAge?.message}
                  data-autofocus
                />
              )}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, md: 3, lg: 3 }}>
            <TextInput label="Name, if known" placeholder={`Leave empty: “Unknown ${gender === 'M' ? 'male' : gender === 'F' ? 'female' : 'person'}”`} {...field('name')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6, lg: 3 }}>
            <Controller
              control={control}
              name="doctorId"
              render={({ field: f }) => (
                <Select
                  label="Duty doctor"
                  withAsterisk
                  data={doctors.map((d) => ({ value: d.id, label: `${d.name}${d.onDuty ? ' (on duty)' : ''}` }))}
                  value={f.value || null}
                  onChange={(v) => f.onChange(v ?? '')}
                  allowDeselect={false}
                  error={e.doctorId?.message}
                />
              )}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6, lg: 3 }}>
            <TextInput label="Brought by" placeholder="108 ambulance, relative, police…" {...field('broughtBy')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6, lg: 3 }}>
            <TextInput label="Attendant’s mobile" maxLength={10} {...field('mobile')} error={e.mobile?.message} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6, lg: 6 }}>
            <Controller control={control} name="bedId" render={({ field: f }) => <BedPicker beds={beds} value={f.value} onChange={f.onChange} error={e.bedId?.message} />} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Textarea label="Brought from (full address)" placeholder="Accident site, home or hospital address" autosize minRows={2} {...field('broughtFrom')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Textarea label="What happened" placeholder="Road accident, fall, chest pain, poisoning…" autosize minRows={2} {...field('complaint')} />
          </Grid.Col>
        </Grid>
        <PanelCardFields
          panels={panels}
          panelType={panelType}
          panelId={payerId && payerId !== 'cash' ? payerId : null}
          card={{ panelCardNo, panelPolicyNo, panelCardName, panelCardExpiry }}
          onTypeChange={(t) => setValue('panelType', t)}
          onPanelChange={(id) => setValue('payerId', id ?? 'cash', { shouldValidate: formState.isSubmitted })}
          onCardChange={(k, v) => setValue(k, v)}
          errors={{ panelId: e.payerId?.message }}
          span={2}
        />
        <Controller
          control={control}
          name="isMlc"
          render={({ field: f }) => (
            <Switch
              label="Medico-legal case (MLC)"
              description="Accident, assault, burns, poisoning, unknown cause… MLC visits can never be cancelled."
              checked={f.value}
              onChange={(ev) => f.onChange(ev.currentTarget.checked)}
              color="red"
            />
          )}
        />
        {isMlc && (
          <Card withBorder bg="var(--mantine-color-red-light)" p="sm">
            <Group grow align="flex-start">
              <TextInput label="Police station" withAsterisk {...field('policeStation')} error={e.policeStation?.message} />
              <TextInput label="MLC number" withAsterisk {...field('mlcNo')} error={e.mlcNo?.message} />
              <TextInput label="Officer (name, buckle no.)" {...field('officerName')} />
            </Group>
          </Card>
        )}
        <FormErrorSummary errors={formState.errors} />
        <Group justify="flex-end">
          <Button type="submit" color="red" size="md" loading={register.isPending} leftSection={<IconAmbulance size={18} />} title="Ctrl+Enter">
            Register and send to casualty
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

function RegisteredModal({ visit, onClose }: { visit: VisitRow; onClose: () => void }) {
  const navigate = useNavigate()
  const { data: ctx } = useEmergencyContext()
  const adm = ctx?.admissions?.[visit.id]
  return (
    <Modal opened onClose={onClose} title="Sent to casualty" centered>
      <Stack align="center" gap="xs">
        <Text size="sm" c="dimmed">
          Token
        </Text>
        <Title order={1} fz={64} c="red.7" lh={1}>
          {visit.token}
        </Title>
        <Group gap={6}>
          <Text fw={600}>{visit.patient.name}</Text>
          <MlcBadge mlc={visit.mlc} />
        </Group>
        <Text size="sm" c="dimmed" ff="monospace">
          {visit.patient.uhid} · {visit.doctorName}
        </Text>
        {adm && (
          <Text size="sm" fw={600} ff="monospace" data-testid="emg-no">
            {adm.emgNo}
            {adm.bedLabel ? ` · ${adm.bedLabel}` : ''}
          </Text>
        )}
        <Group mt="sm">
          <Can permission="opd.checkin.print">
            <Button leftSection={<IconPrinter size={16} />} component="a" href={`/print/slip/${visit.id}?autoprint=1`} target="_blank" data-autofocus>
              Print slip
            </Button>
          </Can>
          <Can permission="opd.workbench.view">
            <Button variant="default" onClick={() => navigate(`/opd/workbench/${visit.id}`)}>
              Open for the doctor
            </Button>
          </Can>
          <Button variant="subtle" onClick={onClose}>
            Next patient
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/**
 * Identify: merge into the registered record, or complete the details for a new UHID.
 * The latter (Stage 7-Patients) is its own routed page — `IdentifyEmergencyPatientPage` — since
 * it's a full CRUD form; this modal keeps only the existing-vs-new chooser and the
 * merge-into-existing flow, which are workflow UI rather than a CRUD form.
 */
function IdentifyModal({
  temp,
  initialTarget,
  panels,
  currentPayerId,
  onClose,
}: {
  temp: PatientBrief
  initialTarget: PatientBrief | null
  panels: { id: string; name: string }[]
  currentPayerId: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const [target, setTargetRaw] = useState<PatientBrief | null>(initialTarget)
  // App modifications (11-Dec): the payer can change on identify; the record's own panel is offered first.
  const [payerId, setPayerId] = useState<string>(initialTarget?.panelId && panels.some((p) => p.id === initialTarget.panelId) ? initialTarget.panelId : currentPayerId)
  const setTarget = (p: PatientBrief | null) => {
    setTargetRaw(p)
    if (p?.panelId && panels.some((x) => x.id === p.panelId)) setPayerId(p.panelId)
  }
  const merge = useMergeTemporaryPatient()

  return (
    <Modal opened onClose={onClose} title={`Identify ${temp.uhid}`} size="lg">
      <Stack>
        <Text size="sm">
          {temp.name}, {patientAgeSex(temp)}. Has this patient been to the hospital before?
        </Text>
        <SegmentedControl
          value="existing"
          onChange={(v) => {
            if (v === 'new') {
              onClose()
              navigate(`/opd/emergency/identify/${temp.id}`)
            }
          }}
          data={[
            { value: 'existing', label: 'Yes: find their record' },
            { value: 'new', label: 'No: register with full details' },
          ]}
        />
        {!target ? (
          <PatientPicker autoFocus onPick={(p) => (p.id === temp.id || p.temporary ? undefined : setTarget(p))} />
        ) : (
          <Card withBorder>
            <Group justify="space-between">
              <div>
                <Text fw={600}>{target.name}</Text>
                <Text size="xs" c="dimmed" ff="monospace">
                  {target.uhid} · {patientAgeSex(target)} · {target.mobile}
                </Text>
              </div>
              <Button variant="subtle" size="compact-sm" onClick={() => setTarget(null)}>
                Change
              </Button>
            </Group>
          </Card>
        )}
        <Select
          label="Panel for this casualty visit"
          data={[{ value: 'cash', label: 'Cash (self-pay)' }, ...panels.map((p) => ({ value: p.id, label: p.name }))]}
          value={payerId}
          onChange={(v) => setPayerId(v ?? 'cash')}
          allowDeselect={false}
          description="Cash by default; pick the patient’s panel if they have one"
        />
        <Alert color="blue" variant="light">
          The casualty visit, vitals, notes and bills move to the chosen record. {temp.uhid} is kept for the audit trail but no longer appears in search.
        </Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!target}
            loading={merge.isPending}
            leftSection={<IconUserPlus size={16} />}
            onClick={() =>
              merge.mutate(
                { tempId: temp.id, targetId: target!.id, payerId },
                {
                  onSuccess: (p) => {
                    notifySaved(`Merged into ${p.uhid}`)
                    onClose()
                  },
                  onError: (err) => showApiError(err),
                },
              )
            }
          >
            Merge into {target?.uhid ?? 'this record'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

import { Alert, Badge, Button, Card, Grid, Group, NavLink, Stack, Text, Title } from '@mantine/core'
import { IconArrowLeft } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Permission } from '@/auth/permissions'
import { usePermissions } from '@/auth/useCan'
import { InvestigationsTab, ServicesTab } from '@/features/ipd/IpdBillingTabs'
import { DiagnosisCard } from '@/features/ipd/IpdDischargeTab'
import { ShiftModal } from '@/features/ipd/IpdPatientPage'
import { useAdmission } from '@/features/ipd/queries'
import { formatDay } from '@/lib/dates'
import { OT_STATUS_COLORS, OT_STATUS_LABELS, type OtView } from '@/types/ot'
import type { AdmissionView } from '@/types/ipd'
import { CaseCssdTab, EncountersTab, FilesTab, FlowSheetTab, IssueTab, NotesForm } from './OtCaseTabs'
import { AnaesthesiaDrugsTab, AnswerForm, CountSheetForm, IntraOpVitalsTab, PreOpChecklistForm, TatAnalysis, TatForm, TransfusionTab } from './OtForms'
import { ANAESTHESIA_TECHNIQUE, PRE_OP_ASSESSMENT, SAFETY_CHECKLIST } from './otFormSpecs'
import { useOtBooking } from './queries'

interface Section {
  key: string
  label: string
  any: Permission[]
  /** Needs the IPD admission loaded. */
  ipd?: boolean
  render: (b: OtView, a: AdmissionView | undefined) => ReactNode
}

const FLOW: Permission[] = ['ot.flowsheet.view', 'ot.flowsheet.edit']
const ANAES: Permission[] = ['ot.anaesthesia.view', 'ot.anaesthesia.edit']

function RoomShift({ a }: { a: AdmissionView }) {
  const [open, setOpen] = useState(false)
  const isOpen = a.status === 'admitted' || a.status === 'dischargeAdvised'
  return (
    <Card withBorder radius="md">
      <Text size="sm">
        <b>Current room:</b> {a.bed?.label ?? '—'}
      </Text>
      <Text size="sm" c="dimmed" mb="sm">
        After the surgery the patient goes back to the ward (or to recovery / ICU): allot the new bed here.
      </Text>
      {isOpen && <Button onClick={() => setOpen(true)}>Shift room</Button>}
      {open && <ShiftModal a={a} onClose={() => setOpen(false)} />}
    </Card>
  )
}

const GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: 'OT flowsheet',
    sections: [
      { key: 'preop', label: 'Pre-operative checklist', any: FLOW, render: (b) => <PreOpChecklistForm b={b} /> },
      { key: 'tat', label: 'Create OT TAT', any: FLOW, render: (b) => <TatForm b={b} /> },
      {
        key: 'safety',
        label: 'Surgery safety checklist',
        any: FLOW,
        render: (b) => <AnswerForm b={b} kind="safetyChecklist" title="Surgery safety checklist" sections={SAFETY_CHECKLIST} editPermission="ot.flowsheet.edit" />,
      },
      { key: 'count', label: 'Count sheet', any: FLOW, render: (b) => <CountSheetForm b={b} /> },
      { key: 'images', label: 'OT images', any: FLOW, render: (b) => <FilesTab b={b} images /> },
      { key: 'diagnosis', label: 'Final diagnosis', any: ['ipd.diagnosis.view', 'ipd.diagnosis.edit'], ipd: true, render: (_b, a) => <DiagnosisCard a={a!} /> },
      { key: 'procedures', label: 'Procedure', any: ['ipd.services.view', 'ipd.services.create'], ipd: true, render: (_b, a) => <ServicesTab a={a!} source="procedure" /> },
      { key: 'notes', label: 'OT notes', any: ['ot.notes.view', 'ot.notes.edit'], render: (b) => <NotesForm key={b.operativeNote?.by ?? 'new'} b={b} /> },
      { key: 'shift', label: 'Room shift', any: ['ipd.admission.edit'], ipd: true, render: (_b, a) => <RoomShift a={a!} /> },
      { key: 'transfusion', label: 'Blood transfusion record', any: FLOW, render: (b) => <TransfusionTab b={b} /> },
      { key: 'tatAnalysis', label: 'OT TAT analysis', any: FLOW, render: (b) => <TatAnalysis b={b} /> },
      { key: 'lab', label: 'Lab / radiology prescription', any: ['ipd.investigations.view', 'ipd.investigations.create'], ipd: true, render: (_b, a) => <InvestigationsTab a={a!} /> },
      { key: 'services', label: 'IPD services', any: ['ipd.services.view', 'ipd.services.create'], ipd: true, render: (_b, a) => <ServicesTab a={a!} source="service" /> },
      { key: 'issue', label: 'Patient issue', any: ['ot.issue.view', 'ot.issue.create'], render: (b) => <IssueTab b={b} /> },
      { key: 'cssd', label: 'CSSD sets', any: ['cssd.requests.view', 'cssd.requests.create'], render: (b) => <CaseCssdTab b={b} /> },
    ],
  },
  {
    title: 'Others',
    sections: [{ key: 'documents', label: 'View / upload document', any: FLOW, render: (b) => <FilesTab b={b} images={false} /> }],
  },
  {
    title: 'Anaesthesia',
    sections: [
      {
        key: 'preAssess',
        label: 'Pre-op assessment',
        any: ANAES,
        render: (b) => <AnswerForm b={b} kind="preOpAssessment" title="Pre-op assessment" sections={PRE_OP_ASSESSMENT} editPermission="ot.anaesthesia.edit" />,
      },
      {
        key: 'technique',
        label: 'Anaesthesia procedures',
        any: ANAES,
        render: (b) => <AnswerForm b={b} kind="anaesthesiaTechnique" title="Anaesthesia procedures" sections={ANAESTHESIA_TECHNIQUE} editPermission="ot.anaesthesia.edit" />,
      },
      { key: 'drugs', label: 'Anaesthetic drugs', any: ANAES, render: (b) => <AnaesthesiaDrugsTab b={b} /> },
      { key: 'vitals', label: 'Intra-op vitals', any: ANAES, render: (b) => <IntraOpVitalsTab b={b} /> },
    ],
  },
  {
    title: 'Chart review',
    sections: [
      { key: 'encounters', label: 'Patient encounter history', any: ['ot.patients.view', ...FLOW, ...ANAES, 'ot.notes.view'], render: (b) => <EncountersTab b={b} /> },
      { key: 'flowsheet', label: 'Flow sheet', any: ['ot.patients.view', ...FLOW, ...ANAES, 'ot.notes.view'], render: (b) => <FlowSheetTab b={b} /> },
    ],
  },
]

/** The OT file of a received patient: flowsheet, anaesthesia, notes, chart review. */
export function OtCasePage() {
  const { id } = useParams()
  const { data: b, error } = useOtBooking(id)
  const { data: a } = useAdmission(b?.admissionId ?? undefined)
  const perms = usePermissions()
  const nav = useNavigate()
  const groups = GROUPS.map((g) => ({ ...g, sections: g.sections.filter((s) => s.any.some((p) => perms.has(p)) && (!s.ipd || !!a)) })).filter((g) => g.sections.length)
  const all = groups.flatMap((g) => g.sections)
  const [active, setActive] = useState<string | null>(null)
  const current = all.find((s) => s.key === active) ?? all[0]
  if (error) return <Alert color="red">Could not open this OT booking.</Alert>
  if (!b) return null
  return (
    <Stack gap="md">
      <Card withBorder radius="md" p="sm">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Group gap="xs">
              <Title order={3}>{b.patient.name}</Title>
              <Badge color={OT_STATUS_COLORS[b.status]}>{OT_STATUS_LABELS[b.status]}</Badge>
              {b.stage && <Badge variant="outline">{b.stage.label}</Badge>}
            </Group>
            <Text size="sm">
              UHID {b.patient.uhid} · {b.patient.ageText} / {b.patient.gender} · IPD {b.ipdNo || '—'} · {b.bed}
            </Text>
            <Text size="sm">
              <b>Surgery:</b> {b.procedure} · {b.surgeonName} · {b.theatre} · {formatDay(b.date)} {b.startTime}–{b.endTime} · {b.bookingNo}
            </Text>
            {b.patient.allergies.length > 0 && (
              <Text size="sm" c="red" fw={600}>
                Allergies: {b.patient.allergies.join(', ')}
              </Text>
            )}
          </Stack>
          <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={() => nav('/ot/patients')}>
            Back to search
          </Button>
        </Group>
      </Card>
      {b.status !== 'received' && b.status !== 'done' && <Alert color="yellow">The patient is not received in the OT yet; the OT file opens once they are received.</Alert>}
      <Grid>
        <Grid.Col span={{ base: 12, md: 3 }}>
          <Card withBorder radius="md" p={4}>
            {groups.map((g) => (
              <NavLink key={g.title} label={g.title} defaultOpened childrenOffset={8} fw={700}>
                {g.sections.map((s) => (
                  <NavLink key={s.key} component="button" label={s.label} active={current?.key === s.key} onClick={() => setActive(s.key)} />
                ))}
              </NavLink>
            ))}
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 9 }}>
          {current && (b.status === 'received' || b.status === 'done' || current.key === 'encounters' || current.key === 'flowsheet') ? (
            <Stack gap="sm">
              <Title order={4}>{current.label}</Title>
              {current.render(b, a)}
            </Stack>
          ) : null}
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

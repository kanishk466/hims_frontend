import { Alert, Badge, Button, Card, Group, Menu, Modal, SimpleGrid, Stack, Tabs, Text, TextInput, Timeline } from '@mantine/core'
import { IconArrowsExchange, IconChevronDown, IconPrinter } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { cancelAdmission, shiftBed } from '@/api/ipd'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { ADMISSION_STATUS_COLORS, ADMISSION_TYPE_LABELS, type AdmissionView } from '@/types/ipd'
import { IpdBedSelect } from './IpdAdmitPage'
import { BillingTab, InvestigationsTab, ServicesTab } from './IpdBillingTabs'
import { IntakeOutputTab, MedicationChartTab, NotesTab, VitalsTab } from './IpdChartTabs'
import { DischargeTab } from './IpdDischargeTab'
import { MedicationTab } from './IpdMedicationTab'
import { PatientOtTab } from '@/features/ot/PatientOtTab'
import { VisitPassTab } from '@/features/hospital/IpdDeskPages'
import { admissionPrintPath, dischargePrintPath, ipdBillPrintPath, nowLocal } from './ipdLib'
import { useAdmission, useIpdBeds, useIpdMutation } from './queries'

const Panel = ({ v, children }: { v: string; children: ReactNode }) => (
  <Tabs.Panel value={v} pt="md">
    {children}
  </Tabs.Panel>
)

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div">
        {children}
      </Text>
    </Stack>
  )
}

/** The nursing frame (22-Dec): everything about one admitted patient, tab by tab. */
export function IpdPatientPage() {
  const { id } = useParams()
  const { data: a } = useAdmission(id)
  const can = {
    nursingView: useCan('ipd.nursing.view'),
    nursingEdit: useCan('ipd.nursing.edit'),
    notesView: useCan('ipd.doctorNotes.view'),
    notesEdit: useCan('ipd.doctorNotes.edit'),
    services: useCan(['ipd.services.view', 'ipd.services.create']),
    investigations: useCan(['ipd.investigations.view', 'ipd.investigations.create']),
    medication: useCan(['ipd.medication.view', 'ipd.medication.create']),
    billing: useCan(['ipd.billing.view', 'ipd.billing.create']),
    discharge: useCan(['ipd.discharge.view', 'ipd.diagnosis.view', 'ipd.diagnosis.edit', 'ipd.billing.create']),
    ot: useCan(['ot.booking.view', 'ot.booking.create']),
    passes: useCan(['ipd.visitPass.view', 'ipd.visitPass.create']),
    shift: useCan('ipd.admission.edit'),
    cancel: useCan('ipd.admission.cancel'),
    print: useCan(['ipd.patients.print', 'ipd.discharge.print']),
  }
  const [modal, setModal] = useState<'shift' | 'cancel' | null>(null)
  if (!a) return null
  const open = a.status === 'admitted' || a.status === 'dischargeAdvised'
  const first = can.nursingView ? 'vitals' : can.notesView ? 'doctorNotes' : can.billing ? 'billing' : can.medication ? 'medication' : 'history'
  return (
    <Stack gap="md">
      <PageHeader
        title={a.patient.name}
        meta={
          <>
            <Badge component="span" ff="monospace" variant="light" mr={6}>
              {a.ipdNo}
            </Badge>
            <Badge component="span" color={ADMISSION_STATUS_COLORS[a.status]} mr={6}>
              {a.statusLabel}
            </Badge>
            {open && (
              <Badge component="span" variant="outline">
                Day {a.day}
              </Badge>
            )}
          </>
        }
        actions={
          <Group gap="xs">
            {can.shift && open && (
              <Button variant="default" leftSection={<IconArrowsExchange size={16} />} onClick={() => setModal('shift')}>
                Room shift
              </Button>
            )}
            {can.print && (
              <Menu position="bottom-end">
                <Menu.Target>
                  <Button variant="default" leftSection={<IconPrinter size={16} />} rightSection={<IconChevronDown size={14} />}>
                    Print
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item component="a" href={admissionPrintPath(a.id)} target="_blank">
                    Admission sheet
                  </Menu.Item>
                  <Menu.Item component="a" href={ipdBillPrintPath(a.id)} target="_blank">
                    Interim bill
                  </Menu.Item>
                  <Menu.Item component="a" href={dischargePrintPath(a.id)} target="_blank">
                    Discharge summary
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            )}
            {can.cancel && open && (
              <Button variant="subtle" color="red" onClick={() => setModal('cancel')}>
                Cancel admission
              </Button>
            )}
          </Group>
        }
      />
      <Card withBorder radius="md" p="sm">
        <SimpleGrid cols={{ base: 2, md: 5 }}>
          <Field label="Patient">
            {a.patient.uhid} · {a.patient.gender} · {a.patient.ageText}
          </Field>
          <Field label="Ward / bed">{a.bed?.label ?? '—'}</Field>
          <Field label="Doctor">
            {a.doctorName}
            {a.departmentName ? ` (${a.departmentName})` : ''}
          </Field>
          <Field label="Admitted">
            {formatDateTime(a.admittedAt)} · {ADMISSION_TYPE_LABELS[a.admissionType]}
          </Field>
          <Field label="Payer">
            {a.payerName}
            {a.panelApprovalNo ? ` · ${a.panelApprovalNo}` : ''}
          </Field>
        </SimpleGrid>
        <Text size="sm" mt="xs">
          <b>Reason:</b> {a.reason}
          {a.provisionalDiagnosis ? ` · Provisional diagnosis: ${a.provisionalDiagnosis}` : ''}
          {a.attendant.name ? ` · Attendant: ${a.attendant.name}${a.attendant.relation ? ` (${a.attendant.relation})` : ''}${a.attendant.mobile ? ` ${a.attendant.mobile}` : ''}` : ''}
        </Text>
        {a.patient.allergies.length > 0 && (
          <Text size="sm" c="red" fw={600}>
            Allergies: {a.patient.allergies.join(', ')}
          </Text>
        )}
      </Card>
      {a.dischargeAdvice && open && (
        <Alert color="orange" p="xs">
          Discharge advised ({a.dischargeAdvice.typeLabel}), expected {a.dischargeAdvice.expectedAt.replace('T', ' ')}.
        </Alert>
      )}
      {a.status === 'cancelled' && <Alert color="gray">Admission cancelled: {a.cancelReason}</Alert>}
      <Card withBorder radius="md">
        <Tabs defaultValue={first} keepMounted={false}>
          <Tabs.List>
            {can.nursingView && <Tabs.Tab value="vitals">Vitals</Tabs.Tab>}
            {can.notesView && <Tabs.Tab value="doctorNotes">Doctor notes</Tabs.Tab>}
            {can.nursingView && <Tabs.Tab value="nursingNotes">Nursing notes</Tabs.Tab>}
            {can.nursingView && <Tabs.Tab value="io">Intake / output</Tabs.Tab>}
            {can.medication && <Tabs.Tab value="medication">Medication orders</Tabs.Tab>}
            {can.nursingView && <Tabs.Tab value="medChart">Medicine chart</Tabs.Tab>}
            {can.services && <Tabs.Tab value="services">IPD services</Tabs.Tab>}
            {can.services && <Tabs.Tab value="procedures">Minor procedures</Tabs.Tab>}
            {can.investigations && <Tabs.Tab value="lab">Lab / radiology</Tabs.Tab>}
            {can.ot && <Tabs.Tab value="ot">Surgery (OT)</Tabs.Tab>}
            {can.billing && <Tabs.Tab value="billing">Billing</Tabs.Tab>}
            {can.discharge && <Tabs.Tab value="discharge">Diagnosis & discharge</Tabs.Tab>}
            {can.passes && <Tabs.Tab value="passes">Visit pass</Tabs.Tab>}
            <Tabs.Tab value="history">History</Tabs.Tab>
          </Tabs.List>
          <Panel v="vitals">
            <VitalsTab a={a} canEdit={can.nursingEdit} />
          </Panel>
          <Panel v="doctorNotes">
            <NotesTab a={a} canEdit={can.notesEdit} kind="doctorNote" />
          </Panel>
          <Panel v="nursingNotes">
            <NotesTab a={a} canEdit={can.nursingEdit} kind="nursingNote" />
          </Panel>
          <Panel v="io">
            <IntakeOutputTab a={a} canEdit={can.nursingEdit} />
          </Panel>
          <Panel v="medication">
            <MedicationTab a={a} />
          </Panel>
          <Panel v="medChart">
            <MedicationChartTab a={a} canEdit={can.nursingEdit} />
          </Panel>
          <Panel v="services">
            <ServicesTab a={a} source="service" />
          </Panel>
          <Panel v="procedures">
            <ServicesTab a={a} source="procedure" />
          </Panel>
          <Panel v="lab">
            <InvestigationsTab a={a} />
          </Panel>
          <Panel v="ot">
            <PatientOtTab a={a} />
          </Panel>
          <Panel v="billing">
            <BillingTab a={a} />
          </Panel>
          <Panel v="discharge">
            <DischargeTab a={a} />
          </Panel>
          <Panel v="passes">
            <VisitPassTab a={a} />
          </Panel>
          <Panel v="history">
            <Stack gap="md">
              {a.bedStays.length > 0 && (
                <Text size="sm">
                  <b>Beds:</b>{' '}
                  {a.bedStays.map((s) => `${s.wardName} ${s.roomNo}/${s.bedNo} (${formatDateTime(s.from)} → ${s.to ? formatDateTime(s.to) : 'now'}${s.reason ? `, ${s.reason}` : ''})`).join(' · ')}
                </Text>
              )}
              <Timeline bulletSize={12} lineWidth={2} active={a.history.length - 1}>
                {a.history.map((h, i) => (
                  <Timeline.Item key={i} title={h.action}>
                    <Text size="xs" c="dimmed">
                      {formatDateTime(h.at)} · {h.by}
                    </Text>
                  </Timeline.Item>
                ))}
              </Timeline>
            </Stack>
          </Panel>
        </Tabs>
      </Card>
      {modal === 'shift' && <ShiftModal a={a} onClose={() => setModal(null)} />}
      {modal === 'cancel' && <CancelModal a={a} onClose={() => setModal(null)} />}
    </Stack>
  )
}

export function ShiftModal({ a, onClose }: { a: AdmissionView; onClose: () => void }) {
  const { data: beds } = useIpdBeds()
  const [bedId, setBedId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [at, setAt] = useState(nowLocal())
  const m = useIpdMutation((v: { bedId: string; reason: string; at: string }) => shiftBed(a.id, v))
  return (
    <Modal opened onClose={onClose} title={`Room shift: ${a.patient.name}`}>
      <Stack gap="sm">
        <Text size="sm">Now on {a.bed?.label}.</Text>
        <IpdBedSelect beds={beds ?? []} value={bedId} onChange={setBedId} currentBedId={a.bed?.bedId} label="New bed" />
        <TextInput type="datetime-local" label="Shifted at" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!bedId || reason.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                { bedId: bedId!, reason: reason.trim(), at },
                {
                  onSuccess: (x) => {
                    notifySaved(`Shifted to ${x.bed?.label}.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Shift
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function CancelModal({ a, onClose }: { a: AdmissionView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useIpdMutation((r: string) => cancelAdmission(a.id, r))
  return (
    <Modal opened onClose={onClose} title={`Cancel admission ${a.ipdNo}`}>
      <Stack gap="sm">
        <Text size="sm">Only for an admission made by mistake, before anything is charged. The bed is freed.</Text>
        <TextInput label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Keep
          </Button>
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(reason.trim(), {
                onSuccess: () => {
                  notifySaved('Admission cancelled.')
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Cancel admission
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

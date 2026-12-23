import { Alert, Button, Card, Grid, Group, Select, SegmentedControl, Stack, Text, TextInput, Textarea, Title } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { admit } from '@/api/ipd'
import { isApiError } from '@/api/client'
import { listVisits } from '@/api/visits'
import { getPatient } from '@/api/patients'
import { BookingNote } from '@/features/hospital/IpdDeskPages'
import { useRoomBooking } from '@/features/hospital/queries'
import { PageHeader } from '@/components/PageHeader'
import { PatientBadge } from '@/features/opd/PatientBadge'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { notifications } from '@mantine/notifications'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { ADMISSION_TYPE_LABELS, type AdmissionType, type BedOption } from '@/types/ipd'
import type { PatientBrief } from '@/types/opd'
import { nowLocal } from './ipdLib'
import { useIpdContext, useIpdMutation, usePatientAdmissions } from './queries'

/** Free ward beds (casualty beds are for the emergency screen), grouped by ward, with the day rate. */
export function IpdBedSelect({
  beds,
  value,
  onChange,
  currentBedId,
  label = 'Ward / room / bed',
}: {
  beds: BedOption[]
  value: string | null
  onChange: (v: string | null) => void
  currentBedId?: string | null
  label?: string
}) {
  const wards = [...new Set(beds.filter((b) => !b.casualtyWard).map((b) => b.wardName))]
  const data = wards.map((w) => ({
    group: w,
    items: beds
      .filter((b) => b.wardName === w && !b.casualtyWard)
      .map((b) => ({
        value: b.id,
        label: `${w} · ${b.roomName} ${b.roomNo} · Bed ${b.bedNo}${b.bedRatePaise !== null ? ` · ${formatINR(b.bedRatePaise)}/day` : ''}${b.occupant ? ` · occupied (${b.occupant.patientName || b.occupant.no})` : ''}`,
        disabled: !!b.occupant || b.id === currentBedId,
      })),
  }))
  const free = beds.filter((b) => !b.casualtyWard && !b.occupant).length
  return <Select label={label} withAsterisk data={data} value={value} onChange={onChange} searchable description={`${free} bed${free === 1 ? '' : 's'} free`} nothingFoundMessage="No such bed" />
}

/** Patient admission (22-Dec): patient, attending doctor, payer, ward and bed, reason; issues the IPD No. */
export function IpdAdmitPage() {
  const { data: ctx } = useIpdContext()
  const [patient, setPatient] = useState<PatientBrief | null>(null)
  const [f, setF] = useState({
    doctorId: null as string | null,
    payerId: 'cash',
    panelApprovalNo: '',
    admissionType: 'planned' as AdmissionType,
    bedId: null as string | null,
    admittedAt: nowLocal(),
    referredBy: '',
    reason: '',
    provisionalDiagnosis: '',
    attName: '',
    attRelation: '',
    attMobile: '',
  })
  // Billing manual (22-Dec): admitting from an advance room booking (?booking=) fills the form from it.
  const [params] = useSearchParams()
  const bookingId = params.get('booking')
  const { data: booking } = useRoomBooking(bookingId)
  const usable = booking && booking.status !== 'admitted' && booking.status !== 'cancelled' ? booking : null
  const [filled, setFilled] = useState<string | null>(null)
  if (usable && filled !== usable.id) {
    setFilled(usable.id)
    setF((x) => ({
      ...x,
      doctorId: usable.doctorId ?? x.doctorId,
      payerId: usable.payerId,
      admissionType: usable.admissionType,
      bedId: usable.bedId ?? x.bedId,
      reason: usable.reason || x.reason,
      referredBy: usable.referredSource || x.referredBy,
    }))
  }
  const bookedPatientId = usable?.patient.id
  useEffect(() => {
    if (!bookedPatientId) return
    let live = true
    void getPatient(bookedPatientId).then((p) => live && setPatient(p))
    return () => {
      live = false
    }
  }, [bookedPatientId])
  // Errors the server sent per field, shown on those fields (the toast alone named none).
  const [errs, setErrs] = useState<Record<string, string>>({})
  const mobileError = f.attMobile && f.attMobile.length !== 10 ? 'Enter a 10-digit mobile number' : (errs['attendant.mobile'] ?? errs.attendant)
  // A patient still in casualty today is admitted as an emergency unless the desk changes it.
  const [typeFor, setTypeFor] = useState<string | null>(null)
  useEffect(() => {
    if (!patient || typeFor === patient.id || usable) return
    let live = true
    void listVisits({ date: todayIST(), status: 'open', q: patient.uhid })
      .then((rows) => {
        if (!live) return
        setTypeFor(patient.id)
        if (rows.some((v) => v.patient.id === patient.id && v.emergency)) setF((x) => ({ ...x, admissionType: 'emergency' }))
      })
      .catch(() => live && setTypeFor(patient.id))
    return () => {
      live = false
    }
  }, [patient, typeFor, usable])
  const { data: past } = usePatientAdmissions(patient?.id)
  const open = past?.find((a) => a.status === 'admitted' || a.status === 'dischargeAdvised')
  const m = useIpdMutation(admit)
  const nav = useNavigate()
  const panel = ctx?.panels.find((p) => p.id === f.payerId)
  const ok = patient && f.doctorId && f.bedId && f.reason.trim().length >= 3 && !open && (!panel?.priorApproval || f.panelApprovalNo.trim()) && !(f.attMobile && f.attMobile.length !== 10)
  const submit = () =>
    m.mutate(
      {
        patientId: patient!.id,
        doctorId: f.doctorId!,
        payerId: f.payerId,
        ...(f.panelApprovalNo.trim() ? { panelApprovalNo: f.panelApprovalNo.trim() } : {}),
        admissionType: f.admissionType,
        bedId: f.bedId!,
        // Left blank, the server takes the time of saving.
        ...(f.admittedAt ? { admittedAt: f.admittedAt } : {}),
        referredBy: f.referredBy,
        reason: f.reason.trim(),
        provisionalDiagnosis: f.provisionalDiagnosis,
        attendant: { ...(f.attName ? { name: f.attName } : {}), ...(f.attRelation ? { relation: f.attRelation } : {}), ...(f.attMobile ? { mobile: f.attMobile } : {}) },
        ...(bookingId && booking?.patient.id === patient?.id ? { bookingId } : {}),
      },
      {
        onSuccess: (a) => {
          notifySaved(`${a.patient.name} admitted: IPD No. ${a.ipdNo}, ${a.bed?.label ?? ''}.`)
          nav(`/ipd/patients/${a.id}`)
        },
        onError: (e) => {
          if (isApiError(e) && e.fieldErrors && Object.keys(e.fieldErrors).length) {
            setErrs(e.fieldErrors)
            notifications.show({ color: 'red', title: 'Could not save', message: Object.values(e.fieldErrors).join(' · ') })
            return
          }
          showApiError(e)
        },
      },
    )
  const clearErr = (k: string) => errs[k] && setErrs(({ [k]: _drop, ...rest }) => rest)
  return (
    <Stack gap="lg">
      <PageHeader title="Patient admission" />
      {bookingId && <BookingNote id={bookingId} />}
      <Card withBorder radius="md">
        <Stack gap="sm">
          <Title order={4}>Patient</Title>
          {patient ? (
            <Group justify="space-between">
              <PatientBadge patient={patient} size="lg" />
              <Button variant="subtle" size="xs" onClick={() => setPatient(null)}>
                Change
              </Button>
            </Group>
          ) : (
            <PatientPicker onPick={setPatient} autoFocus placeholder="Search the patient: UHID, mobile or name (register new patients at the front office)" />
          )}
          {open && (
            <Alert color="orange">
              {patient?.name} is already admitted ({open.ipdNo}, {open.bed?.label}).
            </Alert>
          )}
        </Stack>
      </Card>
      <Card withBorder radius="md">
        <Grid gap="sm">
          <Grid.Col span={{ base: 12, md: 4 }}>
            <Select
              label="Attending doctor"
              withAsterisk
              data={(ctx?.doctors ?? []).map((d) => ({ value: d.id, label: `${d.name}${d.departmentName ? ` (${d.departmentName})` : ''}` }))}
              value={f.doctorId}
              onChange={(v) => (setF({ ...f, doctorId: v }), clearErr('doctorId'))}
              error={errs.doctorId}
              searchable
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <Select
              label="Payer"
              data={[{ value: 'cash', label: 'Cash (self-pay)' }, ...(ctx?.panels ?? []).map((p) => ({ value: p.id, label: p.name }))]}
              value={f.payerId}
              onChange={(v) => setF({ ...f, payerId: v ?? 'cash' })}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            {f.payerId !== 'cash' && (
              <TextInput
                label="Panel approval / pre-auth No."
                withAsterisk={!!panel?.priorApproval}
                value={f.panelApprovalNo}
                onChange={(e) => setF({ ...f, panelApprovalNo: e.currentTarget.value })}
              />
            )}
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <IpdBedSelect beds={ctx?.beds ?? []} value={f.bedId} onChange={(v) => setF({ ...f, bedId: v })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <TextInput
              type="datetime-local"
              label="Admitted at"
              description="Blank = now"
              value={f.admittedAt}
              onChange={(e) => (setF({ ...f, admittedAt: e.currentTarget.value }), clearErr('admittedAt'))}
              error={errs.admittedAt}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <Text size="sm" fw={500} mb={4}>
              Admission type
            </Text>
            <SegmentedControl
              fullWidth
              data={(['planned', 'emergency', 'daycare'] as const).map((v) => ({ value: v, label: ADMISSION_TYPE_LABELS[v] }))}
              value={f.admissionType}
              onChange={(v) => setF({ ...f, admissionType: v as AdmissionType })}
              aria-label="Admission type"
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Textarea
              label="Reason for admission"
              withAsterisk
              autosize
              minRows={2}
              value={f.reason}
              onChange={(e) => (setF({ ...f, reason: e.currentTarget.value }), clearErr('reason'))}
              error={errs.reason}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <Textarea label="Provisional diagnosis" autosize minRows={2} value={f.provisionalDiagnosis} onChange={(e) => setF({ ...f, provisionalDiagnosis: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <TextInput label="Referred by" value={f.referredBy} onChange={(e) => setF({ ...f, referredBy: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <TextInput label="Attendant name" value={f.attName} onChange={(e) => setF({ ...f, attName: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <TextInput label="Relation" value={f.attRelation} onChange={(e) => setF({ ...f, attRelation: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <TextInput
              label="Attendant mobile"
              value={f.attMobile}
              onChange={(e) => (setF({ ...f, attMobile: e.currentTarget.value.replace(/\D/g, '').slice(0, 10) }), clearErr('attendant.mobile'))}
              error={mobileError}
            />
          </Grid.Col>
        </Grid>
        <Group justify="flex-end" mt="md">
          <Button disabled={!ok} loading={m.isPending} onClick={submit}>
            Admit
          </Button>
        </Group>
      </Card>
    </Stack>
  )
}

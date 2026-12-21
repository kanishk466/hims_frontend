import { Button, Checkbox, Divider, Grid, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core'
import { useState } from 'react'
import { PatientBadge } from '@/features/opd/PatientBadge'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { CoupleInput, CoupleView, FemaleHistory, IvfPatient, MaleHistory } from '@/types/ivf'
import type { PatientBrief } from '@/types/opd'
import { num } from './ivfLib'
import { useIvfDoctors, useSaveCouple } from './queries'

type Partner = Pick<IvfPatient, 'id' | 'name' | 'uhid'> & { brief?: PatientBrief }

/** Register a couple (or edit its history): both partners are registered patients. */
export function CoupleFormModal({ couple, onClose, onSaved }: { couple?: CoupleView; onClose: () => void; onSaved?: (c: CoupleView) => void }) {
  const [female, setFemale] = useState<Partner | null>(couple ? couple.female : null)
  const [male, setMale] = useState<Partner | null>(couple ? couple.male : null)
  const [form, setForm] = useState({
    marriageDate: couple?.marriageDate ?? '',
    infertilityYears: couple?.infertilityYears ?? undefined,
    infertilityType: couple?.infertilityType ?? null,
    previousTreatments: couple?.previousTreatments ?? '',
    doctorId: couple?.doctorId ?? null,
    remarks: couple?.remarks ?? '',
  })
  const [fh, setFh] = useState<FemaleHistory>(couple?.femaleHistory ?? {})
  const [mh, setMh] = useState<MaleHistory>(couple?.maleHistory ?? {})
  const { data: doctors } = useIvfDoctors()
  const save = useSaveCouple()
  const enrolled = !!couple?.ivfNo
  const submit = () => {
    if (!female || !male) return
    const body: CoupleInput = {
      femalePatientId: female.id,
      malePatientId: male.id,
      ...(form.marriageDate ? { marriageDate: form.marriageDate } : {}),
      ...(form.infertilityYears !== undefined ? { infertilityYears: form.infertilityYears } : {}),
      ...(form.infertilityType ? { infertilityType: form.infertilityType } : {}),
      previousTreatments: form.previousTreatments,
      femaleHistory: Object.fromEntries(Object.entries(fh).filter(([, v]) => v !== '' && v !== undefined)) as FemaleHistory,
      maleHistory: Object.fromEntries(Object.entries(mh).filter(([, v]) => v !== '' && v !== undefined)) as MaleHistory,
      ...(form.doctorId ? { doctorId: form.doctorId } : {}),
      remarks: form.remarks,
    }
    save.mutate(
      { id: couple?.id, body },
      {
        onSuccess: (c) => {
          notifySaved(couple ? 'Couple record saved.' : `Couple ${c.coupleNo} registered.`)
          onSaved?.(c)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  }
  const partner = (label: string, p: Partner | null, set: (p: Partner | null) => void, gender: 'F' | 'M') => (
    <Stack gap={4}>
      <Text size="sm" fw={600}>
        {label}
      </Text>
      {p ? (
        <Group justify="space-between">
          <Stack gap={0}>
            <Text fw={600}>{p.name}</Text>
            {p.brief ? <PatientBadge patient={p.brief} /> : <Text size="xs">{p.uhid}</Text>}
          </Stack>
          {!enrolled && (
            <Button size="xs" variant="subtle" onClick={() => set(null)}>
              Change
            </Button>
          )}
        </Group>
      ) : (
        <PatientPicker placeholder={`Search the ${gender === 'F' ? 'female' : 'male'} partner: UHID, mobile or name`} onPick={(b) => set({ id: b.id, name: b.name, uhid: b.uhid, brief: b })} />
      )}
    </Stack>
  )
  return (
    <Modal opened onClose={onClose} title={couple ? `Couple ${couple.coupleNo}` : 'Register a couple'} size="xl">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Both partners must be registered patients (register them at the front office first). They are linked under one Couple ID.
        </Text>
        <SimpleGrid cols={2}>
          {partner('Female partner (patient)', female, setFemale, 'F')}
          {partner('Male partner (spouse)', male, setMale, 'M')}
        </SimpleGrid>
        <Group grow align="flex-end">
          <TextInput type="date" label="Marriage date" value={form.marriageDate} onChange={(e) => setForm({ ...form, marriageDate: e.currentTarget.value })} />
          <NumberInput label="Trying to conceive (years)" min={0} max={40} decimalScale={1} value={form.infertilityYears ?? ''} onChange={(v) => setForm({ ...form, infertilityYears: num(v) })} />
          <Select
            label="Infertility"
            data={[
              { value: 'primary', label: 'Primary (never conceived)' },
              { value: 'secondary', label: 'Secondary' },
            ]}
            value={form.infertilityType}
            onChange={(v) => setForm({ ...form, infertilityType: v as 'primary' | 'secondary' | null })}
            clearable
          />
          <Select
            label="IVF doctor"
            data={(doctors ?? []).map((d) => ({ value: d.id, label: d.name }))}
            value={form.doctorId}
            onChange={(v) => setForm({ ...form, doctorId: v })}
            clearable
            searchable
          />
        </Group>
        <Textarea
          label="Previous treatment (IUI, IVF attempts, investigations)"
          autosize
          minRows={1}
          value={form.previousTreatments}
          onChange={(e) => setForm({ ...form, previousTreatments: e.currentTarget.value })}
        />
        <Divider label="Female partner: menstrual, obstetric and medical history" labelPosition="left" />
        <Grid gap="sm">
          <Grid.Col span={3}>
            <TextInput type="date" label="LMP" value={fh.lmp ?? ''} onChange={(e) => setFh({ ...fh, lmp: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={3}>
            <NumberInput label="Cycle length (days)" min={10} max={120} value={fh.cycleLengthDays ?? ''} onChange={(v) => setFh({ ...fh, cycleLengthDays: num(v) })} />
          </Grid.Col>
          <Grid.Col span={6}>
            <Group gap="lg" mt={28}>
              <Checkbox label="Regular cycles" checked={!!fh.cycleRegular} onChange={(e) => setFh({ ...fh, cycleRegular: e.currentTarget.checked })} />
              <Checkbox label="Smokes" checked={!!fh.smoking} onChange={(e) => setFh({ ...fh, smoking: e.currentTarget.checked })} />
              <Checkbox label="Alcohol" checked={!!fh.alcohol} onChange={(e) => setFh({ ...fh, alcohol: e.currentTarget.checked })} />
            </Group>
          </Grid.Col>
          {(['gravida', 'para', 'abortions', 'living'] as const).map((k) => (
            <Grid.Col span={3} key={k}>
              <NumberInput
                label={{ gravida: 'Gravida (G)', para: 'Para (P)', abortions: 'Abortions (A)', living: 'Living (L)' }[k]}
                min={0}
                max={20}
                value={fh[k] ?? ''}
                onChange={(v) => setFh({ ...fh, [k]: num(v) })}
              />
            </Grid.Col>
          ))}
          <Grid.Col span={4}>
            <Textarea label="Medical history" autosize minRows={1} value={fh.medical ?? ''} onChange={(e) => setFh({ ...fh, medical: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Textarea label="Surgical history" autosize minRows={1} value={fh.surgical ?? ''} onChange={(e) => setFh({ ...fh, surgical: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Textarea label="Family history (genetic)" autosize minRows={1} value={fh.family ?? ''} onChange={(e) => setFh({ ...fh, family: e.currentTarget.value })} />
          </Grid.Col>
        </Grid>
        <Divider label="Male partner: medical, sexual and lifestyle history" labelPosition="left" />
        <Grid gap="sm">
          <Grid.Col span={4}>
            <Textarea label="Medical / surgical history" autosize minRows={1} value={mh.medical ?? ''} onChange={(e) => setMh({ ...mh, medical: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Textarea label="Sexual & fertility history" autosize minRows={1} value={mh.sexual ?? ''} onChange={(e) => setMh({ ...mh, sexual: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={4}>
            <TextInput label="Occupation" value={mh.occupation ?? ''} onChange={(e) => setMh({ ...mh, occupation: e.currentTarget.value })} />
          </Grid.Col>
          <Grid.Col span={12}>
            <Group gap="lg">
              <Checkbox label="Male partner smokes" checked={!!mh.smoking} onChange={(e) => setMh({ ...mh, smoking: e.currentTarget.checked })} />
              <Checkbox label="Male partner drinks alcohol" checked={!!mh.alcohol} onChange={(e) => setMh({ ...mh, alcohol: e.currentTarget.checked })} />
            </Group>
          </Grid.Col>
        </Grid>
        <Textarea label="Remarks" autosize minRows={1} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.currentTarget.value })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!female || !male} loading={save.isPending} onClick={submit}>
            {couple ? 'Save' : 'Register couple'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

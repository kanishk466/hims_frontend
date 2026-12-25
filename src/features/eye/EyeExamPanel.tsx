import { Alert, Badge, Button, Card, Checkbox, Collapse, Group, Loader, Modal, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core'
import { IconChevronDown, IconDeviceFloppy, IconEye, IconPlus, IconPrinter, IconWand, IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import type { AdviceInput, EyeFinding, EyeVisit, GlassRx, Pair, SurgeryEye } from '@/types/eye'
import { EYE_FINDINGS, NORMAL_FINDINGS, PRIORITY_LABEL, SURGERY_EYE_LABEL } from '@/types/eye'
import { GlassRxEditor } from './EyeGrid'
import { fullRx, rxIsEmpty } from './eyeLib'
import { WorkupSummary } from './OptometryPage'
import { useAddAdvice, useCancelAdvice, useEyeVisit, useSaveExam, useSurgeryPackages } from './queries'

const STATUS_COLOR: Record<string, string> = { advised: 'blue', counselled: 'teal', estimated: 'green', declined: 'gray', cancelled: 'gray' }

/**
 * Eye (20-Dec): the ophthalmologist's part of the consultation, shown in the Doctor workbench for
 * visits of an eye department: the optometrist's findings, the eye examination of each structure,
 * the spectacle prescription and surgery advice.
 */
type PanelProps = {
  visitId: string
  diagnosisHint?: string
  /** Saves the rest of the consultation (diagnosis, advice) before the Rx print takes the doctor away. */
  onSaveConsult?: () => void
}

export function EyeExamPanel({ visitId, diagnosisHint, onSaveConsult }: PanelProps) {
  const { data, isLoading, error } = useEyeVisit(visitId)
  if (isLoading) return <Loader size="sm" />
  if (error || !data) return <Alert color="red">Could not load the eye examination.</Alert>
  return <ExamForm key={data.exam?.id ?? 'new'} v={data} diagnosisHint={diagnosisHint} onSaveConsult={onSaveConsult} />
}

function ExamForm({ v, diagnosisHint, onSaveConsult }: { v: EyeVisit; diagnosisHint?: string; onSaveConsult?: () => void }) {
  const navigate = useNavigate()
  const canEdit = useCan(['eye.exam.create', 'eye.exam.edit'])
  const canPrint = useCan('eye.glassRx.print')
  const canAdvise = useCan('eye.exam.create')
  const [findings, setFindings] = useState<Partial<Record<EyeFinding, Pair>>>(() => v.exam?.findings ?? {})
  const [ocularHistory, setOcularHistory] = useState(v.exam?.ocularHistory ?? '')
  const [oneEyed, setOneEyed] = useState(v.exam?.oneEyed ?? false)
  const [notes, setNotes] = useState(v.exam?.notes ?? '')
  const [glasses, setGlasses] = useState(!!v.exam?.glassRx)
  const [rx, setRx] = useState<GlassRx>(() => fullRx(v.exam?.glassRx))
  const [optOpen, setOptOpen] = useState(true)
  const [adviseOpen, setAdviseOpen] = useState(false)
  const [savedAt, setSavedAt] = useState(v.exam?.updatedAt ?? null)
  const save = useSaveExam()
  const cancel = useCancelAdvice()
  const optomRx = v.workup?.data.finalGlass
  // With no final glass from the optometrist, the auto-refraction (undilated first) can be taken instead.
  const ar = v.workup?.data.autoRef?.undilated ?? v.workup?.data.autoRef?.dilated
  const arRx: Partial<GlassRx> | null = ar ? { distance: { od: { ...ar.od, prism: '', va: '' }, os: { ...ar.os, prism: '', va: '' } } } : null

  const setFinding = (k: EyeFinding, p: Pair) => setFindings((f) => ({ ...f, [k]: p }))
  const loadNormal = () =>
    setFindings((f) => Object.fromEntries(EYE_FINDINGS.map(([k]) => [k, { od: f[k]?.od || NORMAL_FINDINGS[k], os: f[k]?.os || NORMAL_FINDINGS[k] }])) as Record<EyeFinding, Pair>)
  const turnOnGlasses = (on: boolean) => {
    setGlasses(on)
    if (on && rxIsEmpty(rx) && !rxIsEmpty(optomRx)) setRx(fullRx(optomRx))
    else if (on && rxIsEmpty(rx) && !rxIsEmpty(arRx)) setRx(fullRx(arRx))
  }

  const submit = (then?: () => void, failed?: () => void) =>
    save.mutate(
      { visitId: v.visit.id, body: { findings, ocularHistory, oneEyed, notes, glassRx: glasses ? rx : null } },
      {
        onSuccess: (e) => {
          setSavedAt(e.updatedAt)
          notifySaved('Eye examination saved.')
          then?.()
        },
        onError: (e) => {
          failed?.()
          showApiError(e)
        },
      },
    )
  // The print tab is opened on the click itself, then pointed at the Rx once it is saved: a tab
  // opened after the save is no longer a click, so the browser blocked it or reused this tab —
  // and the rest of the consult (diagnosis, advice) not yet saved was lost.
  // The consultation draft is saved as well, and if the browser blocked the new tab the Rx opens
  // inside the app (never a reload of this tab), so nothing typed in the consult is lost.
  const saveAndPrint = () => {
    const url = `/print/glass-rx/${v.visit.id}`
    if (!canEdit) return void window.open(url, '_blank')
    onSaveConsult?.()
    const tab = window.open('', '_blank')
    submit(
      () => {
        if (tab) tab.location.href = url
        else navigate(url)
      },
      () => tab?.close(),
    )
  }

  return (
    <Card withBorder id="section-eye" aria-label="Eye examination">
      <Group justify="space-between" mb="xs">
        <Group gap="xs">
          <IconEye size={20} />
          <Title order={4}>Eye examination</Title>
        </Group>
        {canEdit && (
          <Button size="xs" leftSection={<IconDeviceFloppy size={14} />} loading={save.isPending} onClick={() => submit()}>
            Save eye exam
          </Button>
        )}
      </Group>

      <Card withBorder bg="var(--mantine-color-gray-0)" p="xs" mb="sm">
        <Group justify="space-between">
          <Button variant="subtle" size="compact-sm" rightSection={<IconChevronDown size={14} style={{ transform: optOpen ? 'rotate(180deg)' : undefined }} />} onClick={() => setOptOpen((o) => !o)}>
            Optometrist findings
          </Button>
          {v.workup && (
            <Button component={Link} to={`/eye/workup/${v.visit.id}`} variant="subtle" size="compact-sm">
              Open full workup
            </Button>
          )}
        </Group>
        <Collapse expanded={optOpen}>
          <WorkupSummary v={v} />
        </Collapse>
      </Card>

      <Group justify="space-between" mb={4}>
        <Text fw={600} size="sm">
          Findings
        </Text>
        {canEdit && (
          <Button size="compact-sm" variant="light" leftSection={<IconWand size={14} />} onClick={loadNormal}>
            Load normal findings
          </Button>
        )}
      </Group>
      <Table withTableBorder withColumnBorders verticalSpacing={2} fz="sm" aria-label="Eye findings">
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={150}>Structure</Table.Th>
            <Table.Th>Right eye (OD)</Table.Th>
            <Table.Th>Left eye (OS)</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {EYE_FINDINGS.map(([k, label]) => {
            const p = findings[k] ?? { od: '', os: '' }
            return (
              <Table.Tr key={k}>
                <Table.Td>{label}</Table.Td>
                {(['od', 'os'] as const).map((e) => (
                  <Table.Td key={e}>
                    <TextInput
                      size="xs"
                      variant="unstyled"
                      aria-label={`${label} ${e.toUpperCase()}`}
                      value={p[e]}
                      readOnly={!canEdit}
                      onChange={(ev) => setFinding(k, { ...p, [e]: ev.currentTarget.value })}
                    />
                  </Table.Td>
                ))}
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
      <Group grow align="flex-start" mt="sm">
        <Textarea
          size="sm"
          label="Ocular history"
          placeholder="Glasses since…, past eye surgery, trauma, eye drops in use"
          autosize
          minRows={2}
          value={ocularHistory}
          readOnly={!canEdit}
          onChange={(e) => setOcularHistory(e.currentTarget.value)}
        />
        <Textarea size="sm" label="Eye exam notes" autosize minRows={2} value={notes} readOnly={!canEdit} onChange={(e) => setNotes(e.currentTarget.value)} />
      </Group>
      <Checkbox mt="xs" label="One-eyed patient" checked={oneEyed} disabled={!canEdit} onChange={(e) => setOneEyed(e.currentTarget.checked)} />

      <Group justify="space-between" mt="md" mb={4}>
        <Checkbox
          label={
            <Text fw={600} size="sm">
              Spectacle prescription (glasses advised)
            </Text>
          }
          checked={glasses}
          disabled={!canEdit}
          onChange={(e) => turnOnGlasses(e.currentTarget.checked)}
        />
        <Group gap="xs">
          {glasses && canEdit && !rxIsEmpty(optomRx) && (
            <Button size="compact-sm" variant="subtle" onClick={() => setRx(fullRx(optomRx))}>
              Take optometrist&apos;s final glass
            </Button>
          )}
          {glasses && canEdit && rxIsEmpty(optomRx) && !rxIsEmpty(arRx) && (
            <Button size="compact-sm" variant="subtle" onClick={() => setRx(fullRx(arRx))}>
              Take auto-refraction
            </Button>
          )}
          {glasses && canPrint && (
            <Button size="compact-sm" variant="light" leftSection={<IconPrinter size={14} />} onClick={saveAndPrint}>
              Save and print Rx
            </Button>
          )}
        </Group>
      </Group>
      {glasses && <GlassRxEditor title="Spectacle Rx" value={rx} onChange={setRx} readOnly={!canEdit} />}

      <Group justify="space-between" mt="md" mb={4}>
        <Text fw={600} size="sm">
          Surgery advice
        </Text>
        {canAdvise && (
          <Button size="compact-sm" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setAdviseOpen(true)}>
            Advise surgery
          </Button>
        )}
      </Group>
      {v.advice.length === 0 ? (
        <Text size="sm" c="dimmed">
          No surgery advised.
        </Text>
      ) : (
        <Stack gap={4}>
          {v.advice.map((a) => (
            <Group key={a.id} justify="space-between" wrap="nowrap">
              <Text size="sm">
                <b>{a.surgeryName}</b> · {SURGERY_EYE_LABEL[a.eye]} · {PRIORITY_LABEL[a.priority] ?? a.priority}
                {a.diagnosis ? ` · ${a.diagnosis}` : ''}
              </Text>
              <Group gap={4} wrap="nowrap">
                <Badge size="sm" variant="light" color={STATUS_COLOR[a.status]}>
                  {a.status}
                </Badge>
                {canEdit && (a.status === 'advised' || a.status === 'counselled') && (
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color="red"
                    aria-label={`Cancel advice ${a.surgeryName}`}
                    loading={cancel.isPending && cancel.variables === a.id}
                    onClick={() => cancel.mutate(a.id, { onError: (e) => showApiError(e) })}
                  >
                    <IconX size={14} />
                  </Button>
                )}
              </Group>
            </Group>
          ))}
        </Stack>
      )}
      {savedAt && (
        <Text size="xs" c="dimmed" mt="xs">
          Eye exam saved {formatDateTime(savedAt)}
        </Text>
      )}
      <AdviseModal opened={adviseOpen} onClose={() => setAdviseOpen(false)} visitId={v.visit.id} diagnosisHint={diagnosisHint} />
    </Card>
  )
}

function AdviseModal({ opened, onClose, visitId, diagnosisHint }: { opened: boolean; onClose: () => void; visitId: string; diagnosisHint?: string }) {
  const { data: packages } = useSurgeryPackages()
  const add = useAddAdvice()
  const blank = (): AdviceInput => ({ packageId: null, surgeryName: '', eye: 'OD', priority: 'routine', diagnosis: diagnosisHint ?? '', indication: '', preOpInstructions: '', notes: '' })
  const [f, setF] = useState<AdviceInput>(blank)
  const [error, setError] = useState<string>()
  const set = <K extends keyof AdviceInput>(k: K, val: AdviceInput[K]) => setF((x) => ({ ...x, [k]: val }))
  const close = () => {
    setF(blank())
    setError(undefined)
    onClose()
  }
  const submit = () => {
    if (f.surgeryName.trim().length < 2) return setError('Choose or type the surgery')
    add.mutate(
      { visitId, body: f },
      {
        onSuccess: () => {
          notifySaved(`${f.surgeryName} advised. The patient goes to counselling.`)
          close()
        },
        onError: (e) => showApiError(e),
      },
    )
  }
  return (
    <Modal opened={opened} onClose={close} title="Advise surgery" size="lg">
      <Stack gap="sm">
        <Select
          label="Surgery"
          placeholder="Choose from surgery packages"
          searchable
          clearable
          data={(packages ?? []).map((p) => ({ value: p.id, label: p.name }))}
          value={f.packageId}
          onChange={(id) => {
            const p = packages?.find((x) => x.id === id)
            setF((x) => ({ ...x, packageId: id, surgeryName: p?.name ?? x.surgeryName }))
            setError(undefined)
          }}
          data-autofocus
        />
        <TextInput
          label="Surgery name"
          description="As it should read for the counsellor and on the estimate"
          value={f.surgeryName}
          error={error}
          onChange={(e) => set('surgeryName', e.currentTarget.value)}
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            Eye to be operated
          </Text>
          <SegmentedControl
            value={f.eye}
            onChange={(e) => set('eye', e as SurgeryEye)}
            data={[
              { value: 'OD', label: 'Right (OD)' },
              { value: 'OS', label: 'Left (OS)' },
              { value: 'OU', label: 'Both (OU)' },
            ]}
          />
        </div>
        <Group grow>
          <Select
            label="Priority"
            data={Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label }))}
            value={f.priority}
            allowDeselect={false}
            onChange={(p) => set('priority', p ?? 'routine')}
          />
          <TextInput label="Surgical diagnosis" value={f.diagnosis} onChange={(e) => set('diagnosis', e.currentTarget.value)} />
        </Group>
        <Textarea label="Clinical indication" autosize minRows={2} value={f.indication} onChange={(e) => set('indication', e.currentTarget.value)} />
        <Textarea
          label="Pre-operative instructions"
          autosize
          minRows={2}
          placeholder="e.g. Stop aspirin 5 days before, blood sugar and BP control, biometry"
          value={f.preOpInstructions}
          onChange={(e) => set('preOpInstructions', e.currentTarget.value)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button onClick={submit} loading={add.isPending}>
            Advise surgery
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

import { ActionIcon, Alert, Badge, Button, Checkbox, Group, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDay, todayIST } from '@/lib/dates'
import {
  EMBRYO_DAYS,
  OUTCOMES,
  OUTCOME_LABELS,
  type CycleView,
  type Embryo,
  type EmbryoDay,
  type EmbryoFate,
  type FreezeInput,
  type Observation,
  type Outcome,
  type OutcomeInput,
  type Sperm,
  type Stimulation,
} from '@/types/ivf'
import { nowLocal, num } from './ivfLib'
import { useCycleStep } from './queries'

type Step = Parameters<ReturnType<typeof useCycleStep>['mutate']>[0]['step']
type TabProps = { x: CycleView; canEdit: boolean }

/** Saves one step and reports it; every tab uses it. */
function useSaveStep(x: CycleView) {
  const m = useCycleStep()
  return {
    pending: m.isPending,
    save: (step: Step, body: unknown, done: string, after?: () => void) =>
      m.mutate(
        { id: x.id, step, body },
        {
          onSuccess: () => {
            notifySaved(done)
            after?.()
          },
          onError: (e) => showApiError(e),
        },
      ),
  }
}

const closed = (x: CycleView) => x.status === 'closed' || x.status === 'cancelled'
const SaveBar = ({ onClick, loading, disabled, label = 'Save' }: { onClick: () => void; loading: boolean; disabled?: boolean; label?: string }) => (
  <Group justify="flex-end">
    <Button onClick={onClick} loading={loading} disabled={disabled}>
      {label}
    </Button>
  </Group>
)
/** Drops blank optional numbers so the server's optional fields stay optional. */
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T

// ------------------------------------------------------------------ stimulation

export function StimulationTab({ x, canEdit }: TabProps) {
  const [s, setS] = useState<Stimulation>({
    drugs: x.stimulation.drugs ?? [],
    scans: x.stimulation.scans ?? [],
    triggerAt: x.stimulation.triggerAt ?? '',
    triggerDrug: x.stimulation.triggerDrug ?? '',
    adverse: x.stimulation.adverse ?? '',
  })
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x)
  const setDrug = (i: number, p: Partial<Stimulation['drugs'][number]>) => setS({ ...s, drugs: s.drugs.map((d, k) => (k === i ? { ...d, ...p } : d)) })
  const setScan = (i: number, p: Partial<Stimulation['scans'][number]>) => setS({ ...s, scans: s.scans.map((d, k) => (k === i ? { ...d, ...p } : d)) })
  const dayOf = (date: string) => Math.max(1, Math.round((Date.parse(date) - Date.parse(x.startDate)) / 86_400_000) + 1)
  return (
    <Stack gap="sm">
      <Text fw={600}>Drugs (gonadotropins, antagonist, etc.)</Text>
      <Table verticalSpacing={4} fz="sm" aria-label="Stimulation drugs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Drug</Table.Th>
            <Table.Th>Dose</Table.Th>
            <Table.Th w={90}>From day</Table.Th>
            <Table.Th w={90}>To day</Table.Th>
            <Table.Th w={40} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {s.drugs.map((d, i) => (
            <Table.Tr key={i}>
              <Table.Td>
                <TextInput size="xs" value={d.name} readOnly={ro} onChange={(e) => setDrug(i, { name: e.currentTarget.value })} aria-label={`Drug ${i + 1}`} />
              </Table.Td>
              <Table.Td>
                <TextInput size="xs" value={d.dose} readOnly={ro} onChange={(e) => setDrug(i, { dose: e.currentTarget.value })} aria-label={`Dose ${i + 1}`} />
              </Table.Td>
              <Table.Td>
                <NumberInput size="xs" min={1} max={40} value={d.fromDay} readOnly={ro} onChange={(v) => setDrug(i, { fromDay: Number(v) || 1 })} aria-label={`From day ${i + 1}`} />
              </Table.Td>
              <Table.Td>
                <NumberInput size="xs" min={1} max={40} value={d.toDay} readOnly={ro} onChange={(v) => setDrug(i, { toDay: Number(v) || 1 })} aria-label={`To day ${i + 1}`} />
              </Table.Td>
              <Table.Td>
                {!ro && (
                  <ActionIcon variant="subtle" color="red" onClick={() => setS({ ...s, drugs: s.drugs.filter((_, k) => k !== i) })} aria-label={`Remove drug ${i + 1}`}>
                    <IconTrash size={14} />
                  </ActionIcon>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!ro && (
        <Button size="xs" variant="light" w="fit-content" leftSection={<IconPlus size={14} />} onClick={() => setS({ ...s, drugs: [...s.drugs, { name: '', dose: '', fromDay: 2, toDay: 2 }] })}>
          Add drug
        </Button>
      )}
      <Text fw={600} mt="sm">
        Follicle monitoring (scans and hormones)
      </Text>
      <Table.ScrollContainer minWidth={900}>
        <Table verticalSpacing={4} fz="sm" aria-label="Follicle scans">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={140}>Date</Table.Th>
              <Table.Th w={50}>Day</Table.Th>
              <Table.Th>Right ovary (mm)</Table.Th>
              <Table.Th>Left ovary (mm)</Table.Th>
              <Table.Th w={80}>ET (mm)</Table.Th>
              <Table.Th w={80}>E2</Table.Th>
              <Table.Th w={70}>LH</Table.Th>
              <Table.Th w={70}>P4</Table.Th>
              <Table.Th>Notes</Table.Th>
              <Table.Th w={40} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {s.scans.map((d, i) => (
              <Table.Tr key={i}>
                <Table.Td>
                  <TextInput
                    size="xs"
                    type="date"
                    value={d.date}
                    readOnly={ro}
                    onChange={(e) => setScan(i, { date: e.currentTarget.value, day: dayOf(e.currentTarget.value) })}
                    aria-label={`Scan ${i + 1} date`}
                  />
                </Table.Td>
                <Table.Td>D{d.day}</Table.Td>
                <Table.Td>
                  <TextInput
                    size="xs"
                    placeholder="18, 16, 14"
                    value={d.rightFollicles}
                    readOnly={ro}
                    onChange={(e) => setScan(i, { rightFollicles: e.currentTarget.value })}
                    aria-label={`Scan ${i + 1} right`}
                  />
                </Table.Td>
                <Table.Td>
                  <TextInput size="xs" value={d.leftFollicles} readOnly={ro} onChange={(e) => setScan(i, { leftFollicles: e.currentTarget.value })} aria-label={`Scan ${i + 1} left`} />
                </Table.Td>
                {(['endometriumMm', 'e2', 'lh', 'p4'] as const).map((k) => (
                  <Table.Td key={k}>
                    <NumberInput size="xs" min={0} decimalScale={2} hideControls value={d[k] ?? ''} readOnly={ro} onChange={(v) => setScan(i, { [k]: num(v) })} aria-label={`Scan ${i + 1} ${k}`} />
                  </Table.Td>
                ))}
                <Table.Td>
                  <TextInput size="xs" value={d.notes} readOnly={ro} onChange={(e) => setScan(i, { notes: e.currentTarget.value })} aria-label={`Scan ${i + 1} notes`} />
                </Table.Td>
                <Table.Td>
                  {!ro && (
                    <ActionIcon variant="subtle" color="red" onClick={() => setS({ ...s, scans: s.scans.filter((_, k) => k !== i) })} aria-label={`Remove scan ${i + 1}`}>
                      <IconTrash size={14} />
                    </ActionIcon>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {!ro && (
        <Button
          size="xs"
          variant="light"
          w="fit-content"
          leftSection={<IconPlus size={14} />}
          onClick={() => setS({ ...s, scans: [...s.scans, { date: todayIST(), day: dayOf(todayIST()), rightFollicles: '', leftFollicles: '', notes: '' }] })}
        >
          Add scan
        </Button>
      )}
      <Group grow align="flex-end">
        <TextInput type="datetime-local" label="Trigger given at" value={s.triggerAt ?? ''} readOnly={ro} onChange={(e) => setS({ ...s, triggerAt: e.currentTarget.value })} />
        <TextInput
          label="Trigger drug and dose"
          placeholder="e.g. hCG 10,000 IU / agonist 0.2 mg"
          value={s.triggerDrug ?? ''}
          readOnly={ro}
          onChange={(e) => setS({ ...s, triggerDrug: e.currentTarget.value })}
        />
      </Group>
      {s.triggerAt && (
        <Text size="xs" c="dimmed">
          Egg pick-up is usually 34–36 hours after the trigger.
        </Text>
      )}
      <Textarea label="Side effects / OHSS watch" autosize minRows={1} value={s.adverse ?? ''} readOnly={ro} onChange={(e) => setS({ ...s, adverse: e.currentTarget.value })} />
      {!ro && (
        <SaveBar
          loading={pending}
          disabled={s.drugs.some((d) => !d.name.trim() || !d.dose.trim())}
          onClick={() => save('stimulation', clean({ ...s, scans: s.scans.map((sc) => clean(sc)) }), 'Stimulation chart saved.')}
        />
      )}
    </Stack>
  )
}

// ------------------------------------------------------------------ egg pick-up

export function OpuTab({ x, canEdit }: TabProps) {
  const o = x.opu
  const [f, setF] = useState({
    at: o?.at ?? nowLocal(),
    anaesthesia: o?.anaesthesia ?? 'Sedation',
    follicles: o?.follicles ?? 0,
    total: o?.total ?? 0,
    mii: o?.mii ?? 0,
    mi: o?.mi ?? 0,
    gv: o?.gv ?? 0,
    degenerate: o?.degenerate ?? 0,
    complications: o?.complications ?? '',
    remarks: o?.remarks ?? '',
  })
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x)
  const sum = f.mii + f.mi + f.gv + f.degenerate
  const n = (k: keyof typeof f, label: string) => <NumberInput label={label} min={0} max={200} value={f[k] as number} readOnly={ro} onChange={(v) => setF({ ...f, [k]: Number(v) || 0 })} />
  return (
    <Stack gap="sm">
      <Group grow align="flex-end">
        <TextInput type="datetime-local" label="Egg pick-up (OPU) at" value={f.at} readOnly={ro} onChange={(e) => setF({ ...f, at: e.currentTarget.value })} />
        <Select label="Anaesthesia" data={['Sedation', 'General anaesthesia', 'Local', 'None']} value={f.anaesthesia} readOnly={ro} onChange={(v) => setF({ ...f, anaesthesia: v ?? '' })} />
        {n('follicles', 'Follicles aspirated')}
        {n('total', 'Eggs retrieved')}
      </Group>
      <SimpleGrid cols={4}>
        {n('mii', 'Mature (MII)')}
        {n('mi', 'MI')}
        {n('gv', 'GV')}
        {n('degenerate', 'Degenerate')}
      </SimpleGrid>
      {sum > f.total && (
        <Alert color="red">
          MII + MI + GV + degenerate ({sum}) is more than the eggs retrieved ({f.total}).
        </Alert>
      )}
      <Textarea label="Complications" autosize minRows={1} value={f.complications} readOnly={ro} onChange={(e) => setF({ ...f, complications: e.currentTarget.value })} />
      <Textarea label="Remarks" autosize minRows={1} value={f.remarks} readOnly={ro} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
      {o && (
        <Text size="xs" c="dimmed">
          Recorded by {o.by}
        </Text>
      )}
      {!ro && <SaveBar loading={pending} disabled={sum > f.total} onClick={() => save('opu', f, 'Egg pick-up saved.')} />}
    </Stack>
  )
}

// ------------------------------------------------------------------ sperm

export function SpermTab({ x, canEdit }: TabProps) {
  const p = x.sperm
  const [f, setF] = useState<Sperm>(p ?? { at: nowLocal(), source: 'fresh', collection: 'Masturbation', processing: 'density', remarks: '' })
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x)
  const n = (k: 'volumeMl' | 'countMillion' | 'motilityPct' | 'progressivePct' | 'morphologyPct' | 'finalMotileMillion', label: string, max: number) => (
    <NumberInput label={label} min={0} max={max} decimalScale={1} value={f[k] ?? ''} readOnly={ro} onChange={(v) => setF({ ...f, [k]: num(v) })} />
  )
  return (
    <Stack gap="sm">
      <Group grow align="flex-end">
        <TextInput type="datetime-local" label="Sample at" value={f.at} readOnly={ro} onChange={(e) => setF({ ...f, at: e.currentTarget.value })} />
        <Select
          label="Source"
          data={[
            { value: 'fresh', label: 'Fresh (husband)' },
            { value: 'frozen', label: 'Frozen (husband)' },
            { value: 'donor', label: 'Donor' },
            { value: 'surgical', label: 'Surgical (PESA/TESA)' },
          ]}
          value={f.source}
          readOnly={ro}
          onChange={(v) => setF({ ...f, source: (v ?? 'fresh') as Sperm['source'] })}
          allowDeselect={false}
        />
        <TextInput label="Collection" value={f.collection} readOnly={ro} onChange={(e) => setF({ ...f, collection: e.currentTarget.value })} />
      </Group>
      <Text size="sm" fw={600}>
        Raw sample
      </Text>
      <SimpleGrid cols={5}>
        {n('volumeMl', 'Volume (ml)', 20)}
        {n('countMillion', 'Count (M/ml)', 500)}
        {n('motilityPct', 'Total motility %', 100)}
        {n('progressivePct', 'Progressive %', 100)}
        {n('morphologyPct', 'Normal forms %', 100)}
      </SimpleGrid>
      <Group grow align="flex-end">
        <Select
          label="Processing"
          data={[
            { value: 'density', label: 'Density gradient' },
            { value: 'swimUp', label: 'Swim-up' },
            { value: 'none', label: 'None' },
          ]}
          value={f.processing}
          readOnly={ro}
          onChange={(v) => setF({ ...f, processing: (v ?? 'density') as Sperm['processing'] })}
          allowDeselect={false}
        />
        {n('finalMotileMillion', 'After processing: motile (M)', 500)}
      </Group>
      <Textarea label="Remarks" autosize minRows={1} value={f.remarks} readOnly={ro} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
      {!ro && <SaveBar loading={pending} onClick={() => save('sperm', clean(f), 'Sperm preparation saved.')} />}
    </Stack>
  )
}

// ------------------------------------------------------------------ fertilization

export function FertilizationTab({ x, canEdit }: TabProps) {
  const p = x.fertilization
  const [f, setF] = useState({
    at: p?.at ?? nowLocal(),
    ivfEggs: p?.ivfEggs ?? (x.type === 'ivf' ? (x.opu?.total ?? 0) : 0),
    icsiEggs: p?.icsiEggs ?? (x.type === 'icsi' ? (x.opu?.mii ?? 0) : 0),
    twoPn: p?.twoPn ?? 0,
    remarks: p?.remarks ?? '',
  })
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x)
  if (!x.opu || !x.sperm) return <Alert color="gray">Record the egg pick-up and the sperm preparation first.</Alert>
  const used = f.ivfEggs + f.icsiEggs
  return (
    <Stack gap="sm">
      <Text size="sm">
        Eggs retrieved: {x.opu.total} (MII {x.opu.mii}).
      </Text>
      <Group grow align="flex-end">
        <TextInput type="datetime-local" label="Insemination / ICSI at" value={f.at} readOnly={ro} onChange={(e) => setF({ ...f, at: e.currentTarget.value })} />
        <NumberInput label="Eggs inseminated (IVF)" min={0} max={200} value={f.ivfEggs} readOnly={ro} onChange={(v) => setF({ ...f, ivfEggs: Number(v) || 0 })} />
        <NumberInput label="Eggs injected (ICSI)" min={0} max={200} value={f.icsiEggs} readOnly={ro} onChange={(v) => setF({ ...f, icsiEggs: Number(v) || 0 })} />
        <NumberInput label="Fertilized (2PN), day 1" min={0} max={200} value={f.twoPn} readOnly={ro} onChange={(v) => setF({ ...f, twoPn: Number(v) || 0 })} />
      </Group>
      {used > 0 && (
        <Text size="sm">
          Fertilization rate: <b>{Math.round((f.twoPn / used) * 100)}%</b> ({f.twoPn} of {used})
        </Text>
      )}
      <Textarea label="Remarks (1PN, 3PN, unfertilized)" autosize minRows={1} value={f.remarks} readOnly={ro} onChange={(e) => setF({ ...f, remarks: e.currentTarget.value })} />
      <Text size="xs" c="dimmed">
        Each 2PN embryo is numbered for culture and grading on the Embryos tab.
      </Text>
      {!ro && <SaveBar loading={pending} disabled={used > x.opu.total || f.twoPn > used} onClick={() => save('fertilization', f, 'Fertilization saved.')} />}
    </Stack>
  )
}

// ------------------------------------------------------------------ embryos

const FATE_LABELS: Record<EmbryoFate, string> = { culture: 'In culture', transferred: 'Transferred', frozen: 'Frozen', discarded: 'Discarded', arrested: 'Arrested' }
const FATE_COLORS: Record<EmbryoFate, string> = { culture: 'blue', transferred: 'teal', frozen: 'cyan', discarded: 'red', arrested: 'gray' }
const DAY_LABELS: Record<EmbryoDay, string> = { d1: 'Day 1', d2: 'Day 2', d3: 'Day 3', d5: 'Day 5', d6: 'Day 6' }

export function EmbryosTab({ x, canEdit }: TabProps) {
  const [list, setList] = useState<Embryo[]>(x.embryos)
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x)
  if (!x.embryos.length) return <Alert color="gray">No embryos yet: record the fertilization (or the thaw, in an FET cycle).</Alert>
  const setObs = (no: number, d: EmbryoDay, p: Partial<Observation>) => setList(list.map((e) => (e.no === no ? { ...e, [d]: { ...e[d], ...p } } : e)))
  const setFate = (no: number, fate: EmbryoFate) => setList(list.map((e) => (e.no === no ? { ...e, fate } : e)))
  return (
    <Stack gap="sm">
      <Table.ScrollContainer minWidth={1000}>
        <Table verticalSpacing={4} fz="xs" withColumnBorders aria-label="Embryo grading">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={50}>#</Table.Th>
              {EMBRYO_DAYS.map((d) => (
                <Table.Th key={d}>{DAY_LABELS[d]}</Table.Th>
              ))}
              <Table.Th w={130}>Fate</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.map((e) => {
              const locked = e.fate === 'transferred' || e.fate === 'frozen'
              return (
                <Table.Tr key={e.no}>
                  <Table.Td fw={700}>E{e.no}</Table.Td>
                  {EMBRYO_DAYS.map((d) => (
                    <Table.Td key={d}>
                      <Group gap={2} wrap="nowrap">
                        <TextInput
                          size="xs"
                          w={60}
                          placeholder={d === 'd5' || d === 'd6' ? '' : 'cells'}
                          value={e[d]?.cells ?? ''}
                          readOnly={ro}
                          onChange={(ev) => setObs(e.no, d, { cells: ev.currentTarget.value })}
                          aria-label={`E${e.no} ${DAY_LABELS[d]} cells`}
                          display={d === 'd5' || d === 'd6' ? 'none' : undefined}
                        />
                        <TextInput
                          size="xs"
                          w={d === 'd5' || d === 'd6' ? 90 : 60}
                          placeholder={d === 'd5' || d === 'd6' ? '4AA' : 'grade'}
                          value={e[d]?.grade ?? ''}
                          readOnly={ro}
                          onChange={(ev) => setObs(e.no, d, { grade: ev.currentTarget.value })}
                          aria-label={`E${e.no} ${DAY_LABELS[d]} grade`}
                        />
                      </Group>
                      {e[d]?.note && (
                        <Text size="10px" c="dimmed">
                          {e[d]?.note}
                        </Text>
                      )}
                    </Table.Td>
                  ))}
                  <Table.Td>
                    {locked || ro ? (
                      <Badge size="sm" variant="light" color={FATE_COLORS[e.fate]}>
                        {FATE_LABELS[e.fate]}
                      </Badge>
                    ) : (
                      <Select
                        size="xs"
                        data={(['culture', 'arrested', 'discarded'] as const).map((v) => ({ value: v, label: FATE_LABELS[v] }))}
                        value={e.fate}
                        onChange={(v) => setFate(e.no, (v ?? 'culture') as EmbryoFate)}
                        allowDeselect={false}
                        aria-label={`E${e.no} fate`}
                      />
                    )}
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">
        Cleavage days: cell number and grade (1–4). Blastocysts (day 5/6): Gardner grade, e.g. 4AA. Transfer and freezing are done on their own tabs.
      </Text>
      {!ro && <SaveBar loading={pending} onClick={() => save('embryos', list, 'Embryo grading saved.')} />}
    </Stack>
  )
}

// ------------------------------------------------------------------ transfer

export function TransferTab({ x, canEdit }: TabProps) {
  const t = x.transfer
  const inCulture = x.embryos.filter((e) => e.fate === 'culture')
  const [f, setF] = useState({
    at: nowLocal(),
    embryoNos: [] as number[],
    stage: 'blastocyst' as 'cleavage' | 'blastocyst',
    grade: '',
    catheter: '',
    embryologist: '',
    doctorName: x.doctorName,
    difficulty: 'easy' as 'easy' | 'moderate' | 'difficult',
    complications: '',
    lutealSupport: '',
    remarks: '',
  })
  const { save, pending } = useSaveStep(x)
  if (t)
    return (
      <Stack gap={4}>
        <Text>
          Transferred <b>{t.embryoNos.map((n) => `E${n}`).join(', ')}</b> ({t.stage}
          {t.grade ? `, ${t.grade}` : ''}) on {t.at.replace('T', ' ')}.
        </Text>
        <Text size="sm">
          Doctor {t.doctorName || '—'} · embryologist {t.embryologist || '—'} · catheter {t.catheter || '—'} · {t.difficulty}
        </Text>
        {t.lutealSupport && <Text size="sm">Luteal support: {t.lutealSupport}</Text>}
        {t.complications && <Text size="sm">Complications: {t.complications}</Text>}
        <Text size="xs" c="dimmed">
          Recorded by {t.by}
        </Text>
      </Stack>
    )
  if (!canEdit || closed(x)) return <Alert color="gray">No transfer recorded.</Alert>
  if (!inCulture.length) return <Alert color="gray">No embryo is in culture to transfer.</Alert>
  return (
    <Stack gap="sm">
      <Text size="sm" fw={600}>
        Embryos to transfer
      </Text>
      <Group>
        {inCulture.map((e) => {
          const g = e.d6?.grade || e.d5?.grade || e.d3?.grade || e.d2?.grade || e.d1?.grade
          return (
            <Checkbox
              key={e.no}
              label={`E${e.no}${g ? ` (${g})` : ''}`}
              checked={f.embryoNos.includes(e.no)}
              onChange={(ev) => setF({ ...f, embryoNos: ev.currentTarget.checked ? [...f.embryoNos, e.no] : f.embryoNos.filter((n) => n !== e.no) })}
            />
          )
        })}
      </Group>
      {f.embryoNos.length > 2 && <Alert color="orange">More than two embryos raises the risk of a multiple pregnancy. Check the limit in the ART rules before going ahead.</Alert>}
      <Group grow align="flex-end">
        <TextInput type="datetime-local" label="Transfer at" value={f.at} onChange={(e) => setF({ ...f, at: e.currentTarget.value })} />
        <SegmentedControl
          data={[
            { value: 'cleavage', label: 'Cleavage (D2/D3)' },
            { value: 'blastocyst', label: 'Blastocyst (D5/D6)' },
          ]}
          value={f.stage}
          onChange={(v) => setF({ ...f, stage: v as 'cleavage' | 'blastocyst' })}
          aria-label="Stage"
        />
        <TextInput label="Grade" value={f.grade} onChange={(e) => setF({ ...f, grade: e.currentTarget.value })} />
      </Group>
      <Group grow>
        <TextInput label="Doctor" value={f.doctorName} onChange={(e) => setF({ ...f, doctorName: e.currentTarget.value })} />
        <TextInput label="Embryologist" value={f.embryologist} onChange={(e) => setF({ ...f, embryologist: e.currentTarget.value })} />
        <TextInput label="Catheter" value={f.catheter} onChange={(e) => setF({ ...f, catheter: e.currentTarget.value })} />
        <Select
          label="Difficulty"
          data={['easy', 'moderate', 'difficult'].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))}
          value={f.difficulty}
          onChange={(v) => setF({ ...f, difficulty: (v ?? 'easy') as typeof f.difficulty })}
          allowDeselect={false}
        />
      </Group>
      <Textarea
        label="Luteal support"
        placeholder="e.g. Progesterone 400 mg vaginal BD for 2 weeks"
        autosize
        minRows={1}
        value={f.lutealSupport}
        onChange={(e) => setF({ ...f, lutealSupport: e.currentTarget.value })}
      />
      <Textarea label="Complications" autosize minRows={1} value={f.complications} onChange={(e) => setF({ ...f, complications: e.currentTarget.value })} />
      <SaveBar
        label="Record transfer"
        loading={pending}
        disabled={!f.embryoNos.length}
        onClick={() => save('transfer', { ...f, embryoNos: [...f.embryoNos].sort((a, b) => a - b) }, 'Embryo transfer recorded.')}
      />
    </Stack>
  )
}

// ------------------------------------------------------------------ freezing

type StrawRow = FreezeInput['straws'][number]
export function FreezeTab({ x, canEdit }: TabProps) {
  const inCulture = x.embryos.filter((e) => e.fate === 'culture')
  const blank = (k: number): StrawRow => ({ strawCode: `${x.ivfNo}-${x.straws.length + k + 1}`, tank: 'T1', canister: '', position: '', embryoNos: [], count: 1, stage: 'blastocyst', grade: '' })
  const [material, setMaterial] = useState<FreezeInput['material']>(inCulture.length ? 'embryo' : x.type === 'fet' ? 'embryo' : 'oocyte')
  const [f, setF] = useState({ method: 'vitrification' as FreezeInput['method'], at: nowLocal(), storageYears: 5, remarks: '' })
  const [straws, setStraws] = useState<StrawRow[]>([blank(0)])
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x)
  const setStraw = (i: number, p: Partial<StrawRow>) => setStraws(straws.map((s, k) => (k === i ? { ...s, ...p } : s)))
  const used = new Set(straws.flatMap((s) => s.embryoNos))
  const toggle = (i: number, no: number, on: boolean) => {
    const s = straws[i]!
    const nos = on ? [...s.embryoNos, no].sort((a, b) => a - b) : s.embryoNos.filter((n) => n !== no)
    setStraw(i, { embryoNos: nos, count: Math.max(1, nos.length) })
  }
  const ok = straws.every((s) => s.strawCode.trim() && s.tank.trim() && s.canister.trim() && s.count > 0 && (material !== 'embryo' || s.embryoNos.length === s.count))
  return (
    <Stack gap="sm">
      {x.straws.length > 0 && <StrawTable straws={x.straws} />}
      {!ro && (
        <>
          <Group align="flex-end" grow>
            <Select
              label="Material"
              data={[
                { value: 'embryo', label: 'Embryos' },
                { value: 'oocyte', label: 'Eggs (oocytes)' },
                { value: 'sperm', label: 'Sperm' },
              ]}
              value={material}
              onChange={(v) => {
                setMaterial((v ?? 'embryo') as FreezeInput['material'])
                setStraws([blank(0)])
              }}
              allowDeselect={false}
            />
            <Select
              label="Method"
              data={[
                { value: 'vitrification', label: 'Vitrification' },
                { value: 'slowFreeze', label: 'Slow freezing' },
              ]}
              value={f.method}
              onChange={(v) => setF({ ...f, method: (v ?? 'vitrification') as FreezeInput['method'] })}
              allowDeselect={false}
            />
            <TextInput type="datetime-local" label="Frozen at" value={f.at} onChange={(e) => setF({ ...f, at: e.currentTarget.value })} />
            <NumberInput label="Storage (years)" min={1} max={10} value={f.storageYears} onChange={(v) => setF({ ...f, storageYears: Number(v) || 5 })} />
          </Group>
          {material === 'embryo' && !inCulture.length ? (
            <Alert color="gray">No embryo is in culture to freeze.</Alert>
          ) : (
            straws.map((s, i) => (
              <Stack key={i} gap={6} p="xs" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 6 }}>
                <Group grow align="flex-end">
                  <TextInput label="Straw / device ID" value={s.strawCode} onChange={(e) => setStraw(i, { strawCode: e.currentTarget.value })} />
                  <TextInput label="Tank" value={s.tank} onChange={(e) => setStraw(i, { tank: e.currentTarget.value })} />
                  <TextInput label="Canister" value={s.canister} onChange={(e) => setStraw(i, { canister: e.currentTarget.value })} />
                  <TextInput label="Goblet / position" value={s.position} onChange={(e) => setStraw(i, { position: e.currentTarget.value })} />
                  {material === 'embryo' ? (
                    <TextInput label="Stage" value={s.stage} onChange={(e) => setStraw(i, { stage: e.currentTarget.value })} />
                  ) : (
                    <NumberInput label={material === 'sperm' ? 'Vials' : 'Eggs'} min={1} max={50} value={s.count} onChange={(v) => setStraw(i, { count: Number(v) || 1 })} />
                  )}
                  <TextInput label="Grade" value={s.grade} onChange={(e) => setStraw(i, { grade: e.currentTarget.value })} />
                  {straws.length > 1 && (
                    <ActionIcon variant="subtle" color="red" onClick={() => setStraws(straws.filter((_, k) => k !== i))} aria-label={`Remove straw ${i + 1}`} style={{ flexGrow: 0 }}>
                      <IconTrash size={14} />
                    </ActionIcon>
                  )}
                </Group>
                {material === 'embryo' && (
                  <Group gap="sm">
                    <Text size="xs">Embryos in this straw:</Text>
                    {inCulture.map((e) => (
                      <Checkbox
                        key={e.no}
                        size="xs"
                        label={`E${e.no}`}
                        checked={s.embryoNos.includes(e.no)}
                        disabled={used.has(e.no) && !s.embryoNos.includes(e.no)}
                        onChange={(ev) => toggle(i, e.no, ev.currentTarget.checked)}
                      />
                    ))}
                  </Group>
                )}
              </Stack>
            ))
          )}
          <Group justify="space-between">
            <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setStraws([...straws, blank(straws.length)])}>
              Add straw
            </Button>
            <Button
              loading={pending}
              disabled={!ok || (material === 'embryo' && !inCulture.length)}
              onClick={() =>
                save('freeze', { ...f, material, straws: straws.map((s) => ({ ...s, embryoNos: material === 'embryo' ? s.embryoNos : [] })) }, 'Frozen and stored.', () =>
                  setStraws([blank(straws.length)]),
                )
              }
            >
              Freeze
            </Button>
          </Group>
        </>
      )}
    </Stack>
  )
}

export function StrawTable({ straws }: { straws: CycleView['straws'] }) {
  return (
    <Table verticalSpacing={4} fz="sm" aria-label="Straws">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Straw</Table.Th>
          <Table.Th>Material</Table.Th>
          <Table.Th>Location</Table.Th>
          <Table.Th>Contents</Table.Th>
          <Table.Th>Frozen</Table.Th>
          <Table.Th>Store until</Table.Th>
          <Table.Th>Status</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {straws.map((s) => (
          <Table.Tr key={s.id}>
            <Table.Td ff="monospace">{s.strawCode}</Table.Td>
            <Table.Td>{s.material}</Table.Td>
            <Table.Td>
              {s.tank} / {s.canister}
              {s.position ? ` / ${s.position}` : ''}
            </Table.Td>
            <Table.Td>
              {s.material === 'embryo' ? s.embryoNos.map((n) => `E${n}`).join(', ') : s.count}
              {s.stage ? ` · ${s.stage}` : ''}
              {s.grade ? ` · ${s.grade}` : ''}
            </Table.Td>
            <Table.Td>{formatDay(s.frozenAt.slice(0, 10))}</Table.Td>
            <Table.Td>{formatDay(s.storageUntil)}</Table.Td>
            <Table.Td>
              <Badge size="sm" variant="light" color={s.status === 'stored' ? 'cyan' : s.status === 'thawed' ? 'teal' : 'gray'}>
                {s.status}
                {s.status === 'thawed' && s.survived !== null ? ` (${s.survived}/${s.count} survived)` : ''}
              </Badge>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

// ------------------------------------------------------------------ thaw (FET)

export function ThawTab({ x, canEdit }: TabProps) {
  const [at, setAt] = useState(nowLocal())
  const [pick, setPick] = useState<Record<string, number | undefined>>({})
  const [remarks, setRemarks] = useState('')
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || closed(x) || !!x.transfer
  const chosen = Object.entries(pick).filter((e): e is [string, number] => e[1] !== undefined)
  return (
    <Stack gap="sm">
      {x.thaw && (
        <Alert color="teal" title="Thawed">
          {x.thaw.straws.map((s) => `${s.strawCode}: ${s.survived} of ${s.count} survived`).join('; ')} ({x.thaw.at.replace('T', ' ')}, {x.thaw.by})
        </Alert>
      )}
      {!ro && (
        <>
          {!x.availableStraws.length ? (
            <Alert color="gray">No frozen embryo of this couple is in storage.</Alert>
          ) : (
            <Table verticalSpacing={4} fz="sm" aria-label="Stored embryo straws">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th />
                  <Table.Th>Straw</Table.Th>
                  <Table.Th>From cycle</Table.Th>
                  <Table.Th>Location</Table.Th>
                  <Table.Th>Embryos</Table.Th>
                  <Table.Th w={110}>Survived</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {x.availableStraws.map((s) => (
                  <Table.Tr key={s.id}>
                    <Table.Td>
                      <Checkbox checked={pick[s.id] !== undefined} onChange={(e) => setPick({ ...pick, [s.id]: e.currentTarget.checked ? s.count : undefined })} aria-label={`Thaw ${s.strawCode}`} />
                    </Table.Td>
                    <Table.Td ff="monospace">{s.strawCode}</Table.Td>
                    <Table.Td>{s.cycleNo}</Table.Td>
                    <Table.Td>
                      {s.tank} / {s.canister}
                    </Table.Td>
                    <Table.Td>
                      {s.count} · {s.stage} {s.grade}
                    </Table.Td>
                    <Table.Td>
                      {pick[s.id] !== undefined && (
                        <NumberInput size="xs" min={0} max={s.count} value={pick[s.id]} onChange={(v) => setPick({ ...pick, [s.id]: Number(v) || 0 })} aria-label={`${s.strawCode} survived`} />
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          <Group grow>
            <TextInput type="datetime-local" label="Thawed at" value={at} onChange={(e) => setAt(e.currentTarget.value)} />
            <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
          </Group>
          <SaveBar
            label="Record thaw"
            loading={pending}
            disabled={!chosen.length}
            onClick={() =>
              save('thaw', { at, remarks, straws: chosen.map(([strawId, survived]) => ({ strawId, survived })) }, 'Thaw recorded: surviving embryos are ready on the Embryos and Transfer tabs.', () =>
                setPick({}),
              )
            }
          />
        </>
      )}
    </Stack>
  )
}

// ------------------------------------------------------------------ outcome

export function OutcomeTab({ x, canEdit }: TabProps) {
  const o = x.outcomeRecord
  const [f, setF] = useState<OutcomeInput>(o ?? { outcome: 'pending', complications: '', ohss: 'none', nextPlan: '', remarks: '', close: false })
  const { save, pending } = useSaveStep(x)
  const ro = !canEdit || x.status === 'cancelled' || x.status === 'closed'
  const options = OUTCOMES.filter((v) => x.transfer || v === 'pending' || v === 'negative')
  return (
    <Stack gap="sm">
      {!x.transfer && <Alert color="gray">No transfer in this cycle (all frozen or none to transfer): record "Not pregnant / no transfer" and close it.</Alert>}
      <Group grow align="flex-end">
        <TextInput type="date" label="β-hCG date" value={f.betaHcgDate ?? ''} readOnly={ro} onChange={(e) => setF({ ...f, betaHcgDate: e.currentTarget.value })} />
        <NumberInput label="β-hCG (mIU/ml)" min={0} decimalScale={1} value={f.betaHcgValue ?? ''} readOnly={ro} onChange={(v) => setF({ ...f, betaHcgValue: num(v) })} />
        <TextInput type="date" label="Scan date" value={f.scanDate ?? ''} readOnly={ro} onChange={(e) => setF({ ...f, scanDate: e.currentTarget.value })} />
        <NumberInput label="Sacs" min={0} max={6} value={f.sacs ?? ''} readOnly={ro} onChange={(v) => setF({ ...f, sacs: num(v) })} />
        <NumberInput label="Heartbeats" min={0} max={6} value={f.heartbeats ?? ''} readOnly={ro} onChange={(v) => setF({ ...f, heartbeats: num(v) })} />
      </Group>
      <Group grow align="flex-end">
        <Select
          label="Outcome"
          data={options.map((v) => ({ value: v, label: OUTCOME_LABELS[v] }))}
          value={f.outcome}
          readOnly={ro}
          onChange={(v) => setF({ ...f, outcome: (v ?? 'pending') as Outcome })}
          allowDeselect={false}
        />
        <Select
          label="OHSS"
          data={[
            { value: 'none', label: 'None' },
            { value: 'mild', label: 'Mild' },
            { value: 'moderate', label: 'Moderate' },
            { value: 'severe', label: 'Severe' },
          ]}
          value={f.ohss}
          readOnly={ro}
          onChange={(v) => setF({ ...f, ohss: (v ?? 'none') as OutcomeInput['ohss'] })}
          allowDeselect={false}
        />
      </Group>
      <Textarea label="Complications" autosize minRows={1} value={f.complications} readOnly={ro} onChange={(e) => setF({ ...f, complications: e.currentTarget.value })} />
      <Textarea
        label="Next plan"
        placeholder="e.g. FET next cycle with the frozen blastocysts"
        autosize
        minRows={1}
        value={f.nextPlan}
        readOnly={ro}
        onChange={(e) => setF({ ...f, nextPlan: e.currentTarget.value })}
      />
      {!ro && (
        <Group justify="space-between">
          <Checkbox label="Close the cycle" checked={f.close} onChange={(e) => setF({ ...f, close: e.currentTarget.checked })} />
          <Button loading={pending} disabled={f.close && f.outcome === 'pending'} onClick={() => save('outcome', clean(f), f.close ? 'Outcome saved; cycle closed.' : 'Outcome saved.')}>
            Save outcome
          </Button>
        </Group>
      )}
      {o && (
        <Text size="xs" c="dimmed">
          Last saved by {o.by}
        </Text>
      )}
    </Stack>
  )
}

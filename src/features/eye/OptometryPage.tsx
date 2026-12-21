import { Alert, Badge, Button, Card, Group, Loader, Select, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import { IconArrowLeft, IconCheck, IconCopy, IconDeviceFloppy, IconPlus, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import type { EyeVisit, IopReading, Pair, WorkupData } from '@/types/eye'
import { emptyWorkup, IOP_METHODS } from '@/types/eye'
import { EyeColumnsTable, GlassRxEditor, PairTable } from './EyeGrid'
import { fullRx, rxIsEmpty } from './eyeLib'
import { useEyeVisit, useSaveWorkup } from './queries'

const DIST_ROWS = [
  ['unaided', 'Unaided'],
  ['withGlass', 'With glass'],
  ['pinhole', 'Pinhole'],
  ['bcva', 'Best corrected'],
  ['withCl', 'With contact lens'],
] as const
const NEAR_ROWS = [
  ['unaided', 'Unaided'],
  ['withGlass', 'With glass'],
  ['bcva', 'Best corrected'],
] as const
const OTHER_ROWS = [
  ['colourVision', 'Colour vision'],
  ['pupil', 'Pupillary reaction'],
  ['eyeMovement', 'Eye movement'],
  ['plpr', 'PL / PR'],
  ['external', 'External eye'],
] as const

/** Eye (20-Dec): the optometrist's workup of one visit (vision room). */
export function OptometryPage() {
  const { visitId } = useParams()
  const { data, isLoading, error } = useEyeVisit(visitId)
  if (isLoading) return <Loader m="xl" />
  if (error || !data) return <Alert color="red">{isApiError(error) ? error.message : 'Could not open the workup.'}</Alert>
  return <WorkupForm key={data.workup?.id ?? 'new'} v={data} />
}

function nowHHMM() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Raised IOP (over 21 mmHg) is shown in red. */
const highIop = (v: string) => Number(v) > 21

function WorkupForm({ v }: { v: EyeVisit }) {
  const canEdit = useCan(['eye.optometry.create', 'eye.optometry.edit'])
  const [data, setData] = useState<WorkupData>(() => ({ ...emptyWorkup(), ...v.workup?.data }))
  const [doneAt, setDoneAt] = useState(v.workup?.doneAt ?? null)
  const [savedAt, setSavedAt] = useState(v.workup?.updatedAt ?? null)
  const save = useSaveWorkup()
  const prev = v.previousWorkup
  const set = <K extends keyof WorkupData>(k: K, val: WorkupData[K]) => setData((d) => ({ ...d, [k]: val }))

  const submit = (done: boolean) =>
    save.mutate(
      { visitId: v.visit.id, body: { data, done } },
      {
        onSuccess: (w) => {
          setDoneAt(w.doneAt)
          setSavedAt(w.updatedAt)
          notifySaved(done ? 'Workup done. The doctor can see it now.' : 'Workup saved.')
        },
        onError: (e) => showApiError(e),
      },
    )
  useHotkeys([['mod+S', () => canEdit && submit(false)]], [])

  const copyLastGlasses = () => {
    const g = fullRx(prev?.data.finalGlass)
    set('oldGlass', {
      ...data.oldGlass,
      od: { sph: g.distance.od.sph, cyl: g.distance.od.cyl, axis: g.distance.od.axis, va: g.distance.od.va, add: g.add.od },
      os: { sph: g.distance.os.sph, cyl: g.distance.os.cyl, axis: g.distance.os.axis, va: g.distance.os.va, add: g.add.os },
      type: g.lensType || data.oldGlass.type,
    })
  }
  const setIop = (i: number, patch: Partial<IopReading>) =>
    set(
      'iop',
      data.iop.map((r, j) => (j === i ? { ...r, ...patch } : r)),
    )

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start" wrap="wrap">
        <div>
          <Button component={Link} to="/eye/worksheet" variant="subtle" size="compact-sm" leftSection={<IconArrowLeft size={16} />}>
            Eye worksheet
          </Button>
          <Title order={2}>Optometrist workup</Title>
          <Text size="sm">
            <b>{v.patient.name}</b> · {v.patient.uhid} · {v.patient.ageText} / {v.patient.gender} · Visit {v.visit.visitNo} · Token {v.visit.token} · {v.visit.doctorName}
          </Text>
          {v.patient.allergies.length > 0 && (
            <Text size="sm" c="red">
              Allergies: {v.patient.allergies.join(', ')}
            </Text>
          )}
        </div>
        <Group gap="xs">
          {doneAt ? (
            <Badge color="teal" variant="light">
              Done {formatDateTime(doneAt)}
            </Badge>
          ) : savedAt ? (
            <Badge color="yellow" variant="light">
              In progress
            </Badge>
          ) : null}
          {canEdit && (
            <>
              <Button variant="default" leftSection={<IconDeviceFloppy size={16} />} onClick={() => submit(false)} loading={save.isPending && !save.variables?.body.done} title="Ctrl+S">
                Save
              </Button>
              {!doneAt && (
                <Button leftSection={<IconCheck size={16} />} onClick={() => submit(true)} loading={save.isPending && !!save.variables?.body.done}>
                  Save and mark done
                </Button>
              )}
            </>
          )}
        </Group>
      </Group>
      {!canEdit && <Alert color="gray">You can view this workup but not change it.</Alert>}

      <Card withBorder>
        <Title order={4} mb="xs">
          Vision
        </Title>
        <Group align="flex-start" gap="lg">
          <PairTable
            title="Distance vision"
            rows={DIST_ROWS}
            readOnly={!canEdit}
            value={data.vision.distance ?? {}}
            onChange={(k, p) => set('vision', { ...data.vision, distance: { ...data.vision.distance, [k]: p } })}
          />
          <PairTable
            title="Near vision"
            rows={NEAR_ROWS}
            readOnly={!canEdit}
            value={data.vision.near ?? {}}
            onChange={(k, p) => set('vision', { ...data.vision, near: { ...data.vision.near, [k]: p } })}
          />
        </Group>
      </Card>

      <Card withBorder>
        <Group justify="space-between" mb="xs">
          <Title order={4}>Old glasses (PG)</Title>
          {canEdit && prev && !rxIsEmpty(prev.data.finalGlass) && (
            <Button size="compact-sm" variant="light" leftSection={<IconCopy size={14} />} onClick={copyLastGlasses}>
              Copy glasses of {formatDay(prev.visitDate)}
            </Button>
          )}
        </Group>
        <Group align="flex-end" gap="md">
          <EyeColumnsTable
            title="Old glasses"
            columns={[
              ['sph', 'Sph'],
              ['cyl', 'Cyl'],
              ['axis', 'Axis'],
              ['va', 'VA'],
              ['add', 'Add'],
            ]}
            rows={[['old', 'Distance']]}
            readOnly={!canEdit}
            get={(_r, e, c) => data.oldGlass[e]?.[c]}
            set={(_r, e, c, val) => set('oldGlass', { ...data.oldGlass, [e]: { ...data.oldGlass[e], [c]: val } })}
          />
          <TextInput size="xs" label="Type of glass" value={data.oldGlass.type ?? ''} readOnly={!canEdit} onChange={(e) => set('oldGlass', { ...data.oldGlass, type: e.currentTarget.value })} />
          <TextInput size="xs" label="Use" value={data.oldGlass.use ?? ''} readOnly={!canEdit} onChange={(e) => set('oldGlass', { ...data.oldGlass, use: e.currentTarget.value })} />
        </Group>
      </Card>

      <Card withBorder>
        <Title order={4} mb="xs">
          Auto refraction and keratometry
        </Title>
        <Group align="flex-start" gap="lg">
          <EyeColumnsTable
            title="Auto refraction"
            columns={[
              ['sph', 'Sph'],
              ['cyl', 'Cyl'],
              ['axis', 'Axis'],
            ]}
            rows={[
              ['undilated', 'Undilated'],
              ['dilated', 'Dilated'],
            ]}
            readOnly={!canEdit}
            get={(r, e, c) => data.autoRef[r as 'undilated' | 'dilated']?.[e]?.[c]}
            set={(r, e, c, val) => {
              const k = r as 'undilated' | 'dilated'
              const cur = data.autoRef[k] ?? { od: { sph: '', cyl: '', axis: '' }, os: { sph: '', cyl: '', axis: '' } }
              set('autoRef', { ...data.autoRef, [k]: { ...cur, [e]: { ...cur[e], [c]: val } } })
            }}
          />
          <EyeColumnsTable
            title="Keratometry"
            columns={[
              ['k1', 'K1'],
              ['k1Axis', 'Axis'],
              ['k2', 'K2'],
              ['k2Axis', 'Axis'],
            ]}
            rows={[['k', 'K']]}
            readOnly={!canEdit}
            get={(_r, e, c) => data.autoRef.keratometry?.[e]?.[c]}
            set={(_r, e, c, val) => {
              const cur = data.autoRef.keratometry ?? { od: {}, os: {} }
              set('autoRef', { ...data.autoRef, keratometry: { ...cur, [e]: { ...cur[e], [c]: val } } })
            }}
          />
        </Group>
        <TextInput
          size="xs"
          mt="xs"
          label="Auto refraction remarks"
          value={data.autoRef.remarks ?? ''}
          readOnly={!canEdit}
          onChange={(e) => set('autoRef', { ...data.autoRef, remarks: e.currentTarget.value })}
        />
      </Card>

      <Card withBorder>
        <Title order={4} mb={4}>
          Subjective refraction (final glass)
        </Title>
        <Text size="xs" c="dimmed" mb="xs">
          The doctor can take this as the spectacle prescription.
        </Text>
        <GlassRxEditor title="Final glass" value={fullRx(data.finalGlass)} readOnly={!canEdit} onChange={(rx) => set('finalGlass', rx)} />
      </Card>

      <Card withBorder>
        <Group justify="space-between" mb="xs">
          <Title order={4}>Intraocular pressure (IOP)</Title>
          {canEdit && data.iop.length < 10 && (
            <Button
              size="compact-sm"
              variant="light"
              leftSection={<IconPlus size={14} />}
              onClick={() => set('iop', [...data.iop, { time: nowHHMM(), method: data.iop.at(-1)?.method ?? 'NCT', od: '', os: '', cctOd: '', cctOs: '', remarks: '' }])}
            >
              Add reading
            </Button>
          )}
        </Group>
        {data.iop.length === 0 ? (
          <Text size="sm" c="dimmed">
            No reading yet.
          </Text>
        ) : (
          <Table withTableBorder withColumnBorders verticalSpacing={2} fz="sm" w="auto" aria-label="IOP readings">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Time</Table.Th>
                <Table.Th>Method</Table.Th>
                <Table.Th>OD (mmHg)</Table.Th>
                <Table.Th>OS (mmHg)</Table.Th>
                <Table.Th>CCT OD</Table.Th>
                <Table.Th>CCT OS</Table.Th>
                <Table.Th>Remarks</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.iop.map((r, i) => (
                <Table.Tr key={i}>
                  <Table.Td>
                    <TextInput size="xs" w={70} aria-label={`IOP ${i + 1} time`} value={r.time} readOnly={!canEdit} onChange={(e) => setIop(i, { time: e.currentTarget.value })} />
                  </Table.Td>
                  <Table.Td>
                    <Select size="xs" w={100} aria-label={`IOP ${i + 1} method`} data={IOP_METHODS} value={r.method || null} readOnly={!canEdit} onChange={(m) => setIop(i, { method: m ?? '' })} />
                  </Table.Td>
                  {(['od', 'os'] as const).map((e) => (
                    <Table.Td key={e}>
                      <TextInput
                        size="xs"
                        w={70}
                        aria-label={`IOP ${i + 1} ${e.toUpperCase()}`}
                        value={r[e]}
                        readOnly={!canEdit}
                        onChange={(ev) => setIop(i, { [e]: ev.currentTarget.value })}
                        styles={{ input: { color: highIop(r[e]) ? 'var(--mantine-color-red-7)' : undefined, fontWeight: highIop(r[e]) ? 700 : undefined } }}
                      />
                    </Table.Td>
                  ))}
                  <Table.Td>
                    <TextInput size="xs" w={70} aria-label={`IOP ${i + 1} CCT OD`} value={r.cctOd} readOnly={!canEdit} onChange={(e) => setIop(i, { cctOd: e.currentTarget.value })} />
                  </Table.Td>
                  <Table.Td>
                    <TextInput size="xs" w={70} aria-label={`IOP ${i + 1} CCT OS`} value={r.cctOs} readOnly={!canEdit} onChange={(e) => setIop(i, { cctOs: e.currentTarget.value })} />
                  </Table.Td>
                  <Table.Td>
                    <TextInput size="xs" w={160} aria-label={`IOP ${i + 1} remarks`} value={r.remarks} readOnly={!canEdit} onChange={(e) => setIop(i, { remarks: e.currentTarget.value })} />
                  </Table.Td>
                  <Table.Td>
                    {canEdit && (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="red"
                        aria-label={`Remove IOP reading ${i + 1}`}
                        onClick={() =>
                          set(
                            'iop',
                            data.iop.filter((_, j) => j !== i),
                          )
                        }
                      >
                        <IconTrash size={14} />
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <Card withBorder>
        <Title order={4} mb="xs">
          Other findings
        </Title>
        <PairTable
          title="Other"
          rows={OTHER_ROWS}
          readOnly={!canEdit}
          w={200}
          value={Object.fromEntries(OTHER_ROWS.map(([k]) => [k, data[k]])) as Record<string, Pair>}
          onChange={(k, p) => set(k as (typeof OTHER_ROWS)[number][0], p)}
        />
        <Textarea mt="xs" label="Optometrist remarks" autosize minRows={2} value={data.remarks} readOnly={!canEdit} onChange={(e) => set('remarks', e.currentTarget.value)} />
      </Card>
      {savedAt && (
        <Text size="xs" c="dimmed">
          Last saved {formatDateTime(savedAt)}
          {v.workup?.updatedByName ? ` by ${v.workup.updatedByName}` : ''}
        </Text>
      )}
    </Stack>
  )
}

/** Read-only summary of a workup, for the doctor's consultation. */
export function WorkupSummary({ v }: { v: EyeVisit }) {
  const w = v.workup?.data
  if (!w)
    return (
      <Text size="sm" c="dimmed">
        The optometrist has not seen this patient yet.
      </Text>
    )
  const d = w.vision.distance ?? {}
  const pair = (p?: Pair) => (p && (p.od || p.os) ? `${p.od || '—'} / ${p.os || '—'}` : null)
  const items: [string, string | null][] = [
    ['Unaided (OD / OS)', pair(d.unaided)],
    ['Pinhole', pair(d.pinhole)],
    ['Best corrected', pair(d.bcva)],
    ['Near unaided', pair(w.vision.near?.unaided)],
    ['IOP', w.iop.length ? w.iop.map((r) => `${r.od || '—'} / ${r.os || '—'} (${r.method}${r.time ? ` ${r.time}` : ''})`).join('; ') : null],
    ['Colour vision', pair(w.colourVision)],
    ['Remarks', w.remarks || null],
  ]
  return (
    <Stack gap={2}>
      {items
        .filter(([, val]) => val)
        .map(([k, val]) => (
          <Text size="sm" key={k}>
            <Text span c="dimmed">
              {k}:{' '}
            </Text>
            {val}
          </Text>
        ))}
      {!v.workup?.doneAt && (
        <Text size="xs" c="orange">
          Workup not marked done yet.
        </Text>
      )}
    </Stack>
  )
}

import { Alert, Autocomplete, Badge, Button, Card, Grid, Group, NumberInput, SegmentedControl, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconArrowRight, IconFlask, IconMicroscope, IconSearch, IconTemperature } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { useSplitPanes } from '@/lib/useSplitPanes'
import { CULTURE_STAGES, type CultureRow, type CultureStage } from '@/types/lab'
import { useCultureList, useCultureStage } from './queries'
import { Vial } from './shared'

const GRAM = [
  'No organisms seen',
  'Gram-negative bacilli seen',
  'Gram-positive cocci in clusters',
  'Gram-positive cocci in chains',
  'Gram-positive bacilli seen',
  'Budding yeast cells seen',
  'Mixed flora seen',
]
const CELLS = ['Nil', 'Occasional', '1-2 /hpf', '3-5 /hpf', '6-10 /hpf', '10-15 /hpf', 'Plenty']
const MEDIA = ['Blood agar', 'MacConkey agar', 'CLED agar', 'Chocolate agar', 'Sabouraud dextrose agar', 'Nutrient agar']
const HOURS = [18, 24, 48, 72, 120]

/**
 * Microbiology (17-Dec): Culture bench — each received culture sample through microscopy,
 * plating and incubation, with the stage colours of the department; the result is entered on
 * Result entry.
 */
export function CultureBenchPage() {
  const { ref: panesRef, pane } = useSplitPanes()
  const [stage, setStage] = useState<'bench' | CultureStage>('bench')
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const { data: rows, isFetching } = useCultureList({ status: stage === 'bench' ? undefined : stage, q: debounced || undefined })
  const [picked, setPicked] = useState<string | null>(null)
  const current = rows?.find((r) => r.id === picked) ?? null
  return (
    <Stack gap="lg">
      <PageHeader
        title="Culture bench"
        meta={rows ? `${rows.length} culture${rows.length === 1 ? '' : 's'}` : undefined}
        actions={
          <Group gap={6} aria-label="Stage colours">
            {(Object.keys(CULTURE_STAGES) as CultureStage[]).map((s) => (
              <Badge key={s} variant="light" color={CULTURE_STAGES[s].color}>
                {CULTURE_STAGES[s].label}
              </Badge>
            ))}
          </Group>
        }
      />
      <Grid ref={panesRef} gap="lg">
        <Grid.Col style={pane} span={{ base: 12, md: 5 }}>
          <Card withBorder radius="md">
            <Stack gap="sm">
              <SegmentedControl
                size="xs"
                value={stage}
                onChange={(v) => setStage(v as typeof stage)}
                data={[{ value: 'bench', label: 'All' }, ...(Object.keys(CULTURE_STAGES) as CultureStage[]).map((s) => ({ value: s, label: CULTURE_STAGES[s].label }))]}
                aria-label="Stage"
              />
              <TextInput placeholder="Name, UHID, mobile or sample no." leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search" />
              <Table highlightOnHover verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Patient</Table.Th>
                    <Table.Th>Sample</Table.Th>
                    <Table.Th>Test</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {(rows ?? []).map((r) => (
                    <Table.Tr
                      key={r.id}
                      onClick={() => setPicked(r.id)}
                      style={{
                        cursor: 'pointer',
                        background: `var(--mantine-color-${CULTURE_STAGES[r.culture.stage].color}-light)`,
                        outline: r.id === picked ? '2px solid var(--mantine-color-teal-6)' : undefined,
                      }}
                      aria-label={`Open ${r.patient.name} ${r.testName}`}
                    >
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          {r.patient.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {r.patient.uhid}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" ff="monospace">
                          {r.sampleNo}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{r.testName}</Text>
                        <Text size="xs" c="dimmed">
                          {CULTURE_STAGES[r.culture.stage].label}
                          {r.culture.prelim ? ' · preliminary out' : ''}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                  {!rows?.length && !isFetching && (
                    <Table.Tr>
                      <Table.Td colSpan={3}>
                        <Text c="dimmed" ta="center" py="md" size="sm">
                          No culture samples here. Received culture samples appear on this bench.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  )}
                </Table.Tbody>
              </Table>
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col style={pane} span={{ base: 12, md: 7 }}>
          {current ? (
            <Bench key={`${current.id}-${current.culture.stageAt ?? ''}`} r={current} />
          ) : (
            <Card withBorder radius="md">
              <Text c="dimmed" ta="center" py="xl">
                Pick a culture sample on the left.
              </Text>
            </Card>
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

function Bench({ r }: { r: CultureRow }) {
  const navigate = useNavigate()
  const canEdit = useCan('lab.results.create')
  const move = useCultureStage()
  const c = r.culture
  const [m, setM] = useState({
    gramStain: c.microscopy?.gramStain ?? '',
    pusCells: c.microscopy?.pusCells ?? '',
    epithelialCells: c.microscopy?.epithelialCells ?? '',
    rbc: c.microscopy?.rbc ?? '',
    other: c.microscopy?.other ?? '',
  })
  const [plates, setPlates] = useState(c.plating?.plates.map((p) => ({ no: p.no, media: p.media ?? '' })) ?? [{ no: `${r.sampleNo ?? ''}-1`, media: 'Blood agar' }])
  const [plateComment, setPlateComment] = useState(c.plating?.comment ?? '')
  const [hours, setHours] = useState<number>(c.incubation?.hours ?? 24)
  const send = (body: Parameters<typeof move.mutate>[0]['body'], done: string) => move.mutate({ id: r.id, body }, { onSuccess: () => notifySaved(done), onError: (e) => showApiError(e) })
  const setCount = (n: number) => setPlates((list) => Array.from({ length: n }, (_, i) => list[i] ?? { no: `${r.sampleNo ?? ''}-${i + 1}`, media: MEDIA[i] ?? '' }))

  return (
    <Stack gap="md">
      <Card withBorder radius="md">
        <Group justify="space-between" align="flex-start">
          <div>
            <Text fw={600}>{r.patient.name}</Text>
            <Text size="sm" c="dimmed">
              {r.patient.ageText} / {r.patient.gender} · {r.patient.uhid} · Visit {r.visitNo}
            </Text>
            <Group gap={6} mt={4}>
              <Vial container={r.container} />
              <Text size="sm">
                <b>{r.testName}</b> · Sample <span style={{ fontFamily: 'monospace' }}>{r.sampleNo}</span>
              </Text>
            </Group>
            <Text size="xs" c="dimmed">
              {r.collectedAt ? `Collected ${formatDateTime(r.collectedAt)}` : ''}
              {r.receivedAt ? ` · received ${formatDateTime(r.receivedAt)}` : ''}
            </Text>
          </div>
          <Stack gap={4} align="flex-end">
            <Badge variant="light" color={CULTURE_STAGES[c.stage].color} size="lg">
              {CULTURE_STAGES[c.stage].label}
            </Badge>
            {c.stageAt && (
              <Text size="xs" c="dimmed">
                {c.stageByName}, {formatDateTime(c.stageAt)}
              </Text>
            )}
          </Stack>
        </Group>
        {r.status === 'entered' && (
          <Alert mt="sm" variant="light" color="blue">
            Result entered{r.enteredByName ? ` by ${r.enteredByName}` : ''}; waiting for approval.
          </Alert>
        )}
        <Group mt="sm">
          <Button variant="light" rightSection={<IconArrowRight size={16} />} onClick={() => navigate(`/lab/results/${r.visitId}`)}>
            Enter result
          </Button>
        </Group>
      </Card>

      <Card withBorder radius="md">
        <Group gap={6} mb="xs">
          <IconMicroscope size={18} />
          <Text fw={600}>Microscopy</Text>
        </Group>
        <Grid gap="sm">
          <Grid.Col span={12}>
            <Autocomplete label="Gram stain" data={GRAM} value={m.gramStain} onChange={(v) => setM({ ...m, gramStain: v })} readOnly={!canEdit} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Autocomplete label="Pus cells" data={CELLS} value={m.pusCells} onChange={(v) => setM({ ...m, pusCells: v })} readOnly={!canEdit} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Autocomplete label="Epithelial cells" data={CELLS} value={m.epithelialCells} onChange={(v) => setM({ ...m, epithelialCells: v })} readOnly={!canEdit} />
          </Grid.Col>
          <Grid.Col span={4}>
            <Autocomplete label="RBC" data={CELLS} value={m.rbc} onChange={(v) => setM({ ...m, rbc: v })} readOnly={!canEdit} />
          </Grid.Col>
          <Grid.Col span={12}>
            <TextInput label="Other findings" value={m.other} onChange={(e) => setM({ ...m, other: e.currentTarget.value })} readOnly={!canEdit} />
          </Grid.Col>
        </Grid>
        {canEdit && (
          <Group justify="flex-end" mt="sm">
            <Button loading={move.isPending} onClick={() => send({ stage: 'microscopy', microscopy: m }, 'Microscopy saved.')}>
              Save microscopy
            </Button>
          </Group>
        )}
      </Card>

      <Card withBorder radius="md">
        <Group gap={6} mb="xs">
          <IconFlask size={18} />
          <Text fw={600}>Plating</Text>
        </Group>
        <Select
          label="No. of plates"
          w={140}
          data={['1', '2', '3', '4', '5', '6']}
          value={String(plates.length)}
          onChange={(v) => setCount(Number(v) || 1)}
          allowDeselect={false}
          disabled={!canEdit}
        />
        <Table mt="xs" verticalSpacing={4}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={60}>#</Table.Th>
              <Table.Th>Plate no.</Table.Th>
              <Table.Th>Media</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {plates.map((p, i) => (
              <Table.Tr key={i}>
                <Table.Td>{i + 1}</Table.Td>
                <Table.Td>
                  <TextInput
                    size="xs"
                    value={p.no}
                    onChange={(e) => setPlates((l) => l.map((x, j) => (j === i ? { ...x, no: e.currentTarget.value } : x)))}
                    readOnly={!canEdit}
                    aria-label={`Plate ${i + 1} number`}
                  />
                </Table.Td>
                <Table.Td>
                  <Autocomplete
                    size="xs"
                    data={MEDIA}
                    value={p.media}
                    onChange={(v) => setPlates((l) => l.map((x, j) => (j === i ? { ...x, media: v } : x)))}
                    readOnly={!canEdit}
                    aria-label={`Plate ${i + 1} media`}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <TextInput mt="xs" label="Plating comment" value={plateComment} onChange={(e) => setPlateComment(e.currentTarget.value)} readOnly={!canEdit} />
        {canEdit && (
          <Group justify="flex-end" mt="sm">
            <Button
              loading={move.isPending}
              disabled={plates.some((p) => !p.no.trim())}
              onClick={() =>
                send({ stage: 'plating', plating: { plates: plates.map((p) => ({ no: p.no.trim(), media: p.media.trim() || null })), comment: plateComment.trim() || null } }, 'Plating saved.')
              }
            >
              Save plating
            </Button>
          </Group>
        )}
      </Card>

      <Card withBorder radius="md">
        <Group gap={6} mb="xs">
          <IconTemperature size={18} />
          <Text fw={600}>Incubation</Text>
        </Group>
        {c.incubation && (
          <Text size="sm" mb="xs">
            Started {formatDateTime(c.incubation.startedAt)} for {c.incubation.hours} hours.
          </Text>
        )}
        <Group align="flex-end">
          <NumberInput label="Hours" w={120} min={1} max={336} value={hours} onChange={(v) => setHours(Number(v) || 24)} readOnly={!canEdit} />
          <Group gap={4}>
            {HOURS.map((h) => (
              <Button key={h} size="compact-xs" variant={h === hours ? 'filled' : 'default'} onClick={() => setHours(h)} disabled={!canEdit}>
                {h} h
              </Button>
            ))}
          </Group>
        </Group>
        {canEdit && (
          <Group justify="flex-end" mt="sm">
            <Button loading={move.isPending} onClick={() => send({ stage: 'incubation', incubationHours: hours }, c.incubation ? 'Incubation updated.' : 'Incubation started.')}>
              {c.incubation ? 'Update incubation' : 'Start incubation'}
            </Button>
          </Group>
        )}
      </Card>
    </Stack>
  )
}

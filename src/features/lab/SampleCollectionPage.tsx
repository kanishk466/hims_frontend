import { Alert, Badge, Button, Card, Checkbox, Grid, Group, Modal, SegmentedControl, Stack, Table, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconBarcode, IconDroplet, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import type { LabSample, LabVisitRow } from '@/types/lab'
import { labelsUrl } from './lib'
import { useCollect, useCollectionList } from './queries'
import { LabFilters, LabStatusBadge, PatientCell, SectionName, Vial } from './shared'
import { useSplitPanes } from '@/lib/useSplitPanes'

/**
 * Laboratory (14-Dec): Sample collection. Paid tests (emergencies at once) wait here; the
 * collector takes the samples — one barcode per container — and prints the labels.
 */
export function SampleCollectionPage() {
  // Each pane scrolls on its own on a wide screen.
  const { ref: panesRef, pane } = useSplitPanes()
  const [mode, setMode] = useState<'pending' | 'collected'>('pending')
  const [range, setRange] = useState({ from: todayIST(), to: todayIST() })
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 250)
  const { data: rows, isFetching } = useCollectionList({ status: mode, section: section ?? undefined, q: debounced || undefined, ...(mode === 'collected' ? range : {}) })
  const [pickedVisit, setPickedVisit] = useState<string | null>(null)
  const picked = rows?.find((r) => r.visitId === pickedVisit) ?? null
  const [done, setDone] = useState<LabSample[] | null>(null)

  return (
    <Stack gap="lg">
      <PageHeader title="Sample collection" meta={rows ? `${rows.length} patient${rows.length === 1 ? '' : 's'}` : undefined} />
      <Card withBorder radius="md">
        <LabFilters range={mode === 'collected' ? range : undefined} onRange={setRange} section={section} onSection={setSection} q={q} onQ={setQ}>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Show
            </Text>
            <SegmentedControl
              value={mode}
              onChange={(v) => {
                setMode(v as typeof mode)
                setPickedVisit(null)
              }}
              data={[
                { value: 'pending', label: 'Waiting for sample' },
                { value: 'collected', label: 'Collected' },
              ]}
            />
          </Stack>
        </LabFilters>
      </Card>
      <Grid ref={panesRef} gap="lg">
        <Grid.Col style={pane} span={{ base: 12, md: 5 }}>
          <Card withBorder radius="md" p={0}>
            <Table highlightOnHover verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Doctor</Table.Th>
                  <Table.Th>Tests</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(rows ?? []).map((r) => (
                  <Table.Tr
                    key={r.visitId}
                    onClick={() => setPickedVisit(r.visitId)}
                    style={{ cursor: 'pointer', background: r.visitId === pickedVisit ? 'var(--mantine-color-teal-light)' : undefined }}
                    aria-label={`Open ${r.patient.name}`}
                  >
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        <PatientCell p={r.patient} />
                        {r.emergency && (
                          <Badge color="red" size="sm">
                            Emergency
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{r.doctorName ?? 'SELF'}</Text>
                      <Text size="xs" c="dimmed">
                        {r.visitNo}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4}>
                        {[...new Set(r.requests.map((x) => x.container))].map((c) => (
                          <Vial key={c} container={c} />
                        ))}
                        <Text size="sm">{r.requests.length}</Text>
                        {r.requests.some((x) => x.recollect > 0 && x.status === 'pending') && (
                          <Badge size="xs" color="pink">
                            Recollect
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {!rows?.length && !isFetching && (
                  <Table.Tr>
                    <Table.Td colSpan={3}>
                      <Text c="dimmed" ta="center" py="md" size="sm">
                        {mode === 'pending' ? 'No paid tests waiting for a sample.' : 'No samples collected in these dates.'}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Card>
        </Grid.Col>
        <Grid.Col style={pane} span={{ base: 12, md: 7 }}>
          {picked ? (
            <Tests key={picked.visitId} row={picked} collectedMode={mode === 'collected'} onCollected={setDone} />
          ) : (
            <Card withBorder radius="md">
              <Text c="dimmed" ta="center" py="xl" size="sm">
                Pick a patient on the left.
              </Text>
            </Card>
          )}
        </Grid.Col>
      </Grid>
      <CollectedModal samples={done} onClose={() => setDone(null)} />
    </Stack>
  )
}

function Tests({ row, collectedMode, onCollected }: { row: LabVisitRow; collectedMode: boolean; onCollected: (s: LabSample[]) => void }) {
  const canCollect = useCan('lab.collection.create')
  const canPrint = useCan('lab.collection.print')
  const [checked, setChecked] = useState<string[]>(() => (collectedMode ? [] : row.requests.map((r) => r.id)))
  const collect = useCollect()
  const toggle = (id: string) => setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const sampleIds = [...new Set(row.requests.map((r) => r.sampleId).filter((x): x is string => !!x))]
  return (
    <Card withBorder radius="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <div>
            <Text fw={600}>{row.patient.name}</Text>
            <Text size="xs" c="dimmed">
              {row.patient.uhid} · {row.patient.ageText} / {row.patient.gender} · {row.visitNo} · {row.doctorName ?? 'SELF'}
            </Text>
          </div>
          {collectedMode && canPrint && sampleIds.length > 0 && (
            <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={labelsUrl(sampleIds)}>
              Reprint labels
            </Button>
          )}
        </Group>
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              {!collectedMode && <Table.Th w={36} />}
              <Table.Th>Test</Table.Th>
              <Table.Th>Section</Table.Th>
              <Table.Th>Container</Table.Th>
              <Table.Th>{collectedMode ? 'Sample no.' : 'Status'}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {row.requests.map((r) => (
              <Table.Tr key={r.id}>
                {!collectedMode && (
                  <Table.Td>
                    <Checkbox checked={checked.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Collect ${r.testName}`} />
                  </Table.Td>
                )}
                <Table.Td>
                  <Text size="sm">{r.testName}</Text>
                  {r.recollect > 0 && r.status === 'pending' && (
                    <Text size="xs" c="pink">
                      Recollect: {r.rejectReason}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <SectionName code={r.section} />
                </Table.Td>
                <Table.Td>
                  <Vial container={r.container} withLabel />
                </Table.Td>
                <Table.Td>
                  {collectedMode ? (
                    <div>
                      <Text size="sm" ff="monospace">
                        {r.sampleNo}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {r.collectedAt ? formatDateTime(r.collectedAt) : ''}
                      </Text>
                    </div>
                  ) : (
                    <LabStatusBadge status={r.status} />
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {!collectedMode && canCollect && (
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              Tests in the same container share one sample and one barcode.
            </Text>
            <Button
              leftSection={<IconDroplet size={16} />}
              disabled={!checked.length}
              loading={collect.isPending}
              onClick={() => collect.mutate(checked, { onSuccess: (s) => onCollected(s), onError: (e) => showApiError(e) })}
            >
              Collect ({checked.length})
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  )
}

function CollectedModal({ samples, onClose }: { samples: LabSample[] | null; onClose: () => void }) {
  const canPrint = useCan('lab.collection.print')
  return (
    <Modal opened={!!samples} onClose={onClose} title="Samples collected" size="lg">
      {samples && (
        <Stack gap="sm">
          <Alert color="teal" variant="light" icon={<IconBarcode size={18} />}>
            Stick a label on each container before sending it to the lab.
          </Alert>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Sample no.</Table.Th>
                <Table.Th>Container</Table.Th>
                <Table.Th>Tests</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {samples.map((s) => (
                <Table.Tr key={s.id}>
                  <Table.Td ff="monospace">{s.sampleNo}</Table.Td>
                  <Table.Td>
                    <Vial container={s.container} withLabel />
                  </Table.Td>
                  <Table.Td>{s.tests.map((t) => t.testName).join(', ')}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Close
            </Button>
            {canPrint && (
              <Button leftSection={<IconPrinter size={16} />} component="a" href={labelsUrl(samples.map((s) => s.id))}>
                Print labels
              </Button>
            )}
          </Group>
        </Stack>
      )}
    </Modal>
  )
}

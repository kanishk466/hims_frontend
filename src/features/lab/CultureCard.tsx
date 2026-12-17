import { ActionIcon, Alert, Autocomplete, Badge, Button, Card, Group, Modal, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconCheck, IconDeviceFloppy, IconFileDescription, IconHandStop, IconPlayerPlay, IconPlus, IconRotate, IconTrash } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { ReasonModal } from '@/features/pharmacy/PurchaseRequestsPage'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { CULTURE_STAGES, SENSITIVITY_LABELS, type LabRequestDetail, type MicroItem, type Sensitivity } from '@/types/lab'
import { useApprove, useCulturePrelim, useHold, useMicroItems, useSaveCulture, useSendBack } from './queries'
import { LabStatusBadge, SectionName, TatBadge, Vial } from './shared'

const COLONY_COUNTS = ['> 10^5 CFU/mL', '10^4 – 10^5 CFU/mL', '< 10^4 CFU/mL', 'Heavy growth', 'Moderate growth', 'Scanty growth']
const NO_GROWTH = ['No growth after 48 hours of aerobic incubation at 37 °C.', 'No growth after 5 days of incubation.', 'No pathogen isolated; normal flora only.']
const PRELIMS = ['No growth at 24 hours; final report at 48 hours.', 'Growth seen at 24 hours; identification and sensitivity to follow.', 'Gram stain reported; culture in progress.']

interface AbRow {
  antibioticId: string
  result: Sensitivity | null
  mic: string
}
interface IsolateForm {
  organismId: string | null
  colonyCount: string
  comment: string
  antibiotics: AbRow[]
}

/** The organism's mapped antibiotics, keeping what was already entered. */
function panelFor(org: MicroItem | undefined, current: AbRow[]): AbRow[] {
  const keep = new Map(current.map((a) => [a.antibioticId, a]))
  const ids = [...(org?.antibioticIds ?? []), ...current.map((a) => a.antibioticId).filter((id) => !org?.antibioticIds.includes(id))]
  return ids.map((id) => keep.get(id) ?? { antibioticId: id, result: null, mic: '' })
}

/**
 * Microbiology (17-Dec): the culture result of one test — no growth, or the organisms grown with
 * the sensitivity (S / I / R and MIC) of their mapped antibiotics; preliminary report while it
 * grows; approval like every lab result.
 */
export function CultureCard({ r }: { r: LabRequestDetail }) {
  const canEnter = useCan('lab.results.create')
  const canApprove = useCan('lab.results.approve')
  const { data: micro } = useMicroItems()
  const save = useSaveCulture()
  const approve = useApprove()
  const sendBack = useSendBack()
  const hold = useHold()
  const c = r.culture
  const [growth, setGrowth] = useState<'growth' | 'noGrowth'>(c?.growth ?? 'growth')
  const [noGrowthText, setNoGrowthText] = useState(c?.noGrowthText ?? NO_GROWTH[0]!)
  const [isolates, setIsolates] = useState<IsolateForm[]>(() =>
    (c?.isolates ?? []).map((i) => ({
      organismId: i.organismId,
      colonyCount: i.colonyCount ?? '',
      comment: i.comment ?? '',
      antibiotics: i.antibiotics.map((a) => ({ antibioticId: a.antibioticId, result: a.result, mic: a.mic ?? '' })),
    })),
  )
  const [comment, setComment] = useState(r.comment ?? '')
  const [dirty, setDirty] = useState(false)
  const [backing, setBacking] = useState(false)
  const [prelimOpen, setPrelimOpen] = useState(false)
  const editable = canEnter && (r.status === 'received' || r.status === 'entered')
  const approved = r.status === 'approved'

  const byId = useMemo(() => new Map((micro ?? []).map((m) => [m.id, m])), [micro])
  const organisms = (micro ?? []).filter((m) => m.kind === 'organism' && m.active)
  const antibiotics = (micro ?? []).filter((m) => m.kind === 'antibiotic' && m.active)
  const groups = (micro ?? []).filter((m) => m.kind === 'antibioticGroup')
  const groupOf = (abId: string) => groups.find((g) => g.antibioticIds.includes(abId))?.name ?? 'Others'

  const change = (i: number, f: (x: IsolateForm) => IsolateForm) => {
    setIsolates((list) => list.map((x, j) => (j === i ? f(x) : x)))
    setDirty(true)
  }
  const doSave = () =>
    save.mutate(
      {
        id: r.id,
        body: {
          growth,
          noGrowthText: growth === 'noGrowth' ? noGrowthText : null,
          isolates:
            growth === 'growth'
              ? isolates
                  .filter((i) => i.organismId)
                  .map((i) => ({
                    organismId: i.organismId!,
                    colonyCount: i.colonyCount || null,
                    comment: i.comment || null,
                    antibiotics: i.antibiotics.map((a) => ({ antibioticId: a.antibioticId, result: a.result, mic: a.mic || null })),
                  }))
              : [],
          comment: comment.trim() || null,
        },
      },
      {
        onSuccess: () => {
          notifySaved(`${r.testName}: culture result saved.`)
          setDirty(false)
        },
        onError: (e) => showApiError(e),
      },
    )

  return (
    <Card withBorder radius="md" data-testid={`lab-test-${r.testName}`}>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <div>
            <Group gap={8}>
              <Text fw={600}>{r.testName}</Text>
              <LabStatusBadge status={r.status} hold={r.hold} />
              {c && !approved && (
                <Badge variant="light" color={CULTURE_STAGES[c.stage].color}>
                  {CULTURE_STAGES[c.stage].label}
                </Badge>
              )}
              <TatBadge due={r.tatDue} done={r.approvedAt} />
            </Group>
            <Group gap={6} mt={2}>
              <Vial container={r.container} />
              <Text size="xs" c="dimmed">
                <SectionName code={r.section} /> · Sample {r.sampleNo ?? '—'}
                {r.receivedAt ? ` · received ${formatDateTime(r.receivedAt)}` : ''}
              </Text>
            </Group>
          </div>
          <Group gap="xs">
            {canApprove && (r.status === 'received' || r.status === 'entered') && (
              <Button variant="light" leftSection={<IconFileDescription size={16} />} onClick={() => setPrelimOpen(true)}>
                Preliminary report
              </Button>
            )}
            {editable && (
              <Button variant={dirty || r.status === 'received' ? 'filled' : 'default'} leftSection={<IconDeviceFloppy size={16} />} loading={save.isPending} onClick={doSave}>
                Save
              </Button>
            )}
            {canApprove && r.status === 'entered' && (
              <>
                <Button
                  color="teal"
                  leftSection={<IconCheck size={16} />}
                  disabled={r.hold || dirty}
                  title={dirty ? 'Save first' : r.hold ? 'On hold' : undefined}
                  loading={approve.isPending}
                  onClick={() => approve.mutate([r.id], { onSuccess: () => notifySaved(`${r.testName} approved.`), onError: (e) => showApiError(e) })}
                >
                  Approve
                </Button>
                <Button variant="default" color="red" leftSection={<IconRotate size={16} />} onClick={() => setBacking(true)}>
                  Not approve
                </Button>
              </>
            )}
            {canApprove && (r.status === 'entered' || r.status === 'received') && (
              <Button
                variant="light"
                color="yellow"
                leftSection={r.hold ? <IconPlayerPlay size={16} /> : <IconHandStop size={16} />}
                loading={hold.isPending}
                onClick={() => hold.mutate({ id: r.id, hold: !r.hold }, { onError: (e) => showApiError(e) })}
              >
                {r.hold ? 'Release' : 'Hold'}
              </Button>
            )}
            {canApprove && approved && (
              <Button variant="default" color="red" leftSection={<IconRotate size={16} />} onClick={() => setBacking(true)}>
                Unapprove
              </Button>
            )}
          </Group>
        </Group>

        {r.returnReason && r.status === 'received' && (
          <Alert color="pink" variant="light" title="Sent back by the pathologist">
            {r.returnReason}
          </Alert>
        )}
        {approved && (
          <Text size="xs" c="teal">
            Approved by {r.approvedByName}
            {r.approvedByDesignation ? ` (${r.approvedByDesignation})` : ''}, {r.approvedAt ? formatDateTime(r.approvedAt) : ''}
          </Text>
        )}

        {/* What the bench did: microscopy, plates, incubation. */}
        {c && (c.microscopy || c.plating || c.incubation) && (
          <Card withBorder radius="sm" p="xs" bg="var(--mantine-color-gray-0)">
            <Stack gap={2}>
              {c.microscopy && (
                <Text size="sm">
                  <b>Microscopy:</b>{' '}
                  {[
                    c.microscopy.gramStain && `Gram stain: ${c.microscopy.gramStain}`,
                    c.microscopy.pusCells && `Pus cells ${c.microscopy.pusCells}`,
                    c.microscopy.epithelialCells && `Epithelial cells ${c.microscopy.epithelialCells}`,
                    c.microscopy.rbc && `RBC ${c.microscopy.rbc}`,
                    c.microscopy.other,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              )}
              {c.plating && (
                <Text size="sm">
                  <b>Plates:</b> {c.plating.plates.map((p) => `${p.no}${p.media ? ` (${p.media})` : ''}`).join(', ')}
                  {c.plating.comment ? ` · ${c.plating.comment}` : ''}
                </Text>
              )}
              {c.incubation && (
                <Text size="sm">
                  <b>Incubation:</b> from {formatDateTime(c.incubation.startedAt)}, {c.incubation.hours} hours
                </Text>
              )}
            </Stack>
          </Card>
        )}
        {!approved && (
          <Text size="xs">
            <Link to="/lab/culture">Culture bench</Link> — microscopy, plating and incubation.
          </Text>
        )}
        {c?.prelim && (
          <Alert variant="light" color="blue" title={`Preliminary report · ${c.prelim.byName}, ${formatDateTime(c.prelim.at)}`}>
            {c.prelim.text}
          </Alert>
        )}

        <SegmentedControl
          value={growth}
          onChange={(v) => {
            setGrowth(v as typeof growth)
            setDirty(true)
          }}
          data={[
            { value: 'growth', label: 'Growth' },
            { value: 'noGrowth', label: 'No growth' },
          ]}
          disabled={!editable}
          w={260}
          aria-label="Growth"
        />
        {growth === 'noGrowth' ? (
          <Autocomplete label="Result" data={NO_GROWTH} value={noGrowthText} onChange={(v) => (setNoGrowthText(v), setDirty(true))} readOnly={!editable} />
        ) : (
          <Stack gap="sm">
            {isolates.map((iso, i) => {
              const org = iso.organismId ? byId.get(iso.organismId) : undefined
              const missing = antibiotics.filter((a) => !iso.antibiotics.some((x) => x.antibioticId === a.id))
              const rows = [...iso.antibiotics].sort((a, b) => groupOf(a.antibioticId).localeCompare(groupOf(b.antibioticId)))
              return (
                <Card key={i} withBorder radius="sm" p="sm">
                  <Group align="flex-end" gap="sm" mb="xs">
                    <Select
                      label={`Organism ${i + 1}`}
                      withAsterisk
                      searchable
                      w={300}
                      data={organisms.filter((o) => o.id === iso.organismId || !isolates.some((x) => x.organismId === o.id)).map((o) => ({ value: o.id, label: o.name }))}
                      value={iso.organismId}
                      onChange={(v) =>
                        change(i, (x) => ({
                          ...x,
                          organismId: v,
                          antibiotics: panelFor(
                            v ? byId.get(v) : undefined,
                            x.antibiotics.filter((a) => a.result || a.mic),
                          ),
                        }))
                      }
                      readOnly={!editable}
                      aria-label={`Organism ${i + 1}`}
                    />
                    <Autocomplete label="Colony count" w={220} data={COLONY_COUNTS} value={iso.colonyCount} onChange={(v) => change(i, (x) => ({ ...x, colonyCount: v }))} readOnly={!editable} />
                    <TextInput label="Comment" style={{ flex: 1 }} value={iso.comment} onChange={(e) => change(i, (x) => ({ ...x, comment: e.currentTarget.value }))} readOnly={!editable} />
                    {editable && (
                      <ActionIcon variant="subtle" color="red" mb={4} aria-label={`Remove organism ${i + 1}`} onClick={() => (setIsolates((l) => l.filter((_, j) => j !== i)), setDirty(true))}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    )}
                  </Group>
                  {org && (
                    <>
                      <Table withTableBorder verticalSpacing={3} fz="sm" aria-label={`Sensitivity of ${org.name}`}>
                        <Table.Thead>
                          <Table.Tr>
                            <Table.Th>Antibiotic</Table.Th>
                            <Table.Th>Group</Table.Th>
                            <Table.Th>Result</Table.Th>
                            <Table.Th w={130}>MIC (µg/mL)</Table.Th>
                          </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                          {rows.map((a) => {
                            const name = byId.get(a.antibioticId)?.name ?? 'Antibiotic'
                            const set = (patch: Partial<AbRow>) => change(i, (x) => ({ ...x, antibiotics: x.antibiotics.map((y) => (y.antibioticId === a.antibioticId ? { ...y, ...patch } : y)) }))
                            return (
                              <Table.Tr key={a.antibioticId}>
                                <Table.Td>{name}</Table.Td>
                                <Table.Td>
                                  <Text size="xs" c="dimmed">
                                    {groupOf(a.antibioticId)}
                                  </Text>
                                </Table.Td>
                                <Table.Td>
                                  <SegmentedControl
                                    size="xs"
                                    value={a.result ?? ''}
                                    onChange={(v) => set({ result: (v || null) as Sensitivity | null })}
                                    data={[
                                      { value: 'S', label: 'S' },
                                      { value: 'I', label: 'I' },
                                      { value: 'R', label: 'R' },
                                      { value: '', label: '—' },
                                    ]}
                                    color={a.result === 'R' ? 'red' : a.result === 'I' ? 'yellow' : a.result === 'S' ? 'teal' : 'gray'}
                                    disabled={!editable}
                                    aria-label={`${name} result`}
                                  />
                                </Table.Td>
                                <Table.Td>
                                  <TextInput size="xs" value={a.mic} onChange={(e) => set({ mic: e.currentTarget.value })} readOnly={!editable} aria-label={`${name} MIC`} />
                                </Table.Td>
                              </Table.Tr>
                            )
                          })}
                        </Table.Tbody>
                      </Table>
                      {editable && missing.length > 0 && (
                        <Select
                          mt="xs"
                          w={300}
                          size="xs"
                          placeholder="Add another antibiotic"
                          searchable
                          data={missing.map((a) => ({ value: a.id, label: a.name }))}
                          value={null}
                          onChange={(v) => v && change(i, (x) => ({ ...x, antibiotics: [...x.antibiotics, { antibioticId: v, result: null, mic: '' }] }))}
                          aria-label={`Add antibiotic to organism ${i + 1}`}
                        />
                      )}
                      <Text size="xs" c="dimmed" mt={4}>
                        {SENSITIVITY_LABELS.S} · {SENSITIVITY_LABELS.I} · {SENSITIVITY_LABELS.R}. Antibiotics left at “—” without an MIC are not reported.
                      </Text>
                    </>
                  )}
                </Card>
              )
            })}
            {editable && isolates.length < 5 && (
              <Group>
                <Button
                  variant="light"
                  leftSection={<IconPlus size={16} />}
                  onClick={() => (setIsolates((l) => [...l, { organismId: null, colonyCount: '', comment: '', antibiotics: [] }]), setDirty(true))}
                >
                  Add organism
                </Button>
              </Group>
            )}
          </Stack>
        )}
        <Textarea label="Comment on the report" autosize minRows={1} value={comment} onChange={(e) => (setComment(e.currentTarget.value), setDirty(true))} readOnly={!editable} />
        {r.enteredByName && (
          <Text size="xs" c="dimmed">
            Entered by {r.enteredByName}
            {r.enteredAt ? `, ${formatDateTime(r.enteredAt)}` : ''}
          </Text>
        )}
      </Stack>
      {backing && (
        <ReasonModal
          title={approved ? `Unapprove ${r.testName}` : `Send ${r.testName} back to the technician`}
          loading={sendBack.isPending}
          onClose={() => setBacking(false)}
          onDone={(reason) =>
            sendBack.mutate(
              { id: r.id, reason },
              {
                onSuccess: () => {
                  notifySaved(approved ? 'Unapproved; the result can be corrected now.' : 'Sent back to the technician.')
                  setBacking(false)
                },
                onError: (e) => showApiError(e),
              },
            )
          }
        />
      )}
      {prelimOpen && <PrelimModal r={r} onClose={() => setPrelimOpen(false)} />}
    </Card>
  )
}

function PrelimModal({ r, onClose }: { r: LabRequestDetail; onClose: () => void }) {
  const [text, setText] = useState(r.culture?.prelim?.text ?? PRELIMS[0]!)
  const prelim = useCulturePrelim()
  return (
    <Modal opened onClose={onClose} title={`Preliminary report — ${r.testName}`}>
      <Stack gap="sm">
        <Text size="sm">The doctor sees this until the final report is approved.</Text>
        <Group gap={6}>
          {PRELIMS.map((p) => (
            <Button key={p} size="compact-xs" variant="default" onClick={() => setText(p)}>
              {p.split(';')[0]}
            </Button>
          ))}
        </Group>
        <Textarea label="Preliminary report" withAsterisk autosize minRows={3} maxLength={1000} value={text} onChange={(e) => setText(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!text.trim()}
            loading={prelim.isPending}
            onClick={() =>
              prelim.mutate(
                { id: r.id, text: text.trim() },
                {
                  onSuccess: () => {
                    notifySaved('Preliminary report issued.')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Issue preliminary report
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

import { LineChart } from '@mantine/charts'
import { ActionIcon, Alert, Autocomplete, Badge, Button, Card, Center, Group, Loader, Menu, Modal, Popover, Stack, Table, Text, TextInput, Textarea, Tooltip } from '@mantine/core'
import { IconArrowLeft, IconChartLine, IconCheck, IconCpu, IconDeviceFloppy, IconHandStop, IconHistory, IconMessage, IconPlayerPlay, IconPrinter, IconRotate } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import { ReasonModal } from '@/features/pharmacy/PurchaseRequestsPage'
import type { LabAmendment, LabParamDef, LabRequestDetail } from '@/types/lab'
import { CultureCard } from './CultureCard'
import { amendmentCounts, flagOf, lastValues, trendPoints, withCalculated } from './lib'
import { useApprove, useHold, useLabLists, useLabVisit, useSaveResult, useSendBack } from './queries'
import { FlagBadge, LabStatusBadge, SectionName, TatBadge, Vial } from './shared'

/**
 * Laboratory (14-Dec): Result entry for one visit — every test of the patient on one screen.
 * The technician fills values (flags and calculated values appear as they type); the
 * pathologist approves, holds or sends back.
 */
export function ResultEntryPage() {
  const { visitId } = useParams() as { visitId: string }
  const navigate = useNavigate()
  const { data: v, isPending, error } = useLabVisit(visitId)
  const approve = useApprove()
  const canApprove = useCan('lab.results.approve')
  const canPrint = useCan('lab.results.print')
  if (isPending)
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  if (error || !v) return <Alert color="red">{error?.message ?? 'Not found.'}</Alert>
  const toApprove = v.requests.filter((r) => r.status === 'entered' && !r.hold)
  const anyApproved = v.requests.some((r) => r.status === 'approved')
  const ordered = [...v.requests].sort((a, b) => a.printOrder - b.printOrder)
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="sm" wrap="nowrap">
          <ActionIcon variant="subtle" onClick={() => navigate('/lab/results')} aria-label="Back to the worklist">
            <IconArrowLeft size={18} />
          </ActionIcon>
          <div>
            <Group gap={8}>
              <Text fw={700} fz="h3">
                {v.patient.name}
              </Text>
              {v.emergency && <Badge color="red">Emergency</Badge>}
            </Group>
            <Text size="sm" c="dimmed">
              {v.patient.uhid} · {v.patient.ageText} / {v.patient.gender} · {v.visitNo} · {formatDay(v.date)} · {v.doctorName ?? 'SELF'}
            </Text>
          </div>
        </Group>
        <Group gap="xs">
          {canPrint && anyApproved && (
            <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={`/print/lab-report/${v.visitId}?back=${encodeURIComponent(`/lab/results/${v.visitId}`)}`}>
              Print report
            </Button>
          )}
          {canApprove && toApprove.length > 1 && (
            <Button
              color="teal"
              leftSection={<IconCheck size={16} />}
              loading={approve.isPending}
              onClick={() =>
                approve.mutate(
                  toApprove.map((r) => r.id),
                  { onSuccess: (r) => notifySaved(`Approved ${r.approved} tests.`), onError: (e) => showApiError(e) },
                )
              }
            >
              Approve all ({toApprove.length})
            </Button>
          )}
        </Group>
      </Group>
      {ordered.map((r) =>
        // Microbiology (17-Dec): a culture has its own card (organisms and sensitivity).
        r.reportType === 'culture' ? <CultureCard key={`${r.id}-${r.status}-${r.enteredAt ?? ''}`} r={r} /> : <TestCard key={`${r.id}-${r.status}-${r.enteredAt ?? ''}`} r={r} />,
      )}
      {!v.requests.length && <Alert color="gray">No lab tests on this visit yet.</Alert>}
    </Stack>
  )
}

function initialValues(r: LabRequestDetail): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of r.rows) if (row.parameterId) out[row.parameterId] = row.value ?? ''
  return out
}

function TestCard({ r }: { r: LabRequestDetail }) {
  const canEnter = useCan('lab.results.create')
  const canApprove = useCan('lab.results.approve')
  const { data: lists } = useLabLists()
  const save = useSaveResult()
  const approve = useApprove()
  const sendBack = useSendBack()
  const hold = useHold()
  const [typed, setTyped] = useState<Record<string, string>>(() => initialValues(r))
  const [comments, setComments] = useState<Record<string, string>>(() => Object.fromEntries(r.rows.filter((x) => x.parameterId).map((x) => [x.parameterId!, x.comment ?? ''])))
  const [textReport, setTextReport] = useState(r.textReport ?? r.template ?? '')
  const [comment, setComment] = useState(r.comment ?? '')
  const [backing, setBacking] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [trendOf, setTrendOf] = useState<LabParamDef | null>(null)
  const editable = canEnter && (r.status === 'received' || r.status === 'entered')
  const values = useMemo(() => withCalculated(r.params, typed), [r.params, typed])
  // Approving with results left blank is allowed (not every parameter is always done), but the approver is told.
  const blankCount = r.reportType === 'values' ? r.params.filter((p) => !p.formula && !(values[p.id] ?? '').trim()).length : 0
  const byId = new Map(r.params.map((p) => [p.id, p]))
  const amended = amendmentCounts(r.amendments)
  // 17-Dec: analyzer readings that differ from what is typed, ready to copy in.
  const machineToUse = editable ? r.params.filter((p) => !p.formula && p.machine && p.machine.value !== (typed[p.id] ?? '')) : []
  const copyMachine = (list: LabParamDef[]) => {
    setTyped((t) => ({ ...t, ...Object.fromEntries(list.map((p) => [p.id, p.machine!.value])) }))
    setDirty(true)
  }
  const set = (id: string, v: string) => {
    setTyped((t) => ({ ...t, [id]: v }))
    setDirty(true)
  }
  /** A short key ("N") becomes its answer ("Negative") when the field is left. */
  const expand = (p: LabParamDef) => {
    const raw = typed[p.id]?.trim()
    const hit = raw ? p.options.find((o) => o.key.toLowerCase() === raw.toLowerCase()) : undefined
    if (hit) set(p.id, hit.value)
  }
  const doSave = () =>
    save.mutate(
      {
        id: r.id,
        body: {
          values: r.params.filter((p) => !p.formula).map((p) => ({ parameterId: p.id, value: typed[p.id]?.trim() || null, comment: comments[p.id]?.trim() || null })),
          textReport: r.reportType === 'text' ? textReport : null,
          comment: comment.trim() || null,
        },
      },
      {
        onSuccess: () => {
          notifySaved(`${r.testName}: results saved.`)
          setDirty(false)
        },
        onError: (e) => showApiError(e),
      },
    )
  const approved = r.status === 'approved'

  return (
    <Card withBorder radius="md" data-testid={`lab-test-${r.testName}`}>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <div>
            <Group gap={8}>
              <Text fw={600}>{r.testName}</Text>
              <LabStatusBadge status={r.status} hold={r.hold} />
              <TatBadge due={r.tatDue} done={r.approvedAt} />
              {!!r.amendments?.length && (
                <Badge color="grape" variant="light" leftSection={<IconHistory size={12} />}>
                  Amended {r.amendments.length}×
                </Badge>
              )}
            </Group>
            <Group gap={6} mt={2}>
              <Vial container={r.container} />
              <Text size="xs" c="dimmed">
                <SectionName code={r.section} /> · Sample {r.sampleNo ?? '—'}
                {r.receivedAt ? ` · received ${formatDateTime(r.receivedAt)}` : ''}
                {r.method ? ` · ${r.method}` : ''}
              </Text>
            </Group>
          </div>
          <Group gap="xs">
            {machineToUse.length > 0 && (
              <Button variant="light" leftSection={<IconCpu size={16} />} onClick={() => copyMachine(machineToUse)}>
                Use machine values ({machineToUse.length})
              </Button>
            )}
            {editable && (
              <Button variant={dirty || r.status === 'received' ? 'filled' : 'default'} leftSection={<IconDeviceFloppy size={16} />} loading={save.isPending} onClick={doSave}>
                Save
              </Button>
            )}
            {canApprove && r.status === 'entered' && (
              <>
                {blankCount > 0 && (
                  <Text size="xs" c="orange" fw={600} aria-label="Blank results">
                    {blankCount} result{blankCount > 1 ? 's' : ''} blank
                  </Text>
                )}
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
            {r.dispatchedAt ? ` · dispatched to ${r.dispatchedTo}` : ''}
          </Text>
        )}
        {r.reportType === 'values' && (
          // A narrow window scrolls sideways instead of squeezing the result boxes (7800 showed as "780").
          <Table.ScrollContainer minWidth={860} type="native">
            <Table withTableBorder verticalSpacing={4} fz="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Parameter</Table.Th>
                  <Table.Th>Machine</Table.Th>
                  <Table.Th w={200} miw={140}>
                    Result
                  </Table.Th>
                  <Table.Th miw={92}>Flag</Table.Th>
                  <Table.Th>Unit</Table.Th>
                  <Table.Th>Normal range</Table.Th>
                  <Table.Th>Previous (last 3)</Table.Th>
                  <Table.Th>Amend.</Table.Th>
                  <Table.Th w={72} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {r.rows.map((row, i) => {
                  if (row.kind === 'header')
                    return (
                      <Table.Tr key={`h${i}`}>
                        <Table.Td colSpan={9}>
                          <Text size="sm" fw={700}>
                            {row.name}
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    )
                  const p = byId.get(row.parameterId!)
                  const val = p ? (values[p.id] ?? '') : (row.value ?? '')
                  const flag = p && !approved ? flagOf(val, p.rangeFor, p.resultType) : row.flag
                  return (
                    <Table.Tr key={row.parameterId ?? i} style={{ background: flag === 'LL' || flag === 'HH' ? 'var(--mantine-color-red-light)' : undefined }}>
                      <Table.Td>
                        <Text size="sm" fw={row.bold ? 600 : undefined}>
                          {row.name}
                        </Text>
                        {p?.formula && (
                          <Text size="xs" c="dimmed">
                            Calculated
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <MachineCell p={p} onUse={editable && p && !p.formula && p.machine && p.machine.value !== val ? () => copyMachine([p]) : undefined} />
                      </Table.Td>
                      <Table.Td>
                        {!editable || !p ? (
                          <Text size="sm" fw={flag ? 700 : undefined} c={flag ? 'red' : undefined}>
                            {val || '—'}
                          </Text>
                        ) : p.formula ? (
                          <TextInput size="xs" value={val} readOnly variant="filled" aria-label={row.name} />
                        ) : p.resultType === 'text' || p.options.length ? (
                          <Autocomplete
                            size="xs"
                            aria-label={row.name}
                            data={[...new Set(p.options.map((o) => o.value))]}
                            value={val}
                            onChange={(x) => set(p.id, x)}
                            onBlur={() => expand(p)}
                            // Enter applies the shortcut too (N → Negative), as Tab does.
                            onKeyDown={(e) => e.key === 'Enter' && expand(p)}
                            placeholder={
                              p.options.length
                                ? p.options
                                    .map((o) => `${o.key}=${o.value}`)
                                    .join(', ')
                                    .slice(0, 40)
                                : undefined
                            }
                          />
                        ) : (
                          <TextInput
                            size="xs"
                            inputMode="decimal"
                            aria-label={row.name}
                            value={val}
                            onChange={(e) => set(p.id, e.currentTarget.value)}
                            error={val && !Number.isFinite(Number(val)) ? 'Number' : undefined}
                          />
                        )}
                      </Table.Td>
                      <Table.Td>
                        <FlagBadge flag={flag} />
                      </Table.Td>
                      <Table.Td>{row.unit ?? ''}</Table.Td>
                      <Table.Td>{p?.range ?? row.range}</Table.Td>
                      <Table.Td>
                        {p && (
                          <Group gap={6} wrap="nowrap">
                            {lastValues(p).map((h, k) => (
                              <Tooltip key={k} label={formatDay(h.date)}>
                                <Text size="xs" c={h.flag ? 'orange' : 'dimmed'} fw={h.flag ? 600 : undefined}>
                                  {h.value}
                                </Text>
                              </Tooltip>
                            ))}
                          </Group>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <AmendmentsCell list={row.parameterId ? amended.get(row.parameterId) : undefined} name={row.name} />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={2} wrap="nowrap" justify="flex-end">
                          {p && p.resultType === 'numeric' && trendPoints(p, val).length > 1 && (
                            <ActionIcon variant="subtle" aria-label={`Trend of ${row.name}`} onClick={() => setTrendOf(p)}>
                              <IconChartLine size={16} />
                            </ActionIcon>
                          )}
                          {editable && p && !p.formula ? (
                            <CommentButton value={comments[p.id] ?? ''} onChange={(x) => (setComments((c) => ({ ...c, [p.id]: x })), setDirty(true))} name={row.name} />
                          ) : (
                            row.comment && (
                              <Tooltip label={row.comment}>
                                <IconMessage size={16} />
                              </Tooltip>
                            )
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
        {r.reportType === 'text' && <Textarea label="Report" autosize minRows={6} value={textReport} onChange={(e) => (setTextReport(e.currentTarget.value), setDirty(true))} readOnly={!editable} />}
        <Group align="flex-end" gap="xs">
          <Textarea label="Comment on the report" autosize minRows={1} style={{ flex: 1 }} value={comment} onChange={(e) => (setComment(e.currentTarget.value), setDirty(true))} readOnly={!editable} />
          {editable && !!lists?.comments.length && (
            <Menu>
              <Menu.Target>
                <Button variant="default">Add standard comment</Button>
              </Menu.Target>
              <Menu.Dropdown>
                {lists.comments.map((c) => (
                  <Menu.Item key={c.code} onClick={() => (setComment((x) => (x ? `${x} ${c.label}` : c.label)), setDirty(true))}>
                    {c.label}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
        {r.interpretation && (
          <Text size="xs" c="dimmed">
            Interpretation: {r.interpretation}
          </Text>
        )}
        {r.enteredByName && (
          <Text size="xs" c="dimmed">
            Entered by {r.enteredByName}
            {r.enteredAt ? `, ${formatDateTime(r.enteredAt)}` : ''}
          </Text>
        )}
      </Stack>
      {trendOf && <TrendModal p={trendOf} current={values[trendOf.id] ?? ''} onClose={() => setTrendOf(null)} />}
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
    </Card>
  )
}

function CommentButton({ value, onChange, name }: { value: string; onChange: (v: string) => void; name: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Menu opened={open} onChange={setOpen} closeOnItemClick={false} position="bottom-end">
      <Menu.Target>
        <ActionIcon variant={value ? 'light' : 'subtle'} color={value ? 'blue' : 'gray'} aria-label={`Comment on ${name}`}>
          <IconMessage size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown p="xs">
        <TextInput
          size="xs"
          w={240}
          placeholder={`Comment on ${name}`}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && setOpen(false)}
          data-autofocus
        />
      </Menu.Dropdown>
    </Menu>
  )
}

/** 17-Dec: the analyzer's reading (blank until a machine is interfaced), with a button to copy it in. */
function MachineCell({ p, onUse }: { p: LabParamDef | undefined; onUse?: () => void }) {
  if (!p?.machine)
    return (
      <Text size="xs" c="dimmed">
        —
      </Text>
    )
  return (
    <Group gap={4} wrap="nowrap">
      <Tooltip label={`${p.machine.instrument}, ${formatDateTime(p.machine.at)}`}>
        <Text size="sm" ff="monospace">
          {p.machine.value}
        </Text>
      </Tooltip>
      {onUse && (
        <Button size="compact-xs" variant="light" onClick={onUse} aria-label={`Use machine value for ${p.name}`}>
          Use
        </Button>
      )}
    </Group>
  )
}

/** 17-Dec: how many times a value was changed after it was first entered, and the changes. */
function AmendmentsCell({ list, name }: { list: LabAmendment[] | undefined; name: string }) {
  if (!list?.length)
    return (
      <Text size="xs" c="dimmed">
        0
      </Text>
    )
  return (
    <Popover position="bottom-end" withArrow shadow="md">
      <Popover.Target>
        <Badge component="button" color="grape" variant="light" style={{ cursor: 'pointer' }} aria-label={`${name}: amended ${list.length} times`}>
          {list.length}
        </Badge>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" fw={600} mb={4}>
          {name}: changes
        </Text>
        <Table fz="xs" verticalSpacing={2}>
          <Table.Tbody>
            {list.map((a, i) => (
              <Table.Tr key={i}>
                <Table.Td>
                  {a.from ?? '—'} → <b>{a.to ?? '—'}</b>
                </Table.Td>
                <Table.Td c="dimmed">{a.byName}</Table.Td>
                <Table.Td c="dimmed">{formatDateTime(a.at)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Popover.Dropdown>
    </Popover>
  )
}

/** 17-Dec: the patient's values of one parameter over time, against the normal range. */
function TrendModal({ p, current, onClose }: { p: LabParamDef; current: string; onClose: () => void }) {
  const data = trendPoints(p, current)
  const low = p.rangeFor?.low ?? null
  const high = p.rangeFor?.high ?? null
  const nums = data.map((d) => d.value)
  return (
    <Modal opened onClose={onClose} title={`${p.name} — trend${p.unit ? ` (${p.unit})` : ''}`} size="lg">
      <LineChart
        h={260}
        data={data}
        dataKey="day"
        series={[{ name: 'value', label: p.name, color: 'teal.6' }]}
        curveType="linear"
        strokeWidth={2}
        gridAxis="y"
        strokeDasharray="2 4"
        valueFormatter={(v) => `${v}${p.unit ? ` ${p.unit}` : ''}`}
        referenceLines={[...(low !== null ? [{ y: low, label: `Low ${low}`, color: 'orange.6' }] : []), ...(high !== null ? [{ y: high, label: `High ${high}`, color: 'red.6' }] : [])]}
        yAxisProps={{ width: 48, domain: [Math.min(...nums, low ?? Infinity), Math.max(...nums, high ?? -Infinity)], tickFormatter: (v: number) => String(Math.round(v * 100) / 100) }}
      />
      <Text size="xs" c="dimmed" mt="xs">
        {data.length - (current.trim() ? 1 : 0)} earlier value(s){current.trim() ? " and today's value (Now)" : ''}. Normal range: {p.range || '—'}
      </Text>
    </Modal>
  )
}

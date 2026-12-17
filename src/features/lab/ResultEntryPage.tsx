import { ActionIcon, Alert, Autocomplete, Badge, Button, Card, Center, Group, Loader, Menu, Stack, Table, Text, TextInput, Textarea, Tooltip } from '@mantine/core'
import { IconArrowLeft, IconCheck, IconDeviceFloppy, IconHandStop, IconMessage, IconPlayerPlay, IconPrinter, IconRotate } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import { ReasonModal } from '@/features/pharmacy/PurchaseRequestsPage'
import type { LabParamDef, LabRequestDetail } from '@/types/lab'
import { CultureCard } from './CultureCard'
import { flagOf, withCalculated } from './lib'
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
  const editable = canEnter && (r.status === 'received' || r.status === 'entered')
  const values = useMemo(() => withCalculated(r.params, typed), [r.params, typed])
  const byId = new Map(r.params.map((p) => [p.id, p]))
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
            {r.dispatchedAt ? ` · dispatched to ${r.dispatchedTo}` : ''}
          </Text>
        )}
        {r.reportType === 'values' && (
          <Table withTableBorder verticalSpacing={4} fz="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Parameter</Table.Th>
                <Table.Th w={200}>Result</Table.Th>
                <Table.Th>Flag</Table.Th>
                <Table.Th>Unit</Table.Th>
                <Table.Th>Normal range</Table.Th>
                <Table.Th>Previous</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {r.rows.map((row, i) => {
                if (row.kind === 'header')
                  return (
                    <Table.Tr key={`h${i}`}>
                      <Table.Td colSpan={7}>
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
                      {p?.previous && (
                        <Tooltip label={formatDay(p.previous.date)}>
                          <Text size="xs" c={p.previous.flag ? 'orange' : 'dimmed'}>
                            {p.previous.value}
                          </Text>
                        </Tooltip>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {editable && p && !p.formula ? (
                        <CommentButton value={comments[p.id] ?? ''} onChange={(x) => (setComments((c) => ({ ...c, [p.id]: x })), setDirty(true))} name={row.name} />
                      ) : (
                        row.comment && (
                          <Tooltip label={row.comment}>
                            <IconMessage size={16} />
                          </Tooltip>
                        )
                      )}
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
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

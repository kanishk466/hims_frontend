import { Alert, Badge, Button, Card, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, TagsInput, Tabs, Text, Textarea, TextInput } from '@mantine/core'
import { IconPlus, IconPrinter, IconShieldLock, IconX } from '@tabler/icons-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { breachStep, createBreach, createRequest, recordConsent, saveNotice, updateRequest, type CreateRequestBody } from '@/api/privacy'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { isApiError } from '@/api/client'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import type { PatientBrief } from '@/types/opd'
import {
  METHOD_LABELS,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  type Breach,
  type BreachSeverity,
  type BreachStep,
  type ConsentMethod,
  type ConsentPurpose,
  type ConsentState,
  type Notice,
  type PatientConsents,
  type PrivacyRequest,
  type RequestKind,
  type RequestStatus,
} from '@/types/privacy'
import { useBreaches, useNotices, usePatientConsents, usePrivacyMutation, usePrivacyOverview, usePrivacyRequests } from './queries'

/** A server error's field messages, to show next to the boxes. */
const fieldErrorsOf = (e: unknown): Record<string, string> | null => (isApiError(e) && e.fieldErrors ? (e.fieldErrors as Record<string, string>) : null)

/** The time in a datetime-local box: now, in the browser's (IST) clock. */
export function nowLocal(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function StatusBadge({ c }: { c: ConsentState }) {
  if (c.renew)
    return (
      <Badge color="orange" variant="light">
        Ask again (notice v{c.currentVersion})
      </Badge>
    )
  if (c.status === 'given')
    return (
      <Badge color="teal" variant="light">
        Given · v{c.noticeVersion}
      </Badge>
    )
  if (c.status === 'withdrawn')
    return (
      <Badge color="red" variant="light">
        Withdrawn
      </Badge>
    )
  return (
    <Badge color="gray" variant="light">
      Not asked
    </Badge>
  )
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub: string; color?: string }) {
  return (
    <Card withBorder radius="md" p="md">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text size="xl" fw={700} c={color}>
        {value}
      </Text>
      <Text size="xs" c="dimmed">
        {sub}
      </Text>
    </Card>
  )
}

// ====================================================================== consents

/** The changes the form would write: purposes whose choice differs from what is on record (or need renewing). */
export function consentChanges(consents: ConsentState[], choice: Record<string, boolean>): { purpose: ConsentPurpose; given: boolean }[] {
  return consents
    .filter((c) => {
      const want = choice[c.purpose]
      if (want === undefined) return false
      if (want) return c.status !== 'given' || c.renew
      return c.status === 'given'
    })
    .map((c) => ({ purpose: c.purpose, given: choice[c.purpose]! }))
}

function ConsentPanel({ data, onClose }: { data: PatientConsents; onClose: () => void }) {
  const canEdit = useCan('privacy.consents.edit')
  const p = data.patient
  const initial = useMemo(() => Object.fromEntries(data.consents.map((c) => [c.purpose, c.status === 'given'])), [data.consents])
  const [choice, setChoice] = useState<Record<string, boolean>>(initial)
  useEffect(() => setChoice(initial), [initial])
  const [method, setMethod] = useState<ConsentMethod>('paper')
  const [byName, setByName] = useState(p.minor ? (p.guardianName ?? '') : p.name)
  const [byRelation, setByRelation] = useState(p.minor ? (p.guardianRelation ?? '') : 'Self')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = usePrivacyMutation((v: Parameters<typeof recordConsent>[1]) => recordConsent(p.id, v))
  const changes = consentChanges(data.consents, choice)
  const submit = () => {
    const e: Record<string, string> = {}
    if (!byName.trim()) e.byName = 'Who gave the consent?'
    if (!byRelation.trim()) e.byRelation = 'Self, father, mother, guardian…'
    if (p.minor && /^self$/i.test(byRelation.trim())) e.byRelation = 'Under 18: father, mother or guardian'
    setErrors(e)
    if (Object.keys(e).length) return
    save.mutate(
      { choices: changes, method, byName: byName.trim(), byRelation: byRelation.trim(), ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: (r) => {
          notifySaved(r.changed ? `Consent saved (${r.changed} change${r.changed === 1 ? '' : 's'})` : 'Nothing changed')
          setNote('')
        },
        onError: (err) => {
          const fe = fieldErrorsOf(err)
          if (fe) setErrors(fe)
          showApiError(err)
        },
      },
    )
  }
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Text fw={600} size="lg">
            {p.name}
          </Text>
          <Text size="sm" c="dimmed">
            {p.uhid} · {p.ageYears ?? '—'} Y / {p.gender} · {p.mobile}
          </Text>
        </div>
        <Group gap="xs">
          <Button variant="default" leftSection={<IconPrinter size={16} />} component={Link} to={`/print/consent/${p.id}?back=${encodeURIComponent(`/privacy?patient=${p.id}`)}`}>
            Print consent form
          </Button>
          <Button variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={onClose}>
            Change patient
          </Button>
        </Group>
      </Group>
      {p.minor && (
        <Alert color="yellow" title="Patient is under 18">
          The DPDP Act needs verifiable consent from a parent or lawful guardian for a child&apos;s data.
        </Alert>
      )}
      <Card withBorder radius="md" p={0}>
        <Table.ScrollContainer minWidth={720}>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Purpose</Table.Th>
                <Table.Th>On record</Table.Th>
                <Table.Th>Given / changed</Table.Th>
                <Table.Th ta="center">Agrees</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.consents.map((c) => (
                <Table.Tr key={c.purpose}>
                  <Table.Td>
                    <Group gap={6}>
                      <Text size="sm" fw={500}>
                        {c.title}
                      </Text>
                      {c.required && (
                        <Badge size="xs" variant="outline">
                          Needed for care
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge c={c} />
                  </Table.Td>
                  <Table.Td>
                    <Text size="xs" c="dimmed">
                      {c.at ? `${formatDateTime(c.at)} · ${c.byName}${c.byRelation && c.byRelation !== 'self' ? ` (${c.byRelation})` : ''}` : '—'}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="center">
                    <Switch
                      aria-label={`Agrees: ${c.title}`}
                      checked={!!choice[c.purpose]}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const v = e.currentTarget.checked
                        setChoice((s) => ({ ...s, [c.purpose]: v }))
                      }}
                      style={{ display: 'inline-block' }}
                    />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {canEdit && (
        <Card withBorder radius="md">
          <Stack gap="sm">
            <SegmentedControl
              value={method}
              onChange={(v) => setMethod(v as ConsentMethod)}
              data={(Object.keys(METHOD_LABELS) as ConsentMethod[]).map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
            />
            <Group grow align="flex-start">
              <TextInput label="Given by" value={byName} error={errors.byName} onChange={(e) => setByName(e.currentTarget.value)} />
              <TextInput label="Relation" placeholder="Self, father, mother, guardian…" value={byRelation} error={errors.byRelation} onChange={(e) => setByRelation(e.currentTarget.value)} />
            </Group>
            <TextInput label="Note (optional)" placeholder="Form no., witness, language explained in…" value={note} onChange={(e) => setNote(e.currentTarget.value)} maxLength={300} />
            {choice.treatment === false && data.consents.find((c) => c.purpose === 'treatment')?.status === 'given' && (
              <Alert color="red" variant="light">
                Withdrawing consent for treatment stops further use of the data for care; records already made are kept as the law requires.
              </Alert>
            )}
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                {changes.length ? `${changes.length} change${changes.length === 1 ? '' : 's'} to save` : 'No changes'}
              </Text>
              <Button onClick={submit} loading={save.isPending} disabled={!changes.length}>
                Save consent
              </Button>
            </Group>
          </Stack>
        </Card>
      )}
      <Card withBorder radius="md" p="sm">
        <Text fw={600} size="sm" mb="xs">
          Consent history
        </Text>
        {data.history.length === 0 ? (
          <Text size="sm" c="dimmed">
            No consent recorded yet.
          </Text>
        ) : (
          <Table fz="sm" verticalSpacing={4}>
            <Table.Tbody>
              {data.history.map((h) => (
                <Table.Tr key={h.id}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(h.at)}</Table.Td>
                  <Table.Td>{data.consents.find((c) => c.purpose === h.purpose)?.title ?? h.purpose}</Table.Td>
                  <Table.Td>
                    <Badge size="xs" color={h.action === 'given' ? 'teal' : 'red'} variant="light">
                      {h.action === 'given' ? `Given · v${h.noticeVersion}` : 'Withdrawn'}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    {h.byName}
                    {h.byRelation !== 'self' ? ` (${h.byRelation})` : ''} · {METHOD_LABELS[h.method]}
                    {h.note ? ` · ${h.note}` : ''}
                  </Table.Td>
                  <Table.Td c="dimmed">by {h.recordedByName}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      <Card withBorder radius="md" p="sm">
        <Text fw={600} size="sm">
          Who changed this patient&apos;s record
        </Text>
        <Text size="xs" c="dimmed" mb="xs">
          From the audit log (last 50)
        </Text>
        {data.access.length === 0 ? (
          <Text size="sm" c="dimmed">
            Nothing yet.
          </Text>
        ) : (
          <Stack gap={4}>
            {data.access.map((a, i) => (
              <Text size="sm" key={i}>
                <Text span c="dimmed">
                  {formatDateTime(a.at)} · {a.userName}:
                </Text>{' '}
                {a.summary}
              </Text>
            ))}
          </Stack>
        )}
      </Card>
    </Stack>
  )
}

function ConsentTab() {
  const [params, setParams] = useSearchParams()
  const patientId = params.get('patient')
  const { data, isLoading } = usePatientConsents(patientId)
  const pick = (p: PatientBrief | null) =>
    setParams(
      (s) => {
        if (p) s.set('patient', p.id)
        else s.delete('patient')
        return s
      },
      { replace: true },
    )
  if (!patientId)
    return (
      <Card withBorder radius="md">
        <Text size="sm" c="dimmed" mb="xs">
          Find the patient to record, renew or withdraw consent.
        </Text>
        <PatientPicker onPick={pick} autoFocus />
      </Card>
    )
  if (isLoading || !data)
    return (
      <Text size="sm" c="dimmed">
        Loading…
      </Text>
    )
  return <ConsentPanel data={data} onClose={() => pick(null)} />
}

// ====================================================================== requests

function NewRequestModal({ onClose }: { onClose: () => void }) {
  const [patient, setPatient] = useState<PatientBrief | null>(null)
  const [kind, setKind] = useState<RequestKind>('access')
  const [requesterName, setName] = useState('')
  const [requesterRelation, setRelation] = useState('Self')
  const [contact, setContact] = useState('')
  const [details, setDetails] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const create = usePrivacyMutation((b: CreateRequestBody) => createRequest(b))
  const submit = () => {
    const e: Record<string, string> = {}
    if (!requesterName.trim()) e.requesterName = 'Who is asking?'
    if (!requesterRelation.trim()) e.requesterRelation = 'Required'
    if (!contact.trim()) e.contact = 'Mobile or email to reply on'
    if (!details.trim()) e.details = 'What do they ask for?'
    setErrors(e)
    if (Object.keys(e).length) return
    create.mutate(
      { kind, patientId: patient?.id ?? null, requesterName: requesterName.trim(), requesterRelation: requesterRelation.trim(), contact: contact.trim(), details: details.trim() },
      {
        onSuccess: (r) => {
          notifySaved(`${r.requestNo} recorded: reply by ${formatDay(r.dueDate)}`)
          onClose()
        },
        onError: (err) => {
          const fe = fieldErrorsOf(err)
          if (fe) setErrors(fe)
          showApiError(err)
        },
      },
    )
  }
  return (
    <Modal opened onClose={onClose} title="New privacy request" size="lg">
      <Stack gap="sm">
        <Select
          label="Request"
          data={(Object.keys(REQUEST_KIND_LABELS) as RequestKind[]).map((k) => ({ value: k, label: REQUEST_KIND_LABELS[k] }))}
          value={kind}
          onChange={(v) => v && setKind(v as RequestKind)}
          allowDeselect={false}
        />
        {patient ? (
          <Group justify="space-between">
            <Text size="sm">
              Patient: <b>{patient.name}</b> · {patient.uhid}
            </Text>
            <Button size="xs" variant="subtle" color="gray" onClick={() => setPatient(null)}>
              Change
            </Button>
          </Group>
        ) : (
          <div>
            <Text size="sm" fw={500} mb={4}>
              Patient (optional)
            </Text>
            <PatientPicker
              onPick={(p) => {
                setPatient(p)
                if (!requesterName) setName(p.name)
                if (!contact) setContact(p.mobile)
              }}
            />
          </div>
        )}
        <Group grow align="flex-start">
          <TextInput label="Asked by" value={requesterName} error={errors.requesterName} onChange={(e) => setName(e.currentTarget.value)} />
          <TextInput label="Relation" placeholder="Self, nominee, parent…" value={requesterRelation} error={errors.requesterRelation} onChange={(e) => setRelation(e.currentTarget.value)} />
        </Group>
        <TextInput label="Reply to" placeholder="Mobile or email" value={contact} error={errors.contact} onChange={(e) => setContact(e.currentTarget.value)} />
        <Textarea label="What do they ask for?" autosize minRows={3} maxLength={2000} value={details} error={errors.details} onChange={(e) => setDetails(e.currentTarget.value)} />
        <Text size="xs" c="dimmed">
          The DPDP Rules give 90 days to respond. Check the person&apos;s identity before sharing or changing any data.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending}>
            Record request
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function UpdateRequestModal({ r, onClose }: { r: PrivacyRequest; onClose: () => void }) {
  const [status, setStatus] = useState<RequestStatus>(r.status === 'received' ? 'inProgress' : 'completed')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const closing = status === 'completed' || status === 'rejected'
  const save = usePrivacyMutation((b: Parameters<typeof updateRequest>[1]) => updateRequest(r.id, b))
  const submit = () => {
    if (closing && text.trim().length < 3) return setError(status === 'rejected' ? 'Why is it refused?' : 'What was done?')
    save.mutate(closing ? { status, resolution: text.trim() } : { status, ...(text.trim() ? { note: text.trim() } : {}) }, {
      onSuccess: (x) => {
        notifySaved(`${x.requestNo}: ${REQUEST_STATUS_LABELS[x.status]}`)
        onClose()
      },
      onError: (e) => showApiError(e),
    })
  }
  return (
    <Modal opened onClose={onClose} title={`${r.requestNo} · ${REQUEST_KIND_LABELS[r.kind]}`}>
      <Stack gap="sm">
        <Text size="sm">{r.details}</Text>
        {r.kind === 'erasure' && (
          <Alert color="yellow" variant="light">
            Medical records must be kept for the period the law requires; erase only what is not needed for that, and say so in the reply.
          </Alert>
        )}
        <SegmentedControl
          value={status}
          onChange={(v) => {
            setStatus(v as RequestStatus)
            setError(null)
          }}
          data={(['inProgress', 'completed', 'rejected'] as RequestStatus[]).map((s) => ({ value: s, label: REQUEST_STATUS_LABELS[s] }))}
        />
        <Textarea
          label={closing ? (status === 'rejected' ? 'Why it is refused' : 'What was done') : 'Note (optional)'}
          autosize
          minRows={2}
          maxLength={2000}
          value={text}
          error={error}
          onChange={(e) => {
            setText(e.currentTarget.value)
            setError(null)
          }}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function RequestsTab() {
  const canCreate = useCan('privacy.requests.create')
  const canEdit = useCan('privacy.requests.edit')
  const [view, setView] = useState<'open' | 'overdue' | 'closed' | 'all'>('open')
  const [q, setQ] = useState('')
  const { data, isLoading } = usePrivacyRequests(view, q.trim() || undefined)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<PrivacyRequest | null>(null)
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="wrap">
        <Group gap="sm">
          <SegmentedControl
            value={view}
            onChange={(v) => setView(v as typeof view)}
            data={[
              { value: 'open', label: 'Open' },
              { value: 'overdue', label: 'Overdue' },
              { value: 'closed', label: 'Closed' },
              { value: 'all', label: 'All' },
            ]}
          />
          <TextInput placeholder="No., name, contact" aria-label="Search requests" value={q} onChange={(e) => setQ(e.currentTarget.value)} w={200} />
        </Group>
        {canCreate && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
            New request
          </Button>
        )}
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table.ScrollContainer minWidth={820}>
          <Table striped verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>No.</Table.Th>
                <Table.Th>Received</Table.Th>
                <Table.Th>Request</Table.Th>
                <Table.Th>Asked by</Table.Th>
                <Table.Th>Reply by</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && (
                <Table.Tr>
                  <Table.Td colSpan={7} c="dimmed">
                    Loading…
                  </Table.Td>
                </Table.Tr>
              )}
              {!isLoading && data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={7} c="dimmed">
                    No requests here.
                  </Table.Td>
                </Table.Tr>
              )}
              {(data ?? []).map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td fw={500}>{r.requestNo}</Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>{formatDay(r.receivedAt)}</Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {REQUEST_KIND_LABELS[r.kind]}
                    </Text>
                    <Text size="xs" c="dimmed" lineClamp={2}>
                      {r.details}
                    </Text>
                    {r.resolution && (
                      <Text size="xs" c="teal">
                        {r.resolution}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {r.requesterName} ({r.requesterRelation})
                    </Text>
                    <Text size="xs" c="dimmed">
                      {r.contact}
                    </Text>
                  </Table.Td>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    {formatDay(r.dueDate)}
                    {r.daysLeft !== null && (
                      <Text size="xs" c={r.overdue ? 'red' : r.daysLeft <= 15 ? 'orange' : 'dimmed'}>
                        {r.overdue ? `${-r.daysLeft} days late` : `${r.daysLeft} days left`}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={r.status === 'completed' ? 'teal' : r.status === 'rejected' ? 'gray' : r.overdue ? 'red' : 'blue'}>
                      {REQUEST_STATUS_LABELS[r.status]}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    {canEdit && (r.status === 'received' || r.status === 'inProgress') && (
                      <Button size="xs" variant="default" onClick={() => setEditing(r)}>
                        Update
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {adding && <NewRequestModal onClose={() => setAdding(false)} />}
      {editing && <UpdateRequestModal r={editing} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

// ====================================================================== breaches

const STEP_LABELS: Record<BreachStep, string> = {
  boardIntimated: 'Board told',
  patientsInformed: 'Patients told',
  detailedReport: 'Detailed report sent',
  note: 'Add note',
  close: 'Close',
}

function NewBreachModal({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [awareAt, setAwareAt] = useState(nowLocal())
  const [severity, setSeverity] = useState<BreachSeverity>('medium')
  const [dataTypes, setDataTypes] = useState<string[]>([])
  const [affected, setAffected] = useState<number | string>(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const create = usePrivacyMutation(createBreach)
  const submit = () => {
    const e: Record<string, string> = {}
    if (!title.trim()) e.title = 'Required'
    if (!description.trim()) e.description = 'What happened?'
    if (!awareAt) e.awareAt = 'When did the hospital find out?'
    setErrors(e)
    if (Object.keys(e).length) return
    create.mutate(
      { title: title.trim(), description: description.trim(), awareAt, severity, dataTypes, affectedCount: Number(affected) || 0 },
      {
        onSuccess: (b) => {
          notifySaved(`${b.incidentNo} recorded: detailed report due ${formatDateTime(b.reportDueAt)}`)
          onClose()
        },
        onError: (err) => {
          const fe = fieldErrorsOf(err)
          if (fe) setErrors(fe)
          showApiError(err)
        },
      },
    )
  }
  return (
    <Modal opened onClose={onClose} title="Record a data breach" size="lg">
      <Stack gap="sm">
        <TextInput label="What happened" placeholder="e.g. Front desk laptop stolen" value={title} error={errors.title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Textarea label="Details" autosize minRows={3} value={description} error={errors.description} onChange={(e) => setDescription(e.currentTarget.value)} />
        <Group grow align="flex-start">
          <TextInput
            type="datetime-local"
            label="Hospital became aware at"
            description="The 72 hours run from here"
            value={awareAt}
            error={errors.awareAt}
            onChange={(e) => setAwareAt(e.currentTarget.value)}
          />
          <Select
            label="Severity"
            data={['low', 'medium', 'high'].map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) }))}
            value={severity}
            onChange={(v) => v && setSeverity(v as BreachSeverity)}
            allowDeselect={false}
          />
        </Group>
        <Group grow align="flex-start">
          <TagsInput
            label="Data involved"
            placeholder="Name, mobile, reports…"
            data={['Name', 'Mobile', 'Address', 'Aadhaar / ID', 'Diagnosis', 'Reports', 'Bills', 'ABHA']}
            value={dataTypes}
            onChange={setDataTypes}
          />
          <NumberInput label="Patients affected (about)" min={0} value={affected} onChange={setAffected} />
        </Group>
        <Alert variant="light" color="red">
          Tell the Data Protection Board and the affected patients without delay; send the Board the detailed report within 72 hours.
        </Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button color="red" onClick={submit} loading={create.isPending}>
            Record breach
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function StepModal({ b, step, onClose }: { b: Breach; step: BreachStep; onClose: () => void }) {
  const [at, setAt] = useState(nowLocal())
  const [note, setNote] = useState('')
  const save = usePrivacyMutation((body: Parameters<typeof breachStep>[1]) => breachStep(b.id, body))
  const timed = step === 'boardIntimated' || step === 'patientsInformed' || step === 'detailedReport'
  const submit = () =>
    save.mutate(
      { step, ...(timed ? { at } : {}), ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: (x) => {
          notifySaved(`${x.incidentNo}: ${STEP_LABELS[step]}`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={`${b.incidentNo} · ${STEP_LABELS[step]}`}>
      <Stack gap="sm">
        {timed && <TextInput type="datetime-local" label="When" value={at} onChange={(e) => setAt(e.currentTarget.value)} />}
        <Textarea
          label={step === 'note' ? 'Note' : 'Note (optional)'}
          placeholder={step === 'boardIntimated' ? 'Reference no. from the Board portal' : step === 'patientsInformed' ? 'How: SMS, call, letter' : ''}
          autosize
          minRows={2}
          value={note}
          onChange={(e) => setNote(e.currentTarget.value)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending} disabled={step === 'note' && !note.trim()}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function BreachCard({ b, canEdit }: { b: Breach; canEdit: boolean }) {
  const [step, setStep] = useState<BreachStep | null>(null)
  const done = (when: string | null, label: string) => (
    <Text size="sm" c={when ? 'teal' : 'dimmed'}>
      {when ? '✓' : '○'} {label}
      {when ? ` · ${formatDateTime(when)}` : ''}
    </Text>
  )
  return (
    <Card withBorder radius="md">
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start">
          <div>
            <Group gap="xs">
              <Text fw={600}>
                {b.incidentNo} · {b.title}
              </Text>
              <Badge size="sm" color={b.severity === 'high' ? 'red' : b.severity === 'medium' ? 'orange' : 'gray'} variant="light">
                {b.severity}
              </Badge>
              {b.closedAt ? (
                <Badge size="sm" color="teal" variant="light">
                  Closed
                </Badge>
              ) : b.reportOverdue ? (
                <Badge size="sm" color="red">
                  Report overdue
                </Badge>
              ) : null}
            </Group>
            <Text size="sm" c="dimmed">
              Aware {formatDateTime(b.awareAt)} · {b.affectedCount} affected{b.dataTypes.length ? ` · ${b.dataTypes.join(', ')}` : ''}
            </Text>
          </div>
          {!b.closedAt && !b.detailedReportAt && (
            <Text size="sm" c={b.reportOverdue ? 'red' : 'orange'} ta="right">
              Detailed report due
              <br />
              {formatDateTime(b.reportDueAt)}
            </Text>
          )}
        </Group>
        <Text size="sm">{b.description}</Text>
        {done(b.boardIntimatedAt, 'Data Protection Board told')}
        {done(b.patientsInformedAt, 'Affected patients told')}
        {done(b.detailedReportAt, 'Detailed report to the Board')}
        {b.actions && (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            <Text span c="dimmed">
              Actions:{' '}
            </Text>
            {b.actions}
          </Text>
        )}
        {canEdit && !b.closedAt && (
          <Group gap="xs">
            {!b.boardIntimatedAt && (
              <Button size="xs" color="red" onClick={() => setStep('boardIntimated')}>
                Board told
              </Button>
            )}
            {!b.patientsInformedAt && b.affectedCount > 0 && (
              <Button size="xs" variant="light" onClick={() => setStep('patientsInformed')}>
                Patients told
              </Button>
            )}
            {b.boardIntimatedAt && !b.detailedReportAt && (
              <Button size="xs" variant="light" onClick={() => setStep('detailedReport')}>
                Detailed report sent
              </Button>
            )}
            <Button size="xs" variant="default" onClick={() => setStep('note')}>
              Add note
            </Button>
            <Button size="xs" variant="default" onClick={() => setStep('close')}>
              Close
            </Button>
          </Group>
        )}
      </Stack>
      {step && <StepModal b={b} step={step} onClose={() => setStep(null)} />}
    </Card>
  )
}

function BreachesTab() {
  const canCreate = useCan('privacy.breaches.create')
  const canEdit = useCan('privacy.breaches.edit')
  const { data, isLoading } = useBreaches()
  const [adding, setAdding] = useState(false)
  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Any loss, leak or wrong sharing of patient data. Record it as soon as you know.
        </Text>
        {canCreate && (
          <Button color="red" leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
            Record breach
          </Button>
        )}
      </Group>
      {isLoading && (
        <Text size="sm" c="dimmed">
          Loading…
        </Text>
      )}
      {!isLoading && data?.length === 0 && (
        <Text size="sm" c="dimmed">
          No breaches recorded.
        </Text>
      )}
      {(data ?? []).map((b) => (
        <BreachCard key={b.id} b={b} canEdit={canEdit} />
      ))}
      {adding && <NewBreachModal onClose={() => setAdding(false)} />}
    </Stack>
  )
}

// ====================================================================== notices

function NoticeModal({ n, onClose }: { n: Notice; onClose: () => void }) {
  const [title, setTitle] = useState(n.title)
  const [body, setBody] = useState(n.body)
  const save = usePrivacyMutation((b: { title: string; body: string }) => saveNotice(n.purpose, b))
  const changed = title.trim() !== n.title || body.trim() !== n.body
  return (
    <Modal opened onClose={onClose} title={`Edit notice: ${n.title}`} size="lg">
      <Stack gap="sm">
        <TextInput label="Title" value={title} onChange={(e) => setTitle(e.currentTarget.value)} maxLength={120} />
        <Textarea label="What the patient is told" autosize minRows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.currentTarget.value)} />
        <Alert variant="light" color="yellow">
          Saving makes version {n.version + 1}. Patients who agreed to the old words show &quot;Ask again&quot; until they agree to the new ones.
        </Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!changed || !title.trim() || !body.trim()}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { title: title.trim(), body: body.trim() },
                {
                  onSuccess: () => {
                    notifySaved('Notice saved')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save version {n.version + 1}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function NoticesTab() {
  const canEdit = useCan('privacy.notices.edit')
  const { data } = useNotices()
  const [editing, setEditing] = useState<Notice | null>(null)
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        What the patient is told for each use of their data. The consent form prints these words.
      </Text>
      {(data ?? []).map((n) => (
        <Card key={n.purpose} withBorder radius="md">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div>
              <Group gap="xs">
                <Text fw={600}>{n.title}</Text>
                <Badge size="xs" variant="light">
                  v{n.version}
                </Badge>
                {n.required && (
                  <Badge size="xs" variant="outline">
                    Needed for care
                  </Badge>
                )}
              </Group>
              <Text size="sm" mt={4}>
                {n.body}
              </Text>
              <Text size="xs" c="dimmed" mt={4}>
                {n.updatedByName} · {formatDateTime(n.updatedAt)}
              </Text>
            </div>
            {canEdit && (
              <Button size="xs" variant="default" onClick={() => setEditing(n)}>
                Edit
              </Button>
            )}
          </Group>
        </Card>
      ))}
      {editing && <NoticeModal n={editing} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

// ====================================================================== page

/**
 * DPDP (24-Dec): consents per patient (append-only, parent for a child), privacy requests on the
 * 90-day clock, the breach register with its 72-hour report, and the consent notices.
 */
export function PrivacyPage() {
  const [params, setParams] = useSearchParams()
  const canRequests = useCan('privacy.requests.view')
  const canBreaches = useCan('privacy.breaches.view')
  const { data: ov } = usePrivacyOverview()
  const tab = params.get('tab') ?? 'consents'
  const pct = ov && ov.coverage.seen ? Math.round((ov.coverage.consented / ov.coverage.seen) * 100) : null
  return (
    <Stack gap="lg">
      <PageHeader title="Privacy & consent" meta="DPDP Act 2023 and Rules 2025" />
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }}>
        <Stat
          label="Treatment consent (patients seen, 30 days)"
          value={ov ? (pct === null ? '—' : `${pct}%`) : '…'}
          sub={ov ? `${ov.coverage.consented} of ${ov.coverage.seen} on the current notice` : ''}
          color={pct !== null && pct < 80 ? 'orange' : 'teal'}
        />
        {canRequests && (
          <Stat
            label="Privacy requests open"
            value={ov ? String(ov.requests.open) : '…'}
            sub={ov ? (ov.requests.overdue ? `${ov.requests.overdue} past 90 days` : `${ov.requests.dueSoon} due in 15 days`) : ''}
            color={ov?.requests.overdue ? 'red' : undefined}
          />
        )}
        {canBreaches && (
          <Stat
            label="Breaches open"
            value={ov ? String(ov.breaches.open) : '…'}
            sub={ov ? (ov.breaches.reportOverdue ? `${ov.breaches.reportOverdue} past the 72-hour report` : 'None past the 72-hour report') : ''}
            color={ov?.breaches.reportOverdue ? 'red' : undefined}
          />
        )}
      </SimpleGrid>
      <Tabs
        value={tab}
        onChange={(v) =>
          setParams(
            (s) => {
              s.set('tab', v ?? 'consents')
              return s
            },
            { replace: true },
          )
        }
      >
        <Tabs.List>
          <Tabs.Tab value="consents" leftSection={<IconShieldLock size={14} />}>
            Patient consent
          </Tabs.Tab>
          {canRequests && <Tabs.Tab value="requests">Requests</Tabs.Tab>}
          {canBreaches && <Tabs.Tab value="breaches">Breaches</Tabs.Tab>}
          <Tabs.Tab value="notices">Notices</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="consents" pt="md">
          <ConsentTab />
        </Tabs.Panel>
        {canRequests && (
          <Tabs.Panel value="requests" pt="md">
            <RequestsTab />
          </Tabs.Panel>
        )}
        {canBreaches && (
          <Tabs.Panel value="breaches" pt="md">
            <BreachesTab />
          </Tabs.Panel>
        )}
        <Tabs.Panel value="notices" pt="md">
          <NoticesTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

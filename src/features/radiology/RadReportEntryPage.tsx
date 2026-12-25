import { ActionIcon, Alert, Anchor, Badge, Button, Card, Center, FileButton, Grid, Group, Loader, Modal, Select, Stack, Text, TextInput, Textarea, Tooltip } from '@mantine/core'
import { modals } from '@mantine/modals'
import {
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
  IconDeviceFloppy,
  IconEraser,
  IconEye,
  IconFileUpload,
  IconHandStop,
  IconPaperclip,
  IconPlayerPlay,
  IconRosetteDiscountCheck,
  IconSignature,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { Suspense, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { radFileBlob } from '@/api/radiology'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import type { RadDetail } from '@/types/radiology'
import { hasBlanks, htmlText, radPrintUrl } from './lib'
import { useAddRadFile, useApproveRad, useHoldRad, useMySignature, useRadDetail, useRemoveRadFile, useRemoveSignature, useSaveRadReport, useUnapproveRad, useUploadSignature } from './queries'
import { LazyRichEditor, RadStatusBadge, ReportBadge, SectionName } from './shared'

/** Radiology (15-Dec): the report of one study — template, formatted report, impression, files, approval. */
export function RadReportEntryPage() {
  const { id } = useParams() as { id: string }
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { data: d, error, isLoading } = useRadDetail(id)
  const list = (params.get('list') ?? '').split(',').filter(Boolean)
  const at = list.indexOf(id)
  const step = (n: number) => navigate(`/radiology/results/${list[at + n]}?${params.toString()}`, { replace: true })

  if (isLoading) return <Loader m="xl" />
  if (error || !d) return <Alert color="red">{isApiError(error) ? error.message : 'Could not open the study.'}</Alert>
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <ActionIcon variant="subtle" onClick={() => navigate('/radiology/results')} aria-label="Back to the worklist" mt={4}>
            <IconArrowLeft size={18} />
          </ActionIcon>
          <div>
            <Group gap="xs">
              <Text fw={700} size="lg">
                {d.testName}
              </Text>
              <RadStatusBadge status={d.status} portable={d.portable} />
              <ReportBadge status={d.reportStatus} hold={d.hold} />
              {d.emergency && <Badge color="red">Emergency</Badge>}
            </Group>
            <Text size="sm">
              <b>Accession no.</b> {d.accessionNo ?? '—'} · <b>Patient</b> {d.patient.name} · <b>Age/Gender</b> {d.patient.ageText} / {d.patient.gender} · <b>UHID</b> {d.patient.uhid} ·{' '}
              <b>Referred by</b> {d.doctorName ?? 'SELF'}
            </Text>
            <Text size="xs" c="dimmed">
              <SectionName code={d.section} />
              {d.inAt ? ` · In ${formatDateTime(d.inAt)}` : ''}
              {d.technicianName ? ` · ${d.technicianName}` : ''}
            </Text>
          </div>
        </Group>
        {list.length > 1 && at >= 0 && (
          <Group gap={4} wrap="nowrap">
            <Button variant="default" size="xs" leftSection={<IconChevronLeft size={14} />} disabled={at <= 0} onClick={() => step(-1)}>
              Previous
            </Button>
            <Text size="xs" c="dimmed">
              {at + 1} / {list.length}
            </Text>
            <Button variant="default" size="xs" rightSection={<IconChevronRight size={14} />} disabled={at >= list.length - 1} onClick={() => step(1)}>
              Next
            </Button>
          </Group>
        )}
      </Group>
      {d.preparation && (
        <Alert color="blue" variant="light" py={6}>
          Preparation: {d.preparation}
        </Alert>
      )}
      {d.returnReason && d.reportStatus === 'draft' && (
        <Alert color="pink" variant="light" py={6}>
          Unapproved: {d.returnReason}
        </Alert>
      )}
      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: 9 }}>
          <ReportForm key={`${d.id}:${d.reportStatus}:${d.draftedAt ?? ''}:${d.approvedAt ?? ''}`} d={d} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 3 }}>
          <Stack gap="md">
            <FilesCard d={d} />
            <HistoryCard d={d} />
            <SignatureCard />
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

function ReportForm({ d }: { d: RadDetail }) {
  const canWrite = useCan('radiology.results.create')
  const canApprove = useCan('radiology.results.approve')
  const canPrint = useCan(['radiology.results.print', 'radiology.results.view'])
  const editable = canWrite && d.reportStatus !== 'approved' && (d.status === 'in' || d.status === 'done')
  const first = d.templates.find((t) => t.forTest)
  // A study without a report starts from its own normal template.
  const [report, setReport] = useState(d.report ?? (editable && first ? first.body : ''))
  const [finding, setFinding] = useState(d.finding ?? (editable && first ? (first.finding ?? '') : ''))
  const [templateId, setTemplateId] = useState<string | null>(d.report ? null : (first?.id ?? null))
  // A template put in but not saved yet counts as a change.
  const [dirty, setDirty] = useState(!d.report && editable && !!first)
  const [unapproving, setUnapproving] = useState(false)
  const save = useSaveRadReport()
  const approve = useApproveRad()
  const hold = useHoldRad()
  const body = { report, finding: finding.trim() || null }
  const blanks = hasBlanks(report) || hasBlanks(finding)
  const empty = !htmlText(report)

  const pick = (id: string | null) => {
    const t = d.templates.find((x) => x.id === id)
    if (!t) return
    const apply = () => {
      setTemplateId(id)
      setReport(t.body)
      setFinding(t.finding ?? '')
      setDirty(true)
    }
    if (!htmlText(report) || report === d.templates.find((x) => x.id === templateId)?.body) apply()
    else
      modals.openConfirmModal({
        title: 'Replace the report?',
        children: <Text size="sm">The text written so far is replaced by “{t.name}”.</Text>,
        labels: { confirm: 'Replace', cancel: 'Keep my text' },
        onConfirm: apply,
      })
  }

  return (
    <Card withBorder radius="md">
      <Stack gap="sm">
        {editable && (
          <Group gap="sm" align="flex-end">
            <Select
              label="Template"
              placeholder="Choose a template"
              w={340}
              searchable
              value={templateId}
              onChange={pick}
              data={[
                { group: 'This test', items: d.templates.filter((t) => t.forTest).map((t) => ({ value: t.id, label: t.name })) },
                { group: 'Section', items: d.templates.filter((t) => !t.forTest).map((t) => ({ value: t.id, label: t.name })) },
              ].filter((g) => g.items.length)}
            />
            <Button
              variant="default"
              leftSection={<IconEraser size={16} />}
              onClick={() => {
                setReport('')
                setFinding('')
                setTemplateId(null)
                setDirty(true)
              }}
            >
              Clear text
            </Button>
          </Group>
        )}
        <Suspense
          fallback={
            <Center mih={320}>
              <Loader size="sm" />
            </Center>
          }
        >
          <LazyRichEditor
            value={report}
            editable={editable}
            onChange={(html) => {
              setReport(html)
              setDirty(true)
            }}
          />
        </Suspense>
        <TextInput
          label="Finding (impression)"
          placeholder="Enter the finding here, at most 200 characters"
          maxLength={200}
          value={finding}
          readOnly={!editable}
          onChange={(e) => {
            setFinding(e.currentTarget.value)
            setDirty(true)
          }}
          rightSection={
            <Text size="xs" c="dimmed">
              {finding.length}/200
            </Text>
          }
          rightSectionWidth={56}
        />
        {editable && blanks && (
          <Text size="xs" c="orange">
            The template still has blanks (__) to fill before it can be approved.
          </Text>
        )}
        {d.reportStatus === 'approved' && (
          <Text size="sm" c="dimmed">
            Approved by {d.approvedByName}
            {d.approvedByDesignation ? `, ${d.approvedByDesignation}` : ''} on {formatDateTime(d.approvedAt!)}
            {d.dispatchedAt ? ` · dispatched to ${d.dispatchedTo} on ${formatDateTime(d.dispatchedAt)}` : ''}
          </Text>
        )}
        <Group justify="space-between">
          <Group gap="xs">
            {canPrint && (
              <Button variant="default" leftSection={<IconEye size={16} />} component="a" href={radPrintUrl(d.id)} target="_blank" disabled={dirty}>
                {d.reportStatus === 'approved' ? 'Print' : 'Preview'}
              </Button>
            )}
            {dirty && (
              <Text size="xs" c="dimmed">
                Save to preview
              </Text>
            )}
          </Group>
          <Group gap="xs">
            {canApprove && d.reportStatus !== 'approved' && (d.status === 'in' || d.status === 'done') && (
              <Button
                variant="default"
                color="yellow"
                leftSection={d.hold ? <IconPlayerPlay size={16} /> : <IconHandStop size={16} />}
                loading={hold.isPending}
                onClick={() => hold.mutate({ id: d.id, hold: !d.hold }, { onSuccess: () => notifySaved(d.hold ? 'Released.' : 'On hold.'), onError: (e) => showApiError(e) })}
              >
                {d.hold ? 'Release' : 'Hold'}
              </Button>
            )}
            {editable && (
              <Button
                variant="default"
                leftSection={<IconDeviceFloppy size={16} />}
                disabled={empty}
                loading={save.isPending}
                onClick={() => save.mutate({ id: d.id, body }, { onSuccess: () => notifySaved('Report saved.'), onError: (e) => showApiError(e) })}
              >
                Save
              </Button>
            )}
            {editable && canApprove && (
              <Tooltip label={d.hold ? 'Release the hold first' : blanks ? 'Fill the blanks (__) first' : 'Save and approve'} disabled={!d.hold && !blanks && !empty}>
                <Button
                  color="teal"
                  leftSection={<IconRosetteDiscountCheck size={16} />}
                  disabled={empty || blanks || d.hold}
                  loading={approve.isPending}
                  onClick={() => approve.mutate({ id: d.id, body }, { onSuccess: () => notifySaved(`${d.testName} approved.`), onError: (e) => showApiError(e) })}
                >
                  Approve
                </Button>
              </Tooltip>
            )}
            {canApprove && d.reportStatus === 'approved' && (
              <Button variant="default" color="red" leftSection={<IconX size={16} />} onClick={() => setUnapproving(true)}>
                Unapprove
              </Button>
            )}
          </Group>
        </Group>
      </Stack>
      {unapproving && <UnapproveModal d={d} onClose={() => setUnapproving(false)} />}
    </Card>
  )
}

function UnapproveModal({ d, onClose }: { d: RadDetail; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const unapprove = useUnapproveRad()
  return (
    <Modal opened onClose={onClose} title={`Unapprove ${d.testName}`}>
      <Stack gap="sm">
        <Text size="sm">The report goes back to draft and leaves the doctor’s screen until it is approved again.</Text>
        <Textarea label="Reason" withAsterisk autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button
            color="red"
            disabled={!reason.trim()}
            loading={unapprove.isPending}
            onClick={() => unapprove.mutate({ id: d.id, reason: reason.trim() }, { onSuccess: () => (notifySaved('Back to draft.'), onClose()), onError: (e) => showApiError(e) })}
          >
            Unapprove
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function FilesCard({ d }: { d: RadDetail }) {
  const canAdd = useCan(['radiology.results.create', 'radiology.acceptance.create'])
  const add = useAddRadFile()
  const remove = useRemoveRadFile()
  const open = async (docId: string) => {
    // Opened before the fetch so the browser does not block it as a pop-up.
    const w = window.open('', '_blank')
    try {
      const blob = await radFileBlob(d.id, docId)
      if (w) w.location.href = URL.createObjectURL(blob)
    } catch (e) {
      w?.close()
      showApiError(e)
    }
  }
  const editable = canAdd && d.reportStatus !== 'approved' && (d.status === 'in' || d.status === 'done')
  return (
    <Card withBorder radius="md">
      <Group justify="space-between" mb="xs">
        <Text fw={600}>Files</Text>
        {editable && (
          <FileButton
            accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={(f) => f && add.mutate({ id: d.id, file: f }, { onSuccess: () => notifySaved('File added.'), onError: (e) => showApiError(e) })}
          >
            {(props) => (
              <Button {...props} size="compact-sm" variant="light" leftSection={<IconFileUpload size={14} />} loading={add.isPending}>
                Add file
              </Button>
            )}
          </FileButton>
        )}
      </Group>
      <Stack gap={6}>
        {d.files.map((f) => (
          <Group key={f.id} justify="space-between" wrap="nowrap" gap={4}>
            <Anchor size="sm" component="button" onClick={() => open(f.id)} style={{ textAlign: 'left' }}>
              <Group gap={4} wrap="nowrap">
                <IconPaperclip size={14} />
                <span>{f.name}</span>
              </Group>
            </Anchor>
            {editable && (
              <ActionIcon
                loading={remove.isPending}
                variant="subtle"
                color="red"
                aria-label={`Remove ${f.name}`}
                onClick={() => remove.mutate({ id: d.id, docId: f.id }, { onError: (e) => showApiError(e) })}
              >
                <IconTrash size={14} />
              </ActionIcon>
            )}
          </Group>
        ))}
        {!d.files.length && (
          <Text size="xs" c="dimmed">
            Images or PDFs (at most 2 MB each). They are kept with the patient’s documents too.
          </Text>
        )}
      </Stack>
    </Card>
  )
}

function HistoryCard({ d }: { d: RadDetail }) {
  return (
    <Card withBorder radius="md">
      <Text fw={600} mb="xs">
        Patient history
      </Text>
      <Stack gap={6}>
        {d.history.map((h) => (
          <div key={h.id}>
            <Anchor size="sm" href={radPrintUrl(h.id)} target="_blank">
              {h.testName}
            </Anchor>
            <Text size="xs" c="dimmed">
              {formatDateTime(h.approvedAt)}
              {h.finding ? ` · ${h.finding}` : ''}
            </Text>
          </div>
        ))}
        {!d.history.length && (
          <Text size="xs" c="dimmed">
            No earlier radiology reports.
          </Text>
        )}
      </Stack>
    </Card>
  )
}

/** The radiologist's own signature image, printed on the reports they approve. */
function SignatureCard() {
  const canApprove = useCan('radiology.results.approve')
  const { data } = useMySignature(canApprove)
  const upload = useUploadSignature()
  const remove = useRemoveSignature()
  if (!canApprove) return null
  return (
    <Card withBorder radius="md">
      <Group gap={6} mb={4}>
        <IconSignature size={16} />
        <Text fw={600}>My signature</Text>
      </Group>
      <Text size="xs" c="dimmed" mb="xs">
        {data?.has
          ? `On file${data.updatedAt ? ` since ${formatDateTime(data.updatedAt)}` : ''}. It prints on the reports you approve.`
          : 'No signature yet: your reports print your name only. Upload a PNG or JPEG (at most 300 KB), ideally on a white background.'}
      </Text>
      <Group gap="xs">
        <FileButton accept="image/png,image/jpeg,image/webp" onChange={(f) => f && upload.mutate(f, { onSuccess: () => notifySaved('Signature saved.'), onError: (e) => showApiError(e) })}>
          {(props) => (
            <Button {...props} size="compact-sm" variant="light" loading={upload.isPending}>
              {data?.has ? 'Replace' : 'Upload'}
            </Button>
          )}
        </FileButton>
        {data?.has && (
          <Button size="compact-sm" variant="subtle" color="red" loading={remove.isPending} onClick={() => remove.mutate(undefined, { onError: (e) => showApiError(e) })}>
            Remove
          </Button>
        )}
      </Group>
    </Card>
  )
}

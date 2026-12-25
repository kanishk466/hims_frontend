import { Alert, Badge, Button, Card, FileInput, Group, Image, Modal, NumberInput, ScrollArea, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconPlus, IconPrinter, IconUpload } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { createCssdRequest, issueToPatient, otFileBlob, removeOtFile, saveNote, uploadOtFile } from '@/api/ot'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDate, formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { CSSD_STATUS_COLORS, CSSD_STATUS_LABELS, type OperativeNote, type OtFile, type OtView, type StockItem, type TatData } from '@/types/ot'
import { ANAESTHESIA_TYPES, otNotePrintPath, writable } from './otLib'
import { useBookingCssd, useCssdSets, useEncounters, useFlowSheet, useIssued, useIssueLocations, useIssueStock, useOtContext, useOtFiles, useOtMutation, useOtRecords } from './queries'
import { openBlobInNewTab } from '@/lib/openTab'

// ------------------------------------------------------------------ operation notes

type NoteBody = Omit<OperativeNote, 'by'>
const WOUND = [
  { value: 'clean', label: 'Clean' },
  { value: 'cleanContaminated', label: 'Clean-contaminated' },
  { value: 'contaminated', label: 'Contaminated' },
  { value: 'dirty', label: 'Dirty' },
]

/** Department of surgery (operation notes): the first save marks the surgery done and puts it on the bill. */
export function NotesForm({ b }: { b: OtView }) {
  const { data: ctx } = useOtContext()
  const { data: tat } = useOtRecords<TatData>(b.id, ['tat'])
  const can = useCan('ot.notes.edit') && writable(b)
  const canPrint = useCan(['ot.notes.print', 'ot.booking.print'])
  const n = b.operativeNote
  const [f, setF] = useState<NoteBody>({
    procedureDone: n?.procedureDone ?? '',
    preOpDiagnosis: n?.preOpDiagnosis ?? '',
    postOpDiagnosis: n?.postOpDiagnosis ?? '',
    anaesthesiaType: n?.anaesthesiaType ?? b.anaesthesia,
    approach: n?.approach ?? '',
    findings: n?.findings ?? '',
    complications: n?.complications ?? '',
    countsCorrect: n?.countsCorrect ?? '',
    drains: n?.drains ?? '',
    implants: n?.implants ?? '',
    bloodLoss: n?.bloodLoss ?? '',
    postOpInstructions: n?.postOpInstructions ?? '',
    department: n?.department ?? '',
    natureOfSurgery: n?.natureOfSurgery ?? '',
    woundClass: n?.woundClass ?? '',
    asaClass: n?.asaClass ?? '',
  })
  const m = useOtMutation((v: NoteBody) => saveNote(b.id, v))
  const steps = tat?.find((r) => r.status === 'active')?.data.steps ?? {}
  const insert = (field: 'procedureDone' | 'findings' | 'postOpInstructions', id: string | null) => {
    const t = ctx?.templates.find((x) => x.id === id)
    if (t) setF({ ...f, [field]: f[field] ? `${f[field]}\n${t.body}` : t.body })
  }
  const tpl = (header: string) => (ctx?.templates ?? []).filter((t) => t.header === header).map((t) => ({ value: t.id, label: t.name }))
  return (
    <Stack gap="md">
      {b.status === 'received' && can && <Alert color="blue">Saving the operation notes marks the surgery done and charges {b.serviceName ?? 'it'} on the running bill.</Alert>}
      <Card withBorder radius="md">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Textarea label="Pre-operative diagnosis" autosize minRows={2} value={f.preOpDiagnosis} onChange={(e) => setF({ ...f, preOpDiagnosis: e.currentTarget.value })} readOnly={!can} />
          <Textarea label="Post-operative diagnosis" autosize minRows={2} value={f.postOpDiagnosis} onChange={(e) => setF({ ...f, postOpDiagnosis: e.currentTarget.value })} readOnly={!can} />
          <Select label="Anaesthesia type" data={ANAESTHESIA_TYPES} value={f.anaesthesiaType || null} onChange={(v) => setF({ ...f, anaesthesiaType: v ?? '' })} readOnly={!can} />
          <Select
            label="Approach"
            data={['Open', 'Laparoscopic', 'Endoscopic', 'Robotic', 'Percutaneous']}
            value={f.approach || null}
            onChange={(v) => setF({ ...f, approach: v ?? '' })}
            readOnly={!can}
            clearable
          />
        </SimpleGrid>
        <Text size="sm" mt="sm">
          <b>Team involved:</b> Operating surgeon {b.surgeonName}
          {b.anaesthetist ? ` · Anaesthetist ${b.anaesthetist}` : ''}
          {steps.surgeryStart ? ` · Surgery ${formatDateTime(steps.surgeryStart)}${steps.surgeryEnd ? ` to ${formatDateTime(steps.surgeryEnd)}` : ''}` : ''}
        </Text>
        <Text size="sm">
          <b>Primary procedure:</b> {b.procedure}
          {b.extraSurgeries.length ? ` · Secondary: ${b.extraSurgeries.map((x) => x.name).join(', ')}` : ''}
        </Text>
        <Group align="flex-end" mt="sm">
          {can && <Select label="Procedure template" data={tpl('procedure')} value={null} onChange={(v) => insert('procedureDone', v)} placeholder="Insert a template" w={280} clearable />}
        </Group>
        <Textarea label="Procedure done" withAsterisk autosize minRows={6} value={f.procedureDone} onChange={(e) => setF({ ...f, procedureDone: e.currentTarget.value })} readOnly={!can} mt="xs" />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm" mt="sm">
          <Stack gap={2}>
            <Textarea label="Findings" autosize minRows={2} value={f.findings} onChange={(e) => setF({ ...f, findings: e.currentTarget.value })} readOnly={!can} />
            {can && tpl('findings').length > 0 && <Select size="xs" data={tpl('findings')} value={null} onChange={(v) => insert('findings', v)} placeholder="Insert a findings template" clearable />}
          </Stack>
          <Textarea label="Complications" autosize minRows={2} value={f.complications} onChange={(e) => setF({ ...f, complications: e.currentTarget.value })} readOnly={!can} />
          <TextInput label="Counts correct" value={f.countsCorrect} onChange={(e) => setF({ ...f, countsCorrect: e.currentTarget.value })} readOnly={!can} />
          <TextInput label="Drains" value={f.drains} onChange={(e) => setF({ ...f, drains: e.currentTarget.value })} readOnly={!can} />
          <TextInput label="Implants" value={f.implants} onChange={(e) => setF({ ...f, implants: e.currentTarget.value })} readOnly={!can} />
          <TextInput label="Blood loss" value={f.bloodLoss} onChange={(e) => setF({ ...f, bloodLoss: e.currentTarget.value })} readOnly={!can} />
        </SimpleGrid>
        <Stack gap={2} mt="sm">
          <Textarea label="Post-operative instructions" autosize minRows={3} value={f.postOpInstructions} onChange={(e) => setF({ ...f, postOpInstructions: e.currentTarget.value })} readOnly={!can} />
          {can && tpl('postOp').length > 0 && (
            <Select size="xs" data={tpl('postOp')} value={null} onChange={(v) => insert('postOpInstructions', v)} placeholder="Insert a post-op template" clearable w={280} />
          )}
        </Stack>
        <Text fw={600} mt="md" mb={4}>
          Classification
        </Text>
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
          <TextInput label="Department" value={f.department} onChange={(e) => setF({ ...f, department: e.currentTarget.value })} readOnly={!can} />
          <Select
            label="Nature of surgery"
            data={[
              { value: 'elective', label: 'Elective' },
              { value: 'emergency', label: 'Emergency' },
            ]}
            value={f.natureOfSurgery || null}
            onChange={(v) => setF({ ...f, natureOfSurgery: (v as NoteBody['natureOfSurgery']) ?? '' })}
            readOnly={!can}
            clearable
          />
          <Select label="Wound classification" data={WOUND} value={f.woundClass || null} onChange={(v) => setF({ ...f, woundClass: (v as NoteBody['woundClass']) ?? '' })} readOnly={!can} clearable />
          <Select
            label="ASA classification"
            data={['1', '2', '3', '4', '5', '6']}
            value={f.asaClass || null}
            onChange={(v) => setF({ ...f, asaClass: (v as NoteBody['asaClass']) ?? '' })}
            readOnly={!can}
            clearable
          />
        </SimpleGrid>
        <Group justify="space-between" mt="md">
          <Text size="xs" c="dimmed">
            {n?.by ? `Entry by ${n.by}${b.doneAt ? `, surgery done ${formatDateTime(b.doneAt)}` : ''}` : ''}
          </Text>
          <Group>
            {canPrint && n && (
              <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={otNotePrintPath(b.id)} target="_blank">
                Print
              </Button>
            )}
            {can && (
              <Button
                disabled={f.procedureDone.trim().length < 2}
                loading={m.isPending}
                onClick={() =>
                  m.mutate(
                    { ...f, ...(steps.surgeryStart ? { startedAt: steps.surgeryStart } : {}), ...(steps.surgeryEnd ? { endedAt: steps.surgeryEnd } : {}) },
                    {
                      onSuccess: (x) => notifySaved(x.status === 'done' && b.status === 'received' ? 'Operation notes saved; the surgery is done and charged.' : 'Operation notes saved.'),
                      onError: (e) => showApiError(e),
                    },
                  )
                }
              >
                Save
              </Button>
            )}
          </Group>
        </Group>
      </Card>
    </Stack>
  )
}

// ------------------------------------------------------------------ images and documents

function FileThumb({ b, f }: { b: OtView; f: OtFile }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    if (f.mimeType.startsWith('image/'))
      otFileBlob(b.id, f.id)
        .then((blob) => {
          made = URL.createObjectURL(blob)
          if (alive) setUrl(made)
        })
        .catch(() => undefined)
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [b.id, f.id, f.mimeType])
  return url ? <Image src={url} alt={f.name} h={120} fit="contain" radius="sm" /> : <Text size="sm">{f.mimeType === 'application/pdf' ? 'PDF' : 'File'}</Text>
}

const openFile = async (b: OtView, f: OtFile) => {
  try {
    await openBlobInNewTab(() => otFileBlob(b.id, f.id))
  } catch (e) {
    showApiError(e)
  }
}

/** OT images (and the documents list): uploaded for this surgery, kept with the patient. */
export function FilesTab({ b, images }: { b: OtView; images: boolean }) {
  const { data: ctx } = useOtContext()
  const { data } = useOtFiles(b.id)
  const can = useCan('ot.flowsheet.edit') && writable(b)
  const [file, setFile] = useState<File | null>(null)
  const [form, setForm] = useState<string | null>(images ? 'otImage' : null)
  const [narration, setNarration] = useState('')
  const up = useOtMutation(() => uploadOtFile(b.id, form!, file!, narration))
  const rm = useOtMutation((docId: string) => removeOtFile(b.id, docId))
  const list = (data ?? []).filter((f) => (images ? f.kind === 'otImage' : f.kind !== 'otImage' && f.kind !== 'photo'))
  return (
    <Stack gap="md">
      {can && (
        <Card withBorder radius="md">
          <Group align="flex-end" gap="sm">
            {!images && (
              <Select label="Form name" data={(ctx?.docForms ?? []).filter((d) => d.key !== 'clinicalPhoto').map((d) => ({ value: d.key, label: d.label }))} value={form} onChange={setForm} w={260} />
            )}
            <FileInput
              label={images ? 'Search image' : 'File'}
              placeholder="Choose file"
              value={file}
              onChange={setFile}
              accept={images ? 'image/png,image/jpeg,image/webp' : 'image/png,image/jpeg,image/webp,application/pdf'}
              w={240}
              clearable
            />
            <TextInput label="Narration" value={narration} onChange={(e) => setNarration(e.currentTarget.value)} w={260} />
            <Button
              leftSection={<IconUpload size={16} />}
              disabled={!file || !form}
              loading={up.isPending}
              onClick={() =>
                up.mutate(undefined, {
                  onSuccess: () => {
                    notifySaved('Uploaded.')
                    setFile(null)
                    setNarration('')
                  },
                  onError: (e) => showApiError(e),
                })
              }
            >
              {images ? 'Save image' : 'Upload'}
            </Button>
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            JPEG, PNG, WebP{images ? '' : ' or PDF'}, up to 2 MB.
          </Text>
        </Card>
      )}
      {images ? (
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }}>
          {list.map((f) => (
            <Card key={f.id} withBorder radius="md" p="xs">
              <FileThumb b={b} f={f} />
              <Text size="xs" mt={4} lineClamp={2}>
                {f.name}
              </Text>
              <Text size="xs" c="dimmed">
                {formatDateTime(f.uploadedAt)} · {f.uploadedByName}
              </Text>
              <Group gap={4} mt={4}>
                <Button size="compact-xs" variant="light" onClick={() => void openFile(b, f)}>
                  View
                </Button>
                {can && f.thisSurgery && (
                  <Button loading={rm.isPending} size="compact-xs" variant="subtle" color="red" onClick={() => rm.mutate(f.id, { onError: (e) => showApiError(e) })}>
                    Remove
                  </Button>
                )}
              </Group>
            </Card>
          ))}
        </SimpleGrid>
      ) : (
        <Card withBorder radius="md" p={0}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Upload date</Table.Th>
                <Table.Th>Document</Table.Th>
                <Table.Th>By</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.map((f) => (
                <Table.Tr key={f.id}>
                  <Table.Td>{formatDateTime(f.uploadedAt)}</Table.Td>
                  <Table.Td>
                    {f.name} {f.thisSurgery && <Badge size="xs">This surgery</Badge>}
                  </Table.Td>
                  <Table.Td>{f.uploadedByName}</Table.Td>
                  <Table.Td>
                    <Button size="compact-xs" variant="light" onClick={() => void openFile(b, f)}>
                      View
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      {!list.length && (
        <Text size="sm" c="dimmed">
          Nothing uploaded yet.
        </Text>
      )}
    </Stack>
  )
}

// ------------------------------------------------------------------ patient issue

/** Patient issue: medicines and consumables used in the OT, from a store's stock, charged at MRP. */
export function IssueTab({ b }: { b: OtView }) {
  const { data: locs } = useIssueLocations()
  const { data: issued } = useIssued(b.id)
  const can = useCan('ot.issue.create') && writable(b) && b.admissionOpen
  const [loc, setLoc] = useState<string | null>(null)
  const location = loc ?? locs?.[0]?.id ?? null
  const [q, setQ] = useState('')
  const { data: stock } = useIssueStock(can ? location : null, q)
  const [lines, setLines] = useState<{ item: StockItem; qty: number }[]>([])
  const [remarks, setRemarks] = useState('')
  const m = useOtMutation(() => issueToPatient(b.id, { locationId: location!, items: lines.map((l) => ({ itemId: l.item.itemId, qty: l.qty })), remarks }))
  return (
    <Stack gap="md">
      {can && (
        <Card withBorder radius="md">
          <Group align="flex-end" gap="sm">
            <Select
              label="Issue from"
              data={(locs ?? []).map((l) => ({ value: l.id, label: `${l.name}${l.mine ? ' (mine)' : ''}` }))}
              value={location}
              onChange={(v) => (setLoc(v), setLines([]))}
              w={260}
            />
            <TextInput label="Search by any name" value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} />
          </Group>
          <ScrollArea h={180} mt="xs">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Item</Table.Th>
                  <Table.Th>Available</Table.Th>
                  <Table.Th>Expiry</Table.Th>
                  <Table.Th>MRP</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(stock ?? []).map((s) => (
                  <Table.Tr key={s.itemId}>
                    <Table.Td>{s.name}</Table.Td>
                    <Table.Td>
                      {s.qty} {s.unit}
                    </Table.Td>
                    <Table.Td>{formatDate(s.expiry)}</Table.Td>
                    <Table.Td>{formatINR(s.mrpPaise)}</Table.Td>
                    <Table.Td>
                      <Button
                        size="compact-xs"
                        variant="light"
                        leftSection={<IconPlus size={12} />}
                        disabled={lines.some((l) => l.item.itemId === s.itemId)}
                        onClick={() => setLines([...lines, { item: s, qty: 1 }])}
                      >
                        Add
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea>
          {lines.length > 0 && (
            <>
              <Table mt="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Item</Table.Th>
                    <Table.Th>Quantity</Table.Th>
                    <Table.Th>Amount (MRP)</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {lines.map((l, i) => (
                    <Table.Tr key={l.item.itemId}>
                      <Table.Td>{l.item.name}</Table.Td>
                      <Table.Td>
                        <NumberInput
                          size="xs"
                          w={90}
                          min={1}
                          max={l.item.qty}
                          value={l.qty}
                          onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(v) || 1 } : x)))}
                          aria-label={`Quantity of ${l.item.name}`}
                        />
                      </Table.Td>
                      <Table.Td>{formatINR(l.qty * l.item.mrpPaise)}</Table.Td>
                      <Table.Td>
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                          Remove
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
              <Group align="flex-end" justify="space-between" mt="sm">
                <TextInput label="Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} w={320} />
                <Button
                  loading={m.isPending}
                  onClick={() =>
                    m.mutate(undefined, {
                      onSuccess: () => {
                        notifySaved('Issued to the patient; charged on the running bill.')
                        setLines([])
                        setRemarks('')
                      },
                      onError: (e) => showApiError(e),
                    })
                  }
                >
                  Issue
                </Button>
              </Group>
            </>
          )}
        </Card>
      )}
      <Card withBorder radius="md" p={0}>
        <Text fw={600} p="sm" pb={0}>
          Issued on this surgery
        </Text>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Time</Table.Th>
              <Table.Th>Item</Table.Th>
              <Table.Th>Qty</Table.Th>
              <Table.Th>Amount</Table.Th>
              <Table.Th>By</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(issued ?? []).map((l) => (
              <Table.Tr key={l.id} style={l.status !== 'active' ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>
                <Table.Td>{formatDateTime(l.at)}</Table.Td>
                <Table.Td>{l.name}</Table.Td>
                <Table.Td>{l.qty}</Table.Td>
                <Table.Td>{formatINR(l.amountPaise)}</Table.Td>
                <Table.Td>{l.byName}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
    </Stack>
  )
}

// ------------------------------------------------------------------ CSSD for this surgery

export function CaseCssdTab({ b }: { b: OtView }) {
  const { data } = useBookingCssd(b.id)
  const { data: sets } = useCssdSets()
  const can = useCan('cssd.requests.create') && b.status !== 'cancelled' && b.status !== 'done'
  const [open, setOpen] = useState(false)
  const [lines, setLines] = useState<{ setId: string; qty: number }[]>([{ setId: '', qty: 1 }])
  const m = useOtMutation(() => createCssdRequest({ bookingId: b.id, lines: lines.filter((l) => l.setId), remarks: '' }))
  return (
    <Stack gap="md">
      {can && (
        <Group>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setOpen(true)}>
            Request CSSD sets
          </Button>
        </Group>
      )}
      <Card withBorder radius="md" p={0}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Request</Table.Th>
              <Table.Th>Sets</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>Short</Table.Th>
              <Table.Th>Requested</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data ?? []).map((r) => (
              <Table.Tr key={r.id}>
                <Table.Td>{r.reqNo}</Table.Td>
                <Table.Td>{r.lines.map((l) => `${l.name} × ${l.qty}`).join(', ')}</Table.Td>
                <Table.Td>
                  <Badge color={CSSD_STATUS_COLORS[r.status]}>{CSSD_STATUS_LABELS[r.status]}</Badge>
                </Table.Td>
                <Table.Td>{r.shortfall.map((s) => `${s.name} × ${s.missing}`).join(', ')}</Table.Td>
                <Table.Td>
                  {formatDateTime(r.createdAt)} · {r.createdByName}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      <Text size="xs" c="dimmed">
        Count the instruments used and send the sets back from CSSD → Request / return.
      </Text>
      {open && (
        <Modal opened onClose={() => setOpen(false)} title="Send CSSD requisition">
          <Stack gap="sm">
            {lines.map((l, i) => (
              <Group key={i} align="flex-end">
                <Select
                  label="Set"
                  data={(sets ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.available} available)` }))}
                  value={l.setId || null}
                  onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, setId: v ?? '' } : x)))}
                  w={280}
                />
                <NumberInput label="Copies" min={1} max={20} w={90} value={l.qty} onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(v) || 1 } : x)))} />
              </Group>
            ))}
            <Button size="xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => setLines([...lines, { setId: '', qty: 1 }])} w="fit-content">
              Add another set
            </Button>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setOpen(false)}>
                Close
              </Button>
              <Button
                disabled={!lines.some((l) => l.setId)}
                loading={m.isPending}
                onClick={() =>
                  m.mutate(undefined, {
                    onSuccess: (r) => {
                      notifySaved(`${r.reqNo} sent to the CSSD.`)
                      setOpen(false)
                      setLines([{ setId: '', qty: 1 }])
                    },
                    onError: (e) => showApiError(e),
                  })
                }
              >
                Send
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Stack>
  )
}

// ------------------------------------------------------------------ chart review

export function EncountersTab({ b }: { b: OtView }) {
  const { data } = useEncounters(b.id)
  return (
    <Card withBorder radius="md" p={0}>
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Date</Table.Th>
            <Table.Th>Encounter no.</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th>Doctor</Table.Th>
            <Table.Th>Department</Table.Th>
            <Table.Th>Status</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(data ?? []).map((v) => (
            <Table.Tr key={v.id}>
              <Table.Td>{formatDate(v.date)}</Table.Td>
              <Table.Td>{v.visitNo}</Table.Td>
              <Table.Td>
                <Badge variant="light" color={v.type === 'IPD' ? 'violet' : v.type === 'Emergency' ? 'red' : 'blue'}>
                  {v.type}
                </Badge>
              </Table.Td>
              <Table.Td>{v.doctorName}</Table.Td>
              <Table.Td>{v.departmentName}</Table.Td>
              <Table.Td>{v.status}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  )
}

/** Flow sheet: vitals, lab results and medicines, newest first. */
export function FlowSheetTab({ b }: { b: OtView }) {
  const [days, setDays] = useState('30')
  const { data } = useFlowSheet(b.id, Number(days))
  return (
    <Stack gap="md">
      <Select
        label="Period"
        w={200}
        value={days}
        onChange={(v) => setDays(v ?? '30')}
        data={[
          { value: '7', label: 'Last 7 days' },
          { value: '30', label: 'Last month' },
          { value: '90', label: 'Last 3 months' },
          { value: '365', label: 'Last 12 months' },
        ]}
      />
      <Card withBorder radius="md" p={0}>
        <Text fw={700} p="sm" pb={0}>
          Vitals
        </Text>
        <ScrollArea>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                {['Time', 'Source', 'BP', 'Pulse', 'Resp', 'Temp °F', 'SpO₂', 'Weight', 'Sugar'].map((h) => (
                  <Table.Th key={h}>{h}</Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(data?.vitals ?? []).map((v, i) => (
                <Table.Tr key={`${v.at}-${i}`}>
                  <Table.Td>{formatDateTime(v.at)}</Table.Td>
                  <Table.Td>{v.source}</Table.Td>
                  <Table.Td>{v.bp}</Table.Td>
                  <Table.Td>{v.pulse ?? ''}</Table.Td>
                  <Table.Td>{v.rr ?? ''}</Table.Td>
                  <Table.Td>{v.tempF ?? ''}</Table.Td>
                  <Table.Td>{v.spo2 ?? ''}</Table.Td>
                  <Table.Td>{v.weightKg ?? ''}</Table.Td>
                  <Table.Td>{v.sugar ?? ''}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Text fw={700} p="sm" pb={0}>
          Labs
        </Text>
        <ScrollArea>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                {['Date', 'Investigation', 'Parameter', 'Result', 'Range'].map((h) => (
                  <Table.Th key={h}>{h}</Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(data?.labs ?? []).map((l, i) => (
                <Table.Tr key={`${l.at}-${l.parameter}-${i}`}>
                  <Table.Td>{formatDate(l.at)}</Table.Td>
                  <Table.Td>{l.test}</Table.Td>
                  <Table.Td>{l.parameter}</Table.Td>
                  <Table.Td c={l.flag ? 'red' : undefined} fw={l.flag ? 700 : undefined}>
                    {l.value} {l.unit} {l.flag ?? ''}
                  </Table.Td>
                  <Table.Td>{l.range}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Text fw={700} p="sm" pb={0}>
          Medication
        </Text>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              {['Date', 'Medicine', 'Dose', 'Quantity', 'From'].map((h) => (
                <Table.Th key={h}>{h}</Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data?.medicines ?? []).map((x, i) => (
              <Table.Tr key={`${x.at}-${x.name}-${i}`}>
                <Table.Td>{formatDate(x.at)}</Table.Td>
                <Table.Td>{x.name}</Table.Td>
                <Table.Td>{x.dose}</Table.Td>
                <Table.Td>{x.qty}</Table.Td>
                <Table.Td>{x.from}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
    </Stack>
  )
}

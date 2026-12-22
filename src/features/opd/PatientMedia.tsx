/**
 * App modifications (11-Dec): the patient's photo (webcam or file), uploaded documents and a
 * SIMULATED biometric capture. On a new registration these are held here until the patient is
 * saved, then uploaded (the server keeps them in the database, at most 2 MB each).
 */
import { ActionIcon, Badge, Box, Button, Card, FileButton, Group, Image, Loader, Modal, Select, Stack, Text, Tooltip } from '@mantine/core'
import { IconCamera, IconEye, IconFileUpload, IconFingerprint, IconPhoto, IconTrash, IconUpload } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { patientDocumentBlob } from '@/api/patients'
import { compressImage, useDocumentBlob, useObjectUrl } from './patientMedia.lib'
import { showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { PATIENT_DOC_KIND_LABELS, type PatientDocument } from '@/types/opd'

const MAX_DOC_BYTES = 2 * 1024 * 1024
const DOC_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

export interface PendingDoc {
  key: string
  kind: PatientDocument['kind']
  file: File
}

/** Photo from the webcam (or a file when there is no camera). */
export function PhotoCapture({ patientId, photoDocId, pending, onChange }: { patientId?: string; photoDocId?: string | null; pending: Blob | null; onChange: (b: Blob | null) => void }) {
  const saved = useDocumentBlob(pending ? null : patientId, pending ? null : photoDocId)
  const url = useObjectUrl(pending ?? saved)
  const [cameraOpen, setCameraOpen] = useState(false)

  const fromFile = async (f: File | null) => {
    if (!f) return
    try {
      onChange(await compressImage(f))
    } catch {
      showApiError(new Error('That file is not an image.'))
    }
  }

  return (
    <Card withBorder radius="md" p="sm">
      <Stack gap="xs" align="center">
        <Text size="sm" fw={600} style={{ alignSelf: 'flex-start' }}>
          Patient photo
        </Text>
        <Box w={140} h={160} style={{ borderRadius: 8, overflow: 'hidden', background: 'var(--mantine-color-gray-1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {url ? <Image src={url} alt="Patient photo" w={140} h={160} fit="cover" /> : <IconPhoto size={48} color="var(--mantine-color-gray-5)" />}
        </Box>
        {pending && (
          <Badge size="xs" variant="light" color="orange">
            Saved with the patient
          </Badge>
        )}
        <Group gap={6}>
          <Button size="xs" leftSection={<IconCamera size={14} />} onClick={() => setCameraOpen(true)}>
            Capture
          </Button>
          <FileButton onChange={fromFile} accept="image/jpeg,image/png,image/webp">
            {(props) => (
              <Button size="xs" variant="default" leftSection={<IconUpload size={14} />} {...props}>
                Upload
              </Button>
            )}
          </FileButton>
          {pending && (
            <Tooltip label="Discard new photo">
              <ActionIcon variant="subtle" color="red" aria-label="Discard new photo" onClick={() => onChange(null)}>
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Stack>
      <CameraModal
        opened={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(b) => {
          onChange(b)
          setCameraOpen(false)
        }}
      />
    </Card>
  )
}

function CameraModal({ opened, onClose, onCapture }: { opened: boolean; onClose: () => void; onCapture: (b: Blob) => void }) {
  return (
    <Modal opened={opened} onClose={onClose} title="Capture photo" size="lg" centered>
      {opened && <CameraBody onClose={onClose} onCapture={onCapture} />}
    </Modal>
  )
}

function CameraBody({ onClose, onCapture }: { onClose: () => void; onCapture: (b: Blob) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(() => (typeof navigator.mediaDevices?.getUserMedia === 'function' ? null : 'This browser cannot use a camera here. Upload a photo instead.'))
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') return
    let stream: MediaStream | null = null
    let live = true
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false })
      .then((s) => {
        if (!live) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        if (video.current) {
          video.current.srcObject = s
          void video.current.play().catch(() => undefined)
        }
        setReady(true)
      })
      .catch(() => setError('The camera could not be opened. Allow camera access in the browser, or upload a photo instead.'))
    return () => {
      live = false
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const take = async () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')?.drawImage(v, 0, 0)
    onCapture(await compressImage(c))
  }

  return (
    <Stack>
      {error ? (
        <Text c="red" size="sm">
          {error}
        </Text>
      ) : (
        <Box style={{ position: 'relative', background: '#000', borderRadius: 8, minHeight: 240 }}>
          {!ready && (
            <Group justify="center" p="xl">
              <Loader color="gray" />
            </Group>
          )}
          <video ref={video} muted playsInline style={{ width: '100%', borderRadius: 8, display: ready ? 'block' : 'none' }} />
        </Box>
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button leftSection={<IconCamera size={16} />} onClick={take} disabled={!ready}>
          Take photo
        </Button>
      </Group>
    </Stack>
  )
}

/** SIMULATED: shows a scan and records that it happened. No fingerprint is read or stored. */
export function BiometricCapture({ capturedAt, pending, onCapture }: { capturedAt?: string | null; pending: boolean; onCapture: () => void }) {
  const [scanning, setScanning] = useState(false)
  const scan = () => {
    setScanning(true)
    window.setTimeout(() => {
      setScanning(false)
      onCapture()
    }, 1200)
  }
  const done = pending || !!capturedAt
  return (
    <Card withBorder radius="md" p="sm">
      <Stack gap="xs">
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            Biometric
          </Text>
          <Badge size="xs" variant="light" color="gray">
            Simulated
          </Badge>
        </Group>
        <Group gap="sm" wrap="nowrap">
          <IconFingerprint size={36} color={done ? 'var(--mantine-color-teal-6)' : 'var(--mantine-color-gray-5)'} />
          <Text size="xs" c="dimmed">
            {pending ? 'Captured; saved with the patient.' : capturedAt ? `Captured ${formatDateTime(capturedAt)}` : 'Not captured yet. No device is connected; this records a dummy capture.'}
          </Text>
        </Group>
        <Button size="xs" variant={done ? 'default' : 'filled'} leftSection={scanning ? <Loader size={12} color="white" /> : <IconFingerprint size={14} />} onClick={scan} disabled={scanning}>
          {scanning ? 'Scanning…' : done ? 'Capture again' : 'Capture fingerprint'}
        </Button>
      </Stack>
    </Card>
  )
}

/** Documents waiting to be uploaded, and those already saved. */
export function DocumentsSection({
  patientId,
  saved,
  pending,
  onAdd,
  onRemovePending,
  onRemoveSaved,
}: {
  patientId?: string
  saved: PatientDocument[]
  pending: PendingDoc[]
  onAdd: (d: PendingDoc) => void
  onRemovePending: (key: string) => void
  onRemoveSaved?: (doc: PatientDocument) => void
}) {
  const [kind, setKind] = useState<PatientDocument['kind']>('idProof')
  const [error, setError] = useState<string | null>(null)
  const others = saved.filter((d) => d.kind !== 'photo')

  const add = (files: File[]) => {
    setError(null)
    for (const f of files) {
      if (!DOC_TYPES.includes(f.type)) {
        setError(`${f.name}: only JPEG, PNG, WebP or PDF.`)
        continue
      }
      if (f.size > MAX_DOC_BYTES) {
        setError(`${f.name} is larger than 2 MB.`)
        continue
      }
      onAdd({ key: `${f.name}-${f.size}-${Date.now()}-${Math.random()}`, kind, file: f })
    }
  }

  const view = async (doc: PatientDocument) => {
    if (!patientId) return
    try {
      const blob = await patientDocumentBlob(patientId, doc.id)
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener')
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      showApiError(e)
    }
  }

  return (
    <Card withBorder radius="md" p="sm">
      <Stack gap="xs">
        <Text size="sm" fw={600}>
          Documents
        </Text>
        <Group gap={6} align="flex-end" wrap="nowrap">
          <Select
            size="xs"
            label="Type"
            data={Object.entries(PATIENT_DOC_KIND_LABELS)
              .filter(([k]) => k !== 'photo' && k !== 'otImage')
              .map(([value, label]) => ({ value, label }))}
            value={kind}
            onChange={(v) => setKind((v as PatientDocument['kind']) ?? 'other')}
            allowDeselect={false}
            style={{ flex: 1 }}
          />
          <FileButton onChange={add} accept={DOC_TYPES.join(',')} multiple>
            {(props) => (
              <Button size="xs" variant="default" leftSection={<IconFileUpload size={14} />} {...props}>
                Add file
              </Button>
            )}
          </FileButton>
        </Group>
        <Text size="xs" c="dimmed">
          JPEG, PNG, WebP or PDF, up to 2 MB each.
        </Text>
        {error && (
          <Text size="xs" c="red">
            {error}
          </Text>
        )}
        {pending.map((d) => (
          <Group key={d.key} justify="space-between" wrap="nowrap" gap={4}>
            <Text size="xs" truncate>
              {PATIENT_DOC_KIND_LABELS[d.kind]}: {d.file.name}
            </Text>
            <Group gap={4} wrap="nowrap">
              <Badge size="xs" variant="light" color="orange">
                to upload
              </Badge>
              <ActionIcon size="sm" variant="subtle" color="red" aria-label={`Remove ${d.file.name}`} onClick={() => onRemovePending(d.key)}>
                <IconTrash size={14} />
              </ActionIcon>
            </Group>
          </Group>
        ))}
        {others.map((d) => (
          <Group key={d.id} justify="space-between" wrap="nowrap" gap={4}>
            <Text size="xs" truncate>
              {PATIENT_DOC_KIND_LABELS[d.kind]}: {d.name}
            </Text>
            <Group gap={4} wrap="nowrap">
              <ActionIcon size="sm" variant="subtle" aria-label={`Open ${d.name}`} onClick={() => view(d)}>
                <IconEye size={14} />
              </ActionIcon>
              {onRemoveSaved && (
                <ActionIcon size="sm" variant="subtle" color="red" aria-label={`Remove ${d.name}`} onClick={() => onRemoveSaved(d)}>
                  <IconTrash size={14} />
                </ActionIcon>
              )}
            </Group>
          </Group>
        ))}
        {!pending.length && !others.length && (
          <Text size="xs" c="dimmed">
            No documents yet.
          </Text>
        )}
      </Stack>
    </Card>
  )
}

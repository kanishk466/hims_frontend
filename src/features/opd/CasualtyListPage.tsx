import { ActionIcon, Badge, Button, Card, Group, Menu, Modal, Select, Stack, Table, Text, Textarea, TextInput, Tooltip } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue, useInterval } from '@mantine/hooks'
import { IconBed, IconDots, IconDoorExit, IconExchange, IconRefresh } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import { CASUALTY_OUTCOMES, CASUALTY_OUTCOME_LABELS, type CasualtyOutcome, type CasualtyRow } from '@/types/opd'
import { BedPicker } from './BedPicker'
import { formatTat } from './format'
import { TempBadge } from './MlcBadge'
import { useCasualtyList, useChangeCasualtyBed, useChangeCasualtyPayer, useCloseCasualty, useEmergencyContext } from './queries'

const OUTCOME_SHORT: Record<CasualtyOutcome, string> = { discharged: 'Discharged', shifted: 'Shifted', referred: 'Referred', lama: 'LAMA', expired: 'Expired' }

const ymd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : null

/**
 * Casualty patient list (App modifications, 11-Dec): every casualty admission with its EMG
 * number, filtered by date (today by default), EMG no, name, contact, doctor and panel. TAT
 * runs from admission to now until the patient is discharged or shifted.
 */
export function CasualtyListPage() {
  const navigate = useNavigate()
  const today = todayIST()
  const canEdit = useCan('opd.emergency.edit')
  const [from, setFrom] = useState<string | null>(today)
  const [to, setTo] = useState<string | null>(today)
  const [emgNo, setEmgNo] = useState('')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [payerId, setPayerId] = useState<string | null>(null)
  const [status, setStatus] = useState<'all' | 'open' | 'closed'>('all')
  const [text] = useDebouncedValue({ emgNo: emgNo.trim(), name: name.trim(), mobile: mobile.trim() }, 300)
  const { data: ctx } = useEmergencyContext()
  const { data: rows, isFetching, refetch } = useCasualtyList({ from: from ?? undefined, to: to ?? undefined, ...text, doctorId: doctorId ?? undefined, payerId: payerId ?? undefined, status })
  const [closing, setClosing] = useState<CasualtyRow | null>(null)
  const [moving, setMoving] = useState<CasualtyRow | null>(null)
  const [paying, setPaying] = useState<CasualtyRow | null>(null)
  // TAT ticks every minute between refetches.
  const [now, setNow] = useState(() => Date.now())
  const tick = useInterval(() => setNow(Date.now()), 30_000)
  useEffect(() => {
    tick.start()
    return tick.stop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const tat = (r: CasualtyRow) => (r.closedAt ? r.tatMinutes : Math.max(0, Math.round((now - new Date(r.admittedAt).getTime()) / 60000)))

  const clear = () => {
    setFrom(today)
    setTo(today)
    setEmgNo('')
    setName('')
    setMobile('')
    setDoctorId(null)
    setPayerId(null)
    setStatus('all')
  }
  const openCount = (rows ?? []).filter((r) => !r.closedAt).length

  return (
    <Stack gap="lg">
      <PageHeader
        title="Casualty patient list"
        subtitle="Everyone admitted to casualty, with EMG number and time since admission (TAT)."
        actions={
          <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} loading={isFetching} onClick={() => refetch()}>
            Refresh
          </Button>
        }
      />
      <Card withBorder radius="md">
        <Group align="flex-end" gap="sm" wrap="wrap">
          <DatePickerInput label="From" valueFormat="DD-MM-YYYY" w={140} value={from} onChange={(d) => setFrom(ymd(d))} clearable maxDate={to ?? undefined} />
          <DatePickerInput label="To" valueFormat="DD-MM-YYYY" w={140} value={to} onChange={(d) => setTo(ymd(d))} clearable minDate={from ?? undefined} />
          <TextInput label="EMG no." value={emgNo} onChange={(e) => setEmgNo(e.currentTarget.value)} w={140} />
          <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} w={170} />
          <TextInput label="Contact" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.currentTarget.value)} w={140} />
          <Select label="Doctor" data={(ctx?.doctors ?? []).map((d) => ({ value: d.id, label: d.name }))} value={doctorId} onChange={setDoctorId} clearable w={180} placeholder="All" />
          <Select
            label="Panel"
            data={[{ value: 'cash', label: 'Cash' }, ...(ctx?.panels ?? []).map((p) => ({ value: p.id, label: p.name }))]}
            value={payerId}
            onChange={setPayerId}
            clearable
            w={170}
            placeholder="All"
          />
          <Select
            label="Status"
            data={[
              { value: 'all', label: 'All' },
              { value: 'open', label: 'In casualty' },
              { value: 'closed', label: 'Discharged / shifted' },
            ]}
            value={status}
            onChange={(v) => setStatus((v as typeof status) ?? 'all')}
            allowDeselect={false}
            w={170}
          />
          <Button variant="subtle" color="gray" onClick={clear}>
            Reset
          </Button>
        </Group>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Group justify="space-between" p="sm">
          <Text fw={600}>
            {rows?.length ?? 0} admission{rows?.length === 1 ? '' : 's'}
          </Text>
          <Badge variant="light" color="red">
            {openCount} in casualty
          </Badge>
        </Group>
        <Table.ScrollContainer minWidth={1380}>
          <Table highlightOnHover verticalSpacing={6} striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Emergency no.</Table.Th>
                <Table.Th>UHID</Table.Th>
                <Table.Th>Patient name</Table.Th>
                <Table.Th>Contact</Table.Th>
                <Table.Th>Admitted</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Admitted by</Table.Th>
                <Table.Th>TAT</Table.Th>
                <Table.Th>Bed / panel</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(rows ?? []).map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td>
                    <Text size="sm" ff="monospace" fw={600} style={{ whiteSpace: 'nowrap' }}>
                      {r.emgNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" ff="monospace" style={{ whiteSpace: 'nowrap' }}>
                      {r.uhid}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      <Text size="sm" fw={500} style={{ cursor: 'pointer' }} onClick={() => navigate(`/opd/patients/${r.patientId}`)}>
                        {r.patientName}
                      </Text>
                      <TempBadge temporary={r.temporary} size="xs" />
                      {r.mlc && (
                        <Badge size="xs" color="red" variant="filled" style={{ flexShrink: 0, overflow: 'visible' }}>
                          MLC
                        </Badge>
                      )}
                    </Group>
                    {r.broughtFrom && (
                      <Text size="xs" c="dimmed" lineClamp={1} title={r.broughtFrom}>
                        From: {r.broughtFrom}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>{r.mobile || '—'}</Table.Td>
                  <Table.Td>
                    <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(r.admittedAt)}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.doctorName}</Table.Td>
                  <Table.Td>{r.admittedByName}</Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={600} c={r.closedAt ? 'dimmed' : tat(r) >= 240 ? 'red.7' : tat(r) >= 120 ? 'orange.7' : undefined} data-testid="tat">
                      {formatTat(tat(r))}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="xs">{r.bedLabel ?? 'No bed'}</Text>
                    <Text size="xs" c="dimmed">
                      {r.payerName}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {r.closedAt ? (
                      <Tooltip label={`${r.outcomeLabel ?? ''}: ${formatDateTime(r.closedAt)} by ${r.closedByName ?? ''}${r.outcomeNote ? ` · ${r.outcomeNote}` : ''}`}>
                        <Badge variant="light" color="gray" style={{ whiteSpace: 'nowrap', overflow: 'visible' }}>
                          {r.outcome ? OUTCOME_SHORT[r.outcome] : 'Closed'}
                        </Badge>
                      </Tooltip>
                    ) : (
                      <Badge variant="light" color="red" style={{ whiteSpace: 'nowrap', overflow: 'visible' }}>
                        In casualty
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {canEdit && !r.closedAt && (
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon variant="subtle" aria-label={`Actions for ${r.emgNo}`}>
                            <IconDots size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconDoorExit size={14} />} onClick={() => setClosing(r)}>
                            Discharge / shift
                          </Menu.Item>
                          <Menu.Item leftSection={<IconBed size={14} />} onClick={() => setMoving(r)}>
                            Change bed
                          </Menu.Item>
                          <Menu.Item leftSection={<IconExchange size={14} />} onClick={() => setPaying(r)}>
                            Change panel
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
              {!rows?.length && (
                <Table.Tr>
                  <Table.Td colSpan={11}>
                    <Text size="sm" c="dimmed" ta="center" py="md">
                      No casualty admissions for these filters.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {closing && <CloseModal row={closing} onClose={() => setClosing(null)} />}
      {moving && <BedModal row={moving} onClose={() => setMoving(null)} />}
      {paying && <PayerModal row={paying} panels={ctx?.panels ?? []} onClose={() => setPaying(null)} />}
    </Stack>
  )
}

function CloseModal({ row, onClose }: { row: CasualtyRow; onClose: () => void }) {
  const close = useCloseCasualty()
  const [outcome, setOutcome] = useState<CasualtyOutcome | null>(null)
  const [note, setNote] = useState('')
  return (
    <Modal opened onClose={onClose} title={`Discharge / shift ${row.emgNo}`} centered>
      <Stack>
        <Text size="sm">
          {row.patientName} ({row.uhid}){row.bedLabel ? `, ${row.bedLabel}` : ''}. The bed becomes free.
        </Text>
        <Select
          label="Outcome"
          withAsterisk
          data={CASUALTY_OUTCOMES.map((o) => ({ value: o, label: CASUALTY_OUTCOME_LABELS[o] }))}
          value={outcome}
          onChange={(v) => setOutcome(v as CasualtyOutcome | null)}
          data-autofocus
        />
        <Textarea label="Note" placeholder="Ward / ICU, hospital referred to, advice…" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!outcome}
            loading={close.isPending}
            onClick={() =>
              close.mutate(
                { id: row.id, outcome: outcome!, note: note.trim() || undefined },
                {
                  onSuccess: (r) => {
                    notifySaved(`${r.emgNo}: ${r.outcomeLabel}`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function BedModal({ row, onClose }: { row: CasualtyRow; onClose: () => void }) {
  const { data: ctx } = useEmergencyContext()
  const change = useChangeCasualtyBed()
  const [bedId, setBedId] = useState<string | null>(row.bedId)
  return (
    <Modal opened onClose={onClose} title={`Change bed: ${row.emgNo}`} size="lg" centered>
      <Stack>
        <Text size="sm">
          {row.patientName}: now {row.bedLabel ?? 'no bed'}.
        </Text>
        <BedPicker beds={ctx?.beds ?? []} value={bedId} onChange={setBedId} currentBedId={row.bedId} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={change.isPending}
            onClick={() =>
              change.mutate(
                { id: row.id, bedId },
                {
                  onSuccess: (r) => {
                    notifySaved(r.bedLabel ? `Moved to ${r.bedLabel}` : 'Taken off the bed')
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            {bedId ? 'Move' : 'No bed'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function PayerModal({ row, panels, onClose }: { row: CasualtyRow; panels: { id: string; name: string }[]; onClose: () => void }) {
  const change = useChangeCasualtyPayer()
  const [payerId, setPayerId] = useState(row.payerId)
  return (
    <Modal opened onClose={onClose} title={`Change panel: ${row.emgNo}`} centered>
      <Stack>
        <Select
          label="Panel"
          data={[{ value: 'cash', label: 'Cash (self-pay)' }, ...panels.map((p) => ({ value: p.id, label: p.name }))]}
          value={payerId}
          onChange={(v) => setPayerId(v ?? 'cash')}
          allowDeselect={false}
          description="Not possible once a bill is made on this visit"
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={payerId === row.payerId}
            loading={change.isPending}
            onClick={() =>
              change.mutate(
                { id: row.id, payerId },
                {
                  onSuccess: (r) => {
                    notifySaved(`${r.emgNo}: ${r.payerName}`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

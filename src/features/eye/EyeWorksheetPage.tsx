import { Badge, Button, Card, Group, Menu, Modal, Select, Stack, Table, Tabs, Text, TextInput, Title } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { IconDots, IconEye, IconHistory, IconPrinter, IconSearch, IconStethoscope } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { formatDate, formatDay, formatTime, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { OptometryStatus, Pair, WorksheetRow } from '@/types/eye'
import { EYE_FINDINGS, PRIORITY_LABEL, SURGERY_EYE_LABEL } from '@/types/eye'
import { useDoctors } from '../masters/queries'
import { rxSummary, SURGERY_STATUS } from './eyeLib'
import { useEyeHistory, useEyeWorksheet } from './queries'

const OPT: Record<OptometryStatus, { label: string; color: string }> = {
  pending: { label: 'Waiting', color: 'orange' },
  inProgress: { label: 'In progress', color: 'yellow' },
  done: { label: 'Done', color: 'teal' },
}
const DR: Record<string, { label: string; color: string }> = {
  checkedIn: { label: 'Waiting', color: 'gray' },
  billed: { label: 'Waiting', color: 'gray' },
  vitalsDone: { label: 'Waiting', color: 'gray' },
  inConsultation: { label: 'With doctor', color: 'blue' },
  review: { label: 'Review', color: 'grape' },
  completed: { label: 'Seen', color: 'teal' },
}

const ymd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : undefined

/**
 * Eye (20-Dec): every patient of an eye department whose consultation is paid, with where they
 * are: optometrist (OP), doctor (DR), glasses, surgery. The optometrist opens the workup from
 * here; the doctor the consultation.
 */
export function EyeWorksheetPage() {
  const navigate = useNavigate()
  const [from, setFrom] = useState<string>(todayIST())
  const [to, setTo] = useState<string>(todayIST())
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [q] = useDebouncedValue(search, 300)
  const [history, setHistory] = useState<WorksheetRow | null>(null)
  const { data: rows, isLoading } = useEyeWorksheet({ from, to, doctorId: doctorId ?? undefined, q: q || undefined })
  const { data: doctors } = useDoctors()
  const canOptom = useCan(['eye.optometry.view', 'eye.optometry.create'])
  const canDoctor = useCan('opd.workbench.view')
  const canRx = useCan('eye.glassRx.print')
  const waitingOptom = (rows ?? []).filter((r) => r.optometry !== 'done').length

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Title order={2}>Eye worksheet</Title>
          <Text size="sm" c="dimmed">
            {rows ? `${rows.length} patient${rows.length === 1 ? '' : 's'} · ${waitingOptom} waiting for the optometrist` : ' '}
          </Text>
        </div>
      </Group>
      <Card withBorder p="sm">
        <Group align="flex-end" wrap="wrap">
          <DatePickerInput label="From" valueFormat="DD-MM-YYYY" value={from} onChange={(d) => setFrom(ymd(d) ?? todayIST())} w={140} />
          <DatePickerInput label="To" valueFormat="DD-MM-YYYY" value={to} onChange={(d) => setTo(ymd(d) ?? todayIST())} w={140} />
          <Select
            label="Doctor"
            placeholder="All doctors"
            clearable
            data={(doctors ?? []).filter((d) => d.active).map((d) => ({ value: d.id, label: d.name }))}
            value={doctorId}
            onChange={setDoctorId}
            w={220}
          />
          <TextInput label="Search" placeholder="Name, UHID, mobile or token" leftSection={<IconSearch size={14} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={260} />
        </Group>
      </Card>
      <Card withBorder p={0}>
        <Table.ScrollContainer minWidth={900}>
          <Table striped highlightOnHover verticalSpacing="xs" aria-label="Eye worksheet">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Token</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Mobile</Table.Th>
                <Table.Th>Visit</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Optometrist</Table.Th>
                <Table.Th>Doctor status</Table.Th>
                <Table.Th>Glasses / surgery</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(rows ?? []).map((r) => (
                <Table.Tr key={r.visitId}>
                  <Table.Td fw={700}>{r.token}</Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {r.patient.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {r.patient.uhid} · {r.patient.ageText} / {r.patient.gender}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.patient.mobile}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{r.visitNo}</Text>
                    <Text size="xs" c="dimmed">
                      {from === to ? formatTime(r.checkedInAt) : `${formatDay(r.date)} ${formatTime(r.checkedInAt)}`}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.doctorName}</Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={OPT[r.optometry].color}>
                      {OPT[r.optometry].label}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={DR[r.visitStatus]?.color ?? 'gray'}>
                      {DR[r.visitStatus]?.label ?? r.visitStatus}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      {r.glassRx && (
                        <Badge variant="outline" color="indigo" size="sm">
                          Glasses
                        </Badge>
                      )}
                      {r.surgery && (
                        <Badge variant="light" color={SURGERY_STATUS[r.surgery].color} size="sm">
                          {SURGERY_STATUS[r.surgery].label}
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap" justify="flex-end">
                      {canOptom && (
                        <Button size="compact-sm" variant={r.optometry === 'done' ? 'default' : 'filled'} leftSection={<IconEye size={14} />} onClick={() => navigate(`/eye/workup/${r.visitId}`)}>
                          Workup
                        </Button>
                      )}
                      {canDoctor && (
                        <Button size="compact-sm" variant="default" leftSection={<IconStethoscope size={14} />} onClick={() => navigate(`/opd/workbench/${r.visitId}`)}>
                          Consult
                        </Button>
                      )}
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <Button size="compact-sm" variant="subtle" aria-label={`More for ${r.patient.name}`}>
                            <IconDots size={16} />
                          </Button>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconHistory size={14} />} onClick={() => setHistory(r)}>
                            Eye history
                          </Menu.Item>
                          {canRx && r.glassRx && (
                            <Menu.Item leftSection={<IconPrinter size={14} />} onClick={() => window.open(`/print/glass-rx/${r.visitId}`, '_blank')}>
                              Print glass Rx
                            </Menu.Item>
                          )}
                        </Menu.Dropdown>
                      </Menu>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
              {!isLoading && rows?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={9}>
                    <Text c="dimmed" ta="center" py="lg">
                      No eye patient yet. Patients appear here once their consultation in an Ophthalmology department is paid.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      <EyeHistoryModal patientId={history?.patient.id ?? null} name={history?.patient.name ?? ''} onClose={() => setHistory(null)} />
    </Stack>
  )
}

const pair = (p?: Pair) => (p && (p.od || p.os) ? `${p.od || '—'} / ${p.os || '—'}` : '—')

/** Eye (20-Dec): a patient's eye visits: vision and refraction, IOP, findings, glasses and surgery. */
export function EyeHistoryModal({ patientId, name, onClose }: { patientId: string | null; name: string; onClose: () => void }) {
  const { data: h } = useEyeHistory(patientId)
  return (
    <Modal opened={!!patientId} onClose={onClose} title={`Eye history — ${name}`} size="80rem">
      {h && (
        <Tabs defaultValue="vision">
          <Tabs.List>
            <Tabs.Tab value="vision">Refraction & vision</Tabs.Tab>
            <Tabs.Tab value="iop">IOP</Tabs.Tab>
            <Tabs.Tab value="exam">Examination</Tabs.Tab>
            <Tabs.Tab value="glasses">Glasses</Tabs.Tab>
            <Tabs.Tab value="surgery">Surgery</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="vision" pt="sm">
            <Table withTableBorder fz="sm" aria-label="Vision history">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Unaided OD / OS</Table.Th>
                  <Table.Th>Pinhole</Table.Th>
                  <Table.Th>Best corrected</Table.Th>
                  <Table.Th>Final glass</Table.Th>
                  <Table.Th>By</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {h.workups.map((w) => (
                  <Table.Tr key={w.id}>
                    <Table.Td>{w.date ? formatDay(w.date) : formatDate(w.updatedAt)}</Table.Td>
                    <Table.Td>{pair(w.data.vision.distance?.unaided)}</Table.Td>
                    <Table.Td>{pair(w.data.vision.distance?.pinhole)}</Table.Td>
                    <Table.Td>{pair(w.data.vision.distance?.bcva)}</Table.Td>
                    <Table.Td>{rxSummary(w.data.finalGlass) || '—'}</Table.Td>
                    <Table.Td>{w.updatedByName}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>
          <Tabs.Panel value="iop" pt="sm">
            <Table withTableBorder fz="sm" aria-label="IOP history">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Time</Table.Th>
                  <Table.Th>Method</Table.Th>
                  <Table.Th>OD</Table.Th>
                  <Table.Th>OS</Table.Th>
                  <Table.Th>CCT OD / OS</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {h.workups.flatMap((w) =>
                  w.data.iop.map((r, i) => (
                    <Table.Tr key={`${w.id}-${i}`}>
                      <Table.Td>{w.date ? formatDay(w.date) : ''}</Table.Td>
                      <Table.Td>{r.time}</Table.Td>
                      <Table.Td>{r.method}</Table.Td>
                      <Table.Td c={Number(r.od) > 21 ? 'red' : undefined}>{r.od}</Table.Td>
                      <Table.Td c={Number(r.os) > 21 ? 'red' : undefined}>{r.os}</Table.Td>
                      <Table.Td>{r.cctOd || r.cctOs ? `${r.cctOd || '—'} / ${r.cctOs || '—'}` : ''}</Table.Td>
                    </Table.Tr>
                  )),
                )}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>
          <Tabs.Panel value="exam" pt="sm">
            <Stack gap="sm">
              {h.exams.map((e) => (
                <Card withBorder key={e.id} p="xs">
                  <Text size="sm" fw={600}>
                    {e.date ? formatDay(e.date) : ''} · {e.doctorName}
                  </Text>
                  <Table fz="xs" verticalSpacing={1}>
                    <Table.Tbody>
                      {EYE_FINDINGS.filter(([k]) => e.findings[k]?.od || e.findings[k]?.os).map(([k, label]) => (
                        <Table.Tr key={k}>
                          <Table.Td w={140}>{label}</Table.Td>
                          <Table.Td>OD: {e.findings[k]?.od}</Table.Td>
                          <Table.Td>OS: {e.findings[k]?.os}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                  {e.ocularHistory && <Text size="xs">Ocular history: {e.ocularHistory}</Text>}
                </Card>
              ))}
              {!h.exams.length && <Text c="dimmed">No examination yet.</Text>}
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="glasses" pt="sm">
            <Table withTableBorder fz="sm" aria-label="Glasses history">
              <Table.Tbody>
                {h.exams
                  .filter((e) => e.glassRx)
                  .map((e) => (
                    <Table.Tr key={e.id}>
                      <Table.Td w={110}>{e.date ? formatDay(e.date) : ''}</Table.Td>
                      <Table.Td>{rxSummary(e.glassRx)}</Table.Td>
                      <Table.Td>{e.glassRx?.lensType}</Table.Td>
                      <Table.Td>{e.doctorName}</Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>
          <Tabs.Panel value="surgery" pt="sm">
            <Table withTableBorder fz="sm" aria-label="Surgery history">
              <Table.Tbody>
                {h.advice.map((a) => {
                  const est = h.estimates.find((x) => x.adviceId === a.id && x.status === 'active')
                  return (
                    <Table.Tr key={a.id}>
                      <Table.Td w={110}>{a.date ? formatDay(a.date) : ''}</Table.Td>
                      <Table.Td>
                        {a.surgeryName} · {SURGERY_EYE_LABEL[a.eye]} · {PRIORITY_LABEL[a.priority] ?? a.priority}
                      </Table.Td>
                      <Table.Td>
                        <Badge size="sm" variant="light" color={SURGERY_STATUS[a.status].color}>
                          {SURGERY_STATUS[a.status].label}
                        </Badge>
                      </Table.Td>
                      <Table.Td>{est ? `${est.estimateNo} · ${formatINR(est.netPaise)}` : ''}</Table.Td>
                      <Table.Td>{a.doctorName}</Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Tabs.Panel>
        </Tabs>
      )}
    </Modal>
  )
}

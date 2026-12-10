import { Alert, Badge, Divider, Group, Loader, Modal, Stack, Table, Text } from '@mantine/core'
import { useCan } from '@/auth/useCan'
import { formatDateTime } from '@/lib/dates'
import { formatDmy } from '@/lib/forms/render'
import type { VisitRow } from '@/types/opd'
import { VitalsSummary } from '../forms/ExamSystemicPanel'
import { useValueList } from '../masters/queries'
import { useConsultation } from './queries'
import { VisitStatusBadge } from './VisitStatusBadge'

const UNIT = { D: 'days', W: 'weeks', M: 'months' } as const

/**
 * Client change request (28-Nov), Patient History: a visit row opens what the doctor recorded
 * on the workbench that day (vitals, complaints, history, examination, diagnosis, prescription,
 * tests, advice), read-only.
 */
export function VisitDetailModal({ visit, onClose }: { visit: VisitRow; onClose: () => void }) {
  const canSee = useCan('opd.workbench.view')
  const { data: c, isPending, isError } = useConsultation(canSee ? visit.id : undefined)
  const n = c?.note
  const { data: freq } = useValueList('frequency')
  const { data: timing } = useValueList('timing')
  const labelOf = (list: { code: string; label: string }[] | undefined, code: string) => list?.find((x) => x.code === code)?.label ?? code
  const section = (label: string, text: string | undefined | null) =>
    text && text.trim() !== '' ? (
      <div>
        <Text size="xs" c="dimmed" fw={600} tt="uppercase">
          {label}
        </Text>
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {text}
        </Text>
      </div>
    ) : null
  // Client change (09-Dec): the visit shows vitals, then investigations, procedures and medications as lists.
  const live = (c?.orders ?? []).filter((o) => o.status !== 'cancelled' && o.group !== 'consultation')
  const empty = n && !n.complaints.length && !n.complaintText && !n.hpi && !n.examination && !n.diagnoses.length && !n.rx.length && !n.advice
  return (
    <Modal opened onClose={onClose} size="xl" title={<Text fw={700}>Doctor workbench · {formatDmy(visit.date)}</Text>}>
      <Stack gap="sm">
        <Group justify="space-between">
          <div>
            <Text fw={600}>
              {visit.doctorName} · {visit.departmentName}
            </Text>
            <Text size="xs" c="dimmed">
              {visit.visitNo} · token {visit.token} · {visit.visitTypeLabel}
              {visit.completedAt ? ` · completed ${formatDateTime(visit.completedAt)}` : ''}
            </Text>
          </div>
          <VisitStatusBadge status={visit.status} />
        </Group>
        {!canSee && <Alert variant="light">Your role cannot see consultation notes. Ask a doctor or the admin.</Alert>}
        {canSee && isPending && <Loader size="sm" />}
        {canSee && isError && <Alert color="red">Could not load this visit.</Alert>}
        {c && n && (
          <>
            <Divider label="Vitals" labelPosition="left" />
            <VitalsSummary vitals={c.vitals} />
            <Divider label="Consultation" labelPosition="left" />
            {empty && (
              <Text size="sm" c="dimmed">
                Nothing was written for this visit.
              </Text>
            )}
            {section('Complaints', [n.complaints.join(', '), n.complaintText].filter(Boolean).join('. '))}
            {section('History of present illness', n.hpi)}
            {section('Past history', n.pastHistory)}
            {section('Family history', n.familyHistory)}
            {section('Personal history', n.personalHistory)}
            {section('Examination', n.examination)}
            {n.diagnoses.length > 0 && (
              <div>
                <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                  Diagnosis
                </Text>
                <Group gap={6}>
                  {n.diagnoses.map((d) => (
                    <Badge key={`${d.code}-${d.type}`} tt="none" variant="light" color={d.type === 'final' ? 'teal' : 'gray'}>
                      {d.name} ({d.code}){d.type === 'provisional' ? ' · provisional' : ''}
                    </Badge>
                  ))}
                </Group>
              </div>
            )}
            <OrderList title="Investigations" orders={live.filter((o) => o.group !== 'procedure')} empty="No investigations ordered." />
            <OrderList title="Procedures" orders={live.filter((o) => o.group === 'procedure')} empty="No procedures." />
            {n.rx.length === 0 && <OrderList title="Medications" orders={[]} empty="No medicines prescribed." />}
            {n.rx.length > 0 && (
              <div>
                <Text size="xs" c="dimmed" fw={600} tt="uppercase" mb={4}>
                  Medications
                </Text>
                <Table withTableBorder fz="sm" verticalSpacing={4}>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Medicine</Table.Th>
                      <Table.Th>Dose</Table.Th>
                      <Table.Th>Frequency</Table.Th>
                      <Table.Th>Duration</Table.Th>
                      <Table.Th>Instructions</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {n.rx.map((r, i) => (
                      <Table.Tr key={`${r.drugId}-${i}`}>
                        <Table.Td>
                          <Text size="sm" fw={500}>
                            {r.brand}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {[r.generic, r.strength].filter(Boolean).join(' ')}
                          </Text>
                        </Table.Td>
                        <Table.Td>{r.dose}</Table.Td>
                        <Table.Td>{[r.frequency && labelOf(freq, r.frequency), r.timing && labelOf(timing, r.timing)].filter(Boolean).join(' · ')}</Table.Td>
                        <Table.Td>
                          {r.duration} {UNIT[r.durationUnit]}
                        </Table.Td>
                        <Table.Td>{r.instructions}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </div>
            )}
            {section('Advice', n.advice)}
            {n.followUpDate && section('Follow-up on', formatDmy(n.followUpDate))}
            {section('Doctor notes', n.doctorNotes)}
            {section('Confidential data', n.confidentialNote)}
            {n.addenda.length > 0 && section('Addenda', n.addenda.map((a) => `${formatDateTime(a.at)} · ${a.byName}: ${a.text}`).join('\n'))}
          </>
        )}
      </Stack>
    </Modal>
  )
}

function OrderList({ title, orders, empty }: { title: string; orders: { id: string; serviceName: string; status: string }[]; empty: string }) {
  return (
    <div>
      <Text size="xs" c="dimmed" fw={600} tt="uppercase" mb={4}>
        {title}
      </Text>
      {orders.length === 0 ? (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      ) : (
        <Table withTableBorder fz="sm" verticalSpacing={4}>
          <Table.Tbody>
            {orders.map((o, i) => (
              <Table.Tr key={o.id}>
                <Table.Td w={36}>{i + 1}</Table.Td>
                <Table.Td>{o.serviceName}</Table.Td>
                <Table.Td w={120}>
                  <Text size="xs" c="dimmed">
                    {o.status === 'billed' ? 'Billed' : 'Ordered'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </div>
  )
}

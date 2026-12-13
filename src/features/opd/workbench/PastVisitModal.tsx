import { Badge, Center, Divider, Group, Loader, Modal, Stack, Table, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { formatDateTime, formatDay } from '@/lib/dates'
import { vitalsExtraItems } from '@/lib/opd/vitalsExtra'
import type { Vitals } from '@/types/opd'
import { usePrescriptionView } from '../queries'

const UNIT = { D: 'days', W: 'weeks', M: 'months' } as const

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap={2}>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">
        {title}
      </Text>
      {children}
    </Stack>
  )
}

function vitalsText(v: Vitals): string {
  const parts = [
    v.bpSys != null && `BP ${v.bpSys}/${v.bpDia ?? '–'} mmHg`,
    v.pulse != null && `Pulse ${v.pulse}/min`,
    v.tempF != null && `Temp ${v.tempF}°F`,
    v.spo2 != null && `SpO₂ ${v.spo2}%`,
    v.rr != null && `RR ${v.rr}/min`,
    v.weightKg != null && `Weight ${v.weightKg} kg`,
    v.heightCm != null && `Height ${v.heightCm} cm`,
    v.bmi != null && `BMI ${v.bmi}`,
    v.sugar != null && `Sugar ${v.sugar} mg/dl`,
    v.painScore != null && `Pain ${v.painScore}/10`,
    ...vitalsExtraItems(v.extra).map(([label, value]) => `${label}: ${value}`),
  ]
  return parts.filter(Boolean).join(' · ')
}

/** App modifications (13-Dec): the eye on a past visit shows everything captured in that visit. */
export function PastVisitModal({ visitId, onClose }: { visitId: string; onClose: () => void }) {
  const { data: r, isPending, error } = usePrescriptionView(visitId)
  const n = r?.note
  const text = (s?: string | null) =>
    s?.trim() ? (
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
        {s}
      </Text>
    ) : null
  const histories = n
    ? (
        [
          ['Present illness', n.hpi],
          ['Past', n.pastHistory],
          ['Family', n.familyHistory],
          ['Personal', n.personalHistory],
        ] as const
      ).filter(([, v]) => v?.trim())
    : []
  const orders = (r?.orders ?? []).filter((o) => o.status !== 'cancelled')
  return (
    <Modal opened onClose={onClose} size="xl" title={r ? `Visit of ${formatDay(r.visit.date)} · ${r.doctor.name}` : 'Past visit'}>
      {isPending && (
        <Center py="xl">
          <Loader />
        </Center>
      )}
      {error && (
        <Text c="red" size="sm">
          {error.message}
        </Text>
      )}
      {r && n && (
        <Stack gap="sm" data-testid="past-visit-details">
          <Group gap="xs">
            <Badge variant="light">{r.visit.visitTypeLabel}</Badge>
            <Badge variant="light" color="gray">
              {r.visit.payerName}
            </Badge>
            <Text size="xs" c="dimmed">
              Token {r.visit.token} · {r.doctor.departmentName}
              {n.lockedAt ? ` · completed ${formatDateTime(n.lockedAt)}` : ''}
            </Text>
          </Group>
          {r.vitals && <Block title="Vitals">{text(vitalsText(r.vitals))}</Block>}
          {(n.complaints.length > 0 || n.complaintText) && (
            <Block title="Complaints">
              {n.complaints.length > 0 && <Text size="sm">{n.complaints.join(', ')}</Text>}
              {text(n.complaintText)}
            </Block>
          )}
          {histories.length > 0 && (
            <Block title="History">
              {histories.map(([label, v]) => (
                <Text key={label} size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                  <Text span fw={600}>
                    {label}:
                  </Text>{' '}
                  {v}
                </Text>
              ))}
            </Block>
          )}
          {n.examination?.trim() && <Block title="Examination">{text(n.examination)}</Block>}
          {n.diagnoses.length > 0 && (
            <Block title="Diagnosis">
              <Text size="sm">{n.diagnoses.map((d) => `${d.name} (${d.code})`).join('; ')}</Text>
            </Block>
          )}
          {n.rx.length > 0 && (
            <Block title="Prescription">
              <Table withTableBorder verticalSpacing={4} fz="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Medicine</Table.Th>
                    <Table.Th>Dose</Table.Th>
                    <Table.Th>Frequency</Table.Th>
                    <Table.Th>Timing</Table.Th>
                    <Table.Th>Duration</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {n.rx.map((x, i) => (
                    <Table.Tr key={i}>
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          {x.brand}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {[x.generic, x.strength].filter(Boolean).join(' ')}
                          {x.instructions ? ` · ${x.instructions}` : ''}
                        </Text>
                      </Table.Td>
                      <Table.Td>{x.dose}</Table.Td>
                      <Table.Td>{r.labels.frequency[x.frequency] ?? x.frequency}</Table.Td>
                      <Table.Td>{r.labels.timing[x.timing] ?? x.timing}</Table.Td>
                      <Table.Td>
                        {x.duration} {UNIT[x.durationUnit]}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Block>
          )}
          {orders.length > 0 && (
            <Block title="Investigations / procedures">
              <Text size="sm">{orders.map((o) => o.serviceName).join(', ')}</Text>
            </Block>
          )}
          {n.advice?.trim() && <Block title="Advice">{text(n.advice)}</Block>}
          {n.followUpDate && (
            <Block title="Follow-up">
              <Text size="sm">{formatDay(n.followUpDate)}</Text>
            </Block>
          )}
          {n.doctorNotes?.trim() && <Block title="Doctor notes">{text(n.doctorNotes)}</Block>}
          {n.addenda.length > 0 && (
            <>
              <Divider />
              <Block title="Addenda">
                {n.addenda.map((a) => (
                  <Text key={a.at} size="sm">
                    {a.text}{' '}
                    <Text span size="xs" c="dimmed">
                      — {a.byName}, {formatDateTime(a.at)}
                    </Text>
                  </Text>
                ))}
              </Block>
            </>
          )}
        </Stack>
      )}
    </Modal>
  )
}

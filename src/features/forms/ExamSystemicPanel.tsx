/**
 * The Systematic examination panel under the free-text examination (spec §7.2). The latest
 * vitals sit above the form, read-only. The form itself is the exam_systemic template, which the
 * server lists for the visit. The panel does not decide applicability or permissions beyond the
 * <Can> gates on Start and editing.
 */
import { Button, Divider, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { formatDateTime } from '@/lib/dates'
import type { Vitals } from '@/types/opd'
import { FormEditor } from './FormEditor'
import { useCreateFormResponse, useVisitForms } from './queries'
import { vitalsExtraItems } from '@/lib/opd/vitalsExtra'

export const EXAM_SYSTEMIC_CODE = 'exam_systemic'

export interface ExamSystemicPanelProps {
  visitId: string
  vitals: Vitals | null
}

export function ExamSystemicPanel({ visitId, vitals }: ExamSystemicPanelProps) {
  const visit = useVisitForms(visitId)
  const canEdit = useCan('opd.forms.edit')
  const create = useCreateFormResponse(visitId)

  const template = visit.data?.available.find((t) => t.code === EXAM_SYSTEMIC_CODE)
  const response = visit.data?.responses.find((r) => r.templateCode === EXAM_SYSTEMIC_CODE && r.status !== 'void')

  return (
    <Stack gap="sm">
      <VitalsSummary vitals={vitals} />
      {(template || response) && (
        <>
          <Divider label="Systematic examination" labelPosition="left" />
          {response ? (
            <FormEditor responseId={response.id} readOnly={!canEdit} />
          ) : (
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                Not recorded for this visit.
              </Text>
              <Can permission="opd.forms.create">
                <Button size="compact-sm" variant="light" loading={create.isPending} onClick={() => template && create.mutate(template.id)}>
                  Start
                </Button>
              </Can>
            </Group>
          )}
        </>
      )}
    </Stack>
  )
}

/** The latest vitals for the visit, read-only. Only recorded values are shown. */
export function VitalsSummary({ vitals }: { vitals: Vitals | null }) {
  if (!vitals) return <Text size="sm" c="dimmed">No vitals recorded for this visit.</Text>

  const items: [string, string | undefined][] = [
    ['BP', vitals.bpSys != null && vitals.bpDia != null ? `${vitals.bpSys}/${vitals.bpDia} mmHg` : undefined],
    ['Pulse', vitals.pulse != null ? `${vitals.pulse} /min` : undefined],
    ['Temp', vitals.tempF != null ? `${vitals.tempF} °F` : undefined],
    ['SpO2', vitals.spo2 != null ? `${vitals.spo2}%` : undefined],
    ['RR', vitals.rr != null ? `${vitals.rr} /min` : undefined],
    ['Weight', vitals.weightKg != null ? `${vitals.weightKg} kg` : undefined],
    ['Height', vitals.heightCm != null ? `${vitals.heightCm} cm` : undefined],
    ['BMI', vitals.bmi != null ? String(vitals.bmi) : undefined],
    ['Pain', vitals.painScore != null ? `${vitals.painScore}/10` : undefined],
    ['Sugar', vitals.sugar != null ? `${vitals.sugar} mg/dL` : undefined],
  ]
  const shown = [...items.filter((x): x is [string, string] => x[1] !== undefined), ...vitalsExtraItems(vitals.extra)]

  return (
    <Stack gap={4}>
      <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="xs">
        {shown.map(([label, value]) => (
          <div key={label}>
            <Text size="xs" c="dimmed">
              {label}
            </Text>
            <Text size="sm" fw={500}>
              {value}
            </Text>
          </div>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        {`Recorded ${formatDateTime(vitals.recordedAt)} by ${vitals.recordedByName}`}
      </Text>
    </Stack>
  )
}

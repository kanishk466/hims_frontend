/**
 * The History section of the workbench (spec §7.2): the existing Notes text, then one tab per
 * history form the server lists as applicable for this patient, or that is already open for the
 * visit. The server decides applicability (for example, Obstetric and Gyne are not listed for a
 * male patient), so this component never checks gender.
 */
import { Alert, Button, Group, Indicator, Stack, Tabs, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { Can } from '@/auth/Can'
import { formatDate } from '@/lib/dates'
import type { FormResponseSummary, TemplateSummary } from '@/types/forms'
import { HISTORY_FORM_TABS, hasFormValues, type TabDef } from './historyTabs'
import { useCreateFormResponse, useFinalizeFormResponse, usePatientFormHistory, useVisitForms } from './queries'
import { useFormResponse } from './useFormResponse'

export interface HistoryFormsTabsProps {
  visitId: string
  patientId: string
  /** The existing History content (HPI and the collapsible past, family and personal notes), untouched. */
  notes: ReactNode
}

interface OpenTab {
  def: TabDef
  template: TemplateSummary | undefined
  response: FormResponseSummary | undefined
}

export function HistoryFormsTabs({ visitId, patientId, notes }: HistoryFormsTabsProps) {
  const visit = useVisitForms(visitId)
  const history = usePatientFormHistory(patientId)

  const tabs: OpenTab[] = HISTORY_FORM_TABS.map((def) => ({
    def,
    template: visit.data?.available.find((t) => t.code === def.code),
    response: visit.data?.responses.find((r) => r.templateCode === def.code && r.status !== 'void'),
  })).filter((t) => t.template || t.response)

  const hasData = (t: OpenTab) =>
    hasFormValues(t.response?.data) || (history.data ?? []).some((h) => h.templateCode === t.def.code && hasFormValues(h.data))

  return (
    <Tabs defaultValue="notes">
      <Tabs.List>
        <Tabs.Tab value="notes">Notes</Tabs.Tab>
        {tabs.map((t) => (
          <Tabs.Tab key={t.def.value} value={t.def.value}>
            <Indicator disabled={!hasData(t)} color="teal" size={6} offset={-2} position="top-end">
              {t.def.label}
            </Indicator>
          </Tabs.Tab>
        ))}
      </Tabs.List>

      <Tabs.Panel value="notes" pt="sm">
        {notes}
      </Tabs.Panel>

      {tabs.map((t) => (
        <Tabs.Panel key={t.def.value} value={t.def.value} pt="sm">
          <FormTabPanel visitId={visitId} label={t.def.label} template={t.template} response={t.response} />
        </Tabs.Panel>
      ))}
    </Tabs>
  )
}

interface FormTabPanelProps {
  visitId: string
  label: string
  template: TemplateSummary | undefined
  response: FormResponseSummary | undefined
}

function FormTabPanel({ visitId, label, template, response }: FormTabPanelProps) {
  if (!response) {
    if (!template) return null
    return <StartForm visitId={visitId} label={label} templateId={template.id} />
  }
  return <OpenForm visitId={visitId} responseId={response.id} />
}

function StartForm({ visitId, label, templateId }: { visitId: string; label: string; templateId: string }) {
  const create = useCreateFormResponse(visitId)
  return (
    <Group justify="space-between">
      <Text size="sm" c="dimmed">
        Not recorded for this visit.
      </Text>
      <Can permission="opd.forms.create">
        <Button size="compact-sm" variant="light" loading={create.isPending} onClick={() => create.mutate(templateId)} aria-label={`Start ${label}`}>
          Start
        </Button>
      </Can>
    </Group>
  )
}

/** The carry-forward banner, status line and "No change" action for one open response. */
function OpenForm({ visitId, responseId }: { visitId: string; responseId: string }) {
  const detail = useFormResponse(responseId)
  const finalize = useFinalizeFormResponse(visitId)
  const response = detail.response

  if (!response) return <Text size="sm" c="dimmed">Loading…</Text>

  if (response.status === 'final') {
    return <Text size="sm">{response.docNumber ? `Finalized · ${response.docNumber}` : 'Finalized'}</Text>
  }

  const carried = detail.carriedFrom
  return (
    <Stack gap="xs">
      {carried && (
        <Alert color="blue" variant="light">
          <Group justify="space-between">
            <Text size="sm">{`Carried forward from ${formatDate(carried.finalizedAt)} · ${carried.doctorName}`}</Text>
            <Can permission="opd.forms.edit">
              <Button size="compact-sm" variant="default" loading={finalize.isPending} onClick={() => finalize.mutate(responseId)}>
                No change
              </Button>
            </Can>
          </Group>
        </Alert>
      )}
      {!carried && <Text size="sm" c="dimmed">Draft in progress.</Text>}
    </Stack>
  )
}

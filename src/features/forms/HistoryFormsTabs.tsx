/**
 * The History section of the workbench (spec §7.2): the existing Notes text, then one tab per
 * history form the server lists as applicable for this patient, or that is already open for the
 * visit. The server decides applicability (for example, Obstetric and Gyne are not listed for a
 * male patient), so this component never checks gender.
 *
 * A tab shows one of four things: the open response for this visit (editable as a draft,
 * read-only once final), the patient's previous final response (read-only, with "No change" and
 * "Update"), a Start button, or nothing.
 */
import { Alert, Button, Group, Indicator, Stack, Tabs, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useCan } from '@/auth/useCan'
import { Can } from '@/auth/Can'
import { showApiError } from '@/lib/apiErrors'
import { formatDate } from '@/lib/dates'
import type { FormHistoryItem, FormResponseSummary, TemplateSummary } from '@/types/forms'
import { FormBody } from './FormEditor'
import { FormRenderer } from './FormRenderer'
import { HISTORY_FORM_TABS, hasFormValues, type TabDef } from './historyTabs'
import { formKeys, useCreateFormResponse, useFinalizeFormResponse, useFormTemplate, usePatientFormHistory, useVisitForms } from './queries'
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
  previous: FormHistoryItem | undefined
}

export function HistoryFormsTabs({ visitId, patientId, notes }: HistoryFormsTabsProps) {
  const visit = useVisitForms(visitId)
  const history = usePatientFormHistory(patientId)

  const tabs: OpenTab[] = HISTORY_FORM_TABS.map((def) => ({
    def,
    template: visit.data?.available.find((t) => t.code === def.code),
    response: visit.data?.responses.find((r) => r.templateCode === def.code && r.status !== 'void'),
    previous: (history.data ?? []).find((h) => h.templateCode === def.code),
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
          <FormTabPanel visitId={visitId} label={t.def.label} template={t.template} response={t.response} previous={t.previous} />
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
  previous: FormHistoryItem | undefined
}

function FormTabPanel({ visitId, label, template, response, previous }: FormTabPanelProps) {
  const [noChangePending, setNoChangePending] = useState(false)
  // BUG-028: while "No change" is in flight, keep the previous read-only view instead of swapping to an editable draft.
  if (noChangePending && previous && template) {
    return <PreviousForm visitId={visitId} template={template} previous={previous} noChangePending />
  }
  if (response) return <OpenForm visitId={visitId} responseId={response.id} />
  if (!template) return null
  if (previous) return <PreviousForm visitId={visitId} template={template} previous={previous} onNoChangePending={setNoChangePending} />
  return <StartForm visitId={visitId} label={label} templateId={template.id} />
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

/** The patient's last final response, read-only, with "No change" (carry it forward and finalize) and "Update" (open a draft). */
function PreviousForm({ visitId, template, previous, onNoChangePending, noChangePending: forcedPending }: { visitId: string; template: TemplateSummary; previous: FormHistoryItem; onNoChangePending?: (v: boolean) => void; noChangePending?: boolean }) {
  const detail = useFormTemplate(template.id)
  const create = useCreateFormResponse(visitId)
  const finalize = useFinalizeFormResponse(visitId)
  const canNoChange = useCan(['opd.forms.create', 'opd.forms.edit'], 'all')
  const canUpdate = useCan('opd.forms.create')
  async function noChange() {
    onNoChangePending?.(true)
    try {
      const draft = await create.mutateAsync(template.id)
      await finalize.mutateAsync(draft.response.id)
    } catch (e) {
      showApiError(e)
    } finally {
      onNoChangePending?.(false)
    }
  }

  async function update() {
    try {
      await create.mutateAsync(template.id)
    } catch (e) {
      showApiError(e)
    }
  }

  if (!detail.data) return <Text size="sm" c="dimmed">Loading…</Text>

  return (
    <Stack gap="xs">
      {forcedPending && <Text size="sm" c="dimmed">Finalizing…</Text>}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {previous.finalizedAt ? `Last recorded ${formatDate(previous.finalizedAt)}${previous.doctorName ? ` · ${previous.doctorName}` : ''}` : 'Last recorded'}
        </Text>
        <Group gap="xs">
          {canNoChange && (
            <Button size="compact-sm" variant="default" loading={create.isPending || finalize.isPending} onClick={noChange}>
              No change
            </Button>
          )}
          {canUpdate && (
            <Button size="compact-sm" variant="light" loading={create.isPending} onClick={update}>
              Update
            </Button>
          )}
        </Group>
      </Group>
      {previous.data ? (
        <FormRenderer schema={detail.data.schema} values={previous.data} onChange={() => undefined} readOnly />
      ) : (
        <Text size="sm" c="dimmed">
          Confidential: not shown.
        </Text>
      )}
    </Stack>
  )
}

/** One open response for this visit: the carry-forward banner, then the form. Editable while a draft. */
function OpenForm({ visitId, responseId }: { visitId: string; responseId: string }) {
  const form = useFormResponse(responseId)
  const queryClient = useQueryClient()
  const canEdit = useCan('opd.forms.edit')

  if (form.isLoading) return <Text size="sm" c="dimmed">Loading…</Text>
  if (form.error || !form.template || !form.response) return <Alert color="red">This form could not be loaded.</Alert>

  const { response, carriedFrom } = form

  async function finalizeNow() {
    try {
      await form.finalize()
      await queryClient.invalidateQueries({ queryKey: formKeys.visit(visitId) })
    } catch (e) {
      showApiError(e)
    }
  }

  return (
    <Stack gap="xs">
      {carriedFrom && response.status === 'draft' && (
        <Alert color="blue" variant="light">
          <Group justify="space-between">
            <Text size="sm">{`Carried forward from ${formatDate(carriedFrom.finalizedAt)} · ${carriedFrom.doctorName}`}</Text>
            <Can permission="opd.forms.edit">
              <Button size="compact-sm" variant="default" loading={form.status === 'saving'} onClick={finalizeNow}>
                No change
              </Button>
            </Can>
          </Group>
        </Alert>
      )}
      {response.status === 'final' && <Text size="sm">{response.docNumber ? `Finalized · ${response.docNumber}` : 'Finalized'}</Text>}
      <FormBody form={form} readOnly={!canEdit || response.status !== 'draft'} />
    </Stack>
  )
}

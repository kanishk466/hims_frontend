/**
 * The drawer for one document or form (spec §7.2): the FormRenderer on the left, the live
 * DocumentPreview beside it for document kinds, and the actions underneath. The server still
 * decides validity, numbering, confidentiality and the backdate rule; the sick-leave hint here
 * only stops an obvious mistake before the round trip.
 */
import { Alert, Anchor, Badge, Button, Grid, Group, Modal, SegmentedControl, Stack, Text, TextInput, Textarea, Drawer } from '@mantine/core'
import { useState } from 'react'
import dayjs from 'dayjs'
import { useQueryClient } from '@tanstack/react-query'
import { isApiError } from '@/api/client'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { showApiError } from '@/lib/apiErrors'
import { formatDateTime, todayIST } from '@/lib/dates'
import type { Patient } from '@/types/opd'
import type { OutcomeInput } from '@/types/forms'
import { useLetterhead } from '@/features/print/queries'
import { DocumentPreview } from './DocumentPreview'
import { sickLeaveBlock } from './sickLeave'
import { FormBody } from './FormEditor'
import { useFinalizeFormResponse, useFormPrintView, useRecordConsentOutcome, useVoidFormResponse } from './queries'
import { useFormResponse } from './useFormResponse'

export interface DocumentDrawerProps {
  responseId: string | null
  visitId: string
  patient: Patient
  doctorName: string
  onClose: () => void
}

export function DocumentDrawer({ responseId, visitId, patient, doctorName, onClose }: DocumentDrawerProps) {
  return (
    <Drawer opened={responseId !== null} onClose={onClose} position="right" size="xl" title="Document" padding="md">
      {responseId && <DocumentDrawerBody key={responseId} responseId={responseId} visitId={visitId} patient={patient} doctorName={doctorName} />}
    </Drawer>
  )
}

function DocumentDrawerBody({ responseId, visitId, patient, doctorName }: Omit<DocumentDrawerProps, 'onClose' | 'responseId'> & { responseId: string }) {
  const form = useFormResponse(responseId)
  const letterhead = useLetterhead()
  // The print view carries the doctor's qualification, council and registration no. It works for drafts too (watermarked),
  // so the preview has them before any consultation note exists.
  const canPrint = useCan('opd.forms.print')
  const printView = useFormPrintView(responseId, canPrint)
  const canEdit = useCan('opd.forms.edit')
  const canVoid = useCan('opd.forms.void')
  const canConsent = useCan('opd.forms.consent')
  const finalize = useFinalizeFormResponse(visitId)
  const qc = useQueryClient()
  const [finalizeError, setFinalizeError] = useState<string | null>(null)

  if (form.isLoading) return <Text size="sm" c="dimmed">Loading…</Text>
  if (form.error || !form.template || !form.response) return <Alert color="red">This document could not be loaded.</Alert>

  const { template, response, values } = form
  const isDraft = response.status === 'draft'
  const readOnly = !canEdit || !isDraft
  const blockReason = sickLeaveBlock(template.code, values)

  async function onFinalize() {
    setFinalizeError(null)
    // The print tab is opened on the click; see openInNewTab.
    const tab = window.open('', '_blank')
    try {
      const final = await form.finalize()
      // The visit's issued list and the print view must show the finalized form (the form hook only refreshes the form itself).
      void qc.invalidateQueries({ queryKey: ['forms', 'visit', visitId] })
      void qc.invalidateQueries({ queryKey: ['forms', 'print', final.id] })
      void qc.invalidateQueries({ queryKey: ['forms', 'history'] })
      // Same pattern as the prescription: the print view opens with the dialog already set to run.
      const url = `/print/form/${final.id}?autoprint=1`
      if (tab) tab.location.href = url
      else window.open(url, '_blank')
    } catch (e) {
      tab?.close()
      setFinalizeError(isApiError(e) ? e.message : 'The document could not be finalized.')
    }
  }

  const context = {
    clinic: letterhead.data,
    doctor: {
      name: printView.data?.letterhead.doctor.name ?? doctorName,
      qualification: printView.data?.letterhead.doctor.qualification,
      registrationNo: printView.data?.letterhead.doctor.registrationNo,
      council: printView.data?.letterhead.doctor.council,
      department: printView.data?.letterhead.doctor.departmentName,
    },
    patient: {
      name: patient.name,
      ageYears: patient.dob ? dayjs(todayIST()).diff(dayjs(patient.dob), 'year') : undefined,
      gender: patient.gender,
      uhid: patient.uhid,
      address: patient.addressLine,
      phone: patient.mobile,
    },
    docNumber: response.docNumber,
    docDate: todayIST(),
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Text fw={600}>{template.name}</Text>
        <Group gap="xs">
          <Badge variant="light" color={response.status === 'final' ? 'teal' : response.status === 'void' ? 'red' : 'gray'}>
            {response.status === 'final' ? 'Finalized' : response.status === 'void' ? 'Void' : 'Draft'}
          </Badge>
          {response.docNumber && <Text size="sm" c="dimmed">{`Doc no. ${response.docNumber}`}</Text>}
        </Group>
      </Group>

      {response.status === 'void' && <Alert color="red">{`Voided${response.voidReason ? `: ${response.voidReason}` : ''}`}</Alert>}

      <Grid>
        <Grid.Col span={template.kind === 'document' && template.body ? 6 : 12}>
          <FormBody form={form} readOnly={readOnly} />
        </Grid.Col>
        {template.kind === 'document' && template.body && (
          <Grid.Col span={6}>
            <DocumentPreview body={template.body} schema={template.schema} data={values} context={context} />
          </Grid.Col>
        )}
      </Grid>

      {blockReason && isDraft && <Alert color="orange">{blockReason}</Alert>}
      {finalizeError && <Alert color="red">{finalizeError}</Alert>}

      {isDraft && canEdit && (
        <Group justify="flex-end">
          <Button variant="default" onClick={() => form.saveNow().catch((e) => showApiError(e))}>
            Save draft
          </Button>
          <Button onClick={onFinalize} loading={finalize.isPending || form.status === 'saving'} disabled={Boolean(blockReason)}>
            Finalize &amp; print
          </Button>
        </Group>
      )}

      {response.status === 'final' && (
        <Group justify="space-between">
          <Anchor href={`/print/form/${response.id}`} target="_blank" size="sm">
            Reprint
          </Anchor>
        </Group>
      )}

      {template.category === 'consent' && response.status === 'final' && canConsent && (
        <ConsentOutcome responseId={response.id} visitId={visitId} outcome={response.outcome} />
      )}

      {response.status !== 'void' && canVoid && <VoidButton responseId={response.id} visitId={visitId} />}
    </Stack>
  )
}

function VoidButton({ responseId, visitId }: { responseId: string; visitId: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const voidForm = useVoidFormResponse(visitId)
  const canSubmit = reason.trim().length > 0 && !voidForm.isPending

  return (
    <>
      <Group justify="flex-start">
        <Can permission="opd.forms.void">
          <Button color="red" variant="subtle" onClick={() => setOpen(true)}>
            Void
          </Button>
        </Can>
      </Group>
      <Modal opened={open} onClose={() => setOpen(false)} title="Void this document" centered>
        <Stack>
          <Textarea label="Reason" required autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              color="red"
              disabled={!canSubmit}
              loading={voidForm.isPending}
              onClick={() =>
                voidForm
                  .mutateAsync({ id: responseId, reason: reason.trim() })
                  .then(() => setOpen(false))
                  .catch((e) => showApiError(e))
              }
            >
              Void
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}

function ConsentOutcome({ responseId, visitId, outcome }: { responseId: string; visitId: string; outcome: { result: string; signerName: string; signerRelation?: string; witnessName?: string; at: string } | null }) {
  const record = useRecordConsentOutcome(visitId)
  const [result, setResult] = useState<'signed' | 'refused'>('signed')
  const [signerName, setSignerName] = useState('')
  const [signerRelation, setSignerRelation] = useState('')
  const [witnessName, setWitnessName] = useState('')

  if (outcome) {
    const who = outcome.result === 'refused' ? 'Refused' : `Signed by ${outcome.signerName}`
    const rel = outcome.signerRelation ? ` (${outcome.signerRelation})` : ''
    const witness = outcome.witnessName ? `, witness ${outcome.witnessName}` : ''
    return <Text size="sm">{`${who}${rel}${witness} · ${formatDateTime(outcome.at)}`}</Text>
  }

  const canRecord = signerName.trim().length > 0 || result === 'refused'
  const input: OutcomeInput = {
    result,
    signerName: signerName.trim() || 'Patient',
    signerRelation: signerRelation.trim() || undefined,
    witnessName: witnessName.trim() || undefined,
  }

  return (
    <Stack gap="xs">
      <Text fw={600} size="sm">
        Consent outcome
      </Text>
      <SegmentedControl data={[{ value: 'signed', label: 'Signed' }, { value: 'refused', label: 'Refused' }]} value={result} onChange={(v) => setResult(v as 'signed' | 'refused')} />
      {result === 'signed' && (
        <Group grow>
          <TextInput label="Signer name" required value={signerName} onChange={(e) => setSignerName(e.currentTarget.value)} />
          <TextInput label="Relation" value={signerRelation} onChange={(e) => setSignerRelation(e.currentTarget.value)} />
        </Group>
      )}
      <TextInput label="Witness" value={witnessName} onChange={(e) => setWitnessName(e.currentTarget.value)} />
      <Group justify="flex-end">
        <Button disabled={!canRecord} loading={record.isPending} onClick={() => record.mutateAsync({ id: responseId, input }).catch((e) => showApiError(e))}>
          Record outcome
        </Button>
      </Group>
    </Stack>
  )
}


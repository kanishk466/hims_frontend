/**
 * The editable body of one open form: the renderer, the autosave status line and the conflict
 * dialog. Used inline (the examination panel) and inside the document drawer (step 4). Values
 * are saved through useFormResponse; this component holds no business rules.
 */
import { Alert, Stack, Text } from '@mantine/core'
import { FormConflictDialog } from './FormConflictDialog'
import { FormRenderer } from './FormRenderer'
import { useFormResponse, type FormSaveStatus } from './useFormResponse'

export interface FormEditorProps {
  responseId: string
  /** Set by the caller when the user lacks opd.forms.edit. */
  readOnly?: boolean
}

/** What useFormResponse returns. A caller that owns the hook (the drawer) passes it to FormBody. */
export type FormState = ReturnType<typeof useFormResponse>

export function FormEditor({ responseId, readOnly = false }: FormEditorProps) {
  const form = useFormResponse(responseId)

  if (form.isLoading) return <Text size="sm" c="dimmed">Loading form…</Text>
  if (form.error || !form.template || !form.response) return <Alert color="red">This form could not be loaded.</Alert>
  return <FormBody form={form} readOnly={readOnly} />
}

/** The renderer, save status and conflict dialog for a form whose template and response are loaded. */
export function FormBody({ form, readOnly = false }: { form: FormState; readOnly?: boolean }) {
  if (!form.template || !form.response) return null
  const locked = readOnly || form.readOnly || form.response.status !== 'draft'
  return (
    <Stack gap="xs">
      <FormRenderer schema={form.template.schema} values={form.values} onChange={form.setPatch} readOnly={locked} fieldErrors={form.fieldErrors} />
      <SaveStatus status={form.status} message={form.errorMessage} />
      <FormConflictDialog conflict={form.conflict} onReload={() => form.resolveConflict('reload')} onKeep={() => form.resolveConflict('keep')} />
    </Stack>
  )
}

function SaveStatus({ status, message }: { status: FormSaveStatus; message: string | null | undefined }) {
  const text: Record<FormSaveStatus, string> = {
    idle: '',
    pending: 'Unsaved changes',
    saving: 'Saving…',
    saved: 'Saved',
    error: message ?? 'Not saved. Try again.',
    conflict: 'Changed elsewhere',
  }
  if (!text[status]) return null
  return (
    <Text size="xs" c={status === 'error' ? 'red' : 'dimmed'} role="status">
      {text[status]}
    </Text>
  )
}

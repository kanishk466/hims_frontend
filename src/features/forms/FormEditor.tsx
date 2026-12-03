/**
 * The editable body of one open form: the renderer, the autosave status line and the conflict
 * dialog. Used inline (the examination panel) and inside the document drawer (step 4). Values
 * are saved through useFormResponse; this component holds no business rules.
 */
import { Alert, List, Stack, Text } from '@mantine/core'
import type { FieldErrors } from '@/api/client'
import { humanMessage, humanizeFieldName } from '@/lib/formErrors'
import { allFields, visibleFields, type FormSchema } from '@/lib/forms/formSchema'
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
      <ServerFieldErrors fieldErrors={form.fieldErrors} schema={form.template.schema} values={form.values} />
      <SaveStatus status={form.status} message={form.errorMessage} />
      <FormConflictDialog conflict={form.conflict} onReload={() => form.resolveConflict('reload')} onKeep={() => form.resolveConflict('keep')} />
    </Stack>
  )
}

/**
 * Server field errors (from a blocked save or finalize) for fields the user cannot see on screen.
 * A visible field already shows its own message, so it is not repeated here.
 */
function ServerFieldErrors({ fieldErrors, schema, values }: { fieldErrors: FieldErrors; schema: FormSchema; values: Record<string, unknown> }) {
  const labels = Object.fromEntries(allFields(schema).map(({ field }) => [field.key, field.label]))
  const shownKeys = new Set(visibleFields(schema, values).map(({ field }) => field.key))
  const hidden = Object.entries(fieldErrors).filter(([key]) => !shownKeys.has(key.split('.')[0] ?? key))
  if (hidden.length === 0) return null
  return (
    <Alert color="red" variant="light" role="alert" title="Fix these before finalizing">
      <List size="sm" spacing={2}>
        {hidden.map(([key, message]) => {
          const base = key.split('.')[0] ?? key
          return (
            <List.Item key={key}>
              <strong>{labels[base] ?? humanizeFieldName(base)}:</strong> {humanMessage(message)}
            </List.Item>
          )
        })}
      </List>
    </Alert>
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

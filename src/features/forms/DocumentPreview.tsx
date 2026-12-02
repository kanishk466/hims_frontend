import { Paper, Text } from '@mantine/core'
import { useMemo } from 'react'
import { mergeBody } from '@/lib/forms/render'
import { previewMergeValues, type PreviewContext } from '@/lib/forms/mergePreview'
import { computeFields, type FormSchema } from '@/lib/forms/formSchema'

export interface DocumentPreviewProps {
  /** Template body with {{ }} merge fields. */
  body: string
  schema: FormSchema
  data: Readonly<Record<string, unknown>>
  context: PreviewContext
}

/**
 * Live preview of a document body. It uses the same merge values as the server, and mergeBody
 * escapes every value and sanitises the template, so no raw {{ }} tokens reach the screen.
 */
export function DocumentPreview({ body, schema, data, context }: DocumentPreviewProps) {
  // Derived fields (days, resume date, BMI) are computed live, the same way the renderer does.
  const html = useMemo(() => mergeBody(body, previewMergeValues(schema, computeFields(schema, data as Record<string, unknown>), context)), [body, schema, data, context])
  return (
    <Paper withBorder p="md" radius="md" aria-label="Document preview">
      <Text size="xs" c="dimmed" mb="xs">
        Preview
      </Text>
      <div className="doc-preview" dangerouslySetInnerHTML={{ __html: html }} />
    </Paper>
  )
}

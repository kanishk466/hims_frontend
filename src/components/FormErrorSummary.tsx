import { useEffect, useRef, useState } from 'react'
import { Alert, List } from '@mantine/core'
import type { FieldErrors, FieldValues } from 'react-hook-form'
import { collectFormProblems } from '@/lib/formErrors'

/**
 * Lists validation errors under a form's submit row so a blocked submit always explains itself.
 * An error that already shows inline next to its field is left out, so the same message is not
 * repeated. Renders nothing when there is nothing to show.
 */
export function FormErrorSummary({ errors, labels }: { errors: FieldErrors<FieldValues>; labels?: Record<string, string> }) {
  const problems = collectFormProblems(errors, labels)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [hiddenKeys, setHiddenKeys] = useState('')

  useEffect(() => {
    const form = wrapRef.current?.closest('form')
    const inline = form ? Array.from(form.querySelectorAll('[id$="-error"]')).map((el) => el.textContent?.trim() ?? '') : []
    const hidden = collectFormProblems(errors, labels)
      .filter((p) => inline.includes(p.message))
      .map((p) => p.field)
      .join('|')
    setHiddenKeys((prev) => (prev === hidden ? prev : hidden))
  }, [errors, labels])

  const hidden = new Set(hiddenKeys ? hiddenKeys.split('|') : [])
  const shown = problems.filter((p) => !hidden.has(p.field))

  return (
    <div ref={wrapRef} style={{ display: 'contents' }}>
      {shown.length > 0 && (
        <Alert color="red" variant="light" role="alert" data-testid="form-error-summary" title="Fix these before saving">
          <List size="sm" spacing={2}>
            {shown.map((p) => (
              <List.Item key={p.field}>
                <strong>{p.label}:</strong> {p.message}
              </List.Item>
            ))}
          </List>
        </Alert>
      )}
    </div>
  )
}

export type FormProblem = { field: string; label: string; message: string }

/** "panelApprovalNo" -> "Panel approval no". */
export function humanizeFieldName(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Replaces raw zod text with a message a clinic user can act on. Schema messages pass through. */
export function humanMessage(message: string): string {
  if (/received (undefined|null)|expected string/i.test(message)) return 'This field is required'
  if (/^Invalid input/i.test(message)) return 'This value is not valid'
  return message
}

/** Flattens react-hook-form errors (including nested array rows) into a list with labels. */
export function collectFormProblems(errors: object, labels: Record<string, string> = {}): FormProblem[] {
  const out: FormProblem[] = []
  const walk = (node: unknown, path: string[]) => {
    if (!node || typeof node !== 'object') return
    const record = node as Record<string, unknown>
    if (typeof record.message === 'string') {
      const top = path[0] ?? ''
      out.push({ field: path.join('.'), label: labels[top] ?? humanizeFieldName(top), message: humanMessage(record.message) })
    }
    for (const [key, child] of Object.entries(record)) {
      if (key === 'ref' || key === 'message' || key === 'type' || key === 'types') continue
      walk(child, [...path, key])
    }
  }
  walk(errors, [])
  return out
}

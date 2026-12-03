/**
 * Server records use null for an empty optional value. Form libraries need '' for a text field
 * and undefined for any other optional field. Use this for every reset() or defaultValues that
 * loads a saved record, so an edit form never starts with a null that its schema rejects.
 *
 * Pass the form's input type as F so reset() stays type-checked. A text key that is missing or
 * null becomes ''; a non-text key that is null becomes undefined.
 */
export function toFormValues<F extends object>(record: object, textKeys: readonly string[] = []): F {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    out[key] = value === null ? (textKeys.includes(key) ? '' : undefined) : value
  }
  for (const key of textKeys) {
    if (out[key] === undefined) out[key] = ''
  }
  return out as F
}

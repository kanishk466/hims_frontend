/**
 * Document-body rendering for forms (docs/specs/F1-clinical-forms.md §4.2). Pure, no I/O.
 *
 * Mirrors hims-server's src/opd/forms/render.ts for the parts the live preview needs. The
 * server is still the authority: it sanitises the body on save and freezes the printed HTML
 * at finalize. This copy only drives the preview on screen.
 */
import type { FormSchema } from './formSchema'
import { allFields } from './formSchema'
import { FIXED_MERGE_FIELDS } from './mergeFields'

const ALLOWED_TAGS = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'span'])
const TEXT_ALIGN_RE = /text-align\s*:\s*(left|right|center|justify)/i

export const MERGE_RE = /\{\{\s*([A-Za-z][A-Za-z0-9_.]*)\s*\}\}/g
/** A block that prints only when its merge value is non-empty (BUG-013), mirrors the server. */
export const SECTION_RE = /\{\{#\s*([A-Za-z][A-Za-z0-9_.]*)\s*\}\}([\s\S]*?)\{\{\/\s*\1\s*\}\}/g
const STRAY_SECTION_TAG_RE = /\{\{[#/]\s*([A-Za-z][A-Za-z0-9_.]*)\s*\}\}/g

/** Drops each conditional block whose merge value is empty and keeps the rest of its text. */
export function applyConditionalSections(html: string, context: Readonly<Record<string, string>>): string {
  return html.replace(SECTION_RE, (_all, name: string, inner: string) => ((context[name] ?? '').trim() === '' ? '' : inner))
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/**
 * Keeps allowlisted tags without attributes (span keeps text-align only). Everything else is
 * dropped and its text kept; script and style blocks go with their contents.
 */
export function sanitizeBody(html: string): string {
  const withoutBlocks = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  return withoutBlocks.replace(/<\/?[A-Za-z][^>]*>|<|[^<]+/g, (tok) => {
    if (tok === '<') return '&lt;'
    if (!tok.startsWith('<')) return tok
    const m = /^<(\/?)([A-Za-z][A-Za-z0-9]*)([^>]*)>$/.exec(tok)
    if (!m) return ''
    const closing = m[1] === '/'
    const name = m[2]!.toLowerCase()
    if (!ALLOWED_TAGS.has(name)) return ''
    if (closing) return `</${name}>`
    if (name === 'br') return '<br>'
    if (name === 'span') {
      const style = /style\s*=\s*"([^"]*)"/i.exec(m[3]!)?.[1] ?? ''
      const align = TEXT_ALIGN_RE.exec(style)?.[1]
      return align ? `<span style="text-align:${align.toLowerCase()}">` : '<span>'
    }
    return `<${name}>`
  })
}

/**
 * Sanitises the body, then fills merge fields. Every inserted value is HTML-escaped, so text a
 * patient or doctor typed (for example a name containing a script tag) is shown as text.
 * A missing value becomes an empty string.
 */
export function mergeBody(body: string, context: Readonly<Record<string, string>>): string {
  return applyConditionalSections(sanitizeBody(body), context).replace(MERGE_RE, (_all, name: string) => escapeHtml(context[name] ?? ''))
}

/** Text form of one stored value, for merge fields and the structured print lines. */
export function valueText(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return v.map(valueText).filter((s) => s !== '').join(', ')
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${valueText(x)}`).join('; ')
  return ''
}

/** `f.<fieldKey>` merge values for the form's current data (the `{{f.*}}` names in a body). */
export function fieldMergeValues(schema: FormSchema, data: Readonly<Record<string, unknown>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const { field } of allFields(schema)) {
    if (field.type === 'info') continue
    const v = data[field.key]
    // BUG-012: date fields (and addDays results) read dd-MMM-yyyy, the same as the server's print.
    const isDate = field.type === 'date' || (field.type === 'computed' && field.fn === 'addDays')
    out[`f.${field.key}`] = isDate && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatDmy(v) : valueText(v)
  }
  return out
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** YYYY-MM-DD to dd-MMM-yyyy (e.g. 2026-12-05 becomes 05-Dec-2026), as on printed documents. */
export function formatDmy(ymd: string): string {
  const [y, m, d] = ymd.split('-')
  return `${d}-${MONTHS[Number(m) - 1]}-${y}`
}

/** Merge names in a body that the form cannot fill. Empty array means the body is valid. */
export function unknownMergeFields(body: string, schema: FormSchema): string[] {
  const keys = new Set(allFields(schema).map(({ field }) => field.key))
  const names = [...body.matchAll(MERGE_RE), ...body.matchAll(/\{\{#\s*([A-Za-z][A-Za-z0-9_.]*)\s*\}\}/g)].map((m) => m[1]!)
  const unknown = names.filter((n) => !(FIXED_MERGE_FIELDS.has(n) || (n.startsWith('f.') && keys.has(n.slice(2)))))
  // A {{#name}} or {{/name}} tag left without its partner is reported too.
  const stray = [...body.replace(SECTION_RE, '').matchAll(STRAY_SECTION_TAG_RE)].map((m) => m[1]!)
  return [...new Set([...unknown, ...stray])]
}

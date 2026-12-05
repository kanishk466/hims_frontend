import { z } from 'zod'

/**
 * F1-A1 — form template DSL (docs/specs/F1-clinical-forms.md §4).
 *
 * Everything here is pure: no Nest, no TypeORM, no I/O. The same file is meant to be copied to
 * the frontend with a parity test (§4 "computed fields"), so keep it dependency-free apart from zod.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/
const TEMPLATE_CODE_RE = /^[a-z][a-z0-9_]{0,63}$/

const FIXED_PREFILL_KEYS = [
  'patient.name',
  'patient.age',
  'patient.gender',
  'patient.uhid',
  'patient.address',
  'patient.phone',
  'visit.date',
  'clinic.today',
  'doctor.name',
  'note.diagnosis.final',
  'note.diagnosis.provisional',
  'note.rx.summary',
  'note.complaints',
] as const

const VITALS_PREFILL_RE = /^vitals\.latest\.[A-Za-z][A-Za-z0-9_]{0,63}$/
const LAST_PREFILL_RE = /^last\.[a-z][a-z0-9_]{0,63}\.[A-Za-z][A-Za-z0-9_]{0,63}$/

export function isPrefillKey(k: string): boolean {
  return (FIXED_PREFILL_KEYS as readonly string[]).includes(k) || VITALS_PREFILL_RE.test(k) || LAST_PREFILL_RE.test(k)
}

export const formKeyZ = z.string().regex(KEY_RE, 'key must start with a letter and contain only letters, digits or _')
export const templateCodeZ = z.string().regex(TEMPLATE_CODE_RE, 'template code must be lowercase letters, digits or _')
const prefillKeyZ = z.string().refine(isPrefillKey, { message: 'unknown prefill key' })

const optZ = z.strictObject({
  value: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
})

export const TABLE_COLUMN_TYPES = ['text', 'number', 'date', 'select', 'checkbox'] as const
const tableColumnZ = z.strictObject({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/).refine((k) => k !== 'row', { message: '"row" is reserved' }),
  label: z.string().min(1).max(100),
  type: z.enum(TABLE_COLUMN_TYPES),
  options: z.array(optZ).min(1).optional(),
})
const tableRowZ = z.strictObject({
  value: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  group: z.string().min(1).max(100).optional(),
})
export type TableColumn = z.infer<typeof tableColumnZ>

// ---------------------------------------------------------------------------
// Conditions (showIf)
// ---------------------------------------------------------------------------

/** Exactly one of eq / in / truthy must be present. */
export const condZ = z
  .strictObject({
    field: formKeyZ,
    eq: z.unknown().optional(),
    in: z.array(z.unknown()).min(1).optional(),
    truthy: z.boolean().optional(),
    /** The field is a checklist and its selected values include this option value (see superRefine). */
    contains: z.string().min(1).max(100).optional(),
  })
  .refine(
    (c) => [c.eq !== undefined, c.in !== undefined, c.truthy !== undefined, c.contains !== undefined].filter(Boolean).length === 1,
    { message: 'a condition needs exactly one of eq, in, truthy, contains' },
  )

export type Cond = z.infer<typeof condZ>

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

const COMPUTED_FNS = ['daysBetweenInclusive', 'addDays', 'bmi', 'ageAt'] as const
export type ComputedFn = (typeof COMPUTED_FNS)[number]

/** Argument count per computed function. addDays' second argument is a literal integer, not a field. */
const COMPUTED_ARITY: Record<ComputedFn, number> = {
  daysBetweenInclusive: 2,
  addDays: 2,
  bmi: 2,
  ageAt: 2,
}

const commonShape = {
  key: formKeyZ,
  label: z.string().min(1).max(200),
  required: z.boolean().optional(),
  showIf: condZ.optional(),
  prefill: prefillKeyZ.optional(),
  help: z.string().max(1000).optional(),
  hideInPrint: z.boolean().optional(),
}

/**
 * `addDays` is listed in §8 (EDD = LMP + 280 days) but missing from the §4 type union; it is
 * added here. Its args are [dateFieldKey, integerLiteral].
 */
export const fieldZ = z.discriminatedUnion('type', [
  z.strictObject({ ...commonShape, type: z.literal('text') }),
  z.strictObject({ ...commonShape, type: z.literal('textarea') }),
  z.strictObject({
    ...commonShape,
    type: z.literal('number'),
    unit: z.string().max(20).optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    decimals: z.number().int().min(0).max(6).optional(),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('date'),
    notFuture: z.boolean().optional(),
    maxPastDays: z.number().int().min(0).optional(),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('select'),
    options: z.array(optZ).min(1),
    allowOther: z.boolean().optional(),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('radio'),
    options: z.array(optZ).min(1),
    allowOther: z.boolean().optional(),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('checklist'),
    options: z.array(optZ).min(1),
    allowOther: z.boolean().optional(),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('yesNoRows'),
    rows: z.array(optZ).min(1),
    details: z.boolean().optional(),
    comment: z.boolean().optional(),
    statusOptions: z.array(optZ).min(2).optional(),
  }),
  // A grid of rows × typed columns (Doctor Module doc: ADR drug list, immunization chart, diabetic
  // chart, echo measurements). With `rows`, the rows are fixed (one per row value, optionally under
  // a group heading such as "6 Weeks"); without, the user adds rows, up to maxRows. The value is
  // always an array of row objects: { row?: <row value>, <column key>: <cell value> }.
  z.strictObject({
    ...commonShape,
    type: z.literal('table'),
    columns: z.array(tableColumnZ).min(1).max(12),
    rows: z.array(tableRowZ).min(1).max(100).optional(),
    maxRows: z.number().int().min(1).max(200).optional(),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('computed'),
    fn: z.enum(COMPUTED_FNS),
    args: z.array(z.string().min(1).max(100)),
  }),
  z.strictObject({
    ...commonShape,
    type: z.literal('info'),
    text: z.string().min(1).max(2000),
  }),
])

export type Field = z.infer<typeof fieldZ>

export const sectionZ = z.strictObject({
  key: formKeyZ,
  title: z.string().min(1).max(200),
  showIf: condZ.optional(),
  columns: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  normalPreset: z.record(z.string(), z.unknown()).optional(),
  fields: z.array(fieldZ).min(1),
})

export type Section = z.infer<typeof sectionZ>

// ---------------------------------------------------------------------------
// Whole-form schema with cross-field checks
// ---------------------------------------------------------------------------

export const formSchemaZ = z
  .strictObject({ sections: z.array(sectionZ).min(1) })
  .superRefine((schema, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message })

    // Pass 1: uniqueness. Field keys are global because response data is { [fieldKey]: value }.
    const sectionKeys = new Set<string>()
    const fieldKeys = new Set<string>()
    const fieldMap = new Map<string, Field>()
    schema.sections.forEach((s, si) => {
      if (sectionKeys.has(s.key)) issue(['sections', si, 'key'], `duplicate section key "${s.key}"`)
      sectionKeys.add(s.key)
      s.fields.forEach((f, fi) => {
        if (fieldKeys.has(f.key)) issue(['sections', si, 'fields', fi, 'key'], `duplicate field key "${f.key}"`)
        fieldKeys.add(f.key)
        fieldMap.set(f.key, f)
      })
    })

    const checkCond = (c: Cond, path: (string | number)[]) => {
      if (!fieldKeys.has(c.field)) issue([...path, 'field'], `showIf references unknown field "${c.field}"`)
      if (c.contains === undefined || !fieldKeys.has(c.field)) return
      const target = fieldMap.get(c.field)!
      if (target.type !== 'checklist') {
        issue([...path, 'contains'], `contains needs a checklist field, and "${c.field}" is ${target.type}`)
      } else if (!target.options.some((o) => o.value === c.contains)) {
        issue([...path, 'contains'], `"${c.contains}" is not an option of checklist "${c.field}"`)
      }
    }

    // Pass 2: references and per-field rules.
    schema.sections.forEach((s, si) => {
      const base = ['sections', si] as (string | number)[]
      if (s.showIf) checkCond(s.showIf, [...base, 'showIf'])

      const localKeys = new Set(s.fields.map((f) => f.key))
      for (const k of Object.keys(s.normalPreset ?? {})) {
        if (!localKeys.has(k)) issue([...base, 'normalPreset', k], `normalPreset key "${k}" is not a field of this section`)
      }

      s.fields.forEach((f, fi) => {
        const p = [...base, 'fields', fi] as (string | number)[]
        if (f.showIf) checkCond(f.showIf, [...p, 'showIf'])

        switch (f.type) {
          case 'number':
            if (f.min !== undefined && f.max !== undefined && f.min > f.max) issue(p, 'min is greater than max')
            break
          case 'select':
          case 'radio':
          case 'checklist':
            if (hasDuplicates(f.options.map((o) => o.value))) issue([...p, 'options'], 'duplicate option value')
            break
          case 'yesNoRows':
            if (hasDuplicates(f.rows.map((o) => o.value))) issue([...p, 'rows'], 'duplicate row key')
            if (f.statusOptions && hasDuplicates(f.statusOptions.map((o) => o.value)))
              issue([...p, 'statusOptions'], 'duplicate status value')
            break
          case 'table':
            if (hasDuplicates(f.columns.map((c) => c.key))) issue([...p, 'columns'], 'duplicate column key')
            f.columns.forEach((c, ci) => {
              if (c.type === 'select' && !c.options) issue([...p, 'columns', ci, 'options'], 'a select column needs options')
              if (c.type !== 'select' && c.options) issue([...p, 'columns', ci, 'options'], 'only a select column has options')
              if (c.options && hasDuplicates(c.options.map((o) => o.value))) issue([...p, 'columns', ci, 'options'], 'duplicate option value')
            })
            if (f.rows && hasDuplicates(f.rows.map((r) => r.value))) issue([...p, 'rows'], 'duplicate row key')
            if (f.rows && f.maxRows !== undefined) issue([...p, 'maxRows'], 'a table with fixed rows has no maxRows')
            break
          case 'computed': {
            const arity = COMPUTED_ARITY[f.fn]
            if (f.args.length !== arity) {
              issue([...p, 'args'], `${f.fn} takes ${arity} args, got ${f.args.length}`)
              break
            }
            f.args.forEach((arg, ai) => {
              if (f.fn === 'addDays' && ai === 1) {
                if (!/^-?\d+$/.test(arg)) issue([...p, 'args', ai], 'addDays needs an integer literal as its second arg')
              } else if (!fieldKeys.has(arg)) {
                issue([...p, 'args', ai], `computed arg references unknown field "${arg}"`)
              }
            })
            break
          }
          default:
            break
        }
      })
    })

    // Pass 3: showIf must not cycle. Edges: field → its section, field → its showIf field,
    // section → its showIf field. Visibility resolution recurses along these edges.
    const graph = new Map<string, string[]>()
    const addEdge = (from: string, to: string) => graph.set(from, [...(graph.get(from) ?? []), to])
    schema.sections.forEach((s) => {
      const sNode = `section:${s.key}`
      graph.set(sNode, graph.get(sNode) ?? [])
      if (s.showIf) addEdge(sNode, `field:${s.showIf.field}`)
      for (const f of s.fields) {
        const fNode = `field:${f.key}`
        addEdge(fNode, sNode)
        if (f.showIf) addEdge(fNode, `field:${f.showIf.field}`)
      }
    })
    const cycle = findCycle(graph)
    if (cycle) {
      issue(
        ['sections'],
        `showIf cycle: ${cycle.map((n) => n.replace(/^(field|section):/, '')).join(' → ')}`,
      )
    }
  })

export type FormSchema = z.infer<typeof formSchemaZ>

function hasDuplicates(values: string[]): boolean {
  return new Set(values).size !== values.length
}

/** Returns one cycle as a node path (first node repeated at the end), or null. */
function findCycle(graph: Map<string, string[]>): string[] | null {
  const state = new Map<string, 'open' | 'done'>()
  const stack: string[] = []
  const visit = (node: string): string[] | null => {
    const s = state.get(node)
    if (s === 'done') return null
    if (s === 'open') return [...stack.slice(stack.indexOf(node)), node]
    state.set(node, 'open')
    stack.push(node)
    for (const next of graph.get(node) ?? []) {
      const found = visit(next)
      if (found) return found
    }
    stack.pop()
    state.set(node, 'done')
    return null
  }
  for (const node of graph.keys()) {
    const found = visit(node)
    if (found) return found
  }
  return null
}

// ---------------------------------------------------------------------------
// Pure helpers: dates
// ---------------------------------------------------------------------------

interface Ymd {
  day: number // days since 1970-01-01 (UTC)
  y: number
  m: number
  d: number
}

/** Parses a strict YYYY-MM-DD calendar date, or returns null. */
export function parseIsoDate(s: string): Ymd | null {
  if (!ISO_DATE_RE.test(s)) return null
  const [y, m, d] = s.split('-').map(Number) as [number, number, number]
  const ms = Date.UTC(y, m - 1, d)
  const dt = new Date(ms)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return { day: Math.round(ms / DAY_MS), y, m, d }
}

function requireDate(s: string, what: string): Ymd {
  const r = parseIsoDate(s)
  if (!r) throw new RangeError(`${what} is not a valid YYYY-MM-DD date: "${s}"`)
  return r
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

/** Inclusive day count: 05-Dec → 07-Dec is 3. Throws if `to` is before `from`. */
export function daysBetweenInclusive(from: string, to: string): number {
  const a = requireDate(from, 'from')
  const b = requireDate(to, 'to')
  if (b.day < a.day) throw new RangeError('to is before from')
  return b.day - a.day + 1
}

/** Adds whole days to a YYYY-MM-DD date and returns YYYY-MM-DD. Negative values go back. */
export function addDays(date: string, days: number): string {
  const a = requireDate(date, 'date')
  if (!Number.isInteger(days)) throw new RangeError('days must be an integer')
  return dayToIso(a.day + days)
}

/** Body-mass index, weight in kg, height in cm, rounded to `decimals` places. */
export function bmi(weightKg: number, heightCm: number, decimals = 1): number {
  if (!(weightKg > 0) || !(heightCm > 0)) throw new RangeError('weight and height must be positive')
  const m = heightCm / 100
  const raw = weightKg / (m * m)
  const f = 10 ** decimals
  return Math.round(raw * f) / f
}

/** Completed years between `dob` and `on`. Throws if `on` is before `dob`. */
export function ageAt(dob: string, on: string): number {
  const b = requireDate(dob, 'dob')
  const o = requireDate(on, 'on')
  if (o.day < b.day) throw new RangeError('on is before dob')
  let years = o.y - b.y
  if (o.m < b.m || (o.m === b.m && o.d < b.d)) years -= 1
  return years
}

// ---------------------------------------------------------------------------
// Pure helpers: showIf and visibility
// ---------------------------------------------------------------------------

function isEmptyValue(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true
  if (Array.isArray(v)) return v.length === 0
  if (typeof v === 'object') return Object.keys(v as object).length === 0
  return false
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => valuesEqual(x, b[i]))
  }
  return a === b
}

/** "Has a value" for truthy: false, '' and empty arrays count as no value. */
function hasValue(v: unknown): boolean {
  return !(v === undefined || v === null || v === false || v === '' || (Array.isArray(v) && v.length === 0))
}

/**
 * Evaluates one condition against the submitted data. Callers must only ask this about a
 * condition whose referenced field is already resolved as visible (see resolveVisibility).
 */
export function evalCond(cond: Cond, data: Record<string, unknown>): boolean {
  const v = data[cond.field]
  if (cond.eq !== undefined) return valuesEqual(v, cond.eq)
  if (cond.in !== undefined) return cond.in.some((x) => valuesEqual(v, x))
  if (cond.truthy !== undefined) return hasValue(v) === cond.truthy
  if (cond.contains !== undefined) return Array.isArray(v) && v.includes(cond.contains)
  return false
}

export interface FieldInSection {
  section: Section
  field: Field
}

export function allFields(schema: FormSchema): FieldInSection[] {
  return schema.sections.flatMap((section) => section.fields.map((field) => ({ section, field })))
}

export interface Visibility {
  readonly sections: ReadonlySet<string>
  readonly fields: ReadonlySet<string>
}

/**
 * Resolves which sections and fields are shown for this data. Chaining rule (spec §4):
 *   a section is visible iff its showIf passes AND every field that showIf reads is visible;
 *   a field is visible iff its section is visible AND its showIf passes AND every field that
 *   showIf reads is visible.
 * So a condition never reads a hidden field's stale submitted value. Resolution recurses
 * along showIf references; a cycle throws (formSchemaZ rejects cycles before this runs).
 */
export function resolveVisibility(schema: FormSchema, data: Record<string, unknown>): Visibility {
  const sectionByKey = new Map<string, Section>()
  const sectionOfField = new Map<string, Section>()
  const fieldByKey = new Map<string, Field>()
  for (const s of schema.sections) {
    sectionByKey.set(s.key, s)
    for (const f of s.fields) {
      fieldByKey.set(f.key, f)
      sectionOfField.set(f.key, s)
    }
  }

  const sectionMemo = new Map<string, boolean>()
  const fieldMemo = new Map<string, boolean>()
  const open = new Set<string>()

  const enter = (node: string) => {
    if (open.has(node)) throw new Error(`showIf cycle through ${node}`)
    open.add(node)
  }

  const sectionVisible = (key: string): boolean => {
    const memo = sectionMemo.get(key)
    if (memo !== undefined) return memo
    const s = sectionByKey.get(key)
    if (!s) return false
    if (!s.showIf) {
      sectionMemo.set(key, true)
      return true
    }
    enter(`section:${key}`)
    const vis = fieldVisible(s.showIf.field) && evalCond(s.showIf, data)
    open.delete(`section:${key}`)
    sectionMemo.set(key, vis)
    return vis
  }

  const fieldVisible = (key: string): boolean => {
    const memo = fieldMemo.get(key)
    if (memo !== undefined) return memo
    const f = fieldByKey.get(key)
    const s = sectionOfField.get(key)
    if (!f || !s) return false
    enter(`field:${key}`)
    let vis = sectionVisible(s.key)
    if (vis && f.showIf) vis = fieldVisible(f.showIf.field) && evalCond(f.showIf, data)
    open.delete(`field:${key}`)
    fieldMemo.set(key, vis)
    return vis
  }

  const sections = new Set<string>()
  const fields = new Set<string>()
  for (const s of schema.sections) {
    if (sectionVisible(s.key)) sections.add(s.key)
    for (const f of s.fields) {
      if (fieldVisible(f.key)) fields.add(f.key)
    }
  }
  return { sections, fields }
}

/** Fields that are shown for this data, after chained showIf resolution. */
export function visibleFields(schema: FormSchema, data: Record<string, unknown>): FieldInSection[] {
  const { fields } = resolveVisibility(schema, data)
  return allFields(schema).filter((x) => fields.has(x.field.key))
}

/**
 * Removes the values of hidden fields (spec §4 rule 1: "hidden fields are stripped on save").
 * Keys that are not in the schema are left alone so the validator can reject them.
 */
export function stripHiddenFields(schema: FormSchema, data: Record<string, unknown>): Record<string, unknown> {
  const visibleKeys = new Set(visibleFields(schema, data).map((x) => x.field.key))
  const hiddenKeys = new Set(allFields(schema).map((x) => x.field.key).filter((k) => !visibleKeys.has(k)))
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(data)) {
    if (!hiddenKeys.has(k)) out[k] = v
  }
  return out
}

// ---------------------------------------------------------------------------
// Pure helpers: computed fields
// ---------------------------------------------------------------------------

/**
 * Computes one computed field from data. Returns null when an input is missing or invalid
 * (the validator's required check then decides whether that matters).
 */
export function computeValue(fn: ComputedFn, args: string[], data: Record<string, unknown>): number | string | null {
  const [a0, a1] = args as [string, string]
  try {
    switch (fn) {
      case 'daysBetweenInclusive': {
        const from = data[a0]
        const to = data[a1]
        if (typeof from !== 'string' || typeof to !== 'string') return null
        return daysBetweenInclusive(from, to)
      }
      case 'addDays': {
        const date = data[a0]
        if (typeof date !== 'string') return null
        return addDays(date, Number(a1))
      }
      case 'bmi': {
        const w = data[a0]
        const h = data[a1]
        if (typeof w !== 'number' || typeof h !== 'number') return null
        return bmi(w, h)
      }
      case 'ageAt': {
        const dob = data[a0]
        const on = data[a1]
        if (typeof dob !== 'string' || typeof on !== 'string') return null
        return ageAt(dob, on)
      }
    }
  } catch {
    return null
  }
}

/**
 * Sets every visible computed field from the data, in form order (a computed field may read an
 * earlier computed field). Hidden computed fields are left for stripHiddenFields to remove.
 */
export function computeFields(schema: FormSchema, data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data }
  const visible = new Set(visibleFields(schema, data).map((x) => x.field.key))
  for (const { field } of allFields(schema)) {
    if (field.type !== 'computed' || !visible.has(field.key)) continue
    out[field.key] = computeValue(field.fn, field.args, out)
  }
  return out
}

// ---------------------------------------------------------------------------
// Data validator
// ---------------------------------------------------------------------------

/** draft: types only. complete: types and ranges (used when a consultation completes). final: all checks, including required. */
export type ValidationMode = 'draft' | 'complete' | 'final'

export interface ValidatorOptions {
  /**
   * YYYY-MM-DD used by notFuture / maxPastDays. Required: this module never reads the clock.
   * The service passes the clinic's date (clinicToday, Asia/Kolkata).
   */
  today: string
}

/** Type check for one field's value. Empty (null/undefined) is always allowed here. */
function valueSchemaFor(field: Field): z.ZodType {
  switch (field.type) {
    case 'text':
    case 'textarea':
      return z.string()
    case 'number':
      return z.number().finite()
    case 'date':
      return z.string().refine((s) => parseIsoDate(s) !== null, { message: 'invalid date' })
    case 'select':
    case 'radio': {
      const allowed = new Set(field.options.map((o) => o.value))
      return z.string().refine((v) => field.allowOther || allowed.has(v), { message: 'not one of the options' })
    }
    case 'checklist': {
      const allowed = new Set(field.options.map((o) => o.value))
      return z
        .array(z.string())
        .refine((vs) => field.allowOther || vs.every((v) => allowed.has(v)), { message: 'not one of the options' })
    }
    case 'yesNoRows': {
      const rows = new Set(field.rows.map((r) => r.value))
      const statuses = new Set((field.statusOptions ?? [{ value: 'No' }, { value: 'Yes' }]).map((o) => o.value))
      const rowValue = z.strictObject({
        status: z.string().refine((s) => statuses.has(s), { message: 'not a valid status' }),
        ...(field.details ? { details: z.string().optional() } : {}),
        ...(field.comment ? { comment: z.string().optional() } : {}),
      })
      return z
        .record(z.string(), rowValue)
        .refine((rec) => Object.keys(rec).every((k) => rows.has(k)), { message: 'unknown row key' })
    }
    case 'table': {
      const cell = (c: TableColumn): z.ZodType => {
        switch (c.type) {
          case 'text':
            return z.string()
          case 'number':
            return z.number().finite()
          case 'date':
            return z.string().refine((s) => parseIsoDate(s) !== null, { message: 'invalid date' })
          case 'checkbox':
            return z.boolean()
          case 'select': {
            const allowed = new Set((c.options ?? []).map((o) => o.value))
            return z.string().refine((v) => allowed.has(v), { message: 'not one of the options' })
          }
        }
      }
      const rowKeys = field.rows ? new Set(field.rows.map((r) => r.value)) : null
      const rowZ = z.strictObject({
        row: rowKeys ? z.string().refine((r) => rowKeys.has(r), { message: 'unknown row' }) : z.never().optional(),
        ...Object.fromEntries(field.columns.map((c) => [c.key, cell(c).nullish()])),
      })
      return z
        .array(rowZ)
        .max(field.rows ? field.rows.length : (field.maxRows ?? 100), { message: 'too many rows' })
        .refine((rows) => !rowKeys || new Set(rows.map((r) => (r as { row?: string }).row)).size === rows.length, { message: 'a row appears twice' })
    }
    case 'computed':
      return z.union([z.number().finite(), z.string()])
    case 'info':
      return z.never()
  }
}

/**
 * Builds the validator for a response's data.
 *  - Both modes: unknown keys are rejected, and each value must match its field type.
 *  - 'complete' also enforces number min/max and date rules (visible fields only), but not required.
 *  - 'final' also enforces required (visible fields only).
 * Run stripHiddenFields first so hidden values never reach this check.
 */
export function buildDataValidator(schema: FormSchema, mode: ValidationMode, opts: ValidatorOptions) {
  const today = opts.today
  if (!ISO_DATE_RE.test(today) || !parseIsoDate(today)) throw new RangeError(`today must be YYYY-MM-DD, got "${today}"`)
  const shape: Record<string, z.ZodType> = {}
  for (const { field } of allFields(schema)) {
    if (field.type === 'info') continue
    shape[field.key] = valueSchemaFor(field).nullish()
  }

  return z.strictObject(shape).superRefine((data, ctx) => {
    if (mode === 'draft') return
    const record = data as Record<string, unknown>
    for (const { field } of visibleFields(schema, record)) {
      if (field.type === 'info') continue
      const v = record[field.key]
      const path = [field.key]
      const fail = (message: string) => ctx.addIssue({ code: 'custom', path, message })

      if (mode === 'final' && field.required && isEmptyValue(v)) fail('required')
      if (v === undefined || v === null) continue

      if (field.type === 'number' && typeof v === 'number') {
        if (field.min !== undefined && v < field.min) fail(`must be at least ${field.min}`)
        if (field.max !== undefined && v > field.max) fail(`must be at most ${field.max}`)
      }
      if (field.type === 'date' && typeof v === 'string' && parseIsoDate(v)) {
        if (field.notFuture && v > today) fail('date cannot be in the future')
        if (field.maxPastDays !== undefined && v < addDays(today, -field.maxPastDays))
          fail(`date cannot be more than ${field.maxPastDays} days in the past`)
      }
    }
  })
}

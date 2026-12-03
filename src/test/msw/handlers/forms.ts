/**
 * Test-only HTTP stand-ins for the forms endpoints. They return the fixtures the test seeded and
 * record what the client sent. They hold no business rules: no permission, confidentiality,
 * numbering, visibility or validation. The 409 "stale" response is produced on request by a test,
 * not computed here.
 */
import { HttpResponse, http, type HttpHandler } from 'msw'
import type { FormDetail, FormHistoryItem, FormResponse, FormResponseSummary, FormTemplate, PrintView, TemplateSummary, VisitForms } from '@/types/forms'
import type { OutcomeInput } from '@/types/forms'
import { url } from './common.js'

const store = {
  details: new Map<string, FormDetail>(),
  conflictOnNextPut: false,
  puts: [] as { id: string; body: { data: Record<string, unknown>; expectedUpdatedAt: string } }[],
  templates: new Map<string, FormTemplate>(),
  visits: new Map<string, { patientId: string; forms: VisitForms }>(),
  history: new Map<string, FormHistoryItem[]>(),
  prints: new Map<string, PrintView>(),
  created: [] as { visitId: string; templateId: string }[],
  voids: [] as { id: string; reason: string }[],
  outcomes: [] as { id: string; input: OutcomeInput }[],
  finalized: [] as string[],
  finalizeFailure: null as Record<string, string> | null,
  nextId: 1,
}

export function seedForm(detail: FormDetail): void {
  store.details.set(detail.response.id, structuredClone(detail))
}

/** Makes the next PUT answer 409 "stale", as if another user had saved first. */
export function failNextPutWithStale(): void {
  store.conflictOnNextPut = true
}

/** Makes the next finalize answer 422 with these field errors, as the server does when a field blocks it. */
export function failNextFinalize(fieldErrors: Record<string, string>): void {
  store.finalizeFailure = fieldErrors
}

/** Every PUT the client has sent since the last reset, oldest first. */
export function formPuts() {
  return store.puts
}

/** Registers a template the server can open drafts from. */
export function seedTemplate(template: FormTemplate): void {
  store.templates.set(template.id, structuredClone(template))
}

/** The forms list for a visit: what is already open, and what can still be opened. */
export function seedVisitForms(visitId: string, patientId: string, forms: VisitForms): void {
  store.visits.set(visitId, { patientId, forms: structuredClone(forms) })
}

export function seedPatientHistory(patientId: string, items: FormHistoryItem[]): void {
  store.history.set(patientId, structuredClone(items))
}

export function seedPrintView(responseId: string, view: PrintView): void {
  store.prints.set(responseId, structuredClone(view))
}

/** Requests the test server has recorded, for assertions. */
export function formRequests() {
  return {
    created: [...store.created],
    voids: [...store.voids],
    outcomes: [...store.outcomes],
    finalized: [...store.finalized],
  }
}

export function resetForms(): void {
  store.details.clear()
  store.conflictOnNextPut = false
  store.puts = []
  store.templates.clear()
  store.visits.clear()
  store.history.clear()
  store.prints.clear()
  store.created = []
  store.voids = []
  store.outcomes = []
  store.finalized = []
  store.finalizeFailure = null
  store.nextId = 1
}

function summaryOf(response: FormResponse): FormResponseSummary {
  const t = store.templates.get(response.templateId)
  return {
    id: response.id,
    templateId: response.templateId,
    templateCode: response.templateCode,
    templateName: t?.name ?? response.templateCode,
    templateCategory: t?.category ?? 'other',
    visitId: response.visitId,
    status: response.status,
    docNumber: response.docNumber,
    confidential: response.confidential,
    updatedAt: response.updatedAt,
    finalizedAt: response.finalizedAt,
    data: response.data,
    outcome: response.outcome,
  }
}

/** Marks a stored draft final, numbering it from its template's series. Same rule as the server's finalize. */
function markFinal(detail: FormDetail): void {
  store.finalized.push(detail.response.id)
  const docNumber = detail.template.numberSeries ? `${detail.template.numberSeries}-${String(store.finalized.length).padStart(4, '0')}` : null
  detail.response = { ...detail.response, status: 'final', docNumber, finalizedAt: '2026-12-02T10:05:00.000Z' }
  syncVisit(detail.response)
}

const NOTE_CATEGORIES = new Set(['history', 'examination'])

function isEmptyValue(v: unknown): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
}

/**
 * What the server does to the visit's open drafts when the consultation completes: history and
 * examination drafts are finalized, or voided when empty. Called by the mock Complete handler.
 */
export function completeVisitDrafts(visitId: string): void {
  const visit = store.visits.get(visitId)
  if (!visit) return
  for (const row of visit.forms.responses) {
    const detail = store.details.get(row.id)
    if (!detail || detail.response.status !== 'draft' || !NOTE_CATEGORIES.has(detail.template.category)) continue
    if (Object.values(detail.response.data ?? {}).every(isEmptyValue)) {
      detail.response = { ...detail.response, status: 'void', voidReason: 'empty' }
      syncVisit(detail.response)
      continue
    }
    markFinal(detail)
  }
}

/** Replaces the visit's list entry for one response, so the list reflects the change. */
function syncVisit(response: FormResponse): void {
  if (!response.visitId) return
  const visit = store.visits.get(response.visitId)
  if (!visit) return
  visit.forms.responses = visit.forms.responses.map((r) => (r.id === response.id ? summaryOf(response) : r))
}

function notFound() {
  return HttpResponse.json({ code: 'not_found', message: 'Form not found.' }, { status: 404 })
}

export const formsHandlers: HttpHandler[] = [
  http.get(url('/opd/forms/templates'), ({ request }) => {
    const category = new URL(request.url).searchParams.get('category')
    const list: TemplateSummary[] = [...store.templates.values()]
      .filter((t) => !category || t.category === category)
      .map(({ schema: _s, body: _b, status: _st, ...summary }) => summary)
    return HttpResponse.json(list)
  }),

  http.get(url('/opd/forms/templates/:id'), ({ params }) => {
    const t = store.templates.get(String(params.id))
    return t ? HttpResponse.json(t) : notFound()
  }),

  http.get(url('/opd/visits/:visitId/forms'), ({ params }) => {
    const visit = store.visits.get(String(params.visitId))
    return HttpResponse.json(visit?.forms ?? { responses: [], available: [] })
  }),

  http.post(url('/opd/visits/:visitId/forms'), async ({ params, request }) => {
    const visitId = String(params.visitId)
    const { templateId } = (await request.json()) as { templateId: string }
    store.created.push({ visitId, templateId })
    const template = store.templates.get(templateId)
    const visit = store.visits.get(visitId)
    if (!template || !visit) return notFound()
    const id = `resp-${store.nextId++}`
    const now = '2026-12-02T10:00:00.000Z'
    const response: FormResponse = {
      id,
      patientId: visit.patientId,
      visitId,
      templateId,
      templateCode: template.code,
      carriedFromResponseId: null,
      data: {},
      status: 'draft',
      docNumber: null,
      renderedHtml: null,
      confidential: false,
      outcome: null,
      voidReason: null,
      updatedAt: now,
      finalizedAt: null,
    }
    const detail: FormDetail = { response, template, carriedFrom: null }
    store.details.set(id, detail)
    visit.forms.responses = [...visit.forms.responses, summaryOf(response)]
    return HttpResponse.json(detail, { status: 201 })
  }),

  http.get(url('/opd/forms/responses/:id'), ({ params }) => {
    const detail = store.details.get(String(params.id))
    if (!detail) return HttpResponse.json({ code: 'not_found', message: 'Form not found.' }, { status: 404 })
    return HttpResponse.json(detail)
  }),

  http.put(url('/opd/forms/responses/:id'), async ({ params, request }) => {
    const id = String(params.id)
    const body = (await request.json()) as { data: Record<string, unknown>; expectedUpdatedAt: string }
    store.puts.push({ id, body })
    const detail = store.details.get(id)
    if (!detail) return HttpResponse.json({ code: 'not_found', message: 'Form not found.' }, { status: 404 })
    if (store.conflictOnNextPut) {
      store.conflictOnNextPut = false
      return HttpResponse.json(
        { code: 'stale', message: 'Someone else changed this form. Reload.', details: { updatedAt: detail.response.updatedAt, updatedByName: 'Dr. Asha Rao' } },
        { status: 409 },
      )
    }
    const updatedAt = new Date(Date.parse(detail.response.updatedAt) + 1000).toISOString()
    detail.response = { ...detail.response, data: body.data, updatedAt }
    syncVisit(detail.response)
    return HttpResponse.json(detail.response)
  }),

  http.post(url('/opd/forms/responses/:id/finalize'), ({ params }) => {
    const id = String(params.id)
    const detail = store.details.get(id)
    if (!detail) return notFound()
    if (store.finalizeFailure) {
      const fieldErrors = store.finalizeFailure
      store.finalizeFailure = null
      return HttpResponse.json({ code: 'validation', message: 'Fix the highlighted fields before finalizing.', fieldErrors }, { status: 422 })
    }
    markFinal(detail)
    return HttpResponse.json(detail.response)
  }),

  http.post(url('/opd/forms/responses/:id/void'), async ({ params, request }) => {
    const id = String(params.id)
    const { reason } = (await request.json()) as { reason: string }
    store.voids.push({ id, reason })
    const detail = store.details.get(id)
    if (!detail) return notFound()
    detail.response = { ...detail.response, status: 'void', voidReason: reason }
    syncVisit(detail.response)
    return HttpResponse.json(detail.response)
  }),

  http.post(url('/opd/forms/responses/:id/outcome'), async ({ params, request }) => {
    const id = String(params.id)
    const input = (await request.json()) as OutcomeInput
    store.outcomes.push({ id, input })
    const detail = store.details.get(id)
    if (!detail) return notFound()
    detail.response = { ...detail.response, outcome: { ...input, at: '2026-12-02T10:06:00.000Z' } }
    syncVisit(detail.response)
    return HttpResponse.json(detail.response)
  }),

  http.get(url('/opd/forms/responses/:id/print'), ({ params }) => {
    const view = store.prints.get(String(params.id))
    return view ? HttpResponse.json(view) : notFound()
  }),

  http.get(url('/opd/patients/:patientId/forms'), ({ params, request }) => {
    const code = new URL(request.url).searchParams.get('code')
    const items = (store.history.get(String(params.patientId)) ?? []).filter((i) => !code || i.templateCode === code)
    return HttpResponse.json(items)
  }),
]

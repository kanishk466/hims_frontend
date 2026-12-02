/**
 * Test-only HTTP stand-ins for the forms endpoints. They return the fixtures the test seeded and
 * record what the client sent. They hold no business rules: no permission, confidentiality,
 * numbering, visibility or validation. The 409 "stale" response is produced on request by a test,
 * not computed here.
 */
import { HttpResponse, http, type HttpHandler } from 'msw'
import type { FormDetail } from '@/types/forms'
import { url } from './common.js'

const store = {
  details: new Map<string, FormDetail>(),
  conflictOnNextPut: false,
  puts: [] as { id: string; body: { data: Record<string, unknown>; expectedUpdatedAt: string } }[],
}

export function seedForm(detail: FormDetail): void {
  store.details.set(detail.response.id, structuredClone(detail))
}

/** Makes the next PUT answer 409 "stale", as if another user had saved first. */
export function failNextPutWithStale(): void {
  store.conflictOnNextPut = true
}

/** Every PUT the client has sent since the last reset, oldest first. */
export function formPuts() {
  return store.puts
}

export function resetForms(): void {
  store.details.clear()
  store.conflictOnNextPut = false
  store.puts = []
}

export const formsHandlers: HttpHandler[] = [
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
    return HttpResponse.json(detail.response)
  }),
]

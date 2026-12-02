/**
 * Forms API (docs/specs/F1-clinical-forms.md §6). Every call goes to the real backend through
 * `request()`. Permissions and confidentiality are enforced by the server, so this file holds
 * no permission or numbering logic.
 */
import type {
  FormDetail,
  FormHistoryItem,
  FormResponse,
  FormTemplate,
  FormCategory,
  OutcomeInput,
  PrintView,
  TemplateSummary,
  VisitForms,
} from '@/types/forms'
import { request } from './client'

export interface TemplateFilter {
  category?: FormCategory
  visitId?: string
}

export function listTemplates(filter: TemplateFilter = {}): Promise<TemplateSummary[]> {
  const q = new URLSearchParams()
  if (filter.category) q.set('category', filter.category)
  if (filter.visitId) q.set('visitId', filter.visitId)
  const qs = q.toString()
  return request(`/opd/forms/templates${qs ? `?${qs}` : ''}`)
}

export function getTemplate(id: string): Promise<FormTemplate> {
  return request(`/opd/forms/templates/${id}`)
}

/** Forms already opened for the visit, plus the templates that can still be opened. */
export function listVisitForms(visitId: string): Promise<VisitForms> {
  return request(`/opd/visits/${visitId}/forms`)
}

/** Opens a draft for the visit. The server prefills it and carries forward the last final where that applies. */
export function createResponse(visitId: string, templateId: string): Promise<FormDetail> {
  return request(`/opd/visits/${visitId}/forms`, { method: 'POST', body: { templateId } })
}

export function getResponse(id: string): Promise<FormDetail> {
  return request(`/opd/forms/responses/${id}`)
}

export interface SaveResponseInput {
  data: Record<string, unknown>
  /** The updatedAt the client last saw. The server rejects the save with 409 "stale" when it differs. */
  expectedUpdatedAt: string
  confidential?: boolean
}

/** Autosave target. Hidden fields are stripped and the draft is validated on the server. */
export function saveResponse(id: string, input: SaveResponseInput): Promise<FormResponse> {
  return request(`/opd/forms/responses/${id}`, { method: 'PUT', body: input })
}

export function finalizeResponse(id: string): Promise<FormResponse> {
  return request(`/opd/forms/responses/${id}/finalize`, { method: 'POST' })
}

export function addFormAddendum(id: string, text: string): Promise<FormResponse> {
  return request(`/opd/forms/responses/${id}/addendum`, { method: 'POST', body: { text } })
}

export function voidFormResponse(id: string, reason: string): Promise<FormResponse> {
  return request(`/opd/forms/responses/${id}/void`, { method: 'POST', body: { reason } })
}

export function recordConsentOutcome(id: string, input: OutcomeInput): Promise<FormResponse> {
  return request(`/opd/forms/responses/${id}/outcome`, { method: 'POST', body: input })
}

export function getFormPrintView(id: string): Promise<PrintView> {
  return request(`/opd/forms/responses/${id}/print`)
}

export function listPatientFormHistory(patientId: string, code?: string): Promise<FormHistoryItem[]> {
  const qs = code ? `?code=${encodeURIComponent(code)}` : ''
  return request(`/opd/patients/${patientId}/forms${qs}`)
}

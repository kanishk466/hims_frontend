import type { Breach, BreachSeverity, BreachStep, ConsentMethod, ConsentPurpose, Notice, PatientConsents, PrivacyOverview, PrivacyRequest, RequestKind, RequestStatus } from '@/types/privacy'
import { request } from './client'

/** DPDP (24-Dec). */
export const privacyOverview = (): Promise<PrivacyOverview> => request('/privacy/overview')
export const patientConsents = (id: string): Promise<PatientConsents> => request(`/privacy/patients/${id}/consents`)
export type RecordConsentBody = { choices: { purpose: ConsentPurpose; given: boolean }[]; method: ConsentMethod; byName: string; byRelation: string; note?: string }
export const recordConsent = (id: string, body: RecordConsentBody): Promise<PatientConsents & { changed: number }> => request(`/privacy/patients/${id}/consents`, { method: 'POST', body })
export const listNotices = (): Promise<Notice[]> => request('/privacy/notices')
export const saveNotice = (purpose: ConsentPurpose, body: { title: string; body: string }): Promise<Notice[]> => request(`/privacy/notices/${purpose}`, { method: 'PUT', body })
export const listRequests = (view: 'open' | 'overdue' | 'closed' | 'all', q?: string): Promise<PrivacyRequest[]> => request(`/privacy/requests?view=${view}${q ? `&q=${encodeURIComponent(q)}` : ''}`)
export type CreateRequestBody = { kind: RequestKind; patientId?: string | null; requesterName: string; requesterRelation: string; contact: string; details: string }
export const createRequest = (body: CreateRequestBody): Promise<PrivacyRequest> => request('/privacy/requests', { method: 'POST', body })
export const updateRequest = (id: string, body: { status: RequestStatus; note?: string; resolution?: string }): Promise<PrivacyRequest> =>
  request(`/privacy/requests/${id}/status`, { method: 'POST', body })
export const listBreaches = (): Promise<Breach[]> => request('/privacy/breaches')
export type CreateBreachBody = { title: string; description: string; awareAt: string; severity: BreachSeverity; dataTypes: string[]; affectedCount: number }
export const createBreach = (body: CreateBreachBody): Promise<Breach> => request('/privacy/breaches', { method: 'POST', body })
export const breachStep = (id: string, body: { step: BreachStep; at?: string; note?: string }): Promise<Breach> => request(`/privacy/breaches/${id}/steps`, { method: 'POST', body })

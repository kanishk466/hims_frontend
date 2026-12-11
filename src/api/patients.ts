/** Patients (OPD-01): search, register with duplicate check, edit (audited). Wired to the real backend (Stage 6c-i). */
import type { Patient, PatientBrief, PatientDocument, PatientInput, VisitRow } from '@/types/opd'
import { request, requestBlob } from './client'

/** `all`: with an empty query, every registered patient newest first (not just recently visited). */
export function searchPatients(q: string, limit = 20, all = false): Promise<PatientBrief[]> {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (limit !== 20) params.set('limit', String(limit))
  if (all && !q) params.set('all', 'true')
  const qs = params.toString()
  return request(`/opd/patients${qs ? `?${qs}` : ''}`)
}

export interface PatientDetail extends Patient {
  visits: VisitRow[]
  /** App modifications (11-Dec). */
  panelName?: string | null
  documents?: PatientDocument[]
  family?: PatientBrief[]
}

export interface RegisteredFilters {
  uhid?: string
  name?: string
  mobile?: string
  from?: string
  to?: string
  /** Patient History: a visit between these dates. */
  visitFrom?: string
  visitTo?: string
  page?: number
  pageSize?: number
}

/** Registered patients with filters, newest registration first (App modifications, 11-Dec). */
export function searchRegistered(f: RegisteredFilters): Promise<{ rows: PatientBrief[]; total: number }> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== null) params.set(k, String(v))
  const qs = params.toString()
  return request(`/opd/patients/registered${qs ? `?${qs}` : ''}`)
}

export function listPatientDocuments(id: string): Promise<PatientDocument[]> {
  return request(`/opd/patients/${id}/documents`)
}

/** Photo or document, kept in the database (≤ 2 MB; JPEG, PNG, WebP or PDF). */
export function uploadPatientDocument(id: string, kind: PatientDocument['kind'], file: Blob, name?: string): Promise<PatientDocument> {
  const fd = new FormData()
  fd.set('kind', kind)
  if (name) fd.set('name', name)
  fd.set('file', file, name || (file instanceof File ? file.name : `${kind}.jpg`))
  return request(`/opd/patients/${id}/documents`, { method: 'POST', body: fd })
}

export function patientDocumentBlob(id: string, docId: string): Promise<Blob> {
  return requestBlob(`/opd/patients/${id}/documents/${docId}/file`)
}

export function removePatientDocument(id: string, docId: string): Promise<{ ok: true }> {
  return request(`/opd/patients/${id}/documents/${docId}`, { method: 'DELETE' })
}

/** SIMULATED biometric capture: no device is read. */
export function captureBiometric(id: string): Promise<Patient> {
  return request(`/opd/patients/${id}/biometric`, { method: 'POST' })
}

export function getPatient(id: string): Promise<PatientDetail> {
  return request(`/opd/patients/${id}`)
}

export function createPatient(input: PatientInput): Promise<Patient> {
  return request('/opd/patients', { method: 'POST', body: input })
}

export function updatePatient(id: string, input: PatientInput): Promise<Patient> {
  return request(`/opd/patients/${id}`, { method: 'PATCH', body: input })
}

/**
 * Simulated ABDM verification (Integrations → ABDM/ABHA): marks the patient's ABHA number
 * as verified. No real health-registry call is made.
 */
export function verifyAbha(id: string): Promise<Patient> {
  return request(`/opd/patients/${id}/verify-abha`, { method: 'POST' })
}

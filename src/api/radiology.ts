import type { ReportResult } from '@/types/reports'
import type {
  RadDetail,
  RadFile,
  RadListQuery,
  RadLists,
  RadPatientReport,
  RadReportInfo,
  RadRequest,
  RadRow,
  RadTemplate,
  RadTemplateInput,
  RadTest,
  RadTestInput,
  RadTestRow,
  RadVisitStatus,
} from '@/types/radiology'
import { request, requestBlob } from './client'

/** Radiology (15-Dec): every call goes to the backend's /radiology routes. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const radLists = (): Promise<RadLists> => request('/radiology/lists')
export const listRadTests = (): Promise<RadTestRow[]> => request('/radiology/tests')
export const saveRadTest = (serviceId: string, body: RadTestInput): Promise<RadTest> => request(`/radiology/tests/${serviceId}`, { method: 'PUT', body })
export const listRadTemplates = (): Promise<RadTemplate[]> => request('/radiology/templates')
export const createRadTemplate = (body: RadTemplateInput): Promise<RadTemplate> => request('/radiology/templates', { method: 'POST', body })
export const updateRadTemplate = (id: string, body: RadTemplateInput): Promise<RadTemplate> => request(`/radiology/templates/${id}`, { method: 'PATCH', body })

export const acceptanceList = (q: RadListQuery): Promise<RadRow[]> => request(`/radiology/acceptance${qs(q)}`)
export const moveQueue = (id: string, body: { to: 'new' | 'called' | 'absent' | 'in' | 'done'; technicianName?: string | null; portable?: boolean }): Promise<RadRequest> =>
  request(`/radiology/requests/${id}/queue`, { method: 'POST', body })
export const rejectStudy = (id: string, reason: string): Promise<RadRequest> => request(`/radiology/requests/${id}/reject`, { method: 'POST', body: { reason } })
export const reopenStudy = (id: string): Promise<RadRequest> => request(`/radiology/requests/${id}/reopen`, { method: 'POST' })

export const radWorklist = (q: RadListQuery): Promise<RadRow[]> => request(`/radiology/worklist${qs(q)}`)
export const radDetail = (id: string): Promise<RadDetail> => request(`/radiology/requests/${id}`)
export const saveRadReport = (id: string, body: { report: string; finding: string | null }): Promise<RadRequest> => request(`/radiology/requests/${id}/report`, { method: 'PUT', body })
export const approveRad = (id: string, body: { report: string; finding: string | null } | null): Promise<RadRequest> =>
  request(`/radiology/requests/${id}/approve`, { method: 'POST', body: body ?? {} })
export const unapproveRad = (id: string, reason: string): Promise<RadRequest> => request(`/radiology/requests/${id}/unapprove`, { method: 'POST', body: { reason } })
export const holdRad = (id: string, hold: boolean): Promise<RadRequest> => request(`/radiology/requests/${id}/hold`, { method: 'POST', body: { hold } })

export function addRadFile(id: string, file: File): Promise<RadFile> {
  const fd = new FormData()
  fd.set('file', file, file.name)
  return request(`/radiology/requests/${id}/files`, { method: 'POST', body: fd })
}
export const radFileBlob = (id: string, docId: string): Promise<Blob> => requestBlob(`/radiology/requests/${id}/files/${docId}`)
export const removeRadFile = (id: string, docId: string): Promise<{ removed: true }> => request(`/radiology/requests/${id}/files/${docId}`, { method: 'DELETE' })

export const mySignature = (): Promise<{ has: boolean; updatedAt: string | null }> => request('/radiology/signature')
export function uploadSignature(file: File): Promise<{ has: boolean; updatedAt: string | null }> {
  const fd = new FormData()
  fd.set('file', file, file.name)
  return request('/radiology/signature', { method: 'PUT', body: fd })
}
export const removeSignature = (): Promise<{ has: boolean; updatedAt: string | null }> => request('/radiology/signature', { method: 'DELETE' })
export const signatureBlob = (userId: string): Promise<Blob> => requestBlob(`/radiology/signatures/${userId}`)

export const radVisitStatus = (visitId: string): Promise<RadVisitStatus[]> => request(`/radiology/visits/${visitId}/status`)
export const patientRadReports = (patientId: string): Promise<RadPatientReport[]> => request(`/radiology/patients/${patientId}/reports`)

export const radDispatchList = (q: RadListQuery): Promise<RadRow[]> => request(`/radiology/dispatch${qs(q)}`)
export const dispatchRad = (body: { requestIds: string[]; to: string; contact?: string | null }): Promise<{ dispatched: number }> => request('/radiology/dispatch', { method: 'POST', body })

export const radReports = (): Promise<RadReportInfo[]> => request('/radiology/reports')
export const runRadReport = (key: string, q: { from: string; to: string; section?: string }): Promise<ReportResult> => request(`/radiology/reports/${key}${qs(q)}`)

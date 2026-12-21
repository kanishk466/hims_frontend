import type {
  AdviceInput,
  AdviceRow,
  CounsellingInput,
  EstimateInput,
  EyeEstimate,
  EyeExam,
  EyeHistory,
  EyeVisit,
  EyeWorkup,
  GlassRx,
  Pair,
  SurgeryAdvice,
  SurgeryPackage,
  SurgeryPackageInput,
  WorkupData,
  WorksheetRow,
} from '@/types/eye'
import { request } from './client'

/** Eye (20-Dec): the backend's /eye and /masters/surgery-packages routes. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export interface WorksheetQuery {
  from?: string
  to?: string
  doctorId?: string
  q?: string
}
export const eyeWorksheet = (q: WorksheetQuery): Promise<WorksheetRow[]> => request(`/eye/worksheet${qs(q)}`)
export const eyeVisit = (visitId: string): Promise<EyeVisit> => request(`/eye/visits/${visitId}`)
export const saveWorkup = (visitId: string, body: { data: WorkupData; done: boolean }): Promise<EyeWorkup> => request(`/eye/visits/${visitId}/workup`, { method: 'PUT', body })
export const saveExam = (
  visitId: string,
  body: { findings: Partial<Record<string, Pair>>; ocularHistory: string; oneEyed: boolean; notes: string; glassRx: Partial<GlassRx> | null },
): Promise<EyeExam> => request(`/eye/visits/${visitId}/exam`, { method: 'PUT', body })
export const addAdvice = (visitId: string, body: AdviceInput): Promise<SurgeryAdvice> => request(`/eye/visits/${visitId}/advice`, { method: 'POST', body })
export const cancelAdvice = (id: string): Promise<SurgeryAdvice> => request(`/eye/advice/${id}/cancel`, { method: 'POST' })
export const counsellingList = (q: { status?: string; q?: string }): Promise<AdviceRow[]> => request(`/eye/counselling${qs(q)}`)
export const saveCounselling = (id: string, body: CounsellingInput): Promise<AdviceRow> => request(`/eye/advice/${id}/counselling`, { method: 'PUT', body })
export const createEstimate = (adviceId: string, body: EstimateInput): Promise<EyeEstimate> => request(`/eye/advice/${adviceId}/estimates`, { method: 'POST', body })
export const getEstimate = (id: string): Promise<EyeEstimate> => request(`/eye/estimates/${id}`)
export const cancelEstimate = (id: string): Promise<EyeEstimate> => request(`/eye/estimates/${id}/cancel`, { method: 'POST' })
export const eyeHistory = (patientId: string): Promise<EyeHistory> => request(`/eye/patients/${patientId}/history`)

export const listSurgeryPackages = (all = false): Promise<SurgeryPackage[]> => request(`/masters/surgery-packages${all ? '?all=true' : ''}`)
export const createSurgeryPackage = (body: SurgeryPackageInput): Promise<SurgeryPackage> => request('/masters/surgery-packages', { method: 'POST', body })
export const updateSurgeryPackage = (id: string, body: SurgeryPackageInput): Promise<SurgeryPackage> => request(`/masters/surgery-packages/${id}`, { method: 'PATCH', body })

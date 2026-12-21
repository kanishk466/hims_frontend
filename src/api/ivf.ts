import type {
  ConsentPrintData,
  CoupleInput,
  CoupleRow,
  CoupleView,
  CycleType,
  CycleRow,
  CycleView,
  Embryo,
  Fertilization,
  FreezeInput,
  IvfPackage,
  IvfReportInfo,
  IvfReportResult,
  Opu,
  OutcomeInput,
  PackageInput,
  Sperm,
  Stimulation,
  Straw,
  Transfer,
} from '@/types/ivf'
import { request, requestBlob } from './client'

/** IVF (21-Dec): the backend's /ivf routes. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const ivfDoctors = (): Promise<{ id: string; name: string }[]> => request('/ivf/doctors')
export const ivfPackages = (activeOnly = false): Promise<IvfPackage[]> => request(`/ivf/packages${activeOnly ? '?active=true' : ''}`)
export const createIvfPackage = (body: PackageInput): Promise<IvfPackage> => request('/ivf/packages', { method: 'POST', body })
export const updateIvfPackage = (id: string, body: PackageInput): Promise<IvfPackage> => request(`/ivf/packages/${id}`, { method: 'PUT', body })

export const couples = (q: { q?: string; status?: string }): Promise<CoupleRow[]> => request(`/ivf/couples${qs(q)}`)
export const couplesOfPatient = (patientId: string): Promise<CoupleRow[]> => request(`/ivf/patients/${patientId}/couples`)
export const couple = (id: string): Promise<CoupleView> => request(`/ivf/couples/${id}`)
export const createCouple = (body: CoupleInput): Promise<CoupleView> => request('/ivf/couples', { method: 'POST', body })
export const updateCouple = (id: string, body: CoupleInput): Promise<CoupleView> => request(`/ivf/couples/${id}`, { method: 'PUT', body })
export const enrol = (
  id: string,
  body: { packageId: string; doctorId?: string; payerId: string; discountPercent: number; discountReason?: string; paymentPlan?: string; panelApprovalNo?: string },
): Promise<CoupleView> => request(`/ivf/couples/${id}/enrol`, { method: 'POST', body })

export const consentPrint = (coupleId: string, key: string, cycleId?: string | null): Promise<ConsentPrintData> => request(`/ivf/couples/${coupleId}/consents/${key}/print${qs({ cycle: cycleId })}`)
export function uploadConsent(coupleId: string, key: string, file: Blob, signedOn: string, cycleId?: string): Promise<CoupleView> {
  const fd = new FormData()
  fd.set('signedOn', signedOn)
  if (cycleId) fd.set('cycleId', cycleId)
  fd.set('file', file, file instanceof File ? file.name : `${key}.pdf`)
  return request(`/ivf/couples/${coupleId}/consents/${key}`, { method: 'POST', body: fd })
}
export const consentFile = (coupleId: string, consentId: string): Promise<Blob> => requestBlob(`/ivf/couples/${coupleId}/consent-files/${consentId}`)

export const cycles = (q: { open?: boolean; status?: string; from?: string; to?: string }): Promise<CycleRow[]> => request(`/ivf/cycles${qs(q)}`)
export const cycle = (id: string): Promise<CycleView> => request(`/ivf/cycles/${id}`)
export const createCycle = (coupleId: string, body: { type: CycleType; protocol?: string; startDate: string; doctorId?: string; remarks?: string }): Promise<CycleView> =>
  request(`/ivf/couples/${coupleId}/cycles`, { method: 'POST', body })
export const saveStimulation = (id: string, body: Stimulation): Promise<CycleView> => request(`/ivf/cycles/${id}/stimulation`, { method: 'PUT', body })
export const saveOpu = (id: string, body: Opu): Promise<CycleView> => request(`/ivf/cycles/${id}/opu`, { method: 'PUT', body })
export const saveSperm = (id: string, body: Sperm): Promise<CycleView> => request(`/ivf/cycles/${id}/sperm`, { method: 'PUT', body })
export const saveFertilization = (id: string, body: Fertilization): Promise<CycleView> => request(`/ivf/cycles/${id}/fertilization`, { method: 'PUT', body })
export const saveEmbryos = (id: string, embryos: Embryo[]): Promise<CycleView> => request(`/ivf/cycles/${id}/embryos`, { method: 'PUT', body: { embryos } })
export const saveTransfer = (id: string, body: Transfer): Promise<CycleView> => request(`/ivf/cycles/${id}/transfer`, { method: 'POST', body })
export const freeze = (id: string, body: FreezeInput): Promise<CycleView> => request(`/ivf/cycles/${id}/freeze`, { method: 'POST', body })
export const thaw = (id: string, body: { at: string; straws: { strawId: string; survived: number }[]; remarks: string }): Promise<CycleView> =>
  request(`/ivf/cycles/${id}/thaw`, { method: 'POST', body })
export const saveOutcome = (id: string, body: OutcomeInput): Promise<CycleView> => request(`/ivf/cycles/${id}/outcome`, { method: 'PUT', body })
export const cancelCycle = (id: string, reason: string): Promise<CycleView> => request(`/ivf/cycles/${id}/cancel`, { method: 'POST', body: { reason } })

export const straws = (q: { status?: string; tank?: string; coupleId?: string; expiringBefore?: string }): Promise<Straw[]> => request(`/ivf/straws${qs(q)}`)
export const discardStraw = (id: string, body: { reason: string; disposition: 'discard' | 'research' | 'donation' }): Promise<Straw> => request(`/ivf/straws/${id}/discard`, { method: 'POST', body })

export const ivfReports = (): Promise<IvfReportInfo[]> => request('/ivf/reports')
export const runIvfReport = (key: string, q: { from: string; to: string }): Promise<IvfReportResult> => request(`/ivf/reports/${key}${qs(q)}`)

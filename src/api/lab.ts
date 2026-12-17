import type { ReportResult } from '@/types/reports'
import type {
  LabListQuery,
  LabLists,
  LabParameter,
  LabParameterInput,
  LabPatientReport,
  LabReportInfo,
  LabRequest,
  LabSample,
  LabTest,
  LabTestInput,
  LabTestRow,
  LabVisitDetail,
  LabVisitRow,
  LabVisitStatus,
  CultureResultInput,
  CultureRow,
  CultureStageInput,
  MicroItem,
  MicroItemInput,
} from '@/types/lab'
import { request } from './client'

/** Laboratory (14-Dec): every call goes to the backend's /lab routes. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const labLists = (): Promise<LabLists> => request('/lab/lists')
export const listLabParameters = (): Promise<LabParameter[]> => request('/lab/parameters')
export const createLabParameter = (body: LabParameterInput): Promise<LabParameter> => request('/lab/parameters', { method: 'POST', body })
export const updateLabParameter = (id: string, body: LabParameterInput): Promise<LabParameter> => request(`/lab/parameters/${id}`, { method: 'PATCH', body })
export const listLabTests = (): Promise<LabTestRow[]> => request('/lab/tests')
export const saveLabTest = (serviceId: string, body: LabTestInput): Promise<LabTest> => request(`/lab/tests/${serviceId}`, { method: 'PUT', body })

export const collectionList = (q: LabListQuery): Promise<LabVisitRow[]> => request(`/lab/collection${qs(q)}`)
export const collectSamples = (requestIds: string[]): Promise<LabSample[]> => request('/lab/collection', { method: 'POST', body: { requestIds } })
export const sampleLabels = (ids: string[]): Promise<LabSample[]> => request(`/lab/labels${qs({ ids: ids.join(',') })}`)
export const listSamples = (q: LabListQuery): Promise<LabSample[]> => request(`/lab/samples${qs(q)}`)
export const receiveSamples = (sampleIds: string[]): Promise<{ received: number }> => request('/lab/samples/receive', { method: 'POST', body: { sampleIds } })
export const rejectSample = (id: string, reason: string): Promise<LabSample> => request(`/lab/samples/${id}/reject`, { method: 'POST', body: { reason } })

export const worklist = (q: LabListQuery): Promise<LabVisitRow[]> => request(`/lab/worklist${qs(q)}`)
export const labVisit = (visitId: string): Promise<LabVisitDetail> => request(`/lab/visits/${visitId}`)
export const labVisitStatus = (visitId: string): Promise<LabVisitStatus[]> => request(`/lab/visits/${visitId}/status`)
export const patientLabReports = (patientId: string): Promise<LabPatientReport[]> => request(`/lab/patients/${patientId}/reports`)
export const saveLabResult = (
  id: string,
  body: { values: { parameterId: string; value: string | null; comment?: string | null }[]; textReport?: string | null; comment?: string | null },
): Promise<LabRequest> => request(`/lab/requests/${id}/result`, { method: 'PUT', body })
export const approveLab = (requestIds: string[]): Promise<{ approved: number }> => request('/lab/requests/approve', { method: 'POST', body: { requestIds } })
export const sendBackLab = (id: string, reason: string): Promise<LabRequest> => request(`/lab/requests/${id}/send-back`, { method: 'POST', body: { reason } })
export const holdLab = (id: string, hold: boolean): Promise<LabRequest> => request(`/lab/requests/${id}/hold`, { method: 'POST', body: { hold } })

export const dispatchList = (q: LabListQuery): Promise<LabVisitRow[]> => request(`/lab/dispatch${qs(q)}`)
export const dispatchReports = (body: { requestIds: string[]; to: string; contact?: string | null }): Promise<{ dispatched: number }> => request('/lab/dispatch', { method: 'POST', body })

export const labReports = (): Promise<LabReportInfo[]> => request('/lab/reports')
// Microbiology (17-Dec).
export const listMicroItems = (): Promise<MicroItem[]> => request('/lab/micro/items')
export const createMicroItem = (body: MicroItemInput): Promise<MicroItem> => request('/lab/micro/items', { method: 'POST', body })
export const updateMicroItem = (id: string, body: MicroItemInput): Promise<MicroItem> => request(`/lab/micro/items/${id}`, { method: 'PATCH', body })
export const mapMicroItem = (id: string, antibioticIds: string[]): Promise<MicroItem> => request(`/lab/micro/items/${id}/antibiotics`, { method: 'PUT', body: { antibioticIds } })
export const cultureList = (q: LabListQuery): Promise<CultureRow[]> => request(`/lab/culture${qs(q)}`)
export const cultureStage = (id: string, body: CultureStageInput): Promise<LabRequest> => request(`/lab/requests/${id}/culture/stage`, { method: 'POST', body })
export const saveCultureResult = (id: string, body: CultureResultInput): Promise<LabRequest> => request(`/lab/requests/${id}/culture`, { method: 'PUT', body })
export const culturePrelim = (id: string, text: string): Promise<LabRequest> => request(`/lab/requests/${id}/culture/prelim`, { method: 'POST', body: { text } })

export const runLabReport = (key: string, q: { from: string; to: string; section?: string }): Promise<ReportResult> => request(`/lab/reports/${key}${qs(q)}`)

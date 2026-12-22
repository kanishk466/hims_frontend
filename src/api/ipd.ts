import type {
  AdmissionRow,
  AdmissionView,
  AdmitInput,
  ChargeLine,
  DiagnosisEntry,
  DischargeSummary,
  DischargeType,
  EditAdmissionInput,
  IndentView,
  InvestigationRow,
  IpdContext,
  IpdRecord,
  IpdReportInfo,
  IpdReportResult,
  BedOption,
  RecordKind,
  ReturnableLine,
  ReturnView,
  RunningBill,
  SaleRow,
} from '@/types/ipd'
import { request } from './client'

/** Nursing ward / IPD (22-Dec): the backend's /ipd routes. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
const post = <T>(url: string, body: unknown = {}): Promise<T> => request(url, { method: 'POST', body })
const put = <T>(url: string, body: unknown): Promise<T> => request(url, { method: 'PUT', body })

export interface ChargeableService {
  id: string
  code: string
  name: string
  group: string
  openPrice: boolean
  defaultRatePaise: number
}

export const ipdContext = (): Promise<IpdContext> => request('/ipd/context')
export const ipdServices = (): Promise<ChargeableService[]> => request('/ipd/services')
export const ipdBeds = (): Promise<BedOption[]> => request('/ipd/beds')
export const admit = (body: AdmitInput): Promise<AdmissionView> => post('/ipd/admissions', body)
export const admissions = (q: { status?: string; q?: string; wardId?: string; payerId?: string; doctorId?: string; from?: string; to?: string }): Promise<AdmissionRow[]> =>
  request(`/ipd/admissions${qs(q)}`)
export const patientAdmissions = (patientId: string): Promise<AdmissionRow[]> => request(`/ipd/patients/${patientId}/admissions`)
export const admission = (id: string): Promise<AdmissionView> => request(`/ipd/admissions/${id}`)
export const editAdmission = (id: string, body: EditAdmissionInput): Promise<AdmissionView> => put(`/ipd/admissions/${id}`, body)
export const shiftBed = (id: string, body: { bedId: string; reason: string; at?: string }): Promise<AdmissionView> => post(`/ipd/admissions/${id}/shift`, body)
export const cancelAdmission = (id: string, reason: string): Promise<AdmissionView> => post(`/ipd/admissions/${id}/cancel`, { reason })

export const runningBill = (id: string): Promise<RunningBill> => request(`/ipd/admissions/${id}/bill`)
export const addCharge = (
  id: string,
  body: { serviceId: string; qty: number; ratePaise?: number; source: 'service' | 'procedure'; doctorName?: string; note?: string; at?: string },
): Promise<ChargeLine> => post(`/ipd/admissions/${id}/charges`, body)
export const cancelCharge = (chargeId: string, reason: string): Promise<void> => post(`/ipd/charges/${chargeId}/cancel`, { reason })
export const orderInvestigations = (id: string, body: { serviceIds: string[]; doctorName?: string; note?: string }): Promise<InvestigationRow[]> => post(`/ipd/admissions/${id}/investigations`, body)
export const investigations = (id: string): Promise<InvestigationRow[]> => request(`/ipd/admissions/${id}/investigations`)

export const records = <T>(id: string, kind: RecordKind): Promise<IpdRecord<T>[]> => request(`/ipd/admissions/${id}/records?kind=${kind}`)
export const addRecord = (id: string, body: { kind: RecordKind; at?: string; data: object }): Promise<IpdRecord> => post(`/ipd/admissions/${id}/records`, body)
export const strikeRecord = (recordId: string, reason: string): Promise<IpdRecord> => post(`/ipd/records/${recordId}/strike`, { reason })
export const ioBalance = (id: string): Promise<{ date: string; intakeMl: number; outputMl: number; balanceMl: number }[]> => request(`/ipd/admissions/${id}/io-balance`)

export const indentStores = (): Promise<{ id: string; name: string }[]> => request('/ipd/indent-stores')
export const createIndent = (
  id: string,
  body: { storeId: string; priority: 'routine' | 'urgent'; doctorName?: string; remarks?: string; items: { itemId: string; qty: number; dose?: string }[] },
): Promise<IndentView> => post(`/ipd/admissions/${id}/indents`, body)
export const admissionIndents = (id: string): Promise<IndentView[]> => request(`/ipd/admissions/${id}/indents`)
export const approveIndent = (indentId: string): Promise<IndentView> => post(`/ipd/indents/${indentId}/approve`)
export const cancelIndent = (indentId: string, reason: string): Promise<IndentView> => post(`/ipd/indents/${indentId}/cancel`, { reason })
export const receiveIndent = (indentId: string): Promise<IndentView> => post(`/ipd/indents/${indentId}/receive`)
export const pharmacyIndents = (q: { status?: string; storeId?: string }): Promise<IndentView[]> => request(`/ipd/indents${qs(q)}`)
export const issueIndent = (indentId: string, body: { items: { itemId: string; qty: number }[]; remarks?: string }): Promise<IndentView> => post(`/ipd/indents/${indentId}/issue`, body)
export const rejectIndent = (indentId: string, reason: string): Promise<IndentView> => post(`/ipd/indents/${indentId}/reject`, { reason })

export const setDiagnosis = (id: string, diagnoses: DiagnosisEntry[]): Promise<AdmissionView> => put(`/ipd/admissions/${id}/diagnosis`, { diagnoses })
export const adviseDischarge = (id: string, body: { type: DischargeType; expectedAt: string; remarks?: string }): Promise<AdmissionView> => post(`/ipd/admissions/${id}/advice`, body)
export const withdrawAdvice = (id: string): Promise<AdmissionView> => post(`/ipd/admissions/${id}/advice/withdraw`)
export const saveSummary = (id: string, body: Omit<DischargeSummary, 'updatedBy' | 'updatedAt'>): Promise<AdmissionView> => put(`/ipd/admissions/${id}/summary`, body)
export const makeFinalBill = (id: string, body: { discountPercent?: number; discountReason?: string; remarks?: string }): Promise<AdmissionView> => post(`/ipd/admissions/${id}/final-bill`, body)
export const discharge = (id: string, at?: string): Promise<AdmissionView> => post(`/ipd/admissions/${id}/discharge`, at ? { at } : {})

// OT module (22-Dec): medicine returns and IPD sales.
export const returnable = (id: string): Promise<ReturnableLine[]> => request(`/ipd/admissions/${id}/returnable`)
export const admissionReturns = (id: string): Promise<ReturnView[]> => request(`/ipd/admissions/${id}/returns`)
export const createReturn = (id: string, body: { lines: { chargeId: string; qty: number }[]; reason: string }): Promise<ReturnView> => post(`/ipd/admissions/${id}/returns`, body)
export const pharmacyReturns = (status: 'pending' | 'all'): Promise<ReturnView[]> => request(`/ipd/returns${qs({ status })}`)
export const acceptReturn = (id: string): Promise<ReturnView> => post(`/ipd/returns/${id}/accept`)
export const rejectReturn = (id: string, reason: string): Promise<ReturnView> => post(`/ipd/returns/${id}/reject`, { reason })
export const cancelReturn = (id: string): Promise<ReturnView> => post(`/ipd/returns/${id}/cancel`)
export const ipdSales = (q: { from: string; to: string; type?: string; q?: string; user?: string; item?: string }): Promise<SaleRow[]> => request(`/ipd/sales${qs(q)}`)

export const ipdReports = (): Promise<IpdReportInfo[]> => request('/ipd/reports')
export const runIpdReport = (key: string, q: { from: string; to: string; wardId?: string }): Promise<IpdReportResult> => request(`/ipd/reports/${key}${qs(q)}`)

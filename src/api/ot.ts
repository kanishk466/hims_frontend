import type {
  BoardItem,
  BookingInput,
  CircularRow,
  CircularView,
  CssdRequestView,
  CssdSet,
  Encounter,
  FlowSheet,
  IssuedLine,
  IssueLocation,
  Landline,
  OperativeNote,
  OtContext,
  OtEntryKind,
  OtFile,
  OtFormKind,
  OtRecord,
  OtRecordKind,
  OtReportInfo,
  OtReportResult,
  OtStatus,
  OtTemplate,
  OtView,
  RescheduleInput,
  SlotGrid,
  StockItem,
  SurgeonSlot,
  TemplateHeader,
  Theatre,
} from '@/types/ot'
import { request, requestBlob } from './client'

/** Operation theatre, CSSD and messaging (22-Dec). */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
const post = <T>(url: string, body: unknown = {}): Promise<T> => request(url, { method: 'POST', body })
const put = <T>(url: string, body: unknown): Promise<T> => request(url, { method: 'PUT', body })

// ---------------------------------------------------------------- master
export const otContext = (): Promise<OtContext> => request('/ot/context')
export const theatres = (): Promise<Theatre[]> => request('/ot/theatres')
export type TheatreInput = { name: string; startTime: string; endTime: string; slotMins: number; active: boolean }
export const saveTheatre = (id: string | null, body: TheatreInput): Promise<Theatre> => (id ? put(`/ot/theatres/${id}`, body) : post('/ot/theatres', body))
export const surgeonSlots = (): Promise<SurgeonSlot[]> => request('/ot/surgeon-slots')
export type SurgeonSlotInput = { doctorId: string; theatreId: string; weekdays: number[]; startTime: string; endTime: string; active: boolean }
export const saveSurgeonSlot = (id: string | null, body: SurgeonSlotInput): Promise<SurgeonSlot> => (id ? put(`/ot/surgeon-slots/${id}`, body) : post('/ot/surgeon-slots', body))
export const otTemplates = (): Promise<OtTemplate[]> => request('/ot/templates')
export const saveTemplate = (id: string | null, body: { header: TemplateHeader; name: string; body: string; active: boolean }): Promise<OtTemplate> =>
  id ? put(`/ot/templates/${id}`, body) : post('/ot/templates', body)

// ---------------------------------------------------------------- booking
export const otSlots = (date: string, doctorId?: string): Promise<SlotGrid> => request(`/ot/slots${qs({ date, doctorId })}`)
export const createBooking = (body: BookingInput): Promise<OtView> => post('/ot/bookings', body)
export type BookingQuery = { from?: string; to?: string; status?: OtStatus | 'all' | 'open'; received?: 'all' | 'yes' | 'no'; theatreId?: string; doctorId?: string; q?: string }
export const otBookings = (q: BookingQuery): Promise<OtView[]> => request(`/ot/bookings${qs(q)}`)
export const otBooking = (id: string): Promise<OtView> => request(`/ot/bookings/${id}`)
export const rescheduleBooking = (id: string, body: RescheduleInput): Promise<OtView> => put(`/ot/bookings/${id}`, body)
export const approveBooking = (id: string): Promise<OtView> => post(`/ot/bookings/${id}/approve`)
export const cancelBooking = (id: string, reason: string): Promise<OtView> => post(`/ot/bookings/${id}/cancel`, { reason })
export const receiveBooking = (id: string, admissionId?: string): Promise<OtView> => post(`/ot/bookings/${id}/receive`, admissionId ? { admissionId } : {})
export const saveNote = (id: string, body: Omit<OperativeNote, 'by'>): Promise<OtView> => put(`/ot/bookings/${id}/note`, body)
export const addSurgery = (id: string, body: { serviceId?: string | null; name?: string }): Promise<OtView> => post(`/ot/bookings/${id}/surgeries`, body)
export const admissionBookings = (admissionId: string): Promise<OtView[]> => request(`/ot/admissions/${admissionId}/bookings`)
export const otBoard = (date?: string): Promise<{ date: string; items: BoardItem[] }> => request(`/ot/board${qs({ date })}`)

// ---------------------------------------------------------------- flowsheet
export const otRecords = <T = Record<string, unknown>>(id: string, kinds: OtRecordKind[]): Promise<OtRecord<T>[]> => request(`/ot/bookings/${id}/records${qs({ kinds: kinds.join(',') })}`)
export const saveForm = (id: string, kind: OtFormKind, body: unknown): Promise<OtRecord> => put(`/ot/bookings/${id}/forms/${kind}`, body)
export const addEntry = (id: string, kind: OtEntryKind, body: { at?: string; data: unknown }): Promise<OtRecord> => post(`/ot/bookings/${id}/entries/${kind}`, body)
export const strikeRecord = (id: string, reason: string): Promise<OtRecord> => post(`/ot/records/${id}/strike`, { reason })
export const otFiles = (id: string): Promise<OtFile[]> => request(`/ot/bookings/${id}/files`)
export function uploadOtFile(id: string, form: string, file: Blob, narration?: string): Promise<OtFile> {
  const fd = new FormData()
  fd.set('form', form)
  if (narration) fd.set('narration', narration)
  fd.set('file', file, file instanceof File ? file.name : 'upload')
  return request(`/ot/bookings/${id}/files`, { method: 'POST', body: fd })
}
export const otFileBlob = (id: string, docId: string): Promise<Blob> => requestBlob(`/ot/bookings/${id}/files/${docId}`)
export const removeOtFile = (id: string, docId: string): Promise<{ ok: true }> => request(`/ot/bookings/${id}/files/${docId}`, { method: 'DELETE' })

// ---------------------------------------------------------------- patient issue, chart review
export const issueLocations = (): Promise<IssueLocation[]> => request('/ot/issue/locations')
export const issueStock = (locationId: string, q: string): Promise<StockItem[]> => request(`/ot/issue/stock${qs({ locationId, q })}`)
export const issueToPatient = (id: string, body: { locationId: string; items: { itemId: string; qty: number }[]; remarks: string }): Promise<IssuedLine[]> => post(`/ot/bookings/${id}/issue`, body)
export const issuedLines = (id: string): Promise<IssuedLine[]> => request(`/ot/bookings/${id}/issue`)
export const encounters = (id: string): Promise<Encounter[]> => request(`/ot/bookings/${id}/encounters`)
export const flowSheet = (id: string, days: number): Promise<FlowSheet> => request(`/ot/bookings/${id}/flowsheet${qs({ days })}`)

// ---------------------------------------------------------------- reports
export const otReports = (): Promise<OtReportInfo[]> => request('/ot/reports')
export const runOtReport = (key: string, q: { from: string; to: string; theatreId?: string }): Promise<OtReportResult> => request(`/ot/reports/${key}${qs(q)}`)

// ---------------------------------------------------------------- CSSD
export const cssdSets = (all = false): Promise<CssdSet[]> => request(`/cssd/sets${all ? '?all=true' : ''}`)
export type CssdSetInput = { code: string; name: string; copies: number; items: { name: string; qty: number }[]; active: boolean }
export const saveCssdSet = (id: string | null, body: CssdSetInput): Promise<CssdSet> => (id ? put(`/cssd/sets/${id}`, body) : post('/cssd/sets', body))
export const cssdRequests = (q: { status?: string; from?: string; to?: string; q?: string }): Promise<CssdRequestView[]> => request(`/cssd/requests${qs(q)}`)
export const bookingCssd = (bookingId: string): Promise<CssdRequestView[]> => request(`/cssd/bookings/${bookingId}`)
export const createCssdRequest = (body: { bookingId?: string; lines: { setId: string; qty: number }[]; remarks: string }): Promise<CssdRequestView> => post('/cssd/requests', body)
export const cssdCountSheet = (uhid: string): Promise<CssdRequestView[]> => request(`/cssd/count-sheet${qs({ uhid })}`)
export type CssdCounts = { setId: string; items: { name: string; count: number }[] }[]
export const cssdUsage = (id: string, lines: CssdCounts): Promise<CssdRequestView> => put(`/cssd/requests/${id}/usage`, { lines })
export const cssdSendBack = (id: string, lines: CssdCounts, remarks: string): Promise<CssdRequestView> => post(`/cssd/requests/${id}/return`, { lines, remarks })
export const cssdIssue = (id: string): Promise<CssdRequestView> => post(`/cssd/requests/${id}/issue`)
export const cssdReject = (id: string, reason: string): Promise<CssdRequestView> => post(`/cssd/requests/${id}/reject`, { reason })
export const cssdCancel = (id: string): Promise<CssdRequestView> => post(`/cssd/requests/${id}/cancel`)
export const cssdReceive = (id: string, remarks: string): Promise<CssdRequestView> => post(`/cssd/requests/${id}/receive`, { remarks })
export const cssdSterilise = (id: string, load: string, remarks: string): Promise<CssdRequestView> => post(`/cssd/requests/${id}/sterilise`, { load, remarks })

// ---------------------------------------------------------------- messaging
export const inbox = (filter: 'all' | 'unread' | 'read'): Promise<CircularRow[]> => request(`/messages/inbox${qs({ filter })}`)
export const unreadCount = (): Promise<{ unread: number }> => request('/messages/unread-count')
export const sentCirculars = (): Promise<CircularRow[]> => request('/messages/sent')
export const recipients = (): Promise<{ users: { id: string; name: string; designation: string }[]; roles: { id: string; name: string }[] }> => request('/messages/recipients')
export const openCircular = (id: string): Promise<CircularView> => request(`/messages/${id}`)
export const circularAttachment = (id: string): Promise<Blob> => requestBlob(`/messages/${id}/attachment`)
export function sendCircular(body: { subject: string; body: string; userIds: string[]; roleIds: string[] }, file?: File | null): Promise<{ id: string }> {
  const fd = new FormData()
  fd.set('subject', body.subject)
  fd.set('body', body.body)
  fd.set('userIds', JSON.stringify(body.userIds))
  fd.set('roleIds', JSON.stringify(body.roleIds))
  if (file) fd.set('file', file, file.name)
  return request('/messages', { method: 'POST', body: fd })
}
export const landlines = (all = false): Promise<Landline[]> => request(`/messages/landlines${all ? '?all=true' : ''}`)
export type LandlineInput = Omit<Landline, 'id'>
export const saveLandline = (id: string | null, body: LandlineInput): Promise<Landline> => (id ? put(`/messages/landlines/${id}`, body) : post('/messages/landlines', body))

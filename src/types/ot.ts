import type { IsoDateTime } from './common'
import type { IpdEvent, IpdReportResult } from './ipd'

/** Operation theatre (22-Dec): the backend's /ot, /cssd and /messages shapes. */
export type OtStatus = 'requested' | 'scheduled' | 'received' | 'done' | 'cancelled'
export const OT_STATUS_LABELS: Record<OtStatus, string> = { requested: 'Requested', scheduled: 'Confirmed', received: 'Received', done: 'Done', cancelled: 'Cancelled' }
export const OT_STATUS_COLORS: Record<OtStatus, string> = { requested: 'yellow', scheduled: 'green', received: 'violet', done: 'teal', cancelled: 'pink' }

export interface Theatre {
  id: string
  name: string
  startTime: string
  endTime: string
  slotMins: number
  active?: boolean
  createdByName?: string
}
export interface SurgeonSlot {
  id: string
  doctorId: string
  doctorName: string
  theatreId: string
  theatreName: string
  weekdays: number[]
  startTime: string
  endTime: string
  active: boolean
}
export type TemplateHeader = 'procedure' | 'findings' | 'postOp' | 'other'
export const TEMPLATE_HEADER_LABELS: Record<TemplateHeader, string> = { procedure: 'Procedure', findings: 'Findings', postOp: 'Post-op instructions', other: 'Other' }
export interface OtTemplate {
  id: string
  header: TemplateHeader
  name: string
  body: string
  active?: boolean
}
export interface TatStep {
  key: string
  label: string
}
export interface OtContext {
  theatres: Theatre[]
  surgeons: { id: string; name: string; departmentId: string }[]
  services: { id: string; code: string; name: string; group: string; ratePaise: number }[]
  templates: OtTemplate[]
  tatSteps: TatStep[]
  docForms: { key: string; label: string }[]
}

export type SlotState = 'available' | 'booked' | 'approved' | 'reserved' | 'expired'
export interface SlotCell {
  start: string
  end: string
  state: SlotState
  bookingNo?: string
  label?: string
  reservedFor?: string
}
export interface SlotGrid {
  date: string
  theatres: (Theatre & { slots: SlotCell[] })[]
}

export interface OperativeNote {
  procedureDone: string
  preOpDiagnosis?: string
  postOpDiagnosis?: string
  anaesthesiaType?: string
  approach?: string
  findings: string
  complications: string
  countsCorrect?: string
  drains?: string
  implants: string
  bloodLoss: string
  postOpInstructions: string
  department?: string
  natureOfSurgery?: '' | 'elective' | 'emergency'
  woundClass?: '' | 'clean' | 'cleanContaminated' | 'contaminated' | 'dirty'
  asaClass?: '' | '1' | '2' | '3' | '4' | '5' | '6'
  startedAt?: string
  endedAt?: string
  by?: string
}
export interface ExtraSurgery {
  serviceId: string | null
  name: string
  at: IsoDateTime
  by: string
  chargeId?: string | null
}
export interface OtPatient {
  id: string | null
  name: string
  uhid: string
  gender: string
  ageText: string
  mobile: string
  address: string
  allergies: string[]
}
export interface OtView {
  id: string
  bookingNo: string
  status: OtStatus
  date: string
  startTime: string
  endTime: string
  theatreId: string | null
  theatre: string
  procedure: string
  serviceId: string | null
  serviceName: string | null
  extraSurgeries: ExtraSurgery[]
  surgeonId: string | null
  surgeonName: string
  anaesthetist: string
  anaesthesia: string
  remarks: string
  patient: OtPatient
  admissionId: string | null
  ipdNo: string
  bed: string
  admissionOpen: boolean
  approvedAt: IsoDateTime | null
  approvedByName: string | null
  receivedAt: IsoDateTime | null
  receivedByName: string | null
  doneAt: IsoDateTime | null
  rescheduleCount: number
  cancelReason: string | null
  cancelledByName: string | null
  operativeNote: OperativeNote | null
  history: IpdEvent[]
  stage: { key: string; label: string; at: IsoDateTime } | null
  createdAt: IsoDateTime
  createdByName: string
}
export interface BookedPatient {
  name: string
  ageText: string
  gender: 'male' | 'female' | 'other'
  mobile: string
  address: string
}
export interface BookingInput {
  patientId?: string
  admissionId?: string
  bookedPatient?: BookedPatient
  theatreId: string
  date: string
  startTime: string
  endTime: string
  serviceId?: string | null
  procedure: string
  surgeonId: string
  anaesthetist: string
  anaesthesia: string
  remarks: string
}
export type RescheduleInput = Omit<BookingInput, 'patientId' | 'admissionId' | 'bookedPatient'> & { reason: string }

export type OtFormKind = 'preOpChecklist' | 'tat' | 'safetyChecklist' | 'countSheet' | 'preOpAssessment' | 'anaesthesiaTechnique'
export type OtEntryKind = 'anaesthesiaDrugs' | 'intraOpVitals' | 'transfusion'
export type OtRecordKind = OtFormKind | OtEntryKind
export interface OtRecord<T = Record<string, unknown>> {
  id: string
  kind: OtRecordKind
  at: IsoDateTime
  data: T
  byName: string
  status: 'active' | 'struck'
  struckReason: string | null
  updatedAt: IsoDateTime
}
export type Answers = Record<string, string | boolean | number>
export interface TatData {
  steps: Record<string, string | null>
  staff: { type: string; name: string; in: string; out: string }[]
}
export interface CountRow {
  name: string
  initial: number
  added: number[]
  first: number | null
  added2: number[]
  second: number | null
  final: number | null
}
export interface CountSheetData {
  rows: CountRow[]
  scrubNurse: string
  circulatingNurse: string
}
export interface OtFile {
  id: string
  kind: string
  name: string
  mimeType: string
  sizeBytes: number
  uploadedAt: IsoDateTime
  uploadedByName: string
  thisSurgery: boolean
}
export interface IssueLocation {
  id: string
  name: string
  pharmacy: boolean
  mine: boolean
}
export interface StockItem {
  itemId: string
  name: string
  unit: string
  itemType: string
  qty: number
  expiry: string
  mrpPaise: number
}
export interface IssuedLine {
  id: string
  at: IsoDateTime
  name: string
  qty: number
  ratePaise: number
  amountPaise: number
  note: string
  byName: string
  status: string
}
export interface Encounter {
  id: string
  visitNo: string
  date: string
  type: string
  token: string
  doctorName: string
  departmentName: string
  status: string
}
export interface FlowSheet {
  from: string
  vitals: { at: IsoDateTime; source: string; bp: string; pulse: number | null; rr: number | null; tempF: number | null; spo2: number | null; weightKg: number | null; sugar: number | null }[]
  labs: { at: IsoDateTime; test: string; parameter: string; value: string; unit: string; range: string; flag: string | null }[]
  medicines: { at: IsoDateTime; name: string; dose: string; qty: number; from: string }[]
}
export interface BoardItem {
  id: string
  bookingNo: string
  theatre: string
  startTime: string
  endTime: string
  procedure: string
  surgeonName: string
  patient: string
  uhidTail: string
  status: OtStatus
  steps: { key: string; label: string; at: string | null }[]
}
export type OtReportInfo = { key: string; title: string; description: string }
export type OtReportResult = IpdReportResult

// ---------------------------------------------------------------- CSSD

export interface CssdSet {
  id: string
  code: string
  name: string
  copies: number
  items: { name: string; qty: number }[]
  active: boolean
  out: number
  available: number
}
export type CssdStatus = 'requested' | 'issued' | 'returnRequested' | 'returned' | 'sterilised' | 'rejected' | 'cancelled'
export const CSSD_STATUS_LABELS: Record<CssdStatus, string> = {
  requested: 'Requested',
  issued: 'Issued',
  returnRequested: 'Return sent',
  returned: 'Returned',
  sterilised: 'Sterilised',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}
export const CSSD_STATUS_COLORS: Record<CssdStatus, string> = {
  requested: 'yellow',
  issued: 'blue',
  returnRequested: 'orange',
  returned: 'violet',
  sterilised: 'teal',
  rejected: 'red',
  cancelled: 'gray',
}
export interface CssdLine {
  setId: string
  code: string
  name: string
  qty: number
  items: { name: string; qty: number; used: number; returned: number | null }[]
}
export interface CssdRequestView {
  id: string
  reqNo: string
  status: CssdStatus
  bookingId: string | null
  bookingNo: string
  procedure: string
  patient: { id: string | null; name: string; uhid: string }
  lines: CssdLine[]
  shortfall: { set: string; name: string; missing: number }[]
  remarks: string
  sterilisationLoad: string | null
  issuedAt: IsoDateTime | null
  returnedAt: IsoDateTime | null
  history: IpdEvent[]
  createdAt: IsoDateTime
  createdByName: string
}

// ---------------------------------------------------------------- messaging

export interface CircularRow {
  id: string
  subject: string
  fromUserName: string
  fromRoleName: string
  createdAt: IsoDateTime
  read: boolean
  attachmentName: string | null
  to: string
}
export interface CircularView extends CircularRow {
  body: string
  readBy?: { name: string; at: IsoDateTime }[]
}
export interface Landline {
  id: string
  department: string
  contactName: string
  number: string
  extension: string
  location: string
  active: boolean
}

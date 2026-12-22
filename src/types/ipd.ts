import type { IsoDateTime } from './common'
import type { PharmacyReportResult } from './pharmacy'

/** Nursing ward / IPD (22-Dec): the backend's /ipd routes. */
type IsoDate = string

export type AdmissionStatus = 'admitted' | 'dischargeAdvised' | 'discharged' | 'cancelled'
export const ADMISSION_STATUS_COLORS: Record<AdmissionStatus, string> = { admitted: 'blue', dischargeAdvised: 'orange', discharged: 'teal', cancelled: 'gray' }
export const DISCHARGE_TYPES = ['normal', 'lama', 'referred', 'absconded', 'expired'] as const
export type DischargeType = (typeof DISCHARGE_TYPES)[number]
export const DISCHARGE_TYPE_LABELS: Record<DischargeType, string> = {
  normal: 'Discharged (normal)',
  lama: 'Left against medical advice (LAMA / DAMA)',
  referred: 'Referred to another hospital',
  absconded: 'Absconded',
  expired: 'Expired',
}
export type AdmissionType = 'planned' | 'emergency' | 'daycare'
export const ADMISSION_TYPE_LABELS: Record<AdmissionType, string> = { planned: 'Planned', emergency: 'Emergency', daycare: 'Day care' }
export type ChargeSource = 'service' | 'procedure' | 'investigation' | 'pharmacy' | 'ot' | 'other' | 'bed'
export const CHARGE_SOURCE_LABELS: Record<ChargeSource, string> = {
  bed: 'Bed charges',
  service: 'IPD services',
  procedure: 'Minor procedures',
  investigation: 'Lab / radiology',
  pharmacy: 'Medicines',
  ot: 'Surgery (OT)',
  other: 'Other',
}

export interface IpdPatient {
  id: string
  name: string
  uhid: string
  gender: string
  ageText: string
  mobile: string
  allergies: string[]
}

export interface BedLabel {
  bedId: string
  wardId: string
  wardName: string
  roomName: string
  roomNo: string
  bedNo: string
  label: string
}

export interface BedStay {
  bedId: string
  wardId: string
  wardName: string
  roomName: string
  roomNo: string
  bedNo: string
  bedServiceId: string | null
  from: IsoDateTime
  to: IsoDateTime | null
  reason?: string
  by: string
}

export interface IpdEvent {
  at: IsoDateTime
  by: string
  action: string
}

export interface AdmissionRow {
  id: string
  ipdNo: string
  visitId: string
  visitNo: string
  patient: IpdPatient
  doctorId: string
  doctorName: string
  departmentName: string
  payerId: string
  payerName: string
  admissionType: AdmissionType
  status: AdmissionStatus
  statusLabel: string
  admittedAt: IsoDateTime
  dischargedAt: IsoDateTime | null
  day: number
  bed: BedLabel | null
  provisionalDiagnosis: string
  reason: string
  dischargeExpectedAt: string | null
}

export interface BillSummary {
  id: string
  billNo: string
  netPaise: number
  paidPaise: number
  balancePaise: number
  status: string
  cleared: boolean
}

export interface DiagnosisEntry {
  code: string
  name: string
  primary: boolean
}

export interface DischargeSummary {
  presentingComplaints: string
  history: string
  examination: string
  investigations: string
  course: string
  procedures: string
  conditionAtDischarge: string
  medications: string
  advice: string
  followUp: string
  updatedBy?: string
  updatedAt?: string
}

export interface AdmissionView extends AdmissionRow {
  referredBy: string
  attendant: { name?: string; relation?: string; mobile?: string }
  panelApprovalNo: string | null
  bedStays: BedStay[]
  finalDiagnosis: DiagnosisEntry[]
  dischargeAdvice: { type: DischargeType; typeLabel: string; expectedAt: string; remarks: string; advisedBy: string; advisedAt: IsoDateTime } | null
  dischargeSummary: DischargeSummary | null
  finalBill: BillSummary | null
  dischargedByName: string | null
  cancelReason: string | null
  history: IpdEvent[]
  pendingIndents: number
}

export interface AdmitInput {
  patientId: string
  doctorId: string
  payerId: string
  panelApprovalNo?: string
  admissionType: AdmissionType
  bedId: string
  admittedAt?: string
  referredBy: string
  reason: string
  provisionalDiagnosis: string
  attendant: { name?: string; relation?: string; mobile?: string }
  /** Billing manual (22-Dec): admitted from an advance room booking. */
  bookingId?: string
}
export type EditAdmissionInput = Pick<AdmitInput, 'doctorId' | 'referredBy' | 'reason' | 'provisionalDiagnosis' | 'attendant' | 'admissionType'>

export interface BedOption {
  id: string
  wardId: string
  wardName: string
  casualtyWard: boolean
  roomName: string
  roomNo: string
  bedNo: string
  label: string
  bedServiceName: string | null
  bedRatePaise: number | null
  occupant: { kind: 'ipd' | 'casualty' | 'other'; admissionId: string; no: string; patientName: string; uhid: string; since: string; status: string } | null
}

export interface IpdContext {
  doctors: { id: string; name: string; departmentName: string }[]
  beds: BedOption[]
  panels: { id: string; name: string; priorApproval: boolean }[]
}

export interface ChargeLine {
  id: string
  at: IsoDateTime
  source: ChargeSource
  name: string
  group: string
  qty: number
  ratePaise: number
  amountPaise: number
  byName: string
  doctorName: string
  note: string
  status: 'active' | 'cancelled'
  cancelReason: string | null
  orderId: string | null
}

export interface RunningBill {
  charges: ChargeLine[]
  bedDays: { wardName: string; serviceId: string | null; serviceName: string; from: IsoDate; to: IsoDate; days: number; ratePaise: number; amountPaise: number }[]
  totalPaise: number
  bySource: { source: ChargeSource; amountPaise: number }[]
  advancePaise: number
  payerName: string
  finalBill: BillSummary | null
  locked: boolean
}

export interface InvestigationRow {
  id: string
  kind: 'lab' | 'rad'
  name: string
  status: string
  statusLabel: string
  orderedAt: IsoDateTime
  ready: boolean
}

export type RecordKind = 'vitals' | 'nursingNote' | 'doctorNote' | 'intakeOutput' | 'medication'
export interface VitalsData {
  bpSys?: number
  bpDia?: number
  pulse?: number
  tempF?: number
  spo2?: number
  rr?: number
  sugar?: number
  painScore?: number
  gcs?: number
  weightKg?: number
  notes?: string
}
export interface NoteData {
  note: string
  plan?: string
  shift?: 'morning' | 'evening' | 'night' | ''
}
export interface IntakeOutputData {
  direction: 'intake' | 'output'
  route: string
  item?: string
  volumeMl: number
  notes?: string
}
export interface MedicationData {
  drug: string
  dose: string
  route?: string
  status: 'given' | 'held' | 'refused'
  notes?: string
}
export interface IpdRecord<T = Record<string, unknown>> {
  id: string
  admissionId: string
  kind: RecordKind
  at: IsoDateTime
  data: T
  byName: string
  status: 'active' | 'struck'
  struckReason: string | null
}

export interface IndentItem {
  itemId: string
  name: string
  unit: string
  qty: number
  dose: string
  issuedQty: number
  batches: { batchId: string; batchNo: string; expiry: IsoDate; qty: number; mrpPaise: number }[]
}
export type IndentStatus = 'requested' | 'approved' | 'issued' | 'received' | 'rejected' | 'cancelled'
export const INDENT_STATUS_LABELS: Record<IndentStatus, string> = {
  requested: 'Awaiting ward approval',
  approved: 'At the pharmacy',
  issued: 'Issued',
  received: 'Received',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}
export const INDENT_STATUS_COLORS: Record<IndentStatus, string> = { requested: 'yellow', approved: 'blue', issued: 'teal', received: 'green', rejected: 'red', cancelled: 'gray' }
export interface IndentView {
  id: string
  indentNo: string
  admissionId: string
  ipdNo: string
  patient: IpdPatient
  bed: string
  storeId: string
  storeName: string
  items: IndentItem[]
  priority: 'routine' | 'urgent'
  status: IndentStatus
  remarks: string
  doctorName: string
  createdAt: IsoDateTime
  createdByName: string
  history: IpdEvent[]
  amountPaise: number
}

export interface IpdReportInfo {
  key: string
  title: string
  description: string
}
export type IpdReportResult = PharmacyReportResult

// OT module (22-Dec): IPD medicine return and IPD sales.
export interface ReturnableLine {
  chargeId: string
  at: IsoDateTime
  itemName: string
  batchId: string
  batchNo: string
  qty: number
  pendingQty: number
  ratePaise: number
  from: string
}
export interface ReturnLine {
  chargeId: string
  itemName: string
  batchId: string
  batchNo: string
  qty: number
  ratePaise: number
}
export type ReturnStatus = 'requested' | 'accepted' | 'rejected' | 'cancelled'
export interface ReturnView {
  id: string
  returnNo: string
  admissionId: string
  ipdNo: string
  patient: { id: string; name: string; uhid: string; ageText: string; gender: string }
  bed: string
  lines: ReturnLine[]
  amountPaise: number
  status: ReturnStatus
  reason: string
  history: IpdEvent[]
  createdAt: IsoDateTime
  createdByName: string
}
export interface SaleRow {
  chargeId: string
  at: IsoDateTime
  admissionId: string
  ipdNo: string
  patient: { name: string; uhid: string }
  itemName: string
  qty: number
  ratePaise: number
  amountPaise: number
  type: 'indent' | 'otIssue'
  note: string
  byName: string
  status: string
}

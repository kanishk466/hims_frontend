/** Laboratory (14-Dec): mirrors the backend's lab entities and views. */

export interface LabRange {
  gender: 'B' | 'M' | 'F'
  ageFromDays: number
  ageToDays: number
  low?: number | null
  high?: number | null
  criticalLow?: number | null
  criticalHigh?: number | null
  normalText?: string | null
}
export interface LabOption {
  key: string
  value: string
}
export type LabResultType = 'numeric' | 'text'
export interface LabParameter {
  id: string
  code: string
  name: string
  unit: string | null
  resultType: LabResultType
  decimals: number
  options: LabOption[]
  formula: string | null
  ranges: LabRange[]
  method: string | null
  active: boolean
}
export type LabParameterInput = Omit<LabParameter, 'id'>

export interface LabTestItem {
  kind: 'parameter' | 'header'
  parameterId?: string | null
  label?: string | null
  bold?: boolean
}
export interface LabTest {
  id: string
  serviceId: string
  section: string
  reportType: 'values' | 'text' | 'culture'
  method: string | null
  sampleType: string
  container: string
  gender: 'B' | 'M' | 'F'
  items: LabTestItem[]
  template: string | null
  interpretation: string | null
  printSeparate: boolean
  printOrder: number
  tatMinutes: number
  active: boolean
}
export type LabTestInput = Omit<LabTest, 'id' | 'serviceId'>
export interface LabTestRow {
  service: { id: string; code: string; name: string; ratePaise: number; active: boolean }
  test: LabTest | null
}

export interface LabListItem {
  code: string
  label: string
  color: string | null
}
export interface LabLists {
  sections: LabListItem[]
  sampleTypes: LabListItem[]
  containers: LabListItem[]
  rejectReasons: LabListItem[]
  comments: LabListItem[]
}

export type LabRequestStatus = 'pending' | 'collected' | 'received' | 'entered' | 'approved' | 'cancelled'
export const LAB_STATUS_LABELS: Record<LabRequestStatus, string> = {
  pending: 'Waiting for sample',
  collected: 'Collected',
  received: 'Received',
  entered: 'Result entered',
  approved: 'Approved',
  cancelled: 'Cancelled',
}
export const LAB_STATUS_COLORS: Record<LabRequestStatus, string> = {
  pending: 'gray',
  collected: 'violet',
  received: 'blue',
  entered: 'orange',
  approved: 'teal',
  cancelled: 'red',
}

export type LabFlag = 'L' | 'H' | 'LL' | 'HH' | 'A' | null
export interface LabValue {
  kind: 'parameter' | 'header'
  parameterId: string | null
  code: string
  name: string
  unit: string | null
  bold: boolean
  value: string | null
  flag: LabFlag
  range: string
  comment: string | null
}

export interface LabPatient {
  id: string
  name: string
  uhid: string
  gender: string
  ageText: string
  mobile: string
}
export interface LabRequest {
  id: string
  visitId: string
  patientId: string
  doctorName: string | null
  serviceId: string
  testId: string
  testName: string
  section: string
  sampleType: string
  container: string
  billId: string | null
  orderId: string | null
  emergency: boolean
  status: LabRequestStatus
  sampleId: string | null
  sampleNo: string | null
  recollect: number
  rejectReason: string | null
  values: LabValue[] | null
  /** 17-Dec: every change to an entered value, oldest first. */
  amendments?: LabAmendment[]
  /** Microbiology (17-Dec): culture tests only. */
  culture: LabCulture | null
  textReport: string | null
  comment: string | null
  collectedAt: string | null
  receivedAt: string | null
  enteredAt: string | null
  enteredByName: string | null
  approvedAt: string | null
  approvedByName: string | null
  approvedByDesignation: string | null
  returnReason: string | null
  hold: boolean
  dispatchedAt: string | null
  dispatchedTo: string | null
  dispatchContact: string | null
  dispatchedByName: string | null
  createdAt: string
  tatDue: string | null
}
export interface LabVisitRow {
  visitId: string
  visitNo: string
  date: string
  emergency: boolean
  doctorName: string | null
  patient: LabPatient
  requests: LabRequest[]
}
export interface LabSample {
  id: string
  sampleNo: string
  patientId: string
  visitId: string
  sampleType: string
  container: string
  status: 'collected' | 'received' | 'rejected'
  collectedAt: string
  collectedByName: string
  receivedAt: string | null
  receivedByName: string | null
  rejectedAt: string | null
  rejectedByName: string | null
  rejectReason: string | null
  patient: LabPatient
  visitNo: string
  tests: { id: string; testName: string; section: string; status: LabRequestStatus }[]
}
export interface LabParamDef {
  id: string
  code: string
  name: string
  unit: string | null
  resultType: LabResultType
  decimals: number
  options: LabOption[]
  formula: string | null
  range: string
  rangeFor: LabRange | null
  previous: LabHistoryPoint | null
  /** 17-Dec: earlier approved values, newest first (up to 20); older servers send none. */
  history?: LabHistoryPoint[]
  /** 17-Dec: the analyzer's reading for this test, when one has come in. */
  machine?: LabMachineReading | null
}
export interface LabHistoryPoint {
  value: string
  date: string
  flag: LabFlag
}
export interface LabMachineReading {
  value: string
  at: string
  instrument: string
}
/** 17-Dec: one change to an already-entered value. */
export interface LabAmendment {
  parameterId: string
  name: string
  from: string | null
  to: string | null
  at: string
  byName: string
}
export interface LabRequestDetail extends LabRequest {
  reportType: 'values' | 'text' | 'culture'
  method: string | null
  interpretation: string | null
  template: string | null
  printSeparate: boolean
  printOrder: number
  rows: LabValue[]
  params: LabParamDef[]
}
export interface LabVisitDetail {
  visitId: string
  visitNo: string
  date: string
  emergency: boolean
  doctorName: string | null
  patient: LabPatient
  requests: LabRequestDetail[]
}
export interface LabPatientReport {
  visitId: string
  visitNo: string
  date: string
  approvedAt: string
  tests: string[]
  abnormal: number
}
export interface LabVisitStatus {
  id: string
  serviceId: string
  orderId: string | null
  testName: string
  status: LabRequestStatus
  sampleNo: string | null
  approvedAt: string | null
  abnormal: number
  /** Microbiology (17-Dec): a culture with only its preliminary report out. */
  prelim?: boolean
}
export interface LabListQuery {
  from?: string
  to?: string
  status?: string
  section?: string
  q?: string
}
export interface LabReportInfo {
  key: string
  title: string
  description: string
  /** 17-Dec: who uses it and how often (older servers send none). */
  audience?: string
}

// ---------------------------------------------------------------- Microbiology (17-Dec)

export type MicroKind = 'organism' | 'antibiotic' | 'antibioticGroup'
export const MICRO_KIND_LABELS: Record<MicroKind, string> = { organism: 'Organisms', antibiotic: 'Antibiotics', antibioticGroup: 'Antibiotic groups' }
export interface MicroItem {
  id: string
  kind: MicroKind
  code: string
  name: string
  antibioticIds: string[]
  sortOrder: number
  active: boolean
}
export interface MicroItemInput {
  kind: MicroKind
  code: string
  name: string
  sortOrder?: number
  active: boolean
}

export type CultureStage = 'pending' | 'microscopy' | 'plating' | 'incubation'
export const CULTURE_STAGES: Record<CultureStage, { label: string; color: string }> = {
  pending: { label: 'Pending', color: 'gray' },
  microscopy: { label: 'Microscopy', color: 'pink' },
  plating: { label: 'Plating', color: 'green' },
  incubation: { label: 'Incubation', color: 'cyan' },
}
export type Sensitivity = 'S' | 'I' | 'R'
export const SENSITIVITY_LABELS: Record<Sensitivity, string> = { S: 'Sensitive', I: 'Intermediate', R: 'Resistant' }
export interface CultureAntibiotic {
  antibioticId: string
  name: string
  group: string | null
  result: Sensitivity | null
  mic: string | null
}
export interface CultureIsolate {
  organismId: string
  organismName: string
  colonyCount: string | null
  comment: string | null
  antibiotics: CultureAntibiotic[]
}
export interface CultureMicroscopy {
  gramStain: string | null
  pusCells: string | null
  epithelialCells: string | null
  rbc: string | null
  other: string | null
}
export interface LabCulture {
  stage: CultureStage
  stageAt: string | null
  stageByName: string | null
  microscopy: CultureMicroscopy | null
  plating: { plates: { no: string; media: string | null }[]; comment: string | null } | null
  incubation: { startedAt: string; hours: number } | null
  growth: 'growth' | 'noGrowth' | null
  noGrowthText: string | null
  isolates: CultureIsolate[]
  prelim: { text: string; at: string; byName: string } | null
}
export interface CultureRow extends LabRequest {
  patient: LabPatient
  visitNo: string
  culture: LabCulture
}
export interface CultureStageInput {
  stage: CultureStage
  microscopy?: Partial<CultureMicroscopy> | null
  plating?: { plates: { no: string; media: string | null }[]; comment: string | null } | null
  incubationHours?: number
}
export interface CultureResultInput {
  growth: 'growth' | 'noGrowth'
  noGrowthText?: string | null
  isolates: { organismId: string; colonyCount?: string | null; comment?: string | null; antibiotics: { antibioticId: string; result: Sensitivity | null; mic?: string | null }[] }[]
  comment?: string | null
}

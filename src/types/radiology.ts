/** Radiology (15-Dec): mirrors the backend's radiology entities and views. */

export interface RadTest {
  id: string
  serviceId: string
  section: string
  preparation: string | null
  contrast: boolean
  tatMinutes: number
  active: boolean
}
export type RadTestInput = Omit<RadTest, 'id' | 'serviceId'>
export interface RadTestRow {
  service: { id: string; code: string; name: string; ratePaise: number; active: boolean }
  test: RadTest | null
}

export interface RadTemplate {
  id: string
  section: string
  testId: string | null
  name: string
  body: string
  finding: string | null
  sortOrder: number
  active: boolean
}
export type RadTemplateInput = Omit<RadTemplate, 'id'>

export interface RadListItem {
  code: string
  label: string
}
export interface RadLists {
  sections: RadListItem[]
  rejectReasons: RadListItem[]
}

export type RadStatus = 'new' | 'called' | 'absent' | 'in' | 'done' | 'rejected' | 'cancelled'
export type RadReportStatus = 'none' | 'draft' | 'approved'

/** The colours of the department's legend: New, Called, Absent, IN, Out, Reject. */
export const RAD_STATUS: Record<RadStatus, { label: string; color: string }> = {
  new: { label: 'New', color: 'grape' },
  called: { label: 'Called', color: 'lime' },
  absent: { label: 'Absent', color: 'yellow' },
  in: { label: 'IN', color: 'pink' },
  done: { label: 'Out', color: 'green' },
  rejected: { label: 'Reject', color: 'red' },
  cancelled: { label: 'Cancelled', color: 'gray' },
}
export const RAD_REPORT: Record<RadReportStatus, { label: string; color: string }> = {
  none: { label: 'Not written', color: 'gray' },
  draft: { label: 'Draft', color: 'orange' },
  approved: { label: 'Approved', color: 'teal' },
}

export interface RadPatient {
  id: string
  name: string
  uhid: string
  gender: string
  ageText: string
  mobile: string
}

export interface RadRequest {
  id: string
  visitId: string
  patientId: string
  doctorId: string | null
  doctorName: string | null
  serviceId: string
  testId: string
  testName: string
  section: string
  billId: string | null
  orderId: string | null
  emergency: boolean
  status: RadStatus
  accessionNo: string | null
  portable: boolean
  calledAt: string | null
  inAt: string | null
  outAt: string | null
  technicianName: string | null
  rejectReason: string | null
  rejectedAt: string | null
  rejectedByName: string | null
  reportStatus: RadReportStatus
  report: string | null
  finding: string | null
  draftedAt: string | null
  draftedByName: string | null
  approvedAt: string | null
  approvedBy: string | null
  approvedByName: string | null
  approvedByDesignation: string | null
  returnReason: string | null
  hold: boolean
  fileIds: string[]
  dispatchedAt: string | null
  dispatchedTo: string | null
  dispatchContact: string | null
  dispatchedByName: string | null
  createdAt: string
}

export interface RadRow extends RadRequest {
  patient: RadPatient
  visitNo: string
  tatDue: string | null
}

export interface RadFile {
  id: string
  name: string
  mimeType: string
  sizeBytes: number
  uploadedAt: string
  uploadedByName: string
}

export interface RadDetail extends RadRow {
  preparation: string | null
  contrast: boolean
  templates: { id: string; name: string; body: string; finding: string | null; forTest: boolean }[]
  files: RadFile[]
  history: { id: string; testName: string; approvedAt: string; finding: string | null }[]
  signature: boolean
}

export interface RadListQuery {
  from?: string
  to?: string
  status?: string
  section?: string
  q?: string
}

export interface RadVisitStatus {
  id: string
  serviceId: string
  orderId: string | null
  testName: string
  status: RadStatus
  reportStatus: RadReportStatus
  accessionNo: string | null
  approvedAt: string | null
  finding: string | null
}

export interface RadPatientReport {
  id: string
  visitId: string
  visitNo: string
  testName: string
  section: string
  accessionNo: string | null
  approvedAt: string
  approvedByName: string | null
  finding: string | null
}

export interface RadReportInfo {
  key: string
  title: string
  description: string
}

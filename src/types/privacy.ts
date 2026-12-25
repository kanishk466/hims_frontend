/** DPDP (24-Dec): mirrors the server's privacy module. */
export const CONSENT_PURPOSES = ['treatment', 'reminders', 'abdm', 'insurance', 'research', 'marketing'] as const
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number]
export type ConsentMethod = 'paper' | 'digital' | 'verbal'
export const METHOD_LABELS: Record<ConsentMethod, string> = { paper: 'Signed form', digital: 'On screen / OTP', verbal: 'Verbal, witnessed' }

export interface ConsentState {
  purpose: ConsentPurpose
  title: string
  required: boolean
  status: 'given' | 'withdrawn' | 'none'
  noticeVersion: number | null
  currentVersion: number
  renew: boolean
  at: string | null
  byName: string | null
  byRelation: string | null
}

export interface ConsentEvent {
  id: string
  purpose: ConsentPurpose
  action: 'given' | 'withdrawn'
  noticeVersion: number
  method: ConsentMethod
  byName: string
  byRelation: string
  note: string | null
  at: string
  recordedByName: string
}

export type RequestKind = 'access' | 'correction' | 'erasure' | 'grievance' | 'nomination' | 'withdrawal'
export const REQUEST_KIND_LABELS: Record<RequestKind, string> = {
  access: 'See my data',
  correction: 'Correct my data',
  erasure: 'Erase my data',
  grievance: 'Grievance',
  nomination: 'Nominate someone',
  withdrawal: 'Withdraw consent',
}
export type RequestStatus = 'received' | 'inProgress' | 'completed' | 'rejected'
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = { received: 'Received', inProgress: 'In progress', completed: 'Completed', rejected: 'Refused' }

export interface HistoryEntry {
  at: string
  by: string
  status: string
  note: string
}

export interface PrivacyRequest {
  id: string
  requestNo: string
  patientId: string | null
  requesterName: string
  requesterRelation: string
  contact: string
  kind: RequestKind
  details: string
  status: RequestStatus
  receivedAt: string
  dueDate: string
  daysLeft: number | null
  overdue: boolean
  closedAt: string | null
  resolution: string | null
  history: HistoryEntry[]
  createdByName: string
}

export interface PatientConsents {
  patient: { id: string; name: string; uhid: string; mobile: string; gender: string; ageYears: number | null; minor: boolean; guardianName: string | null; guardianRelation: string | null }
  consents: ConsentState[]
  history: ConsentEvent[]
  access: { at: string; userName: string; action: string; summary: string }[]
  requests: PrivacyRequest[]
}

export interface Notice {
  purpose: ConsentPurpose
  version: number
  title: string
  body: string
  required: boolean
  updatedAt: string
  updatedByName: string
}

export type BreachSeverity = 'low' | 'medium' | 'high'
export interface Breach {
  id: string
  incidentNo: string
  title: string
  description: string
  awareAt: string
  severity: BreachSeverity
  dataTypes: string[]
  affectedCount: number
  boardIntimatedAt: string | null
  patientsInformedAt: string | null
  detailedReportAt: string | null
  reportDueAt: string
  reportOverdue: boolean
  actions: string | null
  closedAt: string | null
  history: HistoryEntry[]
  createdByName: string
}
export type BreachStep = 'boardIntimated' | 'patientsInformed' | 'detailedReport' | 'note' | 'close'

export interface PrivacyOverview {
  requests: { open: number; overdue: number; dueSoon: number }
  breaches: { open: number; reportOverdue: number }
  coverage: { seen: number; consented: number }
  requestDays: number
  reportHours: number
}

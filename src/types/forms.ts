/**
 * Clinical and document forms (docs/specs/F1-clinical-forms.md §3, §5, §6). Shapes mirror the
 * backend responses. Dates and times arrive as ISO strings.
 */
import type { FormSchema } from '@/lib/forms/formSchema'

export type FormKind = 'structured' | 'document'
export type FormCategory = 'history' | 'examination' | 'referral' | 'certificate' | 'consent' | 'speciality' | 'other'
export type FormScope = 'visit' | 'patient'
export type FormTemplateStatus = 'active' | 'archived'
export type FormResponseStatus = 'draft' | 'final' | 'void'

export interface FormAppliesTo {
  gender?: ('M' | 'F' | 'O')[]
  minAgeYears?: number
  maxAgeYears?: number
  departmentIds?: string[]
}

/** One row of a template list (latest active version per code). */
export interface TemplateSummary {
  id: string
  code: string
  version: number
  name: string
  kind: FormKind
  category: FormCategory
  scope: FormScope
  numberSeries: string | null
  pinned: boolean
  appliesTo: FormAppliesTo
}

export interface FormTemplate extends TemplateSummary {
  status: FormTemplateStatus
  schema: FormSchema
  body: string | null
}

export interface FormConsentOutcome {
  result: 'signed' | 'refused'
  signerName: string
  signerRelation?: string
  witnessName?: string
  at: string
}

export interface FormResponse {
  id: string
  patientId: string
  visitId: string | null
  templateId: string
  templateCode: string
  carriedFromResponseId: string | null
  /** Null when the response is confidential and the viewer lacks opd.forms.confidential. */
  data: Record<string, unknown> | null
  status: FormResponseStatus
  docNumber: string | null
  renderedHtml: string | null
  confidential: boolean
  outcome: FormConsentOutcome | null
  voidReason: string | null
  updatedAt: string
  finalizedAt: string | null
}

export interface CarriedFrom {
  responseId: string
  finalizedAt: string
  finalizedByName: string
  doctorName: string
}

/** GET /opd/forms/responses/:id */
export interface FormDetail {
  response: FormResponse
  template: FormTemplate
  carriedFrom: CarriedFrom | null
}

/** GET /opd/visits/:visitId/forms */
export interface VisitForms {
  responses: FormResponseSummary[]
  available: TemplateSummary[]
}

export interface FormResponseSummary {
  id: string
  templateId: string
  templateCode: string
  templateName: string
  templateCategory: FormCategory
  visitId: string | null
  status: FormResponseStatus
  docNumber: string | null
  confidential: boolean
  updatedAt: string
  finalizedAt: string | null
  data: Record<string, unknown> | null
  /** Consent outcome; null for other forms and when the viewer may not see it. */
  outcome: FormConsentOutcome | null
}

/** GET /opd/patients/:patientId/forms (final responses only, newest first). */
export interface FormHistoryItem {
  id: string
  templateCode: string
  visitId: string | null
  docNumber: string | null
  finalizedAt: string | null
  confidential: boolean
  data: Record<string, unknown> | null
  doctorName?: string
}

export interface PrintLetterheadClinic {
  name: string
  legalName: string
  addressLine: string
  city: string
  pinCode: string
  phone: string
  email?: string
  logoDataUrl?: string
  registrationNo: string
}

export interface PrintLetterheadDoctor {
  name: string
  qualification: string
  registrationNo: string
  council: string
  departmentName: string
}

export interface PrintLine {
  label: string
  value: string
}

export interface PrintSection {
  title: string
  lines: PrintLine[]
}

/** GET /opd/forms/responses/:id/print */
export interface PrintView {
  watermark: 'VOID' | 'DRAFT' | null
  templateName: string
  letterhead: { clinic: PrintLetterheadClinic; doctor: PrintLetterheadDoctor }
  patient: { name: string; uhid: string; ageYears: number; gender: string }
  visit: { visitNo: string; date: string } | null
  document: { number: string | null; date: string; html: string } | null
  sections: PrintSection[]
  printedAt: string
}

export interface OutcomeInput {
  result: 'signed' | 'refused'
  signerName: string
  signerRelation?: string
  witnessName?: string
}

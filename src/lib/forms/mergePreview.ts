/**
 * Merge values for the live preview. Same names and text as the server's buildMergeValues
 * (hims-server src/opd/forms/print.ts). The server still produces the printed document.
 */
import type { FormSchema } from './formSchema'
import { FIXED_MERGE_FIELDS, patientPronouns } from './mergeFields'
import { fieldMergeValues, formatDmy } from './render'

const GENDER_LABEL: Record<string, string> = { M: 'Male', F: 'Female', O: 'Other' }

export interface PreviewContext {
  clinic?: { name?: string; legalName?: string; addressLine?: string; city?: string; pinCode?: string; phone?: string; email?: string; registrationNo?: string }
  doctor?: { name?: string; qualification?: string; registrationNo?: string; council?: string; department?: string }
  patient?: { name?: string; ageYears?: number; gender?: string; uhid?: string; address?: string; phone?: string }
  docNumber?: string | null
  /** Document date, YYYY-MM-DD. */
  docDate?: string
}

export function previewMergeValues(schema: FormSchema, data: Readonly<Record<string, unknown>>, ctx: PreviewContext): Record<string, string> {
  const c = ctx.clinic ?? {}
  const d = ctx.doctor ?? {}
  const p = ctx.patient ?? {}
  const pronouns = patientPronouns(p.gender ?? '')
  const fixed: Record<string, string> = {
    'clinic.name': c.name ?? '',
    'clinic.legalName': c.legalName ?? '',
    'clinic.addressLine': c.addressLine ?? '',
    'clinic.city': c.city ?? '',
    'clinic.pinCode': c.pinCode ?? '',
    'clinic.phone': c.phone ?? '',
    'clinic.email': c.email ?? '',
    'clinic.registrationNo': c.registrationNo ?? '',
    'patient.name': p.name ?? '',
    'patient.age': p.ageYears === undefined ? '' : String(p.ageYears),
    'patient.gender': GENDER_LABEL[p.gender ?? ''] ?? '',
    'patient.uhid': p.uhid ?? '',
    'patient.address': p.address ?? '',
    'patient.phone': p.phone ?? '',
    'patient.heShe': pronouns.heShe,
    'patient.hisHer': pronouns.hisHer,
    'patient.himHer': pronouns.himHer,
    'doctor.name': d.name ?? '',
    'doctor.qualification': d.qualification ?? '',
    'doctor.registrationNo': d.registrationNo ?? '',
    'doctor.council': d.council ?? '',
    'doctor.department': d.department ?? '',
    'doc.number': ctx.docNumber ?? '',
    'doc.date': ctx.docDate ? formatDmy(ctx.docDate) : '',
  }
  const fields = fieldMergeValues(schema, data)
  if (fields['f.signerType'] === 'Patient' && (!fields['f.guardianName'] || fields['f.guardianName'].trim() === '')) {
    fields['f.guardianName'] = p.name ?? ''
  }
  return { ...fixed, ...fields }
}

export { FIXED_MERGE_FIELDS }

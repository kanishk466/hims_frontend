/** Shared with the frontend (src/lib/forms/mergeFields.ts): copied verbatim there, with a hash test. Pure. */

/** Merge names that are always available (the fixed list in §4.2). `f.<fieldKey>` is checked separately. */
export const FIXED_MERGE_FIELDS: ReadonlySet<string> = new Set([
  'clinic.name',
  'clinic.legalName',
  'clinic.addressLine',
  'clinic.city',
  'clinic.pinCode',
  'clinic.phone',
  'clinic.email',
  'clinic.registrationNo',
  'patient.name',
  'patient.age',
  'patient.gender',
  'patient.uhid',
  'patient.address',
  'patient.phone',
  'patient.heShe',
  'patient.hisHer',
  'patient.himHer',
  'doctor.name',
  'doctor.qualification',
  'doctor.registrationNo',
  'doctor.council',
  'doctor.department',
  'doc.number',
  'doc.date',
])

/** Pronouns for the patient, from the gender on the record. Unknown or other gives the neutral pair. */
export function patientPronouns(gender: string): { heShe: string; hisHer: string; himHer: string } {
  if (gender === 'M') return { heShe: 'He', hisHer: 'his', himHer: 'him' }
  if (gender === 'F') return { heShe: 'She', hisHer: 'her', himHer: 'her' }
  return { heShe: 'He/She', hisHer: 'his/her', himHer: 'him/her' }
}

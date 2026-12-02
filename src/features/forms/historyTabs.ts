/** Definitions for the History form tabs (spec §7.2). Kept out of the component file for fast refresh. */

export const HISTORY_FORM_TABS = [
  { value: 'past', code: 'hx_past', label: 'Past' },
  { value: 'personal', code: 'hx_personal', label: 'Personal' },
  { value: 'family', code: 'hx_family', label: 'Family' },
  { value: 'allergy_meds', code: 'hx_allergy_meds', label: 'Allergies & meds' },
  { value: 'obstetric', code: 'hx_obstetric', label: 'Obstetric' },
  { value: 'gyne', code: 'hx_gyne', label: 'Gyne' },
] as const

export type TabDef = (typeof HISTORY_FORM_TABS)[number]

/** True when a form's stored data has at least one non-empty value. */
export function hasFormValues(data: Record<string, unknown> | null | undefined): boolean {
  if (!data) return false
  return Object.values(data).some((v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0))
}


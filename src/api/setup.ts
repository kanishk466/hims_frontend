/** Clinic setup wizard endpoints (GET /setup/progress, hospital profile). */
import type { Clinic, ClinicProfile, SetupProgress } from '@/types/clinic'
import type { OpdSettings } from '@/types/opd'
import { request } from './client'

/** BUG-032/034 — the two OPD rules edited in Setup > Users and roles. */
export type OpdRules = Pick<OpdSettings, 'singleUserMode' | 'refundApprovalAbovePaise'>

export function getOpdRules(): Promise<OpdRules> {
  return request('/admin/setup/opd')
}

export function updateOpdRules(input: OpdRules): Promise<OpdRules> {
  return request('/admin/setup/opd', { method: 'PATCH', body: input })
}

export function getSetupProgress(): Promise<SetupProgress> {
  return request('/admin/setup/progress')
}

export function getClinicProfile(): Promise<Clinic> {
  return request('/admin/setup/profile')
}

export function updateClinicProfile(input: ClinicProfile): Promise<Clinic> {
  return request('/admin/setup/profile', { method: 'PATCH', body: input })
}

/** The services & tariffs setup step (optional): already fully editable in Masters, this just records that the admin looked at it. */
export function markServicesReviewed(): Promise<void> {
  return request('/admin/setup/services/reviewed', { method: 'POST' })
}

/** Marks setup finished once the required steps are done. */
export function completeSetup(): Promise<SetupProgress> {
  return request('/admin/setup/complete', { method: 'POST' })
}

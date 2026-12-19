/** Platform (super-admin) endpoints: clinics and provisioning. */
import type { PlatformUserRow, ResetLinkResult } from '@/types/auth'
import type { ClinicSummary, CreateClinicInput, ProvisionResult, UpdateClinicInput } from '@/types/clinic'
import type { PlanRenewal, RenewInput } from '@/types/plans'
import { request } from './client'

export function listClinics(): Promise<ClinicSummary[]> {
  return request('/platform/clinics')
}

/** True when the code is free. Used by the create form while typing. */
export function isClinicCodeAvailable(code: string): Promise<boolean> {
  return request<{ available: boolean }>(`/platform/clinics/code-available?code=${encodeURIComponent(code)}`).then((r) => r.available)
}

/** POST /platform/clinics — creates and provisions a clinic, and invites its admin. */
export function createClinic(input: CreateClinicInput): Promise<ProvisionResult> {
  return request('/platform/clinics', { method: 'POST', body: input })
}

export function updateClinic(id: string, input: UpdateClinicInput): Promise<ClinicSummary> {
  return request(`/platform/clinics/${id}`, { method: 'PATCH', body: input })
}

/** 19-Dec: record a payment and extend the clinic's plan. */
export function renewClinic(id: string, input: RenewInput): Promise<{ clinic: ClinicSummary; renewal: PlanRenewal }> {
  return request(`/platform/clinics/${id}/renew`, { method: 'POST', body: input })
}

/** 19-Dec: payments recorded for a clinic, newest first. */
export function listRenewals(id: string): Promise<PlanRenewal[]> {
  return request(`/platform/clinics/${id}/renewals`)
}

/** New invite link for the clinic's admin (old link stops working). */
export function resendAdminInvite(clinicId: string): Promise<{ inviteToken: string; inviteExpiresAt: string }> {
  return request(`/platform/clinics/${clinicId}/resend-invite`, { method: 'POST' })
}

/* ---------- Account recovery (10-Dec) ---------- */

/** Everyone in a clinic, its admins first. */
export function listClinicUsers(clinicId: string): Promise<PlatformUserRow[]> {
  return request(`/platform/clinics/${clinicId}/users`)
}

export function listSuperAdmins(): Promise<PlatformUserRow[]> {
  return request('/platform/super-admins')
}

export function platformResetMfa(userId: string): Promise<void> {
  return request(`/platform/users/${userId}/reset-mfa`, { method: 'POST' })
}

export function platformResetPasswordLink(userId: string): Promise<ResetLinkResult> {
  return request(`/platform/users/${userId}/reset-password-link`, { method: 'POST' })
}

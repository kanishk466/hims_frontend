/** Clinic users (Users screen). */
import type { Permission } from '@/auth/permissions'
import type { CopyRightsInput, OverridePinInput, ResetLinkResult, Role, UserInput, UserSummary } from '@/types/auth'
import { request } from './client'

export function listUsers(): Promise<UserSummary[]> {
  return request('/admin/users')
}

/** Roles for the user form; menus = the screens each role opens (for the Rights tab). */
export type PickerRole = Pick<Role, 'id' | 'name' | 'description' | 'templateKey' | 'isSystem'> & { menus: Permission[] }

export function listRoles(): Promise<PickerRole[]> {
  return request('/admin/users/roles')
}

/** Creates the user and sends an invite (status "invited" until they accept it). */
export function createUser(input: UserInput): Promise<UserSummary & { inviteToken: string }> {
  return request('/admin/users', { method: 'POST', body: input })
}

export function updateUser(id: string, input: UserInput): Promise<UserSummary> {
  return request(`/admin/users/${id}`, { method: 'PATCH', body: input })
}

/**
 * Set or clear a user's discount-override PIN (OPD-05): lets them approve a cashier's
 * discount above their own limit by typing this PIN at the counter, without signing in.
 * Meaningful only for someone who holds Billing → Approve, but any active user may have one.
 */
export function setOverridePin(id: string, input: OverridePinInput): Promise<void> {
  return request(`/admin/users/${id}/pin`, { method: 'PATCH', body: input })
}

/** Give other users the same roles, rights and discount limit as this user (13-Dec). */
export function copyUserRights(id: string, input: CopyRightsInput): Promise<UserSummary[]> {
  return request(`/admin/users/${id}/copy-rights`, { method: 'POST', body: input })
}

export function resendUserInvite(id: string): Promise<{ inviteToken: string }> {
  return request(`/admin/users/${id}/resend-invite`, { method: 'POST' })
}

/** Account recovery (10-Dec): the user lost their authenticator app and recovery codes. Not for your own account. */
export function resetUserMfa(id: string): Promise<UserSummary> {
  return request(`/admin/users/${id}/reset-mfa`, { method: 'POST' })
}

/** Account recovery (10-Dec): a one-time link (24 hours) for a user who forgot their password. */
export function resetUserPasswordLink(id: string): Promise<ResetLinkResult> {
  return request(`/admin/users/${id}/reset-password-link`, { method: 'POST' })
}

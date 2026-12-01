/**
 * Shared supervisor-PIN check (P1 §4/§5.1/§5.2/§5.4): a supervisor's PIN, typed at the
 * counter, approves something above the requester's own limit on the spot, without signing
 * in as them. Checks the named user is active, holds the PIN, is not the requesting user
 * themself, and holds the permission this kind of approval needs. Shared so each money flow
 * that needs an on-the-spot supervisor approval (billing's discount/outstanding/pay-later
 * overrides, the patient ledger's advance refund, and credit/debit notes later) doesn't
 * re-implement this check — HTTP-shaped twin of the real backend's own refactor into
 * common/supervisor-credentials.ts.
 */
import { resolvePermissions } from '@/auth/resolve'
import type { Permission } from '@/auth/permissions'
import { hashPassword } from '@/mock/password'
import type { SupervisorPinInput, User } from '@/types/auth'
import { ApiError } from '@/api/client'
import { requireClinic, type RequestContext } from '@/api/_server'

export function verifySupervisorCredentials(ctx: RequestContext, input: SupervisorPinInput, requiredPermission: Permission = 'opd.billing.approve'): User {
  const clinicId = requireClinic(ctx)
  const username = input.username.trim()
  const supervisor = ctx.db.users.find((u) => u.clinicId === clinicId && u.username === username && u.status === 'active')
  if (!supervisor?.pinHash || supervisor.pinHash !== hashPassword(supervisor.id, input.pin.trim())) {
    throw new ApiError(401, 'invalid', 'Incorrect username or PIN.', { pin: 'Incorrect username or PIN', supervisorOverride: 'Incorrect username or PIN' })
  }
  if (supervisor.id === ctx.user.id) throw new ApiError(403, 'self', 'You cannot approve this with your own PIN.', { pin: 'Ask someone else to approve', supervisorOverride: 'Ask someone else to approve' })
  const roles = ctx.db.roles.filter((r) => r.clinicId === clinicId)
  if (!new Set(resolvePermissions(supervisor, roles)).has(requiredPermission)) {
    throw new ApiError(403, 'forbidden', `${supervisor.name} cannot approve this.`, { pin: `${supervisor.name} cannot approve this`, supervisorOverride: `${supervisor.name} cannot approve this` })
  }
  return supervisor
}

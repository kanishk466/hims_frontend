/**
 * Account recovery (10-Dec): mirrors the backend's AccountRecoveryService, the admin and
 * platform reset routes, and the public reset-link routes.
 */
import { http, type HttpHandler } from 'msw'
import { ApiError } from '@/api/client'
import { findInClinic, requirePermission, writeAudit, type RequestContext } from '@/api/_server'
import { db } from '@/mock/db'
import { hashPassword } from '@/mock/password'
import { resetLinkPasswordSchema, type User } from '@/types/auth'
import { authenticateFromRequest, respond, url } from './common.js'

const RESET_LINK_VALID_HOURS = 24

function credentialOf(ctx: RequestContext, user: User, what: string) {
  if (user.id === ctx.user.id) throw new ApiError(403, 'own_account', `You can't ${what} for your own account. Ask another admin.`)
  if (user.status === 'inactive') throw new ApiError(409, 'inactive', `${user.name} is deactivated. Activate the account first.`)
  if (user.status === 'invited') throw new ApiError(409, 'invite_pending', `${user.name} hasn't joined yet. Re-send their invite instead.`)
  const cred = ctx.db.credentials.find((c) => c.userId === user.id)
  if (!cred) throw new ApiError(409, 'invite_pending', `${user.name} hasn't set a password yet. Re-send their invite instead.`)
  return cred
}

function resetMfa(ctx: RequestContext, user: User) {
  const cred = credentialOf(ctx, user, 'reset two-step login')
  if (!cred.totpEnabled) throw new ApiError(409, 'mfa_off', `${user.name} doesn't use an authenticator app.`)
  cred.totpEnabled = false
  ctx.db.sessions = ctx.db.sessions.filter((s) => s.userId !== user.id)
  writeAudit(ctx, { action: 'reset', entity: 'user', entityId: user.id, summary: `${ctx.user.name} reset two-step login for ${user.name}` })
}

function createResetLink(ctx: RequestContext, user: User) {
  const cred = credentialOf(ctx, user, 'make a reset link')
  const token = `rst_${crypto.randomUUID().replace(/-/g, '')}`
  const expiresAt = new Date(Date.now() + RESET_LINK_VALID_HOURS * 3_600_000).toISOString()
  cred.resetLink = { token, expiresAt }
  writeAudit(ctx, { action: 'reset', entity: 'user', entityId: user.id, summary: `${ctx.user.name} made a password-reset link for ${user.name}` })
  return { token, expiresAt }
}

function findResetLink(token: string) {
  const store = db()
  const cred = store.credentials.find((c) => c.resetLink?.token === token)
  const user = cred && store.users.find((u) => u.id === cred.userId)
  if (!cred?.resetLink || !user) throw new ApiError(404, 'reset_link_not_found', 'This reset link is not valid or has already been used. Ask your admin for a new one.')
  if (cred.resetLink.expiresAt < new Date().toISOString()) throw new ApiError(410, 'reset_link_expired', 'This reset link has expired. Ask your admin for a new one.')
  if (user.status !== 'active') throw new ApiError(403, 'inactive', 'This account is not active. Ask your admin.')
  return { store, cred, user }
}

export const recoveryHandlers: HttpHandler[] = [
  http.post(url('/admin/users/:id/reset-mfa'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.edit')
      const user = findInClinic(ctx.db.users, ctx, params.id as string, 'User')
      resetMfa(ctx, user)
      return { id: user.id, mfaEnabled: false }
    }, 201),
  ),

  http.post(url('/admin/users/:id/reset-password-link'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.edit')
      return createResetLink(ctx, findInClinic(ctx.db.users, ctx, params.id as string, 'User'))
    }, 201),
  ),

  http.get(url('/platform/clinics/:id/users'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'platform.clinics.view')
      const clinicId = params.id as string
      const adminRoleIds = new Set(ctx.db.roles.filter((r) => r.clinicId === clinicId && (r.templateKey === 'admin' || r.permissions.includes('admin.users.edit'))).map((r) => r.id))
      const order = { active: 0, invited: 1, inactive: 2 }
      return ctx.db.users
        .filter((u) => u.clinicId === clinicId)
        .map((u) => ({
          id: u.id,
          name: u.name,
          username: u.username,
          designation: u.designation,
          status: u.status,
          isAdmin: u.roleIds.some((r) => adminRoleIds.has(r)),
          mfaEnabled: !!ctx.db.credentials.find((c) => c.userId === u.id)?.totpEnabled,
          isMe: u.id === ctx.user.id,
        }))
        .sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || order[a.status] - order[b.status] || a.name.localeCompare(b.name))
    }),
  ),

  http.get(url('/platform/super-admins'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'platform.clinics.view')
      return ctx.db.users
        .filter((u) => u.isSuperAdmin)
        .map((u) => ({ id: u.id, name: u.name, username: u.username, designation: u.designation, status: u.status, isAdmin: true, mfaEnabled: !!ctx.db.credentials.find((c) => c.userId === u.id)?.totpEnabled, isMe: u.id === ctx.user.id }))
        .sort((a, b) => a.name.localeCompare(b.name))
    }),
  ),

  http.post(url('/platform/users/:id/reset-mfa'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'platform.clinics.edit')
      const user = ctx.db.users.find((u) => u.id === params.id) ?? (() => { throw new ApiError(404, 'not_found', 'User not found.') })()
      resetMfa(ctx, user)
      return undefined
    }, 204),
  ),

  http.post(url('/platform/users/:id/reset-password-link'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'platform.clinics.edit')
      const user = ctx.db.users.find((u) => u.id === params.id) ?? (() => { throw new ApiError(404, 'not_found', 'User not found.') })()
      return createResetLink(ctx, user)
    }, 201),
  ),

  http.get(url('/auth/reset-link/:token'), ({ params }) =>
    respond(() => {
      const { cred, user } = findResetLink(params.token as string)
      return { name: user.name, username: user.username, expiresAt: cred.resetLink!.expiresAt }
    }),
  ),

  http.post(url('/auth/reset-link'), async ({ request }) => {
    const raw = (await request.json()) as { token: string; password: string; confirm: string }
    return respond(() => {
      const parsed = resetLinkPasswordSchema.safeParse(raw)
      if (!parsed.success) throw new ApiError(400, 'invalid', 'Check the password.', { confirm: 'Passwords do not match' })
      const { store, cred, user } = findResetLink(raw.token)
      cred.passwordHash = hashPassword(user.id, parsed.data.password)
      cred.passwordChangedAt = new Date().toISOString()
      cred.failedAttempts = 0
      delete cred.lockedUntil
      delete cred.resetLink
      store.sessions = store.sessions.filter((s) => s.userId !== user.id)
      const token = `mock_${crypto.randomUUID()}`
      store.sessions.push({ token, userId: user.id, createdAt: new Date().toISOString() })
      user.lastLoginAt = new Date().toISOString()
      return { token }
    }, 201)
  }),
]

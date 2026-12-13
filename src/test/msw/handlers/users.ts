/**
 * HTTP-shaped twin of the old mock logic in src/api/users.ts (now wired to real HTTP, Stage
 * 6f) — ported line-for-line onto the real backend's /admin/users/* routes, including the
 * discount-override PIN route (PATCH :id/pin), whose mock logic used to live in the same file.
 */
import { http, type HttpHandler } from 'msw'
import type { Role, User, UserDetails, UserInput } from '@/types/auth'
import { resolvePermissions } from '@/auth/resolve'
import { cleanUserRights, roleMenus } from '@/auth/rights'
import { templateRights } from '@/mock/seed/roleTemplates'
import { overridePinSchema, userInputSchema } from '@/types/auth'
import type { DbShape } from '@/mock/db'
import { hashPassword } from '@/mock/password'
import { INVITE_VALID_HOURS, newInviteToken, usernameFrom } from '@/mock/provision'
import { ApiError } from '@/api/client'
import { conflict, findInClinic, requireClinic, requirePermission, validate, writeAudit, type RequestContext } from '@/api/_server'
import { authenticateFromRequest, respond, url } from './common.js'

function summarise(db: DbShape, u: User) {
  const doctor = u.doctorId ? db.doctors.find((d) => d.id === u.doctorId) : undefined
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    mobile: u.mobile,
    email: u.email,
    designation: u.designation,
    status: u.status,
    roles: db.roles.filter((r) => u.roleIds.includes(r.id)).map((r) => ({ id: r.id, name: r.name })),
    doctor: doctor ? { id: doctor.id, name: doctor.name } : null,
    lastLoginAt: u.lastLoginAt,
    hasOverridePin: !!u.pinHash,
    mfaEnabled: !!db.credentials.find((c) => c.userId === u.id)?.totpEnabled,
    permissions: [...(u.permissions ?? [])].sort(),
    fullAccess: db.roles.some((r) => u.roleIds.includes(r.id) && r.templateKey === 'admin' && r.active),
    discountLimitPercent: u.discountLimitPercent ?? 0,
    ...NO_DETAILS,
    ...u.details,
  }
}

const NO_DETAILS: UserDetails = { title: null, gender: null, department: null, dateOfBirth: null, joiningDate: null, address: null, state: null, city: null, pincode: null }

/** Staff details and rights from the form onto the user (rights kept only for screens the roles open). Mirrors the backend. */
function applyDetails(db: DbShape, user: User, data: UserInput) {
  const menus = new Set<string>(roleMenus(db.roles.filter((r) => data.roleIds.includes(r.id) && r.active).flatMap((r) => r.permissions)))
  const t = (v: string | undefined) => (v ? v : null)
  user.details = {
    title: t(data.title),
    gender: t(data.gender),
    department: t(data.department),
    dateOfBirth: t(data.dateOfBirth),
    joiningDate: t(data.joiningDate),
    address: t(data.address),
    state: t(data.state),
    city: t(data.city),
    pincode: t(data.pincode),
  }
  user.permissions = cleanUserRights(data.permissions ?? user.permissions ?? [], menus)
  user.discountLimitPercent = data.discountLimitPercent ?? user.discountLimitPercent ?? 0
}

/** You cannot take away your own right to manage users. */
function assertKeepsUserAdmin(ctx: RequestContext, user: User, roleIds: string[]) {
  if (user.id !== ctx.user.id) return
  if (!resolvePermissions({ ...user, roleIds }, ctx.db.roles).includes('admin.users.edit')) {
    throw new ApiError(400, 'invalid', 'You cannot take away your own right to edit users. Ask another admin.', { permissions: 'Keep Users → Edit for yourself' })
  }
}

function checkRules(ctx: RequestContext, data: UserInput, selfId?: string) {
  const clinicId = requireClinic(ctx)
  const mine = ctx.db.users.filter((u) => u.clinicId === clinicId && u.id !== selfId && u.status !== 'inactive')
  if (mine.some((u) => u.mobile === data.mobile)) conflict('mobile', 'Another active user has this mobile number.')
  if (data.email && ctx.db.users.some((u) => u.id !== selfId && u.status !== 'inactive' && u.email?.toLowerCase() === data.email!.toLowerCase())) {
    conflict('email', 'Another user has this email address.')
  }
  const validRoles = new Set(ctx.db.roles.filter((r) => r.clinicId === clinicId && r.active).map((r) => r.id))
  if (!data.roleIds.every((r) => validRoles.has(r))) throw new ApiError(400, 'invalid', 'Unknown role.', { roleIds: 'Choose roles from the list' })
  if (data.doctorId) {
    const doctor = ctx.db.doctors.find((d) => d.id === data.doctorId && d.clinicId === clinicId)
    if (!doctor) throw new ApiError(400, 'invalid', 'Unknown doctor.', { doctorId: 'Choose a doctor from the list' })
    const other = ctx.db.users.find((u) => u.doctorId === data.doctorId && u.id !== selfId && u.status !== 'inactive')
    if (other) conflict('doctorId', `${doctor.name} is already linked to ${other.name}’s login.`)
  }
}

function linkDoctor(db: DbShape, user: User, doctorId: string | null | undefined) {
  for (const d of db.doctors) if (d.userId === user.id) delete d.userId
  user.doctorId = doctorId || undefined
  if (doctorId) db.doctors.find((d) => d.id === doctorId)!.userId = user.id
}

export const usersHandlers: HttpHandler[] = [
  http.get(url('/admin/users'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, ['admin.users.view', 'admin.setup.view'])
      const clinicId = requireClinic(ctx)
      const order = { active: 0, invited: 1, inactive: 2 }
      return ctx.db.users
        .filter((u) => u.clinicId === clinicId)
        .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name))
        .map((u) => summarise(ctx.db, u))
    }),
  ),

  http.get(url('/admin/users/roles'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, ['admin.roles.view', 'admin.users.view', 'admin.setup.view'])
      const clinicId = requireClinic(ctx)
      return ctx.db.roles
        .filter((r) => r.clinicId === clinicId && r.active)
        .map(({ id, name, description, templateKey, isSystem, permissions }: Role) => ({ id, name, description, templateKey, isSystem, menus: roleMenus(permissions) }))
    }),
  ),

  http.post(url('/admin/users'), async ({ request }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.create')
      const data = validate(userInputSchema, raw)
      checkRules(ctx, data)
      const user: User = {
        id: crypto.randomUUID(),
        clinicId: requireClinic(ctx),
        name: data.name,
        username: usernameFrom(data.name, (u) => ctx.db.users.some((x) => x.username === u)),
        mobile: data.mobile,
        email: data.email || undefined,
        designation: data.designation,
        isSuperAdmin: false,
        roleIds: data.roleIds,
        status: 'invited',
        inviteToken: newInviteToken(),
        inviteExpiresAt: new Date(Date.now() + INVITE_VALID_HOURS * 3_600_000).toISOString(),
        createdAt: new Date().toISOString(),
      }
      // Rights not sent (the setup wizard's quick add): the built-in roles' usual rights.
      const defaults = data.permissions ? null : templateRights(ctx.db.roles.filter((r) => data.roleIds.includes(r.id) && r.templateKey).map((r) => r.templateKey!))
      applyDetails(ctx.db, user, { ...data, permissions: data.permissions ?? defaults?.permissions ?? [], discountLimitPercent: data.discountLimitPercent ?? defaults?.discountLimitPercent ?? 0 })
      ctx.db.users.push(user)
      linkDoctor(ctx.db, user, data.doctorId)
      writeAudit(ctx, { action: 'create', entity: 'user', entityId: user.id, summary: `Invited ${user.name} (${summarise(ctx.db, user).roles.map((r) => r.name).join(', ')})` })
      return { ...summarise(ctx.db, user), inviteToken: user.inviteToken! }
    })
  }),

  http.patch(url('/admin/users/:id'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.edit')
      const id = params.id as string
      const data = validate(userInputSchema, raw)
      const user = findInClinic(ctx.db.users, ctx, id, 'User')
      checkRules(ctx, data, id)
      const before = summarise(ctx.db, user)
      const saved = { permissions: user.permissions, discountLimitPercent: user.discountLimitPercent, details: user.details }
      applyDetails(ctx.db, user, data)
      try {
        assertKeepsUserAdmin(ctx, user, data.roleIds)
      } catch (e) {
        Object.assign(user, saved)
        throw e
      }
      if (!data.active && user.status !== 'inactive') {
        if (!ctx.permissions.has('admin.users.cancel')) throw new ApiError(403, 'forbidden', 'You do not have permission to deactivate users.')
        if (user.id === ctx.user.id) throw new ApiError(400, 'invalid', 'You cannot deactivate your own login.', { active: 'You cannot deactivate yourself' })
        const adminRoles = new Set(ctx.db.roles.filter((r) => r.clinicId === user.clinicId && r.templateKey === 'admin').map((r) => r.id))
        const otherAdmins = ctx.db.users.filter((u) => u.clinicId === user.clinicId && u.id !== id && u.status === 'active' && u.roleIds.some((r) => adminRoles.has(r)))
        if (user.roleIds.some((r) => adminRoles.has(r)) && otherAdmins.length === 0) {
          throw new ApiError(400, 'invalid', 'The clinic needs at least one active Clinic Admin.', { active: 'Last active Clinic Admin' })
        }
        user.status = 'inactive'
        delete user.inviteToken
        ctx.db.sessions = ctx.db.sessions.filter((s) => s.userId !== id)
      } else if (data.active && user.status === 'inactive') {
        user.status = 'active'
      }
      Object.assign(user, { name: data.name, mobile: data.mobile, email: data.email || undefined, designation: data.designation, roleIds: data.roleIds })
      linkDoctor(ctx.db, user, user.status === 'inactive' ? null : data.doctorId)
      const after = summarise(ctx.db, user)
      writeAudit(ctx, { action: 'edit', entity: 'user', entityId: id, summary: `Edited user ${user.name}`, before, after })
      return after
    })
  }),

  http.post(url('/admin/users/:id/copy-rights'), async ({ request, params }) => {
    const raw = (await request.json()) as { toUserIds?: string[] }
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.edit')
      const source = findInClinic(ctx.db.users, ctx, params.id as string, 'User')
      const ids = [...new Set(raw.toUserIds ?? [])].filter((id) => id !== source.id)
      if (!ids.length) throw new ApiError(400, 'invalid', 'Choose at least one other user.', { toUserIds: 'Choose at least one other user' })
      const targets = ids.map((id) => findInClinic(ctx.db.users, ctx, id, 'User'))
      if (targets.some((t) => t.status === 'inactive')) throw new ApiError(400, 'invalid', 'Inactive users cannot be given rights.', { toUserIds: 'Remove inactive users' })
      const adminRoles = new Set(ctx.db.roles.filter((r) => r.clinicId === source.clinicId && r.templateKey === 'admin').map((r) => r.id))
      if (!source.roleIds.some((r) => adminRoles.has(r))) {
        const left = ctx.db.users.filter((u) => u.clinicId === source.clinicId && u.status === 'active' && !ids.includes(u.id) && u.roleIds.some((r) => adminRoles.has(r)))
        if (!left.length) throw new ApiError(400, 'invalid', 'The clinic needs at least one active Clinic Admin.', { toUserIds: 'This would remove the last Clinic Admin' })
      }
      return targets.map((t) => {
        const next = { ...t, roleIds: [...source.roleIds], permissions: [...(source.permissions ?? [])] }
        assertKeepsUserAdmin(ctx, next, source.roleIds)
        const before = summarise(ctx.db, t)
        Object.assign(t, { roleIds: [...source.roleIds], permissions: [...(source.permissions ?? [])], discountLimitPercent: source.discountLimitPercent ?? 0 })
        const after = summarise(ctx.db, t)
        writeAudit(ctx, { action: 'edit', entity: 'user', entityId: t.id, summary: `Copied rights of ${source.name} to ${t.name}`, before, after })
        return after
      })
    })
  }),

  http.patch(url('/admin/users/:id/pin'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.edit')
      const id = params.id as string
      const data = validate(overridePinSchema, raw)
      const user = findInClinic(ctx.db.users, ctx, id, 'User')
      if (user.status !== 'active') throw new ApiError(409, 'state', 'Only an active user can have an override PIN.')
      user.pinHash = data.pin ? hashPassword(user.id, data.pin) : undefined
      writeAudit(ctx, { action: 'edit', entity: 'user', entityId: id, summary: data.pin ? `Set an approval PIN for ${user.name}` : `Cleared ${user.name}’s approval PIN` })
    })
  }),

  http.post(url('/admin/users/:id/resend-invite'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'admin.users.edit')
      const id = params.id as string
      const user = findInClinic(ctx.db.users, ctx, id, 'User')
      if (user.status !== 'invited') throw new ApiError(400, 'invalid', 'This user has already accepted their invite.')
      user.inviteToken = newInviteToken()
      user.inviteExpiresAt = new Date(Date.now() + INVITE_VALID_HOURS * 3_600_000).toISOString()
      writeAudit(ctx, { action: 'invite', entity: 'user', entityId: id, summary: `Re-sent invite to ${user.name}` })
      return { inviteToken: user.inviteToken }
    }),
  ),
]

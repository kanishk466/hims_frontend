import type { Role, User } from '@/types/auth'
import { CLINIC_PERMISSIONS, PLATFORM_PERMISSIONS, type Permission } from './permissions'
import { viewOf } from './rights'

/**
 * Effective permissions of a user = union of the permissions of their active roles (the menus;
 * Clinic Admin also carries every action), plus the user's own rights on those menus' screens.
 * Super-admins get the platform permissions only; they do not see clinic data.
 * Pure function: used by the (mock) server and in tests.
 */
export function resolvePermissions(user: Pick<User, 'isSuperAdmin' | 'roleIds' | 'clinicId'> & { permissions?: readonly string[] }, roles: Role[]): Permission[] {
  if (user.isSuperAdmin) return [...PLATFORM_PERMISSIONS]
  const allowed = new Set<Permission>(CLINIC_PERMISSIONS)
  const result = new Set<Permission>()
  for (const role of roles) {
    if (!role.active || role.clinicId !== user.clinicId || !user.roleIds.includes(role.id)) continue
    for (const p of role.permissions) if (allowed.has(p)) result.add(p)
  }
  for (const p of user.permissions ?? []) if (allowed.has(p as Permission) && result.has(viewOf(p) as Permission)) result.add(p as Permission)
  return [...result].sort()
}

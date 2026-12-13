/**
 * User rights (13-Dec, "Role & Menu Configuration"): a role gives a user the menus (each
 * screen's View); what the user may do on those screens (Create, Edit, Approve, ...) is ticked
 * for each user on the User Registration and Right screen. Only the built-in Clinic Admin role
 * still carries every action, so a clinic can never lock itself out.
 * Mirrors the backend's src/permissions/rights.ts.
 */
import { CLINIC_PERMISSIONS, type Permission } from './permissions'

const CLINIC_SET = new Set<string>(CLINIC_PERMISSIONS)

/** "opd.billing.create" → "opd.billing.view". */
export const viewOf = (code: string) => code.replace(/\.[a-zA-Z]+$/, '.view')
export const isView = (code: string) => code.endsWith('.view')

/** The menus (screen Views) a role gives: any ticked action counts as its screen's View. */
export function roleMenus(codes: readonly string[]): Permission[] {
  const out = new Set<Permission>()
  for (const c of codes) {
    const v = viewOf(c)
    if (CLINIC_SET.has(c) && CLINIC_SET.has(v)) out.add(v as Permission)
  }
  return [...out].sort()
}

/** The actions (everything but View) in a list of codes. */
export function actionsOf(codes: readonly string[]): Permission[] {
  return [...new Set(codes.filter((c) => CLINIC_SET.has(c) && !isView(c)))].sort() as Permission[]
}

/** A user's rights, kept only for screens one of their roles opens. */
export function cleanUserRights(codes: readonly string[], menus: ReadonlySet<string>): Permission[] {
  return actionsOf(codes).filter((c) => menus.has(viewOf(c)))
}

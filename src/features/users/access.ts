import type { PickerRole } from '@/api/users'
import type { Action, Permission } from '@/auth/permissions'
import type { UserSummary } from '@/types/auth'
import { GRID } from '../roles/grid'

/**
 * What a user can open and do, worked out the way the server does it (13-Dec rights): the
 * user's roles give the screens (View); the rights ticked on the user give the actions on those
 * screens. Clinic Admin has every screen and every right.
 */
export interface ScreenAccess {
  key: string
  label: string
  module: string
  moduleLabel: string
  /** Actions this screen has (View included). */
  actions: readonly Action[]
  /** Actions the user may do on it (View included). */
  granted: Set<Action>
  /** Roles that open the screen. */
  roles: string[]
}

export interface ModuleAccess {
  module: string
  label: string
  /** Screens of the module the user can open. */
  screens: ScreenAccess[]
  /** Screens the module has. */
  total: number
}

export interface UserAccess {
  full: boolean
  modules: ModuleAccess[]
  screenCount: number
  /** Rights other than View, on the screens the user opens. */
  rightCount: number
}

export const TOTAL_MODULES = GRID.length
export const TOTAL_SCREENS = GRID.reduce((n, m) => n + m.screens.length, 0)

export function userAccess(user: UserSummary, roles: readonly PickerRole[]): UserAccess {
  const mine = roles.filter((r) => user.roles.some((x) => x.id === r.id))
  const full = user.fullAccess
  const rights = new Set<Permission>(user.permissions)
  const modules: ModuleAccess[] = []
  for (const m of GRID) {
    const screens: ScreenAccess[] = []
    for (const s of m.screens) {
      const view = `${s.key}.view` as Permission
      const from = full ? ['Clinic Admin'] : mine.filter((r) => r.menus.includes(view)).map((r) => r.name)
      if (!from.length) continue
      const granted = new Set<Action>(s.actions.filter((a) => full || a === 'view' || rights.has(`${s.key}.${a}` as Permission)))
      screens.push({ key: s.key, label: s.label, module: m.module, moduleLabel: m.label, actions: s.actions, granted, roles: from })
    }
    if (screens.length) modules.push({ module: m.module, label: m.label, screens, total: m.screens.length })
  }
  const all = modules.flatMap((m) => m.screens)
  return { full, modules, screenCount: all.length, rightCount: all.reduce((n, s) => n + [...s.granted].filter((a) => a !== 'view').length, 0) }
}

/** Can the user open this screen, and (when given) do this action on it? */
export function canDo(a: UserAccess, screenKey: string, action: Action | null): boolean {
  const s = a.modules.flatMap((m) => m.screens).find((x) => x.key === screenKey)
  return !!s && (!action || s.granted.has(action))
}

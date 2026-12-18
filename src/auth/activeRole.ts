/**
 * Role picker (12-Dec): a user with several roles can show one role's modules at a time in
 * the sidebar, search and dashboard shortcuts. Display only — the server still allows every
 * permission of every role, and screens still check the full set (useCan).
 * The choice is kept per user in this browser.
 */
import { useMemo, useSyncExternalStore } from 'react'
import type { Permission } from './permissions'
import { useSession } from './queries'
import { usePermissions } from './useCan'

const KEY = (userId: string) => `hims.activeRole.${userId}`
const listeners = new Set<() => void>()

function read(userId: string | undefined): string | null {
  if (!userId) return null
  try {
    return localStorage.getItem(KEY(userId))
  } catch {
    return null
  }
}

export function setActiveRole(userId: string, roleId: string | null) {
  try {
    if (roleId) localStorage.setItem(KEY(userId), roleId)
    else localStorage.removeItem(KEY(userId))
  } catch {
    /* storage unavailable: the choice just isn't remembered */
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The roles to choose from (only when there are two or more) and the chosen one; null = all roles. */
export function useActiveRole() {
  const { data: session } = useSession()
  const userId = session?.user.id
  const stored = useSyncExternalStore(subscribe, () => read(userId))
  const roles = session?.roles ?? []
  const active = roles.length > 1 ? (roles.find((r) => r.id === stored) ?? null) : null
  return { roles: roles.length > 1 ? roles : [], active, userId }
}

/** Permissions that decide which modules are listed: the chosen role's, or everything. */
export function useMenuPermissions(): ReadonlySet<Permission> {
  const all = usePermissions()
  const { active } = useActiveRole()
  return useMemo(() => (active ? new Set(active.permissions.filter((p) => all.has(p))) : all), [active, all])
}

/** 18-Dec: rights the clinic's plan turns off, for the same role choice (shown locked in the menu). */
export function useMenuLocked(): ReadonlySet<Permission> {
  const { data: session } = useSession()
  const { active } = useActiveRole()
  return useMemo(() => new Set(active ? (active.locked ?? []) : (session?.plan?.locked ?? [])), [active, session])
}

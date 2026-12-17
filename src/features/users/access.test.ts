import { describe, expect, it } from 'vitest'
import type { PickerRole } from '@/api/users'
import type { UserSummary } from '@/types/auth'
import { canDo, TOTAL_MODULES, userAccess } from './access'

const role = (id: string, name: string, menus: string[]) => ({ id, name, description: '', isSystem: false, menus }) as unknown as PickerRole
const user = (over: Partial<UserSummary>) => ({ id: 'u', name: 'U', roles: [], permissions: [], fullAccess: false, ...over }) as UserSummary

describe('user access', () => {
  const fo = role('fo', 'Front Office', ['opd.registration.view', 'opd.billing.view'])
  const roles = [fo, role('x', 'Other', ['lab.results.view'])]

  it('screens come from the roles, rights from the user', () => {
    const a = userAccess(user({ roles: [{ id: 'fo', name: 'Front Office' }], permissions: ['opd.registration.create', 'lab.results.approve'] as never }), roles)
    expect(a.modules.map((m) => m.module)).toEqual(['opd'])
    expect(a.screenCount).toBe(2)
    expect(a.rightCount).toBe(1) // the lab right does not count: no role opens that screen
    expect(canDo(a, 'opd.registration', 'create')).toBe(true)
    expect(canDo(a, 'opd.registration', 'edit')).toBe(false)
    expect(canDo(a, 'opd.billing', null)).toBe(true)
    expect(canDo(a, 'lab.results', null)).toBe(false)
    expect(a.modules[0]!.screens[0]!.roles).toEqual(['Front Office'])
  })

  it('Clinic Admin has every module, screen and right', () => {
    const a = userAccess(user({ fullAccess: true }), roles)
    expect(a.modules).toHaveLength(TOTAL_MODULES)
    expect(canDo(a, 'admin.users', 'edit')).toBe(true)
  })

  it('no role, no access', () => {
    expect(userAccess(user({}), roles).screenCount).toBe(0)
  })
})

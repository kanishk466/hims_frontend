import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ALL_MENU_ITEMS } from '@/app/menu'
import { ForbiddenPage } from '@/app/pages/ForbiddenPage'
import { useMenuLocked } from './activeRole'
import type { Permission } from './permissions'
import { useCan } from './useCan'

/**
 * Route guard: shows the 403 page when the user lacks the route's "view" permission. When the
 * user has the right but the clinic's plan does not (18-Dec), it goes to the Upgrade page instead,
 * so a typed or bookmarked address says the same as the locked menu item.
 */
export function RequirePermission({ permission, children }: { permission: Permission | Permission[]; children: ReactNode }) {
  const can = useCan(permission)
  const locked = useMenuLocked()
  const { pathname } = useLocation()
  if (can) return <>{children}</>
  const needed = Array.isArray(permission) ? permission : [permission]
  if (needed.some((p) => locked.has(p))) {
    const item = ALL_MENU_ITEMS.find((i) => i.path === pathname)
    return <Navigate to={item ? `/upgrade?screen=${item.key}` : '/upgrade'} replace />
  }
  return <ForbiddenPage />
}

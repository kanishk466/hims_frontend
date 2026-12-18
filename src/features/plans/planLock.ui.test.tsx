import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Sidebar } from '@/app/layout/Sidebar'
import type { Permission } from '@/auth/permissions'
import { featureOfPermission } from '@/types/plans'
import { renderWithProviders } from '@/test/utils'

const perms = new Set<Permission>(['opd.billing.view'])
const locked = new Set<Permission>(['lab.collection.view'])
vi.mock('@/auth/activeRole', () => ({ useMenuPermissions: () => perms, useMenuLocked: () => locked }))

describe('plan lock in the menu (18-Dec)', () => {
  it('shows a screen the plan does not include with a lock, leading to the Upgrade page', () => {
    renderWithProviders(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    )
    const billing = screen.getByRole('link', { name: /Billing/ })
    expect(billing).toHaveAttribute('href', '/opd/billing')
    const lab = screen.getByRole('link', { name: /Sample collection/ })
    expect(lab).toHaveAttribute('href', '/upgrade?screen=labCollection')
    expect(screen.getByLabelText('Not in your plan')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Radiology/ })).not.toBeInTheDocument()
  })

  it('knows which feature a permission needs', () => {
    expect(featureOfPermission('lab.results.view')).toBe('lab')
    expect(featureOfPermission('reports.mdDashboard.view')).toBe('advancedReports')
    expect(featureOfPermission('opd.billing.view')).toBeNull()
  })
})

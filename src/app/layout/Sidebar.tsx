import { Badge, NavLink, ScrollArea, Stack, Text } from '@mantine/core'
import { IconExternalLink, IconLock } from '@tabler/icons-react'
import { Link, NavLink as RouterNavLink, useLocation } from 'react-router-dom'
import { useMenuLocked, useMenuPermissions } from '@/auth/activeRole'
import { useApprovalsInbox } from '@/features/opd/queries'
import { filterMenu, itemPermissions, type MenuItem } from '../menu'
import { READY_SCREENS } from '../screens'

/** Count of items waiting in the Approvals inbox, shown as a badge on that menu entry.
 *  Only mounted for the 'approvals' item, which only renders at all for someone who holds
 *  one of its permissions — so this never fires the query for a user without any of them. */
function ApprovalsBadge() {
  const { data } = useApprovalsInbox()
  const count = (data?.discounts.length ?? 0) + (data?.creditNotes.length ?? 0)
  if (!count) return null
  return (
    <Badge size="xs" variant="filled" color="red" circle>
      {count}
    </Badge>
  )
}

function itemRightSection(item: MenuItem) {
  if (item.fullScreen) return <IconExternalLink size={14} stroke={1.6} />
  if (!READY_SCREENS.has(item.key)) {
    return (
      <Badge size="xs" variant="light" color="gray">
        step {item.step}
      </Badge>
    )
  }
  if (item.key === 'approvals') return <ApprovalsBadge />
  return null
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const perms = useMenuPermissions()
  // 18-Dec: screens the user has rights to but the clinic's plan does not include show locked.
  const locked = useMenuLocked()
  const groups = filterMenu((p) => perms.has(p) || locked.has(p))
  const isLocked = (item: MenuItem) => !itemPermissions(item).some((p) => perms.has(p))
  // Every locked item leads to /upgrade, so only the one being shown there is marked active.
  const { pathname, search } = useLocation()
  const upgradeFor = pathname === '/upgrade' ? new URLSearchParams(search).get('screen') : null

  return (
    <ScrollArea type="never" style={{ flex: 1 }}>
      <Stack gap="md" p="sm" component="nav" aria-label="Main menu" data-tour="sidebar">
        {groups.map((group) => (
          <Stack key={group.key} gap={2}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pb={4}>
              {group.label}
            </Text>
            {group.items.map((item) => {
              const Icon = item.icon
              if (isLocked(item))
                return (
                  <NavLink
                    key={item.key}
                    component={Link}
                    to={`/upgrade?screen=${item.key}`}
                    active={upgradeFor === item.key}
                    label={item.label}
                    c="dimmed"
                    leftSection={<Icon size={18} stroke={1.6} />}
                    rightSection={<IconLock size={14} stroke={1.6} aria-label="Not in your plan" />}
                    title="Not in your plan: click to see the plans"
                    data-tour={`nav-${item.key}`}
                    onClick={onNavigate}
                    styles={{ root: { borderRadius: 'var(--mantine-radius-sm)' } }}
                  />
                )
              return (
                <NavLink
                  key={item.key}
                  component={RouterNavLink}
                  to={item.path}
                  label={item.label}
                  leftSection={<Icon size={18} stroke={1.6} />}
                  target={item.fullScreen ? '_blank' : undefined}
                  data-tour={`nav-${item.key}`}
                  rightSection={itemRightSection(item)}
                  onClick={onNavigate}
                  styles={{ root: { borderRadius: 'var(--mantine-radius-sm)' } }}
                />
              )
            })}
          </Stack>
        ))}
      </Stack>
    </ScrollArea>
  )
}

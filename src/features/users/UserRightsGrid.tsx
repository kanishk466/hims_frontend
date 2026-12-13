import { Alert, Checkbox, Group, Table, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { IconChevronDown, IconChevronRight, IconLock } from '@tabler/icons-react'
import { Fragment, useState } from 'react'
import { ACTION_LABELS, ACTIONS, describePermission, type Action, type Permission } from '@/auth/permissions'
import type { PickerRole } from '@/api/users'
import { GRID, type GridScreen } from '../roles/grid'

/** Every screen by its key ("opd.billing"), with its module's name. */
const SCREENS = new Map(GRID.flatMap((m) => m.screens.map((s) => [s.key, { ...s, moduleLabel: m.label }] as const)))
const RIGHTS = ACTIONS.filter((a) => a !== 'view')
const code = (s: GridScreen, a: Action) => `${s.key}.${a}` as Permission

interface Props {
  /** The user's roles: each one's menus are listed under it. */
  roles: PickerRole[]
  /** The user's rights (actions). */
  value: ReadonlySet<Permission>
  onChange: (next: Set<Permission>) => void
  readOnly?: boolean
  /** Holds Clinic Admin: every right on every menu, nothing to tick. */
  fullAccess?: boolean
}

/**
 * User rights (13-Dec): role-wise menus with what this user may do on each — View comes from
 * the role; Create, Edit, Cancel, Print, Approve… are ticked here, for this user only.
 * A screen in two roles shows under both; ticking it once ticks it for the user.
 */
export function UserRightsGrid({ roles, value, onChange, readOnly, fullAccess }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  if (fullAccess) {
    return (
      <Alert variant="light" color="blue" icon={<IconLock />}>
        Clinic Admin has every menu and every right, so there is nothing to tick here.
      </Alert>
    )
  }
  if (!roles.length) {
    return (
      <Text c="dimmed" size="sm">
        Give the user a role first (Roles tab). Its menus are listed here to choose what the user may do on each.
      </Text>
    )
  }

  const set = (codes: Permission[], on: boolean) => {
    const next = new Set(value)
    for (const c of codes) {
      if (on) next.add(c)
      else next.delete(c)
    }
    onChange(next)
  }
  const toggleRole = (id: string) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const state = (codes: Permission[]) => {
    const n = codes.filter((c) => value.has(c)).length
    return { all: codes.length > 0 && n === codes.length, some: n > 0 && n < codes.length }
  }

  return (
    <Table.ScrollContainer minWidth={900}>
      <Table verticalSpacing={6} withRowBorders aria-label="User rights">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Role / menu</Table.Th>
            {ACTIONS.map((a) => (
              <Table.Th key={a} ta="center" w={78}>
                {ACTION_LABELS[a]}
              </Table.Th>
            ))}
            <Table.Th ta="center" w={60}>
              All
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {roles.map((role) => {
            const screens = role.menus.map((m) => SCREENS.get(m.replace(/\.view$/, ''))).filter((s): s is NonNullable<typeof s> => !!s)
            const open = !collapsed.has(role.id)
            const roleCodes = screens.flatMap((s) => s.actions.filter((a) => a !== 'view').map((a) => code(s, a)))
            const on = roleCodes.filter((c) => value.has(c)).length
            return (
              <Fragment key={role.id}>
                <Table.Tr bg="var(--app-subtle-bg)">
                  <Table.Td>
                    <UnstyledButton onClick={() => toggleRole(role.id)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${role.name}`}>
                      <Group gap={6} wrap="nowrap">
                        {open ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
                        <Text fw={700} size="sm">
                          {role.name}
                        </Text>
                        <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                          {screens.length} menus · {on} of {roleCodes.length} rights
                        </Text>
                      </Group>
                    </UnstyledButton>
                  </Table.Td>
                  <Table.Td />
                  {RIGHTS.map((a) => {
                    const codes = screens.filter((s) => s.actions.includes(a)).map((s) => code(s, a))
                    const st = state(codes)
                    return (
                      <Table.Td key={a} ta="center">
                        {codes.length > 0 && (
                          <Tooltip label={`${ACTION_LABELS[a]} on every ${role.name} menu`} openDelay={400}>
                            <Checkbox
                              size="xs"
                              variant="outline"
                              styles={{ body: { justifyContent: 'center' } }}
                              checked={st.all}
                              indeterminate={st.some}
                              disabled={readOnly}
                              onChange={() => set(codes, !st.all)}
                              aria-label={`${ACTION_LABELS[a]} on all ${role.name} menus`}
                            />
                          </Tooltip>
                        )}
                      </Table.Td>
                    )
                  })}
                  <Table.Td ta="center">
                    {roleCodes.length > 0 && (
                      <Checkbox
                        size="xs"
                        variant="outline"
                        styles={{ body: { justifyContent: 'center' } }}
                        checked={state(roleCodes).all}
                        indeterminate={state(roleCodes).some}
                        disabled={readOnly}
                        onChange={() => set(roleCodes, !state(roleCodes).all)}
                        aria-label={`All rights on ${role.name} menus`}
                      />
                    )}
                  </Table.Td>
                </Table.Tr>
                {open &&
                  screens.map((s) => {
                    const rowCodes = s.actions.filter((a) => a !== 'view').map((a) => code(s, a))
                    const rs = state(rowCodes)
                    return (
                      <Table.Tr key={`${role.id}:${s.key}`}>
                        <Table.Td pl={34}>
                          <Text size="sm">{s.label}</Text>
                          <Text size="xs" c="dimmed">
                            {s.moduleLabel}
                          </Text>
                        </Table.Td>
                        {ACTIONS.map((a) => (
                          <Table.Td key={a} ta="center">
                            {a === 'view' ? (
                              <Tooltip label={`From the ${role.name} role`} openDelay={400}>
                                <Checkbox styles={{ body: { justifyContent: 'center' } }} checked readOnly disabled aria-label={`${describePermission(code(s, a))} (from role)`} />
                              </Tooltip>
                            ) : (
                              s.actions.includes(a) && (
                                <Checkbox
                                  styles={{ body: { justifyContent: 'center' } }}
                                  checked={value.has(code(s, a))}
                                  disabled={readOnly}
                                  onChange={(e) => set([code(s, a)], e.currentTarget.checked)}
                                  aria-label={`${describePermission(code(s, a))} (${role.name})`}
                                />
                              )
                            )}
                          </Table.Td>
                        ))}
                        <Table.Td ta="center">
                          {rowCodes.length > 0 && (
                            <Checkbox
                              size="xs"
                              variant="outline"
                              styles={{ body: { justifyContent: 'center' } }}
                              checked={rs.all}
                              indeterminate={rs.some}
                              disabled={readOnly}
                              onChange={() => set(rowCodes, !rs.all)}
                              aria-label={`All rights on ${s.label} (${role.name})`}
                            />
                          )}
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
              </Fragment>
            )
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

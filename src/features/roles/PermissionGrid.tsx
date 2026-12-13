import { Checkbox, Group, Table, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react'
import { Fragment } from 'react'
import { ACTION_LABELS, describePermission, type Action, type Permission } from '@/auth/permissions'
import { ACTIONS, code, columnState, GRID, moduleCount, rowState, toggleCell, toggleModuleColumn, toggleRow } from './grid'

interface Props {
  value: ReadonlySet<Permission>
  onChange: (next: Set<Permission>) => void
  readOnly: boolean
  collapsed: ReadonlySet<string>
  onToggleModule: (module: string) => void
  /** Columns to show; the Role & Menu Configuration screen shows View only (13-Dec). */
  actions?: readonly Action[]
}

/**
 * Rows = screens grouped by module (collapsible), columns = actions.
 * Blank cell = the action does not exist on that screen.
 */
export function PermissionGrid({ value, onChange, readOnly, collapsed, onToggleModule, actions = ACTIONS }: Props) {
  const showAll = actions.length > 1
  return (
    <Table.ScrollContainer minWidth={showAll ? 760 : 420}>
      <Table verticalSpacing={6} withRowBorders aria-label={showAll ? 'Permission grid' : 'Menu grid'}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Screen</Table.Th>
            {actions.map((a) => (
              <Table.Th key={a} ta="center" w={78}>
                {ACTION_LABELS[a]}
              </Table.Th>
            ))}
            {showAll && (
              <Table.Th ta="center" w={60}>
                All
              </Table.Th>
            )}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {GRID.map((mod) => {
            const open = !collapsed.has(mod.module)
            const count = moduleCount(value, mod, actions)
            return (
              <Fragment key={mod.module}>
                <Table.Tr bg="var(--app-subtle-bg)">
                  <Table.Td>
                    <UnstyledButton onClick={() => onToggleModule(mod.module)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${mod.label}`}>
                      <Group gap={6} wrap="nowrap">
                        {open ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
                        <Text fw={700} size="sm">
                          {mod.label}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {count.on} of {count.total}
                        </Text>
                      </Group>
                    </UnstyledButton>
                  </Table.Td>
                  {actions.map((a) => {
                    const st = columnState(value, mod, a)
                    return (
                      <Table.Td key={a} ta="center">
                        {st !== 'na' && (
                          <Tooltip label={`${ACTION_LABELS[a]} on every ${mod.label} screen`} openDelay={400}>
                            <Checkbox
                              size="xs"
                              variant="outline"
                              styles={{ body: { justifyContent: 'center' } }}
                              checked={st === 'all'}
                              indeterminate={st === 'some'}
                              disabled={readOnly}
                              onChange={() => onChange(toggleModuleColumn(value, mod, a, st !== 'all'))}
                              aria-label={`${ACTION_LABELS[a]} on all ${mod.label} screens`}
                            />
                          </Tooltip>
                        )}
                      </Table.Td>
                    )
                  })}
                  {showAll && <Table.Td />}
                </Table.Tr>
                {open &&
                  mod.screens.map((s) => {
                    const rs = rowState(value, s)
                    return (
                      <Table.Tr key={s.key}>
                        <Table.Td pl={34}>
                          <Text size="sm">{s.label}</Text>
                        </Table.Td>
                        {actions.map((a: Action) => (
                          <Table.Td key={a} ta="center">
                            {s.actions.includes(a) && (
                              <Checkbox
                                styles={{ body: { justifyContent: 'center' } }}
                                checked={value.has(code(s, a))}
                                disabled={readOnly}
                                onChange={(e) => onChange(toggleCell(value, s, a, e.currentTarget.checked))}
                                aria-label={describePermission(code(s, a))}
                              />
                            )}
                          </Table.Td>
                        ))}
                        {showAll && (
                          <Table.Td ta="center">
                            <Checkbox
                              size="xs"
                              variant="outline"
                              styles={{ body: { justifyContent: 'center' } }}
                              checked={rs === 'all'}
                              indeterminate={rs === 'some'}
                              disabled={readOnly}
                              onChange={() => onChange(toggleRow(value, s, rs !== 'all'))}
                              aria-label={`All actions on ${s.label}`}
                            />
                          </Table.Td>
                        )}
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

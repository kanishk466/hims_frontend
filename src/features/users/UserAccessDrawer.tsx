import { Accordion, Alert, Badge, Button, Drawer, Group, Paper, SimpleGrid, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core'
import { IconLock, IconPencil, IconSearch, IconShieldCheck, IconShieldOff } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ACTION_LABELS } from '@/auth/permissions'
import { useCan } from '@/auth/useCan'
import { formatDateTime } from '@/lib/dates'
import type { UserSummary } from '@/types/auth'
import { TOTAL_MODULES, TOTAL_SCREENS, type UserAccess } from './access'

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Paper withBorder radius="md" p="xs">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={700} size="lg">
        {value}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
    </Paper>
  )
}

/**
 * Everything a user can open and do, module by module: which role gives each screen and which
 * rights (Create, Edit, Approve…) the user has on it. For the IT person checking access.
 */
export function UserAccessDrawer({ user, access, module, onClose }: { user: UserSummary | null; access: UserAccess | null; module?: string | null; onClose: () => void }) {
  const navigate = useNavigate()
  const canEdit = useCan('admin.users.edit')
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const modules = (access?.modules ?? [])
    .map((m) => ({ ...m, screens: m.screens.filter((x) => !s || x.label.toLowerCase().includes(s) || m.label.toLowerCase().includes(s)) }))
    .filter((m) => m.screens.length)
  return (
    <Drawer opened={!!user && !!access} onClose={onClose} position="right" size="xl" title={user ? `Access of ${user.name}` : ''}>
      {user && access && (
        <Stack gap="md">
          <div>
            <Text size="sm" c="dimmed">
              {user.designation}
              {user.username ? ` · ${user.username}` : ''} · {user.mobile}
            </Text>
            <Group gap={4} mt={6}>
              {user.roles.map((r) => (
                <Badge key={r.id} variant="light">
                  {r.name}
                </Badge>
              ))}
              {!user.roles.length && (
                <Text size="sm" c="red">
                  No role: the user can open nothing.
                </Text>
              )}
            </Group>
          </div>
          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
            <Stat label="Modules" value={`${access.modules.length} / ${TOTAL_MODULES}`} />
            <Stat label="Screens" value={`${access.screenCount} / ${TOTAL_SCREENS}`} />
            <Stat label="Rights" value={String(access.rightCount)} hint="Create, Edit, Approve…" />
            <Stat label="Discount limit" value={`${user.discountLimitPercent}%`} />
          </SimpleGrid>
          <Group gap="lg">
            <Group gap={6}>
              {user.mfaEnabled ? <IconShieldCheck size={16} color="var(--mantine-color-teal-6)" /> : <IconShieldOff size={16} color="var(--mantine-color-orange-6)" />}
              <Text size="sm">Two-step login {user.mfaEnabled ? 'on' : 'off'}</Text>
            </Group>
            <Text size="sm">Approval PIN {user.hasOverridePin ? 'set' : 'not set'}</Text>
            <Text size="sm">Last login {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'never'}</Text>
          </Group>
          {access.full && (
            <Alert variant="light" color="blue" icon={<IconLock />}>
              Clinic Admin: every screen and every right, always.
            </Alert>
          )}
          <Group justify="space-between">
            <TextInput placeholder="Find a screen" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} aria-label="Find a screen" />
            {canEdit && (
              <Button variant="light" leftSection={<IconPencil size={16} />} onClick={() => navigate(`/admin/users/${user.id}/edit`)}>
                Edit roles and rights
              </Button>
            )}
          </Group>
          <Group gap={6}>
            <Badge size="sm" color="teal">
              Allowed
            </Badge>
            <Badge size="sm" variant="outline" color="gray">
              Not allowed
            </Badge>
          </Group>
          <Accordion multiple defaultValue={module ? [module] : modules.map((m) => m.module)} variant="separated" key={`${user.id}:${module ?? ''}:${s}`}>
            {modules.map((m) => (
              <Accordion.Item key={m.module} value={m.module}>
                <Accordion.Control>
                  <Group justify="space-between" pr="sm">
                    <Text fw={600}>{m.label}</Text>
                    <Text size="sm" c="dimmed">
                      {m.screens.length} of {m.total} screens
                    </Text>
                  </Group>
                </Accordion.Control>
                <Accordion.Panel>
                  <Table verticalSpacing={6} aria-label={`${m.label} access`}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Screen</Table.Th>
                        <Table.Th>Given by role</Table.Th>
                        <Table.Th>Rights</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {m.screens.map((x) => (
                        <Table.Tr key={x.key}>
                          <Table.Td>
                            <Text size="sm">{x.label}</Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="xs" c="dimmed">
                              {x.roles.join(', ')}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Group gap={4}>
                              {x.actions.map((a) => {
                                const on = x.granted.has(a)
                                return (
                                  <Tooltip key={a} label={on ? 'Allowed' : 'Not allowed'}>
                                    <Badge size="sm" color={on ? 'teal' : 'gray'} variant={on ? 'filled' : 'outline'} style={on ? undefined : { opacity: 0.55 }}>
                                      {ACTION_LABELS[a]}
                                    </Badge>
                                  </Tooltip>
                                )
                              })}
                            </Group>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
          {!modules.length && (
            <Text c="dimmed" size="sm" ta="center">
              {s ? 'No screen matches.' : 'No screens.'}
            </Text>
          )}
        </Stack>
      )}
    </Drawer>
  )
}

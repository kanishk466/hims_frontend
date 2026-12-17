import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Menu,
  Modal,
  MultiSelect,
  Paper,
  PinInput,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconCopy, IconDots, IconEye, IconKey, IconLink, IconListDetails, IconLockOpen, IconPencil, IconPlus, IconSearch, IconShieldCheck, IconShieldOff } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { useSession, useStartPreview } from '@/auth/queries'
import { ACTION_LABELS, type Action } from '@/auth/permissions'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { inviteUrl } from '@/lib/invite'
import type { ResetLinkResult, UserStatus, UserSummary } from '@/types/auth'
import { ResetMfaModal, ResetPasswordLinkModal, type RecoveryTarget } from './AccountRecovery'
import { canDo, TOTAL_MODULES, TOTAL_SCREENS, userAccess, type UserAccess } from './access'
import { UserAccessDrawer } from './UserAccessDrawer'
import { GRID } from '../roles/grid'
import { useValueList } from '../masters/queries'
import { useCopyRights, useResendInvite, useResetUserMfa, useResetUserPasswordLink, useRoles, useSetOverridePin, useUsers } from './queries'

type StatusFilter = UserStatus | 'all'

export function UsersPage() {
  const { data: users, isPending } = useUsers()
  const { data: roles } = useRoles()
  const { data: session } = useSession()
  const resend = useResendInvite()
  const preview = useStartPreview()
  const navigate = useNavigate()
  const canEdit = useCan('admin.users.edit')
  const canPreview = useCan('admin.users.view')
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [pinModal, setPinModal] = useState<UserSummary | null>(null)
  const [copyFrom, setCopyFrom] = useState<UserSummary | null>(null)
  const { data: userDepartments } = useValueList('userDepartment')
  const deptName = (code: string | null) => (code ? (userDepartments?.find((d) => d.code === code)?.label ?? code) : null)
  // Account recovery (10-Dec).
  const resetMfa = useResetUserMfa()
  const makeLink = useResetUserPasswordLink()
  const [mfaTarget, setMfaTarget] = useState<RecoveryTarget | null>(null)
  const [linkTarget, setLinkTarget] = useState<RecoveryTarget | null>(null)
  const [link, setLink] = useState<ResetLinkResult | null>(null)
  const roleFilter = params.get('role')
  // Access overview (17-Dec): who opens which module and screen, with which rights.
  const [view, setView] = useState<'list' | 'matrix'>('list')
  const [screenFilter, setScreenFilter] = useState<string | null>(null)
  const [actionFilter, setActionFilter] = useState<string | null>(null)
  const [showing, setShowing] = useState<{ user: UserSummary; module: string | null } | null>(null)
  const access = useMemo(() => new Map((users ?? []).map((u) => [u.id, roles ? userAccess(u, roles) : null] as const)), [users, roles])
  const screenActions = GRID.flatMap((m) => m.screens).find((x) => x.key === screenFilter)?.actions ?? []

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users ?? []).filter(
      (u) =>
        (status === 'all' || u.status === status) &&
        (!roleFilter || u.roles.some((r) => r.id === roleFilter)) &&
        (!screenFilter || (access.get(u.id) && canDo(access.get(u.id)!, screenFilter, (actionFilter as Action | null) ?? null))) &&
        (!q || u.name.toLowerCase().includes(q) || u.mobile.includes(q) || u.username.includes(q) || u.designation.toLowerCase().includes(q)),
    )
  }, [users, query, status, roleFilter, screenFilter, actionFilter, access])

  const counts = useMemo(() => {
    const c = { all: 0, active: 0, invited: 0, inactive: 0 }
    for (const u of users ?? []) {
      c.all++
      c[u.status]++
    }
    return c
  }, [users])
  const live = (users ?? []).filter((u) => u.status !== 'inactive')
  const tiles = [
    { label: 'Users', value: `${counts.active} active`, hint: `${counts.invited} invited · ${counts.inactive} inactive` },
    { label: 'Roles in use', value: String(new Set(live.flatMap((u) => u.roles.map((r) => r.id))).size), hint: `${roles?.length ?? 0} roles in the clinic` },
    { label: 'Full access (Clinic Admin)', value: String(live.filter((u) => u.fullAccess).length), hint: 'Every screen and right' },
    { label: 'Two-step login on', value: `${live.filter((u) => u.mfaEnabled).length} of ${live.length}`, hint: 'Active and invited users' },
    { label: 'Never logged in', value: String(live.filter((u) => !u.lastLoginAt).length), hint: 'Check if still needed' },
  ]

  const copyInvite = (u: UserSummary) =>
    resend.mutate(u.id, {
      onSuccess: ({ inviteToken }) => {
        navigator.clipboard?.writeText(inviteUrl(inviteToken)).catch(() => undefined)
        notifications.show({ color: 'teal', message: `New invite link for ${u.name} copied. The old link no longer works.` })
      },
      onError: (e) => showApiError(e),
    })

  // This page unmounts as soon as the preview starts (the user may not see it), so await, then navigate.
  const seeAs = async (u: UserSummary) => {
    try {
      await preview.mutateAsync(u.id)
      navigate('/', { replace: true })
    } catch (e) {
      showApiError(e)
    }
  }

  return (
    <Stack gap="lg">
      <PageHeader
        title="User Registration and Right"
        actions={
          <Can permission="admin.users.create">
            <Button leftSection={<IconPlus size={16} />} onClick={() => navigate('/admin/users/new')}>
              Add user
            </Button>
          </Can>
        }
      />

      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm">
        {tiles.map((t) => (
          <Paper key={t.label} withBorder radius="md" p="sm">
            <Text size="xs" c="dimmed">
              {t.label}
            </Text>
            <Text fw={700} size="xl">
              {t.value}
            </Text>
            <Text size="xs" c="dimmed">
              {t.hint}
            </Text>
          </Paper>
        ))}
      </SimpleGrid>

      <Card withBorder radius="md" p={0}>
        <Group p="sm" gap="sm" justify="space-between">
          <Group gap="sm">
            <TextInput
              placeholder="Search name, mobile or job title"
              leftSection={<IconSearch size={16} />}
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              w={280}
              aria-label="Search users"
              autoFocus
            />
            <Select
              placeholder="All roles"
              data={(roles ?? []).map((r) => ({ value: r.id, label: r.name }))}
              value={roleFilter}
              onChange={(v) => setParams(v ? { role: v } : {})}
              clearable
              w={200}
              aria-label="Filter by role"
            />
            <Select
              placeholder="Who can open a screen…"
              data={GRID.map((m) => ({ group: m.label, items: m.screens.map((x) => ({ value: x.key, label: `${x.label}` })) }))}
              value={screenFilter}
              onChange={(v) => {
                setScreenFilter(v)
                setActionFilter(null)
              }}
              searchable
              clearable
              w={260}
              aria-label="Filter by screen"
            />
            {screenFilter && (
              <Select
                placeholder="Any right"
                data={screenActions.filter((a) => a !== 'view').map((a) => ({ value: a, label: `Can ${ACTION_LABELS[a]}` }))}
                value={actionFilter}
                onChange={setActionFilter}
                clearable
                w={160}
                aria-label="Filter by right"
              />
            )}
          </Group>
          <SegmentedControl
            value={status}
            onChange={(v) => setStatus(v as StatusFilter)}
            data={[
              { value: 'all', label: `All (${counts.all})` },
              { value: 'active', label: `Active (${counts.active})` },
              { value: 'invited', label: `Invited (${counts.invited})` },
              { value: 'inactive', label: `Inactive (${counts.inactive})` },
            ]}
            aria-label="Filter by status"
          />
        </Group>
        <Group px="sm" pb="sm" justify="space-between">
          <SegmentedControl
            size="xs"
            value={view}
            onChange={(v) => setView(v as typeof view)}
            data={[
              { value: 'list', label: 'Users' },
              { value: 'matrix', label: 'Module access matrix' },
            ]}
            aria-label="View"
          />
          {screenFilter && (
            <Text size="sm" c="dimmed">
              {rows.length} user{rows.length === 1 ? '' : 's'} can {actionFilter ? ACTION_LABELS[actionFilter as Action].toLowerCase() + ' on' : 'open'} this screen
            </Text>
          )}
        </Group>
        {view === 'matrix' ? (
          <AccessMatrix rows={rows} access={access} onOpen={(user, module) => setShowing({ user, module })} />
        ) : (
          <Table.ScrollContainer minWidth={1040}>
            <Table highlightOnHover verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Name</Table.Th>
                  <Table.Th>Roles</Table.Th>
                  <Table.Th>Access</Table.Th>
                  <Table.Th>Mobile</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Last login</Table.Th>
                  <Table.Th w={50} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {isPending && (
                  <Table.Tr>
                    <Table.Td colSpan={7}>
                      <Text c="dimmed" ta="center" py="lg">
                        Loading users…
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {!isPending && rows.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={7}>
                      <Text c="dimmed" ta="center" py="lg">
                        No users match these filters.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {rows.map((u) => {
                  const isMe = u.id === session?.user.id
                  return (
                    <Table.Tr key={u.id} style={u.status === 'inactive' ? { opacity: 0.6 } : undefined}>
                      <Table.Td>
                        <Group gap={6}>
                          <Text size="sm" fw={600}>
                            {u.name}
                          </Text>
                          {isMe && (
                            <Badge size="xs" variant="outline">
                              you
                            </Badge>
                          )}
                        </Group>
                        <Text size="xs" c="dimmed">
                          {u.designation}
                          {deptName(u.department) ? ` · ${deptName(u.department)}` : ''}
                          {u.doctor ? ` · linked to ${u.doctor.name}` : ''}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4}>
                          {u.roles.map((r) => (
                            <Badge key={r.id} size="sm" variant="light">
                              {r.name}
                            </Badge>
                          ))}
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <AccessCell a={access.get(u.id) ?? null} onOpen={() => setShowing({ user: u, module: null })} name={u.name} />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          <Text size="sm">{u.mobile}</Text>
                          <Tooltip label={u.mfaEnabled ? 'Two-step login on' : 'Two-step login off'}>
                            {u.mfaEnabled ? (
                              <IconShieldCheck size={15} color="var(--mantine-color-teal-6)" aria-label="Two-step login on" />
                            ) : (
                              <IconShieldOff size={15} color="var(--mantine-color-gray-5)" aria-label="Two-step login off" />
                            )}
                          </Tooltip>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <StatusBadge status={u.status} />
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c={u.lastLoginAt ? undefined : 'dimmed'}>
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <ActionIcon variant="subtle" color="gray" aria-label={`Actions for ${u.name}`}>
                              <IconDots size={18} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item leftSection={<IconListDetails size={16} />} onClick={() => setShowing({ user: u, module: null })}>
                              View access
                            </Menu.Item>
                            {canPreview && !isMe && u.status !== 'inactive' && (
                              <Menu.Item leftSection={<IconEye size={16} />} onClick={() => seeAs(u)}>
                                See as this user
                              </Menu.Item>
                            )}
                            {canEdit && (
                              <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => navigate(`/admin/users/${u.id}/edit`)}>
                                Edit
                              </Menu.Item>
                            )}
                            {canEdit && u.status !== 'inactive' && (
                              <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => setCopyFrom(u)}>
                                Copy rights to other users
                              </Menu.Item>
                            )}
                            {canEdit && u.status === 'invited' && (
                              <Menu.Item leftSection={<IconLink size={16} />} onClick={() => copyInvite(u)}>
                                Copy new invite link
                              </Menu.Item>
                            )}
                            {canEdit && u.status === 'active' && (
                              <Menu.Item leftSection={<IconKey size={16} />} onClick={() => setPinModal(u)}>
                                {u.hasOverridePin ? 'Change approval PIN' : 'Set approval PIN'}
                              </Menu.Item>
                            )}
                            {/* Account recovery (10-Dec): never for your own account; ask another admin. */}
                            {canEdit && u.status === 'active' && !isMe && (
                              <Menu.Item leftSection={<IconLockOpen size={16} />} onClick={() => setLinkTarget(u)}>
                                Reset password
                              </Menu.Item>
                            )}
                            {canEdit && u.status === 'active' && !isMe && u.mfaEnabled && (
                              <Menu.Item leftSection={<IconShieldOff size={16} />} color="red" onClick={() => setMfaTarget(u)}>
                                Reset two-step login
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      <UserAccessDrawer user={showing?.user ?? null} access={showing ? (access.get(showing.user.id) ?? null) : null} module={showing?.module} onClose={() => setShowing(null)} />

      <OverridePinModal user={pinModal} onClose={() => setPinModal(null)} />
      <CopyRightsModal from={copyFrom} users={users ?? []} onClose={() => setCopyFrom(null)} />
      <ResetMfaModal
        user={mfaTarget}
        pending={resetMfa.isPending}
        onClose={() => setMfaTarget(null)}
        onConfirm={(u) =>
          resetMfa.mutate(u.id, {
            onSuccess: () => {
              notifySaved(`Two-step login reset for ${u.name}. They set up the app again at their next login.`)
              setMfaTarget(null)
            },
            onError: (e) => showApiError(e),
          })
        }
      />
      <ResetPasswordLinkModal
        user={linkTarget}
        link={link}
        pending={makeLink.isPending}
        onClose={() => {
          setLinkTarget(null)
          setLink(null)
        }}
        onCreate={(u) => makeLink.mutate(u.id, { onSuccess: setLink, onError: (e) => showApiError(e) })}
      />
    </Stack>
  )
}

/** Modules, screens and rights of a user, at a glance; opens the full list. */
function AccessCell({ a, onOpen, name }: { a: UserAccess | null; onOpen: () => void; name: string }) {
  if (!a)
    return (
      <Text size="sm" c="dimmed">
        —
      </Text>
    )
  return (
    <Anchor component="button" type="button" onClick={onOpen} aria-label={`Access of ${name}`} style={{ textAlign: 'left' }} underline="never">
      <Text size="sm" c={a.screenCount ? undefined : 'red'}>
        {a.full ? 'All modules · all screens' : a.screenCount ? `${a.modules.length} module${a.modules.length === 1 ? '' : 's'} · ${a.screenCount} screens · ${a.rightCount} rights` : 'No access'}
      </Text>
      <Progress value={(a.screenCount / TOTAL_SCREENS) * 100} size="xs" mt={4} w={180} color={a.full ? 'blue' : 'teal'} />
    </Anchor>
  )
}

/** Users × modules: how many screens of each module a user opens. A cell opens that module's detail. */
function AccessMatrix({ rows, access, onOpen }: { rows: UserSummary[]; access: Map<string, UserAccess | null>; onOpen: (u: UserSummary, module: string) => void }) {
  return (
    <Table.ScrollContainer minWidth={260 + GRID.length * 110}>
      <Table withColumnBorders verticalSpacing="xs" aria-label="Module access matrix">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>User</Table.Th>
            {GRID.map((m) => (
              <Table.Th key={m.module} ta="center">
                <Text size="sm" fw={600}>
                  {m.label}
                </Text>
                <Text size="xs" c="dimmed" fw={400}>
                  {m.screens.length} screen{m.screens.length === 1 ? '' : 's'}
                </Text>
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((u) => {
            const a = access.get(u.id)
            return (
              <Table.Tr key={u.id} style={u.status === 'inactive' ? { opacity: 0.6 } : undefined}>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {u.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {u.roles.map((r) => r.name).join(', ') || 'No role'}
                  </Text>
                </Table.Td>
                {GRID.map((m) => {
                  const got = a?.modules.find((x) => x.module === m.module)
                  const n = got?.screens.length ?? 0
                  const rights = got?.screens.reduce((t, x) => t + [...x.granted].filter((g) => g !== 'view').length, 0) ?? 0
                  const share = n / m.screens.length
                  return (
                    <Table.Td
                      key={m.module}
                      ta="center"
                      style={{ background: n ? `rgba(18, 184, 134, ${0.12 + share * 0.38})` : undefined, cursor: n ? 'pointer' : undefined }}
                      onClick={() => n && onOpen(u, m.module)}
                      aria-label={`${u.name} ${m.label}: ${n} of ${m.screens.length} screens`}
                    >
                      {n ? (
                        <>
                          <Text size="sm" fw={600}>
                            {a?.full ? 'All' : `${n}/${m.screens.length}`}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {rights} rights
                          </Text>
                        </>
                      ) : (
                        <Text size="sm" c="dimmed">
                          —
                        </Text>
                      )}
                    </Table.Td>
                  )
                })}
              </Table.Tr>
            )
          })}
          {!rows.length && (
            <Table.Tr>
              <Table.Td colSpan={GRID.length + 1}>
                <Text c="dimmed" ta="center" py="lg">
                  No users match these filters.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed" p="sm">
        Each cell: screens of the module the user can open, and the rights (Create, Edit, Approve…) on them. {TOTAL_MODULES} modules, {TOTAL_SCREENS} screens in all. Click a cell for the detail.
      </Text>
    </Table.ScrollContainer>
  )
}

function OverridePinModal({ user, onClose }: { user: UserSummary | null; onClose: () => void }) {
  const [pin, setPin] = useState('')
  const setOverridePin = useSetOverridePin()
  const close = () => {
    onClose()
    setPin('')
    setOverridePin.reset()
  }
  const save = (value: string | null) =>
    setOverridePin.mutate(
      { id: user!.id, input: { pin: value } },
      {
        onSuccess: () => {
          notifySaved(value ? `PIN set for ${user!.name}.` : `${user!.name}’s PIN was cleared.`)
          close()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened={!!user} onClose={close} title={`Approval PIN · ${user?.name ?? ''}`}>
      <Stack>
        <Text size="sm" c="dimmed">
          Lets {user?.name} approve a cashier's discount above their own limit by typing this 4-digit PIN at the counter, without signing in. Meaningful only for someone who can approve discounts
          (Clinic Admin, Accounts or MD).
        </Text>
        <Group justify="center">
          <PinInput length={4} type="number" value={pin} onChange={setPin} aria-label="New PIN" autoFocus />
        </Group>
        <Group justify="space-between">
          {user?.hasOverridePin ? (
            <Button variant="subtle" color="red" onClick={() => save(null)} loading={setOverridePin.isPending}>
              Clear PIN
            </Button>
          ) : (
            <span />
          )}
          <Group>
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button onClick={() => save(pin)} disabled={pin.length !== 4} loading={setOverridePin.isPending}>
              Save PIN
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  )
}

/** "Copy rights" (13-Dec): give other users this user's roles, rights and discount limit. */
function CopyRightsModal({ from, users, onClose }: { from: UserSummary | null; users: UserSummary[]; onClose: () => void }) {
  const [to, setTo] = useState<string[]>([])
  const copy = useCopyRights()
  const close = () => {
    setTo([])
    copy.reset()
    onClose()
  }
  const options = users.filter((u) => u.id !== from?.id && u.status !== 'inactive').map((u) => ({ value: u.id, label: `${u.name} · ${u.designation}` }))
  return (
    <Modal opened={!!from} onClose={close} title={`Copy rights of ${from?.name ?? ''}`} size="lg">
      <Stack>
        <Text size="sm">
          The users you choose get the same roles ({from?.roles.map((r) => r.name).join(', ') || 'none'}), the same rights on those menus and the same discount limit ({from?.discountLimitPercent ?? 0}
          %). Their own details, login and linked doctor stay as they are.
        </Text>
        <MultiSelect label="Copy to" placeholder="Search users" data={options} value={to} onChange={setTo} searchable data-autofocus />
        {to.length > 0 && (
          <Alert variant="light" color="orange">
            This replaces the roles and rights {to.length === 1 ? 'this user has' : `these ${to.length} users have`} now.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button
            leftSection={<IconCopy size={16} />}
            disabled={!to.length}
            loading={copy.isPending}
            onClick={() =>
              copy.mutate(
                { id: from!.id, input: { toUserIds: to } },
                {
                  onSuccess: (done) => {
                    notifySaved(`Rights of ${from!.name} copied to ${done.map((u) => u.name).join(', ')}.`)
                    close()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Copy rights
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

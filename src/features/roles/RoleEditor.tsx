import { Alert, Anchor, Badge, Button, Card, Group, Menu, Paper, SegmentedControl, Stack, Switch, Text, TextInput } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import { IconCopy, IconDots, IconLock, IconRestore, IconTrash } from '@tabler/icons-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CLINIC_PERMISSIONS, type Permission } from '@/auth/permissions'
import { isView, roleMenus } from '@/auth/rights'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { RoleDetail } from '@/types/auth'
import { GRID } from './grid'
import { PermissionGrid } from './PermissionGrid'
import { useSetRoleActive, useUpdateRole } from './queries'

interface Props {
  role: RoleDetail
  onCopy: (role: RoleDetail) => void
  /** Lets the page ask before switching away from unsaved changes. */
  onDirtyChange: (dirty: boolean) => void
}

const CLINIC_MENUS = CLINIC_PERMISSIONS.filter(isView)
const VIEW_ONLY = ['view'] as const

/**
 * Name, description, who has the role, and its menus (13-Dec: a role gives menus only; what
 * each user may do on them is set per user on User Registration and Right). Remount (key) per role.
 */
export function RoleEditor({ role, onCopy, onDirtyChange }: Props) {
  const canEdit = useCan('admin.roles.edit')
  const canCreate = useCan('admin.roles.create')
  const canCancel = useCan('admin.roles.cancel')
  const update = useUpdateRole()
  const setActive = useSetRoleActive()
  const readOnly = !canEdit || role.locked || !role.active

  const [name, setName] = useState(role.name)
  const [description, setDescription] = useState(role.description)
  const initial = useMemo(() => new Set<Permission>(roleMenus(role.permissions)), [role.permissions])
  const [perms, setPerms] = useState<Set<Permission>>(() => new Set(initial))
  const [store, setStore] = useState(!!role.pharmacyStore)
  const [storeType, setStoreType] = useState<'medical' | 'general' | 'optical'>(role.storeType ?? 'medical')
  const [nameError, setNameError] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())

  const changes = useMemo(() => {
    let n = 0
    for (const p of CLINIC_MENUS) if (initial.has(p) !== perms.has(p)) n++
    return n
  }, [perms, initial])
  const dirty = changes > 0 || name.trim() !== role.name || description.trim() !== role.description || store !== !!role.pharmacyStore || storeType !== (role.storeType ?? 'medical')

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])

  const storeOnly = role.locked && canEdit && role.active
  const save = () => {
    if (!dirty || (readOnly && !storeOnly)) return
    update.mutate(
      { id: role.id, input: { name: name.trim(), description: description.trim(), permissions: [...perms], pharmacyStore: store, storeType } },
      {
        onSuccess: (r) => notifySaved(`${r.name} saved. Users get the change on their next action.`),
        onError: (e) => {
          showApiError(e)
          if (e && typeof e === 'object' && 'fieldErrors' in e) setNameError((e as { fieldErrors?: Record<string, string> }).fieldErrors?.name ?? null)
        },
      },
    )
  }
  const discard = () => {
    setName(role.name)
    setDescription(role.description)
    setPerms(new Set(initial))
    setStore(!!role.pharmacyStore)
    setStoreType(role.storeType ?? 'medical')
    setNameError(null)
  }
  useHotkeys([['mod+S', save]], [])

  const toggleModule = (m: string) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (next.has(m)) next.delete(m)
      else next.add(m)
      return next
    })
  const allCollapsed = collapsed.size === GRID.length

  return (
    <Stack gap="md">
      <Card withBorder radius="md" padding="md">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Stack gap="xs" style={{ flex: 1 }}>
            <Group gap="sm" align="flex-end">
              <TextInput
                label="Role name"
                value={name}
                onChange={(e) => {
                  setName(e.currentTarget.value)
                  setNameError(null)
                }}
                readOnly={readOnly}
                error={nameError}
                w={280}
              />
              <TextInput label="Description" value={description} onChange={(e) => setDescription(e.currentTarget.value)} readOnly={readOnly} style={{ flex: 1 }} />
            </Group>
            <Switch
              label="Runs a pharmacy store"
              description="Stock sits with this role, the counter sells from it, and other roles send their requisitions to it."
              checked={store}
              onChange={(e) => setStore(e.currentTarget.checked)}
              disabled={!canEdit || !role.active}
            />
            {store && (
              <SegmentedControl
                aria-label="Store type"
                w={420}
                value={storeType}
                onChange={(v) => setStoreType(v as 'medical' | 'general' | 'optical')}
                disabled={!canEdit || !role.active}
                data={[
                  { value: 'medical', label: 'Medical store' },
                  { value: 'general', label: 'General store' },
                  { value: 'optical', label: 'Optical store' },
                ]}
              />
            )}
            <Group gap={6}>
              {role.isSystem && (
                <Badge variant="light" color="gray">
                  Built-in
                </Badge>
              )}
              {!role.active && (
                <Badge variant="light" color="red">
                  Inactive
                </Badge>
              )}
              <Text size="sm" c="dimmed">
                {perms.size} of {CLINIC_MENUS.length} menus ·{' '}
                {role.users.length === 0
                  ? 'no users'
                  : `used by ${role.users
                      .slice(0, 4)
                      .map((u) => u.name)
                      .join(', ')}${role.users.length > 4 ? ` and ${role.users.length - 4} more` : ''}`}
              </Text>
              {role.users.length > 0 && (
                <Anchor component={Link} to={`/admin/users?role=${role.id}`} size="sm">
                  See users
                </Anchor>
              )}
            </Group>
          </Stack>
          {(canCreate || canCancel || canEdit) && (
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <Button variant="default" rightSection={<IconDots size={16} />}>
                  More
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {canCreate && (
                  <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => onCopy(role)}>
                    Copy role
                  </Menu.Item>
                )}
                {!role.isSystem && role.active && canCancel && (
                  <Menu.Item
                    leftSection={<IconTrash size={16} />}
                    color="red"
                    onClick={() => setActive.mutate({ id: role.id, active: false }, { onSuccess: () => notifySaved(`${role.name} deactivated.`), onError: (e) => showApiError(e) })}
                  >
                    Deactivate role
                  </Menu.Item>
                )}
                {!role.active && canEdit && (
                  <Menu.Item leftSection={<IconRestore size={16} />} onClick={() => setActive.mutate({ id: role.id, active: true }, { onSuccess: () => notifySaved(`${role.name} reactivated.`), onError: (e) => showApiError(e) })}>
                    Reactivate role
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </Card>

      {role.locked && (
        <Alert variant="light" color="blue" icon={<IconLock />}>
          Clinic Admin always has every menu and every right, so the clinic can never lock itself out. To make a limited admin, use <b>Copy role</b>.
        </Alert>
      )}

      <Card withBorder radius="md" p={0}>
        <Group justify="space-between" px="md" py="xs" wrap="nowrap">
          <Text size="sm" c="dimmed">
            Tick the menus (screens) this role opens. What each user may do on them (create, edit, approve…) is set per user on User Registration and Right.
          </Text>
          <Button variant="subtle" size="compact-sm" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(GRID.map((g) => g.module)))}>
            {allCollapsed ? 'Expand all' : 'Collapse all'}
          </Button>
        </Group>
        <PermissionGrid value={perms} onChange={setPerms} readOnly={readOnly} collapsed={collapsed} onToggleModule={toggleModule} actions={VIEW_ONLY} />
      </Card>

      {dirty && (!readOnly || storeOnly) && (
        <Paper
          withBorder
          shadow="md"
          radius="md"
          p="sm"
          style={{ position: 'sticky', bottom: 12, zIndex: 5, borderColor: 'var(--mantine-color-teal-4)' }}
          role="region"
          aria-label="Unsaved changes"
        >
          <Group justify="space-between">
            <Text size="sm" fw={500}>
              {changes > 0 ? `${changes} menu change${changes === 1 ? '' : 's'}` : 'Details changed'} — not saved yet
            </Text>
            <Group gap="xs">
              <Button variant="default" onClick={discard}>
                Discard
              </Button>
              <Button onClick={save} loading={update.isPending}>
                Save changes (Ctrl+S)
              </Button>
            </Group>
          </Group>
        </Paper>
      )}
    </Stack>
  )
}

import { Button, Card, Group, Modal, SimpleGrid, Text, TextInput, ThemeIcon, UnstyledButton } from '@mantine/core'
import { IconCheck, IconChevronDown, IconLayoutGrid, IconSearch, type Icon } from '@tabler/icons-react'
import { createElement, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setActiveRole, useActiveRole } from '@/auth/activeRole'
import { roleIcon } from './roleIcons'

/**
 * Top-bar role picker (13-Dec): a button with the chosen role that opens a popup of the
 * user's roles, each with its icon, and a search box. Shown only to users with two or more roles.
 */
export function RolePicker() {
  const { roles, active, userId } = useActiveRole()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  if (!roles.length || !userId) return null

  const choose = (roleId: string | null) => {
    setActiveRole(userId, roleId)
    setOpen(false)
    setQ('')
    navigate('/')
  }
  const needle = q.trim().toLowerCase()
  const shown = roles.filter((r) => !needle || r.name.toLowerCase().includes(needle))
  const showAll = !needle || 'all roles'.includes(needle)

  return (
    <>
      <Button
        variant="default"
        size="xs"
        aria-label="Working as"
        leftSection={createElement(active ? roleIcon(active.name) : IconLayoutGrid, { size: 16 })}
        rightSection={<IconChevronDown size={14} />}
        onClick={() => setOpen(true)}
        data-tour="role-picker"
        maw={220}
      >
        <Text size="xs" truncate>
          {active?.name ?? 'All roles'}
        </Text>
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title="Choose the role you are working as" size="xl">
        <TextInput placeholder="Search roles" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search roles" mb="md" data-autofocus />
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="sm">
          {showAll && <RoleCard name="All roles" icon={IconLayoutGrid} hint="Every module" selected={!active} onClick={() => choose(null)} />}
          {shown.map((r) => (
            <RoleCard
              key={r.id}
              name={r.name}
              icon={roleIcon(r.name)}
              hint={`${new Set(r.permissions.map((p) => p.split('.').slice(0, 2).join('.'))).size} screens`}
              selected={active?.id === r.id}
              onClick={() => choose(r.id)}
            />
          ))}
        </SimpleGrid>
        {!shown.length && !showAll && (
          <Text c="dimmed" ta="center" py="lg">
            No role matches “{q}”.
          </Text>
        )}
      </Modal>
    </>
  )
}

function RoleCard({ name, icon: RoleIcon, hint, selected, onClick }: { name: string; icon: Icon; hint: string; selected: boolean; onClick: () => void }) {
  return (
    <UnstyledButton onClick={onClick} aria-label={name} aria-pressed={selected}>
      <Card withBorder padding="sm" radius="md" h="100%" style={selected ? { borderColor: 'var(--mantine-primary-color-filled)', background: 'var(--mantine-primary-color-light)' } : undefined}>
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <ThemeIcon variant="light" size={40} radius="md">
            <RoleIcon size={22} />
          </ThemeIcon>
          {selected && <IconCheck size={18} color="var(--mantine-primary-color-filled)" />}
        </Group>
        <Text fw={600} size="sm" mt="xs" lineClamp={2}>
          {name}
        </Text>
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      </Card>
    </UnstyledButton>
  )
}

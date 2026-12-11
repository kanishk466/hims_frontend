import { Select } from '@mantine/core'
import { IconUserCircle } from '@tabler/icons-react'
import { useNavigate } from 'react-router-dom'
import { setActiveRole, useActiveRole } from '@/auth/activeRole'

const ALL = '__all__'

/** Top-bar role picker: shown only to users with two or more roles. */
export function RolePicker() {
  const { roles, active, userId } = useActiveRole()
  const navigate = useNavigate()
  if (!roles.length || !userId) return null
  return (
    <Select
      aria-label="Working as"
      size="xs"
      w={190}
      leftSection={<IconUserCircle size={16} />}
      data={[{ value: ALL, label: 'All roles' }, ...roles.map((r) => ({ value: r.id, label: r.name }))]}
      value={active?.id ?? ALL}
      allowDeselect={false}
      onChange={(v) => {
        setActiveRole(userId, !v || v === ALL ? null : v)
        navigate('/')
      }}
      comboboxProps={{ withinPortal: true }}
      data-tour="role-picker"
    />
  )
}

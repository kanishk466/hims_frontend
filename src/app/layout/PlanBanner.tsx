import { Paper, Text } from '@mantine/core'
import { IconAlertTriangle, IconClock, IconLock } from '@tabler/icons-react'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { formatDate } from '@/lib/dates'

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/**
 * 19-Dec (subscription phase 2): tells the clinic where its plan stands. The reminder before the
 * end date goes to admins only; grace and read-only go to everyone, since they change what the
 * whole clinic can do.
 */
export function PlanBanner() {
  const { data: session } = useSession()
  const isAdmin = useCan(['admin.users.view', 'admin.setup.view'])
  const plan = session?.plan
  if (!plan?.state || plan.state === 'active' || !plan.expiresAt) return null
  if (plan.state === 'expiring' && !isAdmin) return null

  const ends = formatDate(plan.expiresAt)
  const graceEnds = plan.graceEndsAt ? formatDate(plan.graceEndsAt) : ''
  const view = {
    expiring: { color: 'yellow', Icon: IconClock, text: `Your ${plan.name} plan ends on ${ends} (${days(plan.daysLeft ?? 0)} left). Contact Ojas1 to renew it in time.` },
    grace: {
      color: 'orange',
      Icon: IconAlertTriangle,
      text: `Your ${plan.name} plan ended on ${ends}. Everything works until ${graceEnds} (${days(plan.daysLeft ?? 0)}); after that the app becomes read-only. Contact Ojas1 to renew.`,
    },
    readOnly: { color: 'red', Icon: IconLock, text: `Read-only: your ${plan.name} plan ended on ${ends}. You can view and print, but not add or change anything. Contact Ojas1 to renew.` },
  }[plan.state]

  return (
    <Paper
      bg={`var(--mantine-color-${view.color}-light)`}
      px="md"
      py={8}
      radius={0}
      role={plan.state === 'readOnly' ? 'alert' : 'status'}
      aria-label="Plan status"
      style={{
        borderBottom: `1px solid var(--mantine-color-${view.color}-4)`,
        margin: 'calc(var(--mantine-spacing-lg) * -1) calc(var(--mantine-spacing-lg) * -1) var(--mantine-spacing-lg)',
        display: 'flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <view.Icon size={18} color={`var(--mantine-color-${view.color}-8)`} style={{ flexShrink: 0 }} />
      <Text size="sm" c={`${view.color}.9`}>
        {view.text}
      </Text>
    </Paper>
  )
}

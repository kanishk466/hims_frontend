import { Alert, Badge, Card, Group, List, Loader, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconCheck, IconLock } from '@tabler/icons-react'
import { useSearchParams } from 'react-router-dom'
import { ALL_MENU_ITEMS, itemPermissions } from '@/app/menu'
import { useSession } from '@/auth/queries'
import { formatINR } from '@/lib/money'
import { featureOfPermission } from '@/types/plans'
import { usePlans } from './queries'

/**
 * Upgrade (18-Dec): where a locked menu item leads. Says what the screen needs and which plans
 * have it, next to the clinic's current plan. Upgrading is done by Ojas1 (Platform → Clinics).
 */
export function UpgradePage() {
  const [params] = useSearchParams()
  const { data: session } = useSession()
  const { data, isPending } = usePlans()
  const item = ALL_MENU_ITEMS.find((i) => i.key === params.get('screen'))
  const needed = item ? itemPermissions(item).map(featureOfPermission).find(Boolean) : null
  const current = session?.plan
  if (isPending) return <Loader />
  if (!data) return <Alert color="red">Could not load the plans.</Alert>
  const label = (k: string) => data.features.find((f) => f.key === k)?.label ?? k
  const plans = data.plans.filter((p) => p.key !== 'trial')
  // Features the clinic has on top of its plan (session features = plan + add-ons).
  const ownPlan = data.plans.find((p) => p.key === current?.key)
  const addOns = (current?.features ?? []).filter((f) => !ownPlan?.features.includes(f))

  return (
    <Stack maw={1100}>
      <Group gap="sm">
        <ThemeIcon variant="light" color="orange" size="lg">
          <IconLock size={18} />
        </ThemeIcon>
        <Title order={2}>{item ? `${item.label} is not in your plan` : 'Upgrade your plan'}</Title>
      </Group>
      <Text c="dimmed">
        {current ? `Your clinic is on the ${current.name} plan.` : ''} {needed ? `${label(needed)} comes with the plans marked below.` : ''} To upgrade, tell your Ojas1 contact which plan you want; it
        is switched on the same day and nothing you have entered is lost.
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
        {plans.map((p) => {
          const isCurrent = p.key === current?.key
          const has = needed ? p.features.includes(needed) : false
          return (
            <Card key={p.key} withBorder radius="md" style={has ? { borderColor: 'var(--mantine-color-teal-6)', borderWidth: 2 } : undefined}>
              <Group justify="space-between" mb={4}>
                <Text fw={700}>{p.name}</Text>
                {isCurrent ? <Badge color="gray">Your plan</Badge> : has ? <Badge color="teal">Has {item?.label ?? 'it'}</Badge> : null}
              </Group>
              <Text size="xl" fw={700}>
                {p.pricePaise ? formatINR(p.pricePaise) : 'Custom'}
                {p.pricePaise ? (
                  <Text span size="sm" c="dimmed" fw={400}>
                    {' '}
                    / month + GST
                  </Text>
                ) : null}
              </Text>
              <Text size="sm" c="dimmed" mb="sm">
                {p.description}
              </Text>
              <List size="sm" spacing={4} icon={<IconCheck size={14} color="var(--mantine-color-teal-6)" />}>
                <List.Item>OPD, billing, masters, basic reports</List.Item>
                {p.features.map((f) => (
                  <List.Item key={f} fw={f === needed ? 700 : undefined}>
                    {label(f)}
                  </List.Item>
                ))}
                {isCurrent &&
                  addOns.map((f) => (
                    <List.Item key={f}>
                      {label(f)}{' '}
                      <Badge size="xs" variant="light">
                        add-on
                      </Badge>
                    </List.Item>
                  ))}
                <List.Item>{(isCurrent ? current?.maxUsers : p.maxUsers) ? `Up to ${isCurrent ? current?.maxUsers : p.maxUsers} users` : 'No user limit'}</List.Item>
              </List>
            </Card>
          )
        })}
      </SimpleGrid>
    </Stack>
  )
}

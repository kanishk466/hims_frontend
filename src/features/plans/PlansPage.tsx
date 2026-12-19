import { Alert, Badge, Button, Card, Checkbox, Group, Loader, Modal, NumberInput, SimpleGrid, Stack, Switch, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconPencil } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import type { PlanFeatureInfo, PlanInfo, PlanInput } from '@/types/plans'
import { useAllPlans, useUpdatePlan } from './queries'

/** Platform → Plans (18-Dec): the subscription plans every clinic is on, and what each unlocks. */
export function PlansPage() {
  const { data, isPending, error } = useAllPlans()
  const canEdit = useCan('platform.clinics.edit')
  const [editing, setEditing] = useState<PlanInfo | null>(null)
  if (isPending) return <Loader />
  if (error || !data) return <Alert color="red">Could not load the plans.</Alert>
  const label = (k: string) => data.features.find((f) => f.key === k)?.label ?? k

  return (
    <Stack>
      <PageHeader title="Plans" />
      <Text size="sm" c="dimmed">
        A clinic can use only what its plan unlocks, whatever its users&apos; rights. OPD, billing, masters, admin and basic reports come with every plan. A change applies to every clinic on the plan
        at once.
      </Text>
      <Card withBorder p={0}>
        <Table.ScrollContainer minWidth={900}>
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Plan</Table.Th>
                <Table.Th ta="right">Price / month</Table.Th>
                <Table.Th>Unlocks</Table.Th>
                <Table.Th ta="right">Users</Table.Th>
                <Table.Th ta="right">Grace</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.plans.map((p) => (
                <Table.Tr key={p.key} opacity={p.active ? 1 : 0.55}>
                  <Table.Td>
                    <Group gap="xs">
                      <Text fw={600}>{p.name}</Text>
                      {!p.active && <Badge color="gray">Inactive</Badge>}
                    </Group>
                    <Text size="xs" c="dimmed">
                      {p.description}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right">{p.pricePaise ? formatINR(p.pricePaise) : <Text c="dimmed">Custom / free</Text>}</Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      {p.features.length ? (
                        p.features.map((f) => (
                          <Badge key={f} variant="light" size="sm">
                            {label(f)}
                          </Badge>
                        ))
                      ) : (
                        <Text size="sm" c="dimmed">
                          Core only (OPD, billing, basic reports)
                        </Text>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td ta="right">{p.maxUsers ?? 'No limit'}</Table.Td>
                  <Table.Td ta="right">{p.graceDays ?? 15} days</Table.Td>
                  <Table.Td>
                    {canEdit && (
                      <Button size="xs" variant="subtle" leftSection={<IconPencil size={14} />} onClick={() => setEditing(p)}>
                        Edit
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {editing && <PlanEditModal plan={editing} features={data.features} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

function PlanEditModal({ plan, features, onClose }: { plan: PlanInfo; features: PlanFeatureInfo[]; onClose: () => void }) {
  const update = useUpdatePlan()
  const [form, setForm] = useState<PlanInput>({
    name: plan.name,
    description: plan.description,
    pricePaise: plan.pricePaise,
    features: plan.features,
    maxUsers: plan.maxUsers,
    graceDays: plan.graceDays ?? 15,
    active: plan.active,
  })
  const set = (patch: Partial<PlanInput>) => setForm((f) => ({ ...f, ...patch }))
  const save = () =>
    update.mutate(
      { key: plan.key, input: form },
      {
        onSuccess: () => {
          notifySaved(`${form.name} plan saved.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={`Edit plan: ${plan.name}`} size="lg">
      <Stack>
        <Group grow>
          <TextInput label="Name" value={form.name} onChange={(e) => set({ name: e.currentTarget.value })} />
          <MoneyInput label="Price per month" description="0 = custom or free" value={form.pricePaise} onChange={(v) => set({ pricePaise: v ?? 0 })} />
        </Group>
        <Textarea label="Description" autosize minRows={2} value={form.description} onChange={(e) => set({ description: e.currentTarget.value })} />
        <Checkbox.Group label="Unlocks" description="OPD, billing, masters, admin and basic reports come with every plan." value={form.features} onChange={(v) => set({ features: v })}>
          <SimpleGrid cols={2} mt="xs" spacing="xs">
            {features.map((f) => (
              <Checkbox key={f.key} value={f.key} label={f.label} />
            ))}
          </SimpleGrid>
        </Checkbox.Group>
        <Group grow align="flex-end">
          <NumberInput
            label="User limit"
            description="Active and invited users; empty = no limit"
            min={1}
            allowDecimal={false}
            value={form.maxUsers ?? ''}
            onChange={(v) => set({ maxUsers: v === '' ? null : Number(v) })}
          />
          <NumberInput
            label="Grace days"
            description="After the end date, before read-only"
            min={0}
            max={90}
            allowDecimal={false}
            value={form.graceDays ?? 15}
            onChange={(v) => set({ graceDays: v === '' ? 0 : Number(v) })}
          />
          <Switch label="Clinics can be put on this plan" checked={form.active} onChange={(e) => set({ active: e.currentTarget.checked })} />
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={update.isPending} onClick={save}>
            Save plan
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

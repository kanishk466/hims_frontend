import { ActionIcon, Badge, Button, Chip, ColorSwatch, Group, Loader, Stack, Text, TextInput, Title, Tooltip } from '@mantine/core'
import { IconPlus, IconX } from '@tabler/icons-react'
import { useState, useRef } from 'react'
import { useCan } from '@/auth/useCan'
import { showApiError } from '@/lib/apiErrors'
import { COMMON_DEPARTMENTS, type Department } from '@/types/masters'
import { useDepartments, useSaveDepartment, useSetDepartmentActive } from '../masters/queries'
import { StepFooter } from './StepFooter'

/** Wizard step 2: tick common departments, or type your own. */
export function DepartmentsStep({ onNext }: { onNext: () => void }) {
  const { data: all } = useDepartments(true)
  const save = useSaveDepartment()
  const setActive = useSetDepartmentActive()
  const canCreate = useCan('masters.departments.create')
  const canRemove = useCan('masters.departments.cancel')
  const [custom, setCustom] = useState('')
  const [customError, setCustomError] = useState<string | null>(null)
  // BUG-015: ticks apply locally at once and are saved one after the other, so two chips
  // ticked quickly both reach the server (the second used to be swallowed while the first saved).
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  if (!all) return <Loader />
  const byName = new Map(all.map((d) => [d.name.toLowerCase(), d]))
  const activeLower = new Set(all.filter((d) => d.active).map((d) => d.name.toLowerCase()))
  for (const [name, on] of Object.entries(pending)) {
    if (on) activeLower.add(name)
    else activeLower.delete(name)
  }
  const active = all.filter((d) => activeLower.has(d.name.toLowerCase()))
  const isActive = (name: string) => activeLower.has(name.toLowerCase())
  const setPendingActive = (name: string, active: boolean) => setPending((x) => ({ ...x, [name.toLowerCase()]: active }))
  const enqueue = (run: () => Promise<unknown>) => {
    queue.current = queue.current.then(run).catch((e) => showApiError(e))
  }

  const add = (name: string, type: Department['type'] = 'clinical', queueColor = 'teal', casualty?: boolean) =>
    enqueue(() => save.mutateAsync({ input: { name, type, queueColor, ...(casualty ? { casualty: true } : {}) } }))

  const remove = (d: Department) => enqueue(() => setActive.mutateAsync({ id: d.id, active: false }))

  const toggleTemplate = (t: (typeof COMMON_DEPARTMENTS)[number]) => {
    if (isActive(t.name)) {
      if (!canRemove) return
      const existing = byName.get(t.name.toLowerCase())
      setPendingActive(t.name, false)
      if (existing) remove(existing)
    } else if (canCreate) {
      setPendingActive(t.name, true)
      add(t.name, t.type, t.queueColor, t.casualty)
    }
  }

  const addCustom = () => {
    const name = custom.trim()
    if (name.length < 2) return setCustomError('Enter a department name')
    if (isActive(name)) return setCustomError(`${name} is already added`)
    setCustomError(null)
    setPendingActive(name, true)
    enqueue(async () => {
      await save.mutateAsync({ input: { name, type: 'clinical', queueColor: 'teal' } })
      setCustom('')
    })
  }

  const templateNames = new Set(COMMON_DEPARTMENTS.map((t) => t.name.toLowerCase()))
  const customActive = active.filter((d) => !templateNames.has(d.name.toLowerCase()))

  return (
    <Stack gap="lg">
      <div>
        <Title order={3} fz="h4">
          Departments
        </Title>
        <Text c="dimmed" size="sm">
          Tick the departments that run an OPD. Doctors are added to these in the next step.
        </Text>
      </div>

      <Stack gap="xs">
        <Group justify="space-between">
          <Text fw={600} size="sm">
            Common departments
          </Text>
          <Badge variant="light" color={active.length ? 'teal' : 'gray'}>
            {active.length} selected
          </Badge>
        </Group>
        <Group gap={8}>
          {COMMON_DEPARTMENTS.map((t) => {
            const checked = isActive(t.name)
            return (
              <Chip key={t.code} checked={checked} onChange={() => toggleTemplate(t)} disabled={checked ? !canRemove : !canCreate} variant="outline">
                {t.name}
              </Chip>
            )
          })}
        </Group>
      </Stack>

      {canCreate && (
        <Stack gap={6}>
          <Text fw={600} size="sm">
            Another department
          </Text>
          <Group align="flex-start" gap="xs">
            <TextInput
              placeholder="e.g. Diabetology"
              value={custom}
              onChange={(e) => setCustom(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addCustom()
                }
              }}
              error={customError}
              w={280}
              aria-label="New department name"
            />
            <Button variant="light" leftSection={<IconPlus size={16} />} onClick={addCustom} loading={save.isPending}>
              Add
            </Button>
          </Group>
          {customActive.length > 0 && (
            <Group gap={8}>
              {customActive.map((d) => (
                <Badge key={d.id} size="lg" variant="outline" color="gray" leftSection={<ColorSwatch color={`var(--mantine-color-${d.queueColor}-5)`} size={10} />}
                  rightSection={
                    canRemove && (
                      <Tooltip label={`Remove ${d.name}`}>
                        <ActionIcon size="xs" variant="transparent" color="gray" onClick={() => remove(d)} aria-label={`Remove ${d.name}`}>
                          <IconX size={12} />
                        </ActionIcon>
                      </Tooltip>
                    )
                  }
                  styles={{ label: { textTransform: 'none' } }}
                >
                  {d.name}
                </Badge>
              ))}
            </Group>
          )}
        </Stack>
      )}

      <StepFooter
        canEdit
        submit={false}
        onContinue={onNext}
        continueDisabled={active.length === 0}
        hint={active.length === 0 ? 'Pick at least one department to continue.' : 'Saved as you tick. Queue colours and codes can be changed in Masters → Departments.'}
      />
    </Stack>
  )
}

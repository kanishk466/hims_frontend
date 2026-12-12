import { Alert, Button, Group, Select, Stack, Table, Text } from '@mantine/core'
import { IconArrowRight, IconBuildingWarehouse } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { useLegacyLocations, useLocations, useMoveLegacyLocation, useStores } from './queries'

/**
 * Role-wise stores (12-Dec):
 *  - no role runs a store yet → say where to set one up;
 *  - departments still holding stock from before → the Clinic Admin moves each to a role.
 */
export function StoreSetupNotes() {
  const { data: stores, isSuccess } = useStores()
  const canMove = useCan('admin.roles.edit')
  return (
    <Stack gap="sm">
      {isSuccess && !stores?.length && (
        <Alert color="orange" variant="light" icon={<IconBuildingWarehouse />} title="No pharmacy store yet">
          Stores are roles now. Open{' '}
          <Text component={Link} to="/admin/roles" c="teal.8" fw={600} span>
            Roles &amp; permissions
          </Text>
          , pick the role that runs the pharmacy (for example Pharmacist) and turn on “Runs a pharmacy store”.
        </Alert>
      )}
      {canMove && <LegacyMove />}
    </Stack>
  )
}

function LegacyMove() {
  const { data: rows } = useLegacyLocations(true)
  const { data: roles } = useLocations()
  const move = useMoveLegacyLocation()
  const [pick, setPick] = useState<Record<string, string | null>>({})
  if (!rows?.length) return null
  return (
    <Alert color="blue" variant="light" title="Move old department stock to roles">
      <Text size="sm" mb="xs">
        Pharmacy stock now sits with roles, not departments. These departments still hold stock or history from before. Choose the role that takes over each one; its stock, requisitions and history move together.
      </Text>
      <Table verticalSpacing={6} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Department</Table.Th>
            <Table.Th>Stock left</Table.Th>
            <Table.Th>Open requisitions</Table.Th>
            <Table.Th>Move to role</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td fw={500}>{r.name}</Table.Td>
              <Table.Td>{r.batches ? `${r.stockQty} in ${r.batches} batch${r.batches === 1 ? '' : 'es'}` : 'none (history only)'}</Table.Td>
              <Table.Td>{r.openRequisitions}</Table.Td>
              <Table.Td>
                <Select
                  aria-label={`Role for ${r.name}`}
                  size="xs"
                  w={220}
                  searchable
                  data={(roles ?? []).map((l) => ({ value: l.id, label: `${l.name}${l.type === 'pharmacy' ? ' (store)' : ''}` }))}
                  value={pick[r.id] ?? null}
                  onChange={(v) => setPick((p) => ({ ...p, [r.id]: v }))}
                />
              </Table.Td>
              <Table.Td>
                <Group justify="flex-end">
                  <Button
                    size="xs"
                    rightSection={<IconArrowRight size={14} />}
                    disabled={!pick[r.id]}
                    loading={move.isPending && move.variables?.departmentId === r.id}
                    onClick={() =>
                      move.mutate(
                        { departmentId: r.id, roleId: pick[r.id]! },
                        { onSuccess: () => notifySaved(`${r.name} moved to ${roles?.find((l) => l.id === pick[r.id])?.name ?? 'the role'}.`), onError: (e) => showApiError(e) },
                      )
                    }
                  >
                    Move
                  </Button>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Alert>
  )
}

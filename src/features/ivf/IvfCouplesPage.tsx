import { Badge, Button, Card, Group, SegmentedControl, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconPlus, IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { PageHeader } from '@/components/PageHeader'
import { formatDay } from '@/lib/dates'
import { CYCLE_STATUS_COLORS } from '@/types/ivf'
import { CoupleFormModal } from './CoupleFormModal'
import { useCouples } from './queries'

/** IVF couples (21-Dec): every couple with its Couple ID, IVF No., package and open cycle. */
export function IvfCouplesPage() {
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const [status, setStatus] = useState('all')
  const { data } = useCouples({ q: debounced, ...(status !== 'all' ? { status } : {}) })
  const [adding, setAdding] = useState(false)
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader
        title="IVF couples"
        actions={
          <Can permission="ivf.couples.create">
            <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
              Register couple
            </Button>
          </Can>
        }
      />
      <Card withBorder radius="md" p={0}>
        <Group p="sm">
          <TextInput
            placeholder="Couple ID, IVF No., name, UHID, mobile"
            leftSection={<IconSearch size={16} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
            w={320}
            aria-label="Find a couple"
          />
          <SegmentedControl
            value={status}
            onChange={setStatus}
            data={[
              { value: 'all', label: 'All' },
              { value: 'registered', label: 'Registered' },
              { value: 'enrolled', label: 'Enrolled' },
            ]}
            aria-label="Status"
          />
        </Group>
        <Table.ScrollContainer minWidth={900}>
          <Table highlightOnHover verticalSpacing={6} fz="sm" aria-label="IVF couples">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Couple ID</Table.Th>
                <Table.Th>IVF No.</Table.Th>
                <Table.Th>Female partner</Table.Th>
                <Table.Th>Male partner</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Package</Table.Th>
                <Table.Th>Open cycle</Table.Th>
                <Table.Th>Registered</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!data?.length && (
                <Table.Tr>
                  <Table.Td colSpan={8}>
                    <Text c="dimmed" ta="center" py="md">
                      No couples yet.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.map((c) => (
                <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/ivf/couples/${c.id}`)}>
                  <Table.Td ff="monospace">{c.coupleNo}</Table.Td>
                  <Table.Td ff="monospace">
                    {c.ivfNo ?? (
                      <Badge variant="light" color="gray">
                        Not enrolled
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{c.female.name}</Text>
                    <Text size="xs" c="dimmed">
                      {c.female.uhid} · {c.female.ageText}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{c.male.name}</Text>
                    <Text size="xs" c="dimmed">
                      {c.male.uhid} · {c.male.ageText}
                    </Text>
                  </Table.Td>
                  <Table.Td>{c.doctorName || '—'}</Table.Td>
                  <Table.Td>{c.packageName || '—'}</Table.Td>
                  <Table.Td>
                    {c.openCycle ? (
                      <Badge variant="light" color={CYCLE_STATUS_COLORS[c.openCycle.status]}>
                        {c.openCycle.cycleNo.split('/').pop()} · {c.openCycle.statusLabel}
                      </Badge>
                    ) : (
                      <Text size="xs" c="dimmed">
                        {c.cycles ? `${c.cycles} cycle${c.cycles === 1 ? '' : 's'}` : '—'}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>{formatDay(c.createdAt.slice(0, 10))}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {adding && <CoupleFormModal onClose={() => setAdding(false)} onSaved={(c) => nav(`/ivf/couples/${c.id}`)} />}
    </Stack>
  )
}

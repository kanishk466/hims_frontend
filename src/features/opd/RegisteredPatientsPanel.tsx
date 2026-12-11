import { ActionIcon, Button, Card, Group, Pagination, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { IconEdit, IconUsersPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { formatDateTime, todayIST } from '@/lib/dates'
import { patientAgeSex } from './format'
import { useRegisteredPatients } from './queries'

const ymd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : null
const PAGE = 25

/** App modifications (11-Dec): registered patients, filtered by UHID, name, contact and registration date. */
export function RegisteredPatientsPanel() {
  const navigate = useNavigate()
  const [uhid, setUhid] = useState('')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [filters] = useDebouncedValue({ uhid: uhid.trim() || undefined, name: name.trim() || undefined, mobile: mobile.trim() || undefined, from: from ?? undefined, to: to ?? undefined }, 300)
  const { data, isFetching } = useRegisteredPatients({ ...filters, page, pageSize: PAGE })
  const set = (fn: (v: string) => void) => (ev: React.ChangeEvent<HTMLInputElement>) => {
    fn(ev.currentTarget.value)
    setPage(1)
  }
  const clear = () => {
    setUhid('')
    setName('')
    setMobile('')
    setFrom(null)
    setTo(null)
    setPage(1)
  }
  const total = data?.total ?? 0

  return (
    <Stack gap="md">
      <Card withBorder radius="md">
        <Group align="flex-end" gap="sm" wrap="wrap">
          <TextInput label="UHID" value={uhid} onChange={set(setUhid)} w={170} />
          <TextInput label="Name" value={name} onChange={set(setName)} w={200} />
          <TextInput label="Contact" inputMode="numeric" value={mobile} onChange={set(setMobile)} w={150} />
          <DatePickerInput label="Registered from" valueFormat="DD-MM-YYYY" clearable w={160} value={from} onChange={(d) => (setFrom(ymd(d)), setPage(1))} maxDate={to ?? todayIST()} />
          <DatePickerInput
            label="To"
            valueFormat="DD-MM-YYYY"
            clearable
            w={160}
            value={to}
            onChange={(d) => (setTo(ymd(d)), setPage(1))}
            minDate={from ?? undefined}
            maxDate={todayIST()}
          />
          <Button variant="subtle" color="gray" onClick={clear}>
            Clear
          </Button>
        </Group>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Group justify="space-between" p="sm">
          <Text fw={600}>Registered patients</Text>
          <Text size="sm" c="dimmed">
            {isFetching ? 'Loading…' : `${total} patient${total === 1 ? '' : 's'}`}
          </Text>
        </Group>
        <Table highlightOnHover verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>UHID</Table.Th>
              <Table.Th>Name</Table.Th>
              <Table.Th>Age / sex</Table.Th>
              <Table.Th>Contact</Table.Th>
              <Table.Th>Panel</Table.Th>
              <Table.Th>Registered</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(data?.rows ?? []).map((p) => (
              <Table.Tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/opd/patients/${p.id}`)}>
                <Table.Td>
                  <Text size="sm" ff="monospace">
                    {p.uhid}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {p.name}
                  </Text>
                </Table.Td>
                <Table.Td>{patientAgeSex(p)}</Table.Td>
                <Table.Td>{p.mobile}</Table.Td>
                <Table.Td>
                  {p.panelName ?? (
                    <Text span size="sm" c="dimmed">
                      Cash
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{p.registeredAt ? formatDateTime(p.registeredAt) : '—'}</Table.Td>
                <Table.Td onClick={(ev) => ev.stopPropagation()}>
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    <Can permission="opd.registration.edit">
                      <Tooltip label="Edit">
                        <ActionIcon variant="subtle" aria-label={`Edit ${p.name}`} onClick={() => navigate(`/opd/patients/${p.id}/edit`)}>
                          <IconEdit size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Can>
                    <Can permission="opd.registration.create">
                      <Tooltip label="Register a family member (same mobile)">
                        <ActionIcon variant="subtle" aria-label={`Register family member of ${p.name}`} onClick={() => navigate(`/opd/registration?familyOf=${p.id}`)}>
                          <IconUsersPlus size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Can>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
            {!data?.rows.length && (
              <Table.Tr>
                <Table.Td colSpan={7}>
                  <Text size="sm" c="dimmed" ta="center" py="md">
                    No registered patient matches.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
        {total > PAGE && (
          <Group justify="center" p="sm">
            <Pagination total={Math.ceil(total / PAGE)} value={page} onChange={setPage} size="sm" />
          </Group>
        )}
      </Card>
    </Stack>
  )
}

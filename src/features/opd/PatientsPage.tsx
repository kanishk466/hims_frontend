import { Button, Card, Group, Stack, Table, Text } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { formatDay } from '@/lib/dates'
import type { Patient, PatientBrief } from '@/types/opd'
import { patientAgeSex } from './format'
import { PatientPicker } from './PatientPicker'
import { usePatientSearch, useRegisteredPatients } from './queries'
import { RegisteredModal } from './RegisteredModal'

const ymd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : null

/** OPD Spec screens 1–2: find a patient (App modifications, 11-Dec: visit-date filters, smaller search). */
export function PatientsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [registered, setRegistered] = useState<Patient | null>(() => (location.state as { registered?: Patient } | null)?.registered ?? null)
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const filtered = !!(from || to)
  const { data: recent } = usePatientSearch('')
  const { data: inRange, isFetching } = useRegisteredPatients({ visitFrom: from ?? undefined, visitTo: to ?? undefined, pageSize: 100 }, !!(from || to))
  const rows: PatientBrief[] = filtered ? (inRange?.rows ?? []) : (recent ?? []).slice(0, 12)

  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
    // Only on mount: this consumes router state exactly once, not whenever it's re-read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Stack gap="lg">
      {/* Client change (09-Dec): registration has its own menu (Patient Registration); this screen only finds patients. */}
      <PageHeader title="Patient History" subtitle="Search a patient by UHID, mobile, name or ABHA, or list the patients seen between two visit dates." />
      <Card withBorder radius="md">
        <Group align="flex-end" gap="sm" wrap="wrap">
          <div style={{ width: 340, maxWidth: '100%' }}>
            <Text size="sm" fw={500} mb={4}>
              Search patient
            </Text>
            <PatientPicker autoFocus onPick={(p) => navigate(`/opd/patients/${p.id}`)} />
          </div>
          <DatePickerInput label="Visit date from" valueFormat="DD-MM-YYYY" clearable w={170} value={from} onChange={(d) => setFrom(ymd(d))} maxDate={to ?? undefined} />
          <DatePickerInput label="Visit date to" valueFormat="DD-MM-YYYY" clearable w={170} value={to} onChange={(d) => setTo(ymd(d))} minDate={from ?? undefined} />
          {filtered && (
            <Button
              variant="subtle"
              color="gray"
              onClick={() => {
                setFrom(null)
                setTo(null)
              }}
            >
              Clear dates
            </Button>
          )}
        </Group>
      </Card>
      <Card withBorder radius="md" p={0}>
        <Group justify="space-between" p="sm">
          <Text fw={600}>{filtered ? `Patients with a visit ${from ? `from ${formatDay(from)}` : ''} ${to ? `to ${formatDay(to)}` : ''}` : 'Recent patients'}</Text>
          {filtered && (
            <Text size="sm" c="dimmed">
              {isFetching ? 'Loading…' : `${inRange?.total ?? 0} patient${inRange?.total === 1 ? '' : 's'}`}
            </Text>
          )}
        </Group>
        <Table highlightOnHover verticalSpacing={8}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>UHID</Table.Th>
              <Table.Th>Name</Table.Th>
              <Table.Th>Age / sex</Table.Th>
              <Table.Th>Mobile</Table.Th>
              <Table.Th>Last visit</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((p) => (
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
                <Table.Td>{p.lastVisitDate ? formatDay(p.lastVisitDate) : '—'}</Table.Td>
              </Table.Tr>
            ))}
            {!rows.length && (
              <Table.Tr>
                <Table.Td colSpan={5}>
                  <Text size="sm" c="dimmed" ta="center" py="md">
                    {filtered ? 'No patient had a visit in these dates.' : 'No recent patients.'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      <RegisteredModal patient={registered} onClose={() => setRegistered(null)} />
    </Stack>
  )
}

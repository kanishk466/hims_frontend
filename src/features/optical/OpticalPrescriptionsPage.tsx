import { ActionIcon, Badge, Card, Group, Stack, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconEdit, IconPrinter, IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { rxSummary } from '@/features/eye/eyeLib'
import { DateRange } from '@/features/pharmacy/shared'
import { formatDay, todayIST } from '@/lib/dates'
import type { PrescriptionRow } from '@/types/optical'
import { RxVersionModal } from './OpticalBookingPage'
import { StatusBadge } from './OrderDrawer'
import { glassRxPrintPath } from './opticalLib'
import { useOpticalPrescriptions, useRxVersions } from './queries'

/**
 * Glass prescription reprint (21-Dec): every spectacle prescription written in a period. The
 * optical staff may change one before printing; the change is a new version under their name,
 * the doctor's original and every earlier version kept.
 */
export function OpticalPrescriptionsPage() {
  const today = todayIST()
  const [range, setRange] = useState({ from: today, to: today })
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const { data } = useOpticalPrescriptions({ ...range, q: debounced })
  const [editing, setEditing] = useState<PrescriptionRow | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const canEdit = useCan('optical.prescriptions.edit')
  const canPrint = useCan(['optical.prescriptions.print', 'eye.glassRx.print'])
  return (
    <Stack gap="lg">
      <PageHeader title="Glass prescription reprint" />
      <Card withBorder radius="md" p={0}>
        <Group p="sm" align="flex-end">
          <DateRange from={range.from} to={range.to} onChange={setRange} />
          <TextInput label="Find" placeholder="Name, UHID, mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={240} />
        </Group>
        <Table.ScrollContainer minWidth={900}>
          <Table verticalSpacing={6} fz="sm" highlightOnHover aria-label="Glass prescriptions">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Patient</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Prescription (latest)</Table.Th>
                <Table.Th>Version</Table.Th>
                <Table.Th>Orders</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!data?.length && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text c="dimmed" ta="center" py="md">
                      No spectacle prescriptions in this period.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.map((r) => (
                <Row
                  key={r.visitId}
                  r={r}
                  expanded={expanded === r.visitId}
                  onExpand={() => setExpanded(expanded === r.visitId ? null : r.visitId)}
                  canEdit={canEdit}
                  canPrint={canPrint}
                  onEdit={() => setEditing(r)}
                />
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {editing && <RxVersionModal row={editing} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

function Row({ r, expanded, onExpand, canEdit, canPrint, onEdit }: { r: PrescriptionRow; expanded: boolean; onExpand: () => void; canEdit: boolean; canPrint: boolean; onEdit: () => void }) {
  return (
    <>
      <Table.Tr>
        <Table.Td>
          {formatDay(r.visitDate)}
          <Text size="xs" c="dimmed">
            {r.visitNo}
          </Text>
        </Table.Td>
        <Table.Td>
          <Text size="sm">{r.patient.name}</Text>
          <Text size="xs" c="dimmed">
            {r.patient.uhid} · {r.patient.ageText} / {r.patient.gender}
          </Text>
        </Table.Td>
        <Table.Td>{r.doctorName}</Table.Td>
        <Table.Td>
          <Text size="sm" ff="monospace">
            {rxSummary(r.latest.rx)}
          </Text>
          {r.latest.rx.lensType && (
            <Text size="xs" c="dimmed">
              {r.latest.rx.lensType}
            </Text>
          )}
        </Table.Td>
        <Table.Td>
          {r.versions > 1 ? (
            <Badge color="orange" variant="light" style={{ cursor: 'pointer' }} onClick={onExpand}>
              v{r.latest.version} · {r.latest.byName}
            </Badge>
          ) : (
            <Badge variant="light" color="gray">
              Doctor’s
            </Badge>
          )}
        </Table.Td>
        <Table.Td>
          <Stack gap={2}>
            {r.orders.map((o) => (
              <Group key={o.id} gap={4}>
                <Text size="xs" ff="monospace">
                  {o.orderNo}
                </Text>
                <StatusBadge status={o.status} />
              </Group>
            ))}
          </Stack>
        </Table.Td>
        <Table.Td>
          <Group gap={4} wrap="nowrap" justify="flex-end">
            {canEdit && (
              <ActionIcon variant="subtle" onClick={onEdit} aria-label={`Change prescription of ${r.patient.name}`} title="Change (new version)">
                <IconEdit size={16} />
              </ActionIcon>
            )}
            {canPrint && (
              <ActionIcon variant="subtle" component="a" href={glassRxPrintPath(r.visitId, r.latest.versionId)} target="_blank" aria-label={`Print prescription of ${r.patient.name}`} title="Print">
                <IconPrinter size={16} />
              </ActionIcon>
            )}
          </Group>
        </Table.Td>
      </Table.Tr>
      {expanded && <Versions visitId={r.visitId} canPrint={canPrint} />}
    </>
  )
}

function Versions({ visitId, canPrint }: { visitId: string; canPrint: boolean }) {
  const { data } = useRxVersions(visitId)
  return (
    <Table.Tr>
      <Table.Td colSpan={7} bg="var(--mantine-color-gray-light)">
        <Stack gap={4}>
          {data?.map((v) => (
            <Group key={v.version} gap="sm" wrap="nowrap">
              <Badge size="sm" variant="light" color={v.version === 1 ? 'gray' : 'orange'}>
                v{v.version}
              </Badge>
              <Text size="sm" ff="monospace">
                {rxSummary(v.rx)}
              </Text>
              <Text size="xs" c="dimmed">
                {v.byName} · {formatDay(v.at.slice(0, 10))}
                {v.reason ? ` · ${v.reason}` : ''}
              </Text>
              {canPrint && (
                <ActionIcon size="sm" variant="subtle" component="a" href={glassRxPrintPath(visitId, v.versionId)} target="_blank" aria-label={`Print version ${v.version}`}>
                  <IconPrinter size={14} />
                </ActionIcon>
              )}
            </Group>
          ))}
        </Stack>
      </Table.Td>
    </Table.Tr>
  )
}

import { Alert, Badge, Button, Card, Group, Loader, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, Textarea, UnstyledButton } from '@mantine/core'
import { IconArrowLeft, IconFileSpreadsheet, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { issueIndent, rejectIndent } from '@/api/ipd'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { DateRange } from '@/features/pharmacy/shared'
import { exportReport } from '@/features/reports/excel'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import type { BedOption, IndentView } from '@/types/ipd'
import { IndentItems } from './IpdMedicationTab'
import { useIndentStores, useIpdBeds, useIpdMutation, useIpdReport, useIpdReports, usePharmacyIndents } from './queries'

// ------------------------------------------------------------------ occupancy

/** Ward occupancy (22-Dec): every bed, ward by ward, free or with its patient. */
export function IpdOccupancyPage() {
  const { data: beds } = useIpdBeds()
  const nav = useNavigate()
  const wards = [...new Map((beds ?? []).map((b) => [b.wardId, b.wardName])).entries()]
  const occupied = (beds ?? []).filter((b) => b.occupant).length
  return (
    <Stack gap="lg">
      <PageHeader title="Ward occupancy" meta={`${occupied} of ${beds?.length ?? 0} beds occupied`} />
      {wards.map(([wardId, name]) => {
        const list = (beds ?? []).filter((b) => b.wardId === wardId)
        return (
          <Card key={wardId} withBorder radius="md">
            <Group justify="space-between" mb="xs">
              <Text fw={700}>
                {name}
                {list[0]?.casualtyWard ? ' (casualty)' : ''}
              </Text>
              <Text size="sm" c="dimmed">
                {list.filter((b) => b.occupant).length} / {list.length} occupied
                {list[0]?.bedServiceName ? ` · ${list[0].bedServiceName}` : ''}
              </Text>
            </Group>
            <SimpleGrid cols={{ base: 2, sm: 4, lg: 6 }}>
              {list.map((b) => (
                <BedCard key={b.id} b={b} onOpen={() => b.occupant?.kind === 'ipd' && nav(`/ipd/patients/${b.occupant.admissionId}`)} />
              ))}
            </SimpleGrid>
          </Card>
        )
      })}
    </Stack>
  )
}

function BedCard({ b, onOpen }: { b: BedOption; onOpen: () => void }) {
  const o = b.occupant
  const color = !o ? 'teal' : o.kind === 'casualty' ? 'red' : o.status === 'dischargeAdvised' ? 'orange' : 'blue'
  return (
    <UnstyledButton onClick={onOpen} disabled={!o || o.kind !== 'ipd'} aria-label={`Bed ${b.roomNo} ${b.bedNo}`}>
      <Card withBorder radius="sm" p="xs" style={{ borderLeft: `4px solid var(--mantine-color-${color}-6)` }}>
        <Text size="xs" c="dimmed">
          {b.roomName} {b.roomNo} · Bed {b.bedNo}
        </Text>
        {o ? (
          <>
            <Text size="sm" fw={600} truncate>
              {o.patientName || 'Occupied'}
            </Text>
            <Text size="xs" c="dimmed">
              {o.no}
              {o.status === 'dischargeAdvised' ? ' · discharge advised' : ''}
              {o.kind === 'casualty' ? ' · casualty' : ''}
            </Text>
          </>
        ) : (
          <Text size="sm" c="teal">
            Free
          </Text>
        )}
      </Card>
    </UnstyledButton>
  )
}

// ------------------------------------------------------------------ pharmacy: IPD indents

/** IPD indents at the pharmacy (22-Dec): approved ward orders to issue, urgent first. */
export function IpdIndentsPage() {
  const [status, setStatus] = useState('pending')
  const [storeId, setStoreId] = useState<string | null>(null)
  const { data: stores } = useIndentStores()
  const { data } = usePharmacyIndents({ status, ...(storeId ? { storeId } : {}) })
  const canIssue = useCan('ipd.indents.edit')
  const [issuing, setIssuing] = useState<IndentView | null>(null)
  const [rejecting, setRejecting] = useState<IndentView | null>(null)
  return (
    <Stack gap="lg">
      <PageHeader title="IPD indents" />
      <Card withBorder radius="md" p="sm">
        <Group>
          <SegmentedControl
            value={status}
            onChange={setStatus}
            data={[
              { value: 'pending', label: 'To issue' },
              { value: 'issued', label: 'Issued' },
              { value: 'all', label: 'All' },
            ]}
            aria-label="Status"
          />
          <Select placeholder="All stores" data={(stores ?? []).map((s) => ({ value: s.id, label: s.name }))} value={storeId} onChange={setStoreId} clearable w={220} aria-label="Store" />
        </Group>
      </Card>
      {!data?.length && (
        <Text c="dimmed" ta="center">
          {status === 'pending' ? 'No ward orders waiting.' : 'Nothing here.'}
        </Text>
      )}
      {data?.map((x) => (
        <Card key={x.id} withBorder radius="md" p="sm">
          <Group justify="space-between" mb={4}>
            <Group gap="xs">
              <Text fw={700} ff="monospace">
                {x.indentNo}
              </Text>
              {x.priority === 'urgent' && <Badge color="red">Urgent</Badge>}
              <Text size="sm">
                {x.patient.name} · {x.ipdNo} · {x.bed}
              </Text>
              <Text size="xs" c="dimmed">
                {x.storeName} · {formatDateTime(x.createdAt)} · {x.createdByName}
              </Text>
            </Group>
            {canIssue && x.status === 'approved' && (
              <Group gap="xs">
                <Button size="xs" onClick={() => setIssuing(x)}>
                  Issue
                </Button>
                <Button size="xs" variant="subtle" color="red" onClick={() => setRejecting(x)}>
                  Reject
                </Button>
              </Group>
            )}
            {x.status !== 'approved' && <Badge variant="light">{x.status}</Badge>}
          </Group>
          {x.patient.allergies.length > 0 && (
            <Text size="xs" c="red">
              Allergies: {x.patient.allergies.join(', ')}
            </Text>
          )}
          <IndentItems x={x} />
        </Card>
      ))}
      {issuing && <IssueModal x={issuing} onClose={() => setIssuing(null)} />}
      {rejecting && <RejectModal x={rejecting} onClose={() => setRejecting(null)} />}
    </Stack>
  )
}

function IssueModal({ x, onClose }: { x: IndentView; onClose: () => void }) {
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(x.items.map((i) => [i.itemId, i.qty])))
  const m = useIpdMutation((v: { items: { itemId: string; qty: number }[] }) => issueIndent(x.id, v))
  return (
    <Modal opened onClose={onClose} title={`Issue ${x.indentNo}: ${x.patient.name}`} size="lg">
      <Stack gap="sm">
        <Text size="sm">Stock leaves {x.storeName} earliest expiry first; each batch is charged at its MRP on the patient’s IPD bill.</Text>
        <Table verticalSpacing={4} fz="sm" aria-label="Items to issue">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Medicine</Table.Th>
              <Table.Th>Dose</Table.Th>
              <Table.Th ta="right">Ordered</Table.Th>
              <Table.Th w={120}>Issue</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {x.items.map((i) => (
              <Table.Tr key={i.itemId}>
                <Table.Td>{i.name}</Table.Td>
                <Table.Td>{i.dose}</Table.Td>
                <Table.Td ta="right">
                  {i.qty} {i.unit}
                </Table.Td>
                <Table.Td>
                  <NumberInput size="xs" min={0} max={i.qty} value={qty[i.itemId]} onChange={(v) => setQty({ ...qty, [i.itemId]: Number(v) || 0 })} aria-label={`Issue ${i.name}`} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!Object.values(qty).some((q) => q > 0)}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                { items: x.items.map((i) => ({ itemId: i.itemId, qty: qty[i.itemId] ?? 0 })) },
                {
                  onSuccess: () => {
                    notifySaved(`${x.indentNo} issued.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Issue
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function RejectModal({ x, onClose }: { x: IndentView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useIpdMutation((r: string) => rejectIndent(x.id, r))
  return (
    <Modal opened onClose={onClose} title={`Reject ${x.indentNo}`}>
      <Stack gap="sm">
        <Textarea label="Reason (shown to the ward)" withAsterisk autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(reason.trim(), {
                onSuccess: () => {
                  notifySaved(`${x.indentNo} rejected.`)
                  onClose()
                },
                onError: (e) => showApiError(e),
              })
            }
          >
            Reject
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

// ------------------------------------------------------------------ reports

/** IPD reports (22-Dec): admitted, occupancy, discharges, current ward status, panel-wise. */
export function IpdReportsPage() {
  const { data: reports } = useIpdReports()
  const [params, setParams] = useSearchParams()
  const key = params.get('report')
  const info = reports?.find((r) => r.key === key)
  const q = queryFromParams(params)
  const { data: r, error, isFetching } = useIpdReport(key, { from: q.from, to: q.to }, !!info)
  const canPrint = useCan('ipd.reports.print')
  const [exporting, setExporting] = useState(false)
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  if (!info)
    return (
      <Stack gap="lg">
        <PageHeader title="IPD reports" />
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {(reports ?? []).map((rep) => (
            <UnstyledButton key={rep.key} onClick={() => set({ report: rep.key })}>
              <Card withBorder radius="md" h="100%">
                <Text fw={600}>{rep.title}</Text>
                <Text size="sm" c="dimmed">
                  {rep.description}
                </Text>
              </Card>
            </UnstyledButton>
          ))}
        </SimpleGrid>
      </Stack>
    )
  return (
    <Stack gap="md">
      <PageHeader
        title={info.title}
        actions={
          <>
            <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              All reports
            </Button>
            {canPrint && (
              <>
                <Button
                  variant="default"
                  leftSection={<IconFileSpreadsheet size={16} />}
                  disabled={!r}
                  loading={exporting}
                  onClick={async () => {
                    setExporting(true)
                    await exportReport(asReport(r!)).catch((e) => showApiError(e))
                    setExporting(false)
                  }}
                >
                  Excel
                </Button>
                <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={`/print/ipd-report/${info.key}?${params.toString()}`} target="_blank" disabled={!r}>
                  Print
                </Button>
              </>
            )}
          </>
        }
      />
      <Card withBorder radius="md" p="sm">
        <Group gap="sm" align="flex-end">
          <DateRange from={q.from} to={q.to} onChange={({ from, to }) => set({ from, to })} />
          {isFetching && <Loader size="xs" />}
        </Group>
      </Card>
      {error && <Alert color="red">{isApiError(error) ? error.message : 'Could not run the report.'}</Alert>}
      {r && <ReportBody r={asReport(r)} />}
    </Stack>
  )
}

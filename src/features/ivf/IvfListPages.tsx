import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Textarea,
  UnstyledButton,
} from '@mantine/core'
import { IconArrowLeft, IconFileSpreadsheet, IconPlus, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { DateRange } from '@/features/pharmacy/shared'
import { exportReport } from '@/features/reports/excel'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDay, todayIST } from '@/lib/dates'
import { formatINR, rupeesToPaise } from '@/lib/money'
import { CYCLE_STATUS_COLORS, TREATMENTS, TREATMENT_LABELS, type IvfPackage, type PackageInput, type Straw, type Treatment } from '@/types/ivf'
import { useCycles, useDiscardStraw, useIvfPackages, useIvfReport, useIvfReports, useSaveIvfPackage, useStraws } from './queries'

// ------------------------------------------------------------------ cycles worklist

/** IVF cycles (21-Dec): the lab and clinic worklist. */
export function IvfCyclesPage() {
  const [open, setOpen] = useState('open')
  const { data } = useCycles(open === 'open' ? { open: true } : {})
  const nav = useNavigate()
  return (
    <Stack gap="lg">
      <PageHeader title="IVF cycles" />
      <Card withBorder radius="md" p={0}>
        <Group p="sm">
          <SegmentedControl
            value={open}
            onChange={setOpen}
            data={[
              { value: 'open', label: 'Running' },
              { value: 'all', label: 'All' },
            ]}
            aria-label="Cycles"
          />
        </Group>
        <Table.ScrollContainer minWidth={900}>
          <Table highlightOnHover verticalSpacing={6} fz="sm" aria-label="IVF cycles">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Cycle</Table.Th>
                <Table.Th>Couple</Table.Th>
                <Table.Th>Type</Table.Th>
                <Table.Th>Started</Table.Th>
                <Table.Th>Day</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th ta="right">Eggs</Table.Th>
                <Table.Th ta="right">2PN</Table.Th>
                <Table.Th ta="right">ET</Table.Th>
                <Table.Th ta="right">Frozen</Table.Th>
                <Table.Th>Doctor</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!data?.length && (
                <Table.Tr>
                  <Table.Td colSpan={11}>
                    <Text c="dimmed" ta="center" py="md">
                      No cycles.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.map((x) => (
                <Table.Tr key={x.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/ivf/cycles/${x.id}`)}>
                  <Table.Td ff="monospace">{x.cycleNo}</Table.Td>
                  <Table.Td>
                    {x.female.name} & {x.male.name}
                  </Table.Td>
                  <Table.Td>{x.type.toUpperCase()}</Table.Td>
                  <Table.Td>{formatDay(x.startDate)}</Table.Td>
                  <Table.Td>{x.status === 'closed' || x.status === 'cancelled' ? '—' : `D${x.day}`}</Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={CYCLE_STATUS_COLORS[x.status]}>
                      {x.statusLabel}
                    </Badge>
                  </Table.Td>
                  <Table.Td ta="right">{x.oocytes ?? '—'}</Table.Td>
                  <Table.Td ta="right">{x.twoPn ?? '—'}</Table.Td>
                  <Table.Td ta="right">{x.transferred || '—'}</Table.Td>
                  <Table.Td ta="right">{x.frozen || '—'}</Table.Td>
                  <Table.Td>{x.doctorName || '—'}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
    </Stack>
  )
}

// ------------------------------------------------------------------ cryo

/** Cryo storage (21-Dec): every straw by tank and canister, with storage expiry and discard. */
export function IvfCryoPage() {
  const [params, setParams] = useSearchParams()
  const coupleId = params.get('couple') ?? undefined
  const [status, setStatus] = useState('stored')
  const [tank, setTank] = useState('')
  const [expiring, setExpiring] = useState(false)
  const in90 = new Date(Date.parse(todayIST()) + 90 * 86_400_000).toISOString().slice(0, 10)
  const { data } = useStraws({ status, ...(tank.trim() ? { tank: tank.trim() } : {}), ...(coupleId ? { coupleId } : {}), ...(expiring ? { expiringBefore: in90 } : {}) })
  const canDiscard = useCan('ivf.cryo.cancel')
  const [discard, setDiscard] = useState<Straw | null>(null)
  const nav = useNavigate()
  const totals = (data ?? []).filter((s) => s.status === 'stored').reduce((t, s) => ({ ...t, [s.material]: (t[s.material] ?? 0) + s.count }), {} as Record<string, number>)
  return (
    <Stack gap="lg">
      <PageHeader title="Cryo storage" />
      <Card withBorder radius="md" p={0}>
        <Group p="sm" align="flex-end">
          <SegmentedControl
            value={status}
            onChange={setStatus}
            data={[
              { value: 'stored', label: 'Stored' },
              { value: 'thawed', label: 'Thawed' },
              { value: 'discarded', label: 'Discarded' },
              { value: 'all', label: 'All' },
            ]}
            aria-label="Straw status"
          />
          <TextInput placeholder="Tank" value={tank} onChange={(e) => setTank(e.currentTarget.value)} w={120} aria-label="Tank" />
          <Switch label="Storage ends within 90 days" checked={expiring} onChange={(e) => setExpiring(e.currentTarget.checked)} />
          {coupleId && (
            <Button size="xs" variant="subtle" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              Show all couples
            </Button>
          )}
          <Text size="sm" ml="auto">
            {Object.entries(totals)
              .map(([m, n]) => `${n} ${m}${n === 1 ? '' : 's'}`)
              .join(' · ') || ''}
          </Text>
        </Group>
        <Table.ScrollContainer minWidth={1000}>
          <Table highlightOnHover verticalSpacing={6} fz="sm" aria-label="Cryo straws">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Straw</Table.Th>
                <Table.Th>Tank / canister / position</Table.Th>
                <Table.Th>Couple</Table.Th>
                <Table.Th>Material</Table.Th>
                <Table.Th>Contents</Table.Th>
                <Table.Th>Frozen</Table.Th>
                <Table.Th>Store until</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!data?.length && (
                <Table.Tr>
                  <Table.Td colSpan={9}>
                    <Text c="dimmed" ta="center" py="md">
                      No straws.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {data?.map((s) => (
                <Table.Tr key={s.id}>
                  <Table.Td ff="monospace">{s.strawCode}</Table.Td>
                  <Table.Td>
                    {s.tank} / {s.canister}
                    {s.position ? ` / ${s.position}` : ''}
                  </Table.Td>
                  <Table.Td style={{ cursor: 'pointer' }} onClick={() => nav(`/ivf/couples/${s.coupleId}`)}>
                    <Text size="sm">
                      {s.female} & {s.male}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {s.ivfNo} · {s.cycleNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>{s.material}</Table.Td>
                  <Table.Td>
                    {s.material === 'embryo' ? `${s.count} (${s.embryoNos.map((n) => `E${n}`).join(', ')})` : s.count}
                    {s.stage ? ` · ${s.stage}` : ''}
                    {s.grade ? ` · ${s.grade}` : ''}
                  </Table.Td>
                  <Table.Td>{formatDay(s.frozenAt.slice(0, 10))}</Table.Td>
                  <Table.Td>
                    <Text size="sm" c={s.status === 'stored' && s.storageUntil <= in90 ? 'red' : undefined}>
                      {formatDay(s.storageUntil)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge size="sm" variant="light" color={s.status === 'stored' ? 'cyan' : s.status === 'thawed' ? 'teal' : 'gray'}>
                      {s.status}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    {canDiscard && s.status === 'stored' && (
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => setDiscard(s)}>
                        Discard
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      {discard && <DiscardModal s={discard} onClose={() => setDiscard(null)} />}
    </Stack>
  )
}

function DiscardModal({ s, onClose }: { s: Straw; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [disposition, setDisposition] = useState<'discard' | 'research' | 'donation'>('discard')
  const [consent, setConsent] = useState(false)
  const m = useDiscardStraw()
  return (
    <Modal opened onClose={onClose} title={`Discard straw ${s.strawCode}`}>
      <Stack gap="sm">
        <Alert color="orange">This cannot be undone. Discard only with the couple's signed consent (or when the storage period has ended as the consent allows).</Alert>
        <Select
          label="Disposition"
          data={[
            { value: 'discard', label: 'Discard' },
            { value: 'research', label: 'Donate for research' },
            { value: 'donation', label: 'Donate to another couple' },
          ]}
          value={disposition}
          onChange={(v) => setDisposition((v ?? 'discard') as typeof disposition)}
          allowDeselect={false}
        />
        <Textarea label="Reason" withAsterisk autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Checkbox label="The couple's signed consent for this is on file" checked={consent} onChange={(e) => setConsent(e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Keep
          </Button>
          <Button
            color="red"
            disabled={!consent || reason.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                { id: s.id, body: { reason: reason.trim(), disposition } },
                {
                  onSuccess: () => {
                    notifySaved(`Straw ${s.strawCode} discarded.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Discard straw
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

// ------------------------------------------------------------------ packages

/** IVF packages master (21-Dec): what each treatment package costs and includes. */
export function IvfPackagesPage() {
  const { data } = useIvfPackages()
  const [edit, setEdit] = useState<IvfPackage | 'new' | null>(null)
  const canEdit = useCan('masters.ivfPackages.edit')
  return (
    <Stack gap="lg">
      <PageHeader
        title="IVF packages"
        actions={
          <Can permission="masters.ivfPackages.create">
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit('new')}>
              New package
            </Button>
          </Can>
        }
      />
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing={6} fz="sm" aria-label="IVF packages">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Code</Table.Th>
              <Table.Th>Package</Table.Th>
              <Table.Th>Treatment</Table.Th>
              <Table.Th ta="right">Price</Table.Th>
              <Table.Th ta="right">Cycles</Table.Th>
              <Table.Th>Includes</Table.Th>
              <Table.Th>Status</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {data?.map((p) => (
              <Table.Tr key={p.id} style={{ cursor: canEdit ? 'pointer' : undefined }} onClick={() => canEdit && setEdit(p)}>
                <Table.Td ff="monospace">{p.code}</Table.Td>
                <Table.Td>{p.name}</Table.Td>
                <Table.Td>{p.treatmentLabel}</Table.Td>
                <Table.Td ta="right">{formatINR(p.pricePaise)}</Table.Td>
                <Table.Td ta="right">{p.cyclesIncluded}</Table.Td>
                <Table.Td>
                  <Text size="xs" lineClamp={2}>
                    {p.inclusions}
                  </Text>
                </Table.Td>
                <Table.Td>{p.active ? <Badge variant="light">Active</Badge> : <Badge color="gray">Inactive</Badge>}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {edit && <PackageModal p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Stack>
  )
}

function PackageModal({ p, onClose }: { p: IvfPackage | null; onClose: () => void }) {
  const [f, setF] = useState<PackageInput>(
    p
      ? { code: p.code, name: p.name, treatment: p.treatment, pricePaise: p.pricePaise, cyclesIncluded: p.cyclesIncluded, inclusions: p.inclusions, exclusions: p.exclusions, active: p.active }
      : { code: '', name: '', treatment: 'ivf', pricePaise: 0, cyclesIncluded: 1, inclusions: '', exclusions: '', active: true },
  )
  const save = useSaveIvfPackage()
  return (
    <Modal opened onClose={onClose} title={p ? `Package ${p.code}` : 'New IVF package'} size="lg">
      <Stack gap="sm">
        <Group grow>
          <TextInput label="Code" withAsterisk value={f.code} onChange={(e) => setF({ ...f, code: e.currentTarget.value.toUpperCase() })} />
          <Select
            label="Treatment"
            data={TREATMENTS.map((t) => ({ value: t, label: TREATMENT_LABELS[t] }))}
            value={f.treatment}
            onChange={(v) => setF({ ...f, treatment: (v ?? 'ivf') as Treatment })}
            allowDeselect={false}
          />
        </Group>
        <TextInput label="Name" withAsterisk value={f.name} onChange={(e) => setF({ ...f, name: e.currentTarget.value })} />
        <Group grow>
          <NumberInput label="Price (₹)" withAsterisk min={0} thousandSeparator="," value={f.pricePaise / 100} onChange={(v) => setF({ ...f, pricePaise: rupeesToPaise(Number(v) || 0) ?? 0 })} />
          <NumberInput label="Cycles included" min={1} max={6} value={f.cyclesIncluded} onChange={(v) => setF({ ...f, cyclesIncluded: Number(v) || 1 })} />
        </Group>
        <Textarea label="Includes" autosize minRows={2} value={f.inclusions} onChange={(e) => setF({ ...f, inclusions: e.currentTarget.value })} />
        <Textarea label="Not included" autosize minRows={1} value={f.exclusions} onChange={(e) => setF({ ...f, exclusions: e.currentTarget.value })} />
        <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!f.code.trim() || !f.name.trim() || f.pricePaise <= 0}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { id: p?.id, body: f },
                {
                  onSuccess: () => {
                    notifySaved(`Package ${f.code} saved.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

// ------------------------------------------------------------------ reports

/** IVF reports (21-Dec): outcomes and success rates, embryology KPIs, cryo inventory, couples. */
export function IvfReportsPage() {
  const { data: reports } = useIvfReports()
  const [params, setParams] = useSearchParams()
  const key = params.get('report')
  const info = reports?.find((r) => r.key === key)
  const q = queryFromParams(params)
  const { data: r, error, isFetching } = useIvfReport(key, { from: q.from, to: q.to }, !!info)
  const canPrint = useCan('ivf.reports.print')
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
        <PageHeader title="IVF reports" />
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
                <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={`/print/ivf-report/${info.key}?${params.toString()}`} target="_blank" disabled={!r}>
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

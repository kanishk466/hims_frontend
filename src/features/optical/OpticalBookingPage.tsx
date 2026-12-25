import { ActionIcon, Alert, Badge, Button, Card, Grid, Group, Modal, NumberInput, Radio, ScrollArea, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { useDebouncedValue } from '@mantine/hooks'
import { IconCheck, IconEdit, IconEyeglass, IconPlus, IconPrinter, IconSearch, IconTrash, IconUser } from '@tabler/icons-react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isApiError, request } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { MoneyInput } from '@/components/MoneyInput'
import { PageHeader } from '@/components/PageHeader'
import { GlassRxEditor } from '@/features/eye/EyeGrid'
import { fullRx, rxSummary } from '@/features/eye/eyeLib'
import { usePanels, useValueList } from '@/features/masters/queries'
import { PaymentModal } from '@/features/opd/BillingPage'
import { PatientBadge } from '@/features/opd/PatientBadge'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { useStock } from '@/features/pharmacy/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { patientPanelNote, payerOptions } from '@/lib/opd/patientPanels'
import { useSplitPanes } from '@/lib/useSplitPanes'
import type { GlassRx } from '@/types/eye'
import type { BillPreview } from '@/api/billing'
import type { PatientBrief } from '@/types/opd'
import { OPTICAL_CATEGORIES, type OpticalOrder, type OpticalRx, type OrderInput, type PrescriptionRow } from '@/types/optical'
import type { StockRow } from '@/types/pharmacy'
import { opticalOrderPrintPath, glassRxPrintPath } from './opticalLib'
import { useCreateOpticalOrder, useOpticalPrescriptions, useOpticalStores, useRxVersions, useSaveRxVersion } from './queries'

interface Line {
  itemId: string
  name: string
  category: string
  unit: string
  qty: number
  available: number
  mrpPaise: number | null
}

/**
 * Optical booking (21-Dec): pick the patient, the doctor's glass prescription (or a changed
 * version), the frame and lenses from the optical store, and the deposit. The order is saved
 * with its bill; the patient pays the deposit at the cashier, which confirms the order.
 */
export function OpticalBookingPage() {
  const { ref: panesRef, pane } = useSplitPanes()
  const { data: stores } = useOpticalStores()
  const [storePick, setStorePick] = useState<string | null>(null)
  const storeId = storePick ?? stores?.[0]?.id ?? null
  const [patient, setPatientRaw] = useState<PatientBrief | null>(null)
  const [payerId, setPayerId] = useState('cash')
  const [approvalNo, setApprovalNo] = useState('')
  const { data: panels } = usePanels()
  const setPatient = (p: PatientBrief | null) => {
    setPatientRaw(p)
    setPayerId(p?.panelId && panels?.some((x) => x.id === p.panelId && x.active) ? p.panelId : 'cash')
    setApprovalNo('')
    setRxPick({ touched: false, rx: null })
  }
  const payerPanel = panels?.find((x) => x.id === payerId)
  /** The prescription chosen: a visit and (optionally) a changed version of it. Until the user
   *  picks, the newest prescription on record. */
  const [rxPick, setRxPick] = useState<{ touched: boolean; rx: OpticalRx | null }>({ touched: false, rx: null })
  const { data: rxList } = useOpticalPrescriptions({ patientId: patient?.id }, !!patient)
  const rx = rxPick.touched ? rxPick.rx : (rxList?.[0]?.latest ?? null)
  const setRx = (r: OpticalRx | null) => setRxPick({ touched: true, rx: r })
  const [lines, setLines] = useState<Line[]>([])
  const [discountPercent, setDiscountPercent] = useState(0)
  const [discountReason, setDiscountReason] = useState<string | null>(null)
  const [depositPaise, setDepositPaise] = useState<number | undefined>(undefined)
  const [expectedDate, setExpectedDate] = useState<string | null>(null)
  const [remarks, setRemarks] = useState('')
  const [booked, setBooked] = useState<OpticalOrder | null>(null)
  const [paying, setPaying] = useState(false)
  const { data: reasons } = useValueList('discountReason')
  const create = useCreateOpticalOrder()
  const canCollect = useCan('opd.billing.create')

  const input: OrderInput | null =
    storeId && patient && lines.length
      ? {
          storeId,
          patientId: patient.id,
          ...(rx ? { visitId: rx.visitId, ...(rx.versionId ? { rxVersionId: rx.versionId } : {}) } : {}),
          payerId,
          ...(payerId !== 'cash' && approvalNo.trim() ? { panelApprovalNo: approvalNo.trim() } : {}),
          lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty })),
          discountPercent,
          ...(discountPercent > 0 && discountReason ? { discountReason } : {}),
          depositPaise: depositPaise ?? 0,
          ...(expectedDate ? { expectedDate } : {}),
          ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
        }
      : null
  // Only what changes the price is priced: the deposit, delivery date and remarks do not, so
  // typing them no longer blanks the total. While a new price loads the last one stays on screen.
  const priced = input ? (({ depositPaise: _d, expectedDate: _e, remarks: _r, ...rest }) => ({ ...rest, depositPaise: 0 }))(input) : null
  const [debounced] = useDebouncedValue(priced, 250)
  const preview = useQuery({
    queryKey: ['optical', 'preview', debounced],
    queryFn: () => request<BillPreview>('/optical/orders/preview', { method: 'POST', body: debounced }),
    enabled: !!debounced,
    retry: false,
    placeholderData: keepPreviousData,
  })
  // With no order (just booked, or cleared) the last price must not linger on screen.
  const p = input ? preview.data : undefined
  const net = p?.patientNetPaise ?? 0
  const deposit = depositPaise ?? 0

  const reset = () => {
    setPatient(null)
    setLines([])
    setDiscountPercent(0)
    setDiscountReason(null)
    setDepositPaise(undefined)
    setExpectedDate(null)
    setRemarks('')
  }
  const addItem = (r: StockRow) =>
    setLines((ls) => {
      const found = ls.find((l) => l.itemId === r.itemId)
      if (found) return ls.map((l) => (l === found ? { ...l, qty: l.qty + 1 } : l))
      return [...ls, { itemId: r.itemId, name: r.name, category: r.form ?? '', unit: r.unit, qty: 1, available: r.qty, mrpPaise: r.mrpPaise }]
    })
  const save = () =>
    input &&
    create.mutate(input, {
      onSuccess: (o) => {
        notifySaved(`Order ${o.orderNo} booked (bill ${o.billNo}).`)
        setBooked(o)
        reset()
      },
      onError: (e) => showApiError(e),
    })

  return (
    <Stack gap="lg">
      <PageHeader
        title="Optical booking"
        actions={
          stores && stores.length > 1 ? (
            <Select label="Optical store" data={stores.map((s) => ({ value: s.id, label: s.name }))} value={storeId} onChange={setStorePick} allowDeselect={false} w={220} />
          ) : stores?.[0] ? (
            <Badge variant="light">{stores[0].name}</Badge>
          ) : null
        }
      />
      {stores && !stores.length && <Alert color="yellow">No optical store is set up. In Roles, mark a role “Runs a pharmacy store” with store type Optical, and give it stock.</Alert>}
      {booked && <BookedCard order={booked} canCollect={canCollect} onCollect={() => setPaying(true)} onClose={() => setBooked(null)} />}
      <Grid ref={panesRef} gap="md">
        <Grid.Col style={pane} span={{ base: 12, md: 5 }}>
          <Stack gap="md">
            <Card withBorder radius="md">
              <Stack gap="sm">
                <Text fw={600}>Patient</Text>
                {patient ? (
                  <Stack gap={6}>
                    <Group justify="space-between" wrap="nowrap">
                      <Group gap="xs" wrap="nowrap">
                        <IconUser size={18} />
                        <Stack gap={0}>
                          <Text fw={600}>{patient.name}</Text>
                          <PatientBadge patient={patient} />
                        </Stack>
                      </Group>
                      <Button size="xs" variant="subtle" onClick={() => setPatient(null)}>
                        Change
                      </Button>
                    </Group>
                    <Select
                      label="Payer"
                      data={payerOptions(panels, patient, payerId)}
                      value={payerId}
                      onChange={(v) => {
                        setPayerId(v ?? 'cash')
                        setApprovalNo('')
                      }}
                      allowDeselect={false}
                      description={patientPanelNote(patient, payerId)}
                    />
                    {payerPanel?.requirements.priorApproval && <TextInput label="Approval no." required value={approvalNo} onChange={(e) => setApprovalNo(e.currentTarget.value)} />}
                  </Stack>
                ) : (
                  <PatientPicker onPick={setPatient} autoFocus placeholder="UHID, mobile or name" />
                )}
              </Stack>
            </Card>
            {patient && <PrescriptionChooser data={rxList} value={rx} onChange={setRx} />}
          </Stack>
        </Grid.Col>
        <Grid.Col style={pane} span={{ base: 12, md: 7 }}>
          <Stack gap="md">
            <ItemPicker storeId={storeId} onPick={addItem} />
            <Card withBorder radius="md">
              <Stack gap="sm">
                <Text fw={600}>Order</Text>
                <Table verticalSpacing={6} fz="sm" aria-label="Order items">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Item</Table.Th>
                      <Table.Th>Category</Table.Th>
                      <Table.Th w={100}>Qty</Table.Th>
                      <Table.Th ta="right">Amount</Table.Th>
                      <Table.Th w={40} />
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {!lines.length && (
                      <Table.Tr>
                        <Table.Td colSpan={5}>
                          <Text c="dimmed" ta="center" py="sm">
                            Add the frame and lenses from the stock above.
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    )}
                    {lines.map((l, i) => {
                      const amount = p?.lines.filter((x) => x.item?.itemId === l.itemId).reduce((s, x) => s + x.amountPaise, 0)
                      return (
                        <Table.Tr key={l.itemId}>
                          <Table.Td>
                            <Text size="sm" fw={600}>
                              {l.name}
                            </Text>
                            <Text size="xs" c={l.qty > l.available ? 'red' : 'dimmed'}>
                              {l.available} in stock
                            </Text>
                          </Table.Td>
                          <Table.Td>{l.category}</Table.Td>
                          <Table.Td>
                            <NumberInput
                              size="xs"
                              min={1}
                              allowDecimal={false}
                              value={l.qty}
                              onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: typeof v === 'number' && v > 0 ? v : 1 } : x)))}
                              aria-label={`Quantity of ${l.name}`}
                            />
                          </Table.Td>
                          <Table.Td ta="right">{amount !== undefined ? formatINR(amount) : '—'}</Table.Td>
                          <Table.Td>
                            <ActionIcon variant="subtle" color="red" aria-label={`Remove ${l.name}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                              <IconTrash size={16} />
                            </ActionIcon>
                          </Table.Td>
                        </Table.Tr>
                      )
                    })}
                  </Table.Tbody>
                </Table>
                {preview.error && (
                  <Alert color="red" p="xs">
                    {isApiError(preview.error) ? preview.error.message : 'Could not price the order.'}
                  </Alert>
                )}
                <Group align="flex-end" justify="space-between">
                  <Group align="flex-end">
                    <NumberInput label="Discount %" min={0} max={100} w={110} value={discountPercent} onChange={(v) => setDiscountPercent(typeof v === 'number' ? v : 0)} />
                    {discountPercent > 0 && (
                      <Select label="Reason" withAsterisk data={(reasons ?? []).map((r) => ({ value: r.label, label: r.label }))} value={discountReason} onChange={setDiscountReason} w={200} />
                    )}
                  </Group>
                  <Stack gap={0} align="flex-end">
                    {p && p.discountPaise > 0 && (
                      <Text size="sm" c="dimmed">
                        MRP {formatINR(p.patientGrossPaise)} − discount {formatINR(p.discountPaise)}
                      </Text>
                    )}
                    {p && p.panelPaise > 0 && (
                      <Text size="sm" c="dimmed">
                        Panel pays {formatINR(p.panelPaise)}
                      </Text>
                    )}
                    <Title order={2} aria-label="Order total">
                      {formatINR(net)}
                    </Title>
                    <Text size="xs" c="dimmed">
                      Patient pays, MRP includes GST
                    </Text>
                  </Stack>
                </Group>
                <Group align="flex-end" grow>
                  <MoneyInput
                    label="Deposit now (at the cashier)"
                    description={net > 0 ? `Balance ${formatINR(Math.max(0, net - deposit))} at delivery` : undefined}
                    value={depositPaise}
                    onChange={setDepositPaise}
                    error={deposit > net && net > 0 ? `At most ${formatINR(net)}` : undefined}
                  />
                  <DatePickerInput
                    label="Expected delivery"
                    placeholder="Pick a date"
                    value={expectedDate}
                    onChange={(v) => setExpectedDate(v ? String(v).slice(0, 10) : null)}
                    minDate={todayIST()}
                    clearable
                    valueFormat="DD MMM YYYY"
                  />
                </Group>
                {net > 0 && (
                  <Group gap="xs">
                    {[50, 100].map((pct) => (
                      <Button key={pct} size="compact-xs" variant="default" onClick={() => setDepositPaise(Math.round((net * pct) / 100 / 100) * 100)}>
                        {pct === 100 ? 'Full amount' : `${pct}%`}
                      </Button>
                    ))}
                  </Group>
                )}
                <Textarea label="Remarks" placeholder="Frame colour, lens coating, fitting height…" autosize minRows={1} value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} />
                {p?.discountNeedsApproval && (
                  <Alert color="yellow" p="xs">
                    This discount is above your limit: the bill waits for approval before the deposit can be taken.
                  </Alert>
                )}
                <Group justify="flex-end">
                  <Button variant="default" onClick={reset}>
                    Clear
                  </Button>
                  <Button
                    size="md"
                    leftSection={<IconCheck size={18} />}
                    disabled={!input || !p || preview.isPlaceholderData || deposit > net || (discountPercent > 0 && !discountReason)}
                    loading={create.isPending}
                    onClick={save}
                  >
                    Book order {p ? formatINR(net) : ''}
                  </Button>
                </Group>
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
      {paying && booked?.bill && <PaymentModal bill={booked.bill} upiId="" onClose={() => setPaying(false)} />}
    </Stack>
  )
}

function BookedCard({ order, canCollect, onCollect, onClose }: { order: OpticalOrder; canCollect: boolean; onCollect: () => void; onClose: () => void }) {
  return (
    <Alert color="teal" icon={<IconCheck />} withCloseButton onClose={onClose} title={`Order ${order.orderNo} booked`}>
      <Stack gap="xs">
        <Text size="sm">
          Bill {order.billNo}: {formatINR(order.netPaise)}.{' '}
          {order.depositPaise > 0 ? `Send the patient to the cashier to pay the deposit of ${formatINR(order.depositPaise)}.` : 'Send the patient to the cashier to pay.'} The order is confirmed once
          it is paid.
        </Text>
        <Group gap="xs">
          <Button size="xs" variant="default" leftSection={<IconPrinter size={14} />} component="a" href={opticalOrderPrintPath(order.id)} target="_blank">
            Print order slip
          </Button>
          {canCollect && order.bill && order.bill.status !== 'paid' && (
            <Button size="xs" onClick={onCollect}>
              Take the deposit here
            </Button>
          )}
          <Button size="xs" variant="subtle" component={Link} to={`/optical/orders?order=${order.id}`}>
            Open in order tracking
          </Button>
        </Group>
      </Stack>
    </Alert>
  )
}

/** The optical store's stock, by category, to add to the order. */
function ItemPicker({ storeId, onPick }: { storeId: string | null; onPick: (r: StockRow) => void }) {
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const [cat, setCat] = useState('all')
  const { data } = useStock({ storeId, q: debounced, itemType: 'optical' })
  const rows = (data ?? []).filter((r) => cat === 'all' || r.form === cat)
  return (
    <Card withBorder radius="md" p={0}>
      <Group p="sm" justify="space-between">
        <TextInput placeholder="Search frame, lens, code" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={240} aria-label="Search optical stock" />
        <SegmentedControl size="xs" value={cat} onChange={setCat} data={[{ value: 'all', label: 'All' }, ...OPTICAL_CATEGORIES.map((c) => ({ value: c, label: c }))]} aria-label="Category" />
      </Group>
      <ScrollArea.Autosize mah={260}>
        <Table verticalSpacing={4} fz="sm" highlightOnHover aria-label="Optical stock">
          <Table.Tbody>
            {!rows.length && (
              <Table.Tr>
                <Table.Td>
                  <Text c="dimmed" ta="center" py="sm">
                    {storeId ? 'No optical items in stock match.' : 'Choose the optical store.'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {rows.map((r) => (
              <Table.Tr key={r.itemId}>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {r.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {[r.code, r.form].filter(Boolean).join(' · ')}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">
                  {r.qty} {r.unit}
                </Table.Td>
                <Table.Td ta="right">{r.mrpPaise != null ? formatINR(r.mrpPaise) : '—'}</Table.Td>
                <Table.Td w={60}>
                  <ActionIcon variant="light" aria-label={`Add ${r.name}`} onClick={() => onPick(r)} disabled={r.qty <= 0}>
                    <IconPlus size={16} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
    </Card>
  )
}

/** The patient's glass prescriptions (newest first); the latest version of each, editable. */
function PrescriptionChooser({ data, value, onChange }: { data: PrescriptionRow[] | undefined; value: OpticalRx | null; onChange: (rx: OpticalRx | null) => void }) {
  const [editing, setEditing] = useState<PrescriptionRow | null>(null)
  // The newest prescription is chosen to start with (once, when the list first loads).
  const canEdit = useCan('optical.prescriptions.edit')
  const pick = value ? `${value.visitId}` : 'none'
  return (
    <Card withBorder radius="md">
      <Stack gap="sm">
        <Group gap={6}>
          <IconEyeglass size={18} />
          <Text fw={600}>Glass prescription</Text>
        </Group>
        <Radio.Group value={pick} onChange={(v) => onChange(v === 'none' ? null : (data?.find((r) => r.visitId === v)?.latest ?? null))} aria-label="Glass prescription">
          <Stack gap="xs">
            {(data ?? []).map((r) => (
              <Card key={r.visitId} withBorder radius="sm" p="xs" bg={pick === r.visitId ? 'var(--mantine-primary-color-light)' : undefined}>
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <Radio
                    value={r.visitId}
                    label={
                      <Stack gap={2}>
                        <Text size="sm" fw={600} component="div">
                          {formatDay(r.visitDate)} · {r.doctorName}
                          {r.latest.version > 1 && (
                            <Badge ml={6} size="xs" color="orange" variant="light">
                              Version {r.latest.version} by {r.latest.byName}
                            </Badge>
                          )}
                        </Text>
                        <Text size="xs" ff="monospace">
                          {rxSummary(r.latest.rx) || 'No power written'}
                        </Text>
                        {r.latest.rx.lensType && (
                          <Text size="xs" c="dimmed">
                            {r.latest.rx.lensType}
                            {r.latest.rx.use ? ` · ${r.latest.rx.use}` : ''}
                          </Text>
                        )}
                        {r.orders.length > 0 && (
                          <Text size="xs" c="dimmed">
                            Ordered: {r.orders.map((o) => o.orderNo).join(', ')}
                          </Text>
                        )}
                      </Stack>
                    }
                  />
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon variant="subtle" component="a" href={glassRxPrintPath(r.visitId, r.latest.versionId)} target="_blank" aria-label={`Print prescription of ${formatDay(r.visitDate)}`}>
                      <IconPrinter size={16} />
                    </ActionIcon>
                    {canEdit && (
                      <ActionIcon variant="subtle" onClick={() => setEditing(r)} aria-label={`Change prescription of ${formatDay(r.visitDate)}`}>
                        <IconEdit size={16} />
                      </ActionIcon>
                    )}
                  </Group>
                </Group>
              </Card>
            ))}
            <Radio value="none" label="No prescription (sunglasses, accessories, own prescription)" />
          </Stack>
        </Radio.Group>
        {data && !data.length && (
          <Text size="sm" c="dimmed">
            No glass prescription on record for this patient.
          </Text>
        )}
      </Stack>
      {editing && (
        <RxVersionModal
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={(v) => {
            setEditing(null)
            onChange(v)
          }}
        />
      )}
    </Card>
  )
}

/** Change a prescription at the optical store: saved as a new version under this user's name. */
export function RxVersionModal({
  row,
  onClose,
  onSaved,
}: {
  row: Pick<PrescriptionRow, 'visitId' | 'visitDate' | 'doctorName' | 'latest' | 'patient'>
  onClose: () => void
  onSaved?: (v: OpticalRx) => void
}) {
  const [rxDraft, setRxDraft] = useState<GlassRx>(fullRx(row.latest.rx))
  const [reason, setReason] = useState('')
  const save = useSaveRxVersion()
  const { data: versions } = useRxVersions(row.visitId)
  return (
    <Modal opened onClose={onClose} title={`Change prescription · ${row.patient.name}`} size="xl">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {formatDay(row.visitDate)} · {row.doctorName}. The doctor’s prescription stays as it is; your change is saved as version {(versions?.length ?? row.latest.version) + 1} under your name.
        </Text>
        <GlassRxEditor title="Prescription" value={rxDraft} onChange={setRxDraft} />
        <TextInput label="What changed and why" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} placeholder="e.g. Patient comfortable with −1.75 OS on trial frame" />
        {versions && versions.length > 1 && (
          <Text size="xs" c="dimmed">
            Earlier versions: {versions.map((v) => `v${v.version} ${v.byName} (${formatDay(v.at.slice(0, 10))})`).join(' · ')}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={reason.trim().length < 3}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { visitId: row.visitId, rx: rxDraft, reason: reason.trim() },
                {
                  onSuccess: (v) => {
                    notifySaved(`Prescription version ${v.version} saved.`)
                    onSaved?.(v)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Save new version
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

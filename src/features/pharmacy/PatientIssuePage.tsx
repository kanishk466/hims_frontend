import { ActionIcon, Alert, Badge, Button, Card, Grid, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconAlertTriangle, IconFileText, IconRefresh, IconTrash, IconUser, IconUserQuestion } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { previewSale } from '@/api/pharmacy'
import { PageHeader } from '@/components/PageHeader'
import { usePanels, useValueList } from '@/features/masters/queries'
import { PaymentModal } from '@/features/opd/BillingPage'
import { PatientBadge } from '@/features/opd/PatientBadge'
import { PatientPicker } from '@/features/opd/PatientPicker'
import { isApiError } from '@/api/client'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { BillView, PatientBrief } from '@/types/opd'
import type { PrescriptionForSale, SaleInput, SaleSearchRow, WalkInInput } from '@/types/pharmacy'
import { useCreateSale, useItemBatches, usePrescriptionsFor, useSaleSearch } from './queries'
import { pharmacyPrintPath, useStoreChoice } from './lib'
import { StoreSelect } from './shared'
import { useSplitPanes } from '@/lib/useSplitPanes'

interface Line {
  itemId: string
  name: string
  unit: string
  qty: number
  /** Left empty: the earliest-expiring batches are used. */
  batchId: string | null
  available: number
  highAlert?: boolean
  schedule?: string
}

/** Patient Issue (10-Dec): the pharmacy counter. Sells to a registered patient or a walk-in. */
export function PatientIssuePage() {
  // Each pane scrolls on its own on a wide screen.
  const { ref: panesRef, pane } = useSplitPanes()
  const [storeId, setStoreId] = useStoreChoice()
  const [mode, setMode] = useState<'patient' | 'walkIn'>('patient')
  const [patient, setPatientRaw] = useState<PatientBrief | null>(null)
  // App modifications (11-Dec): a registered patient's own panel is the default payer.
  const [payerId, setPayerId] = useState('cash')
  const [approvalNo, setApprovalNo] = useState('')
  const { data: panels } = usePanels()
  const setPatient = (p: PatientBrief | null) => {
    setPatientRaw(p)
    setPayerId(p?.panelId && panels?.some((x) => x.id === p.panelId && x.active) ? p.panelId : 'cash')
    setApprovalNo('')
  }
  const payerPanel = panels?.find((x) => x.id === payerId)
  const [walkIn, setWalkIn] = useState<WalkInInput>({ name: '' })
  const [prescribedBy, setPrescribedBy] = useState('')
  const [rxNoteId, setRxNoteId] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [discountPercent, setDiscountPercent] = useState(0)
  const [discountReason, setDiscountReason] = useState<string | null>(null)
  const [rxOpen, setRxOpen] = useState(false)
  const [paying, setPaying] = useState<BillView | null>(null)
  const { data: reasons } = useValueList('discountReason')
  const create = useCreateSale()

  const customerReady = mode === 'patient' ? !!patient : walkIn.name.trim().length >= 2
  const input: SaleInput | null =
    storeId && lines.length && customerReady
      ? {
          storeId,
          ...(mode === 'patient' ? { patientId: patient!.id } : { walkIn: { ...walkIn, name: walkIn.name.trim(), mobile: walkIn.mobile?.trim() || undefined } }),
          payerId: mode === 'patient' ? payerId : 'cash',
          ...(mode === 'patient' && payerId !== 'cash' && approvalNo.trim() ? { panelApprovalNo: approvalNo.trim() } : {}),
          prescribedBy: prescribedBy.trim() || undefined,
          prescriptionNoteId: rxNoteId ?? undefined,
          lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, ...(l.batchId ? { batchId: l.batchId } : {}) })),
          discountPercent,
          ...(discountPercent > 0 && discountReason ? { discountReason } : {}),
        }
      : null
  const [debouncedInput] = useDebouncedValue(input, 250)
  const preview = useQuery({ queryKey: ['pharmacy', 'preview', debouncedInput], queryFn: () => previewSale(debouncedInput!), enabled: !!debouncedInput, retry: false })

  const reset = () => {
    setPatient(null)
    setWalkIn({ name: '' })
    setPrescribedBy('')
    setRxNoteId(null)
    setLines([])
    setDiscountPercent(0)
    setDiscountReason(null)
  }

  const addItem = (r: SaleSearchRow, qty = 1) =>
    setLines((ls) => {
      const found = ls.find((l) => l.itemId === r.itemId && !l.batchId)
      if (found) return ls.map((l) => (l === found ? { ...l, qty: l.qty + qty } : l))
      return [...ls, { itemId: r.itemId, name: r.name, unit: r.unit, qty, batchId: null, available: r.qty, highAlert: r.highAlert, schedule: r.schedule }]
    })

  const useRx = (rx: PrescriptionForSale) => {
    setRxNoteId(rx.noteId)
    setPrescribedBy(rx.doctorName)
    setLines((ls) => {
      const next = [...ls]
      for (const it of rx.items) {
        if (!it.itemId || it.inStock <= 0 || next.some((l) => l.itemId === it.itemId)) continue
        next.push({ itemId: it.itemId, name: it.name, unit: '', qty: Math.min(it.prescribedQty ?? 1, it.inStock), batchId: null, available: it.inStock })
      }
      return next
    })
    setRxOpen(false)
  }

  const save = () =>
    input &&
    create.mutate(input, {
      onSuccess: (bill) => {
        notifySaved(`Bill ${bill.billNo} made.`)
        setPaying(bill)
        reset()
      },
      onError: (e) => showApiError(e),
    })

  const previewError = preview.error && isApiError(preview.error) ? preview.error.message : null
  const p = preview.data

  return (
    <Stack gap="lg">
      <PageHeader title="Patient issue" actions={<StoreSelect value={storeId} onChange={setStoreId} />} />
      <Grid ref={panesRef} gap="md">
        <Grid.Col style={pane} span={{ base: 12, md: 4 }}>
          <Card withBorder radius="md">
            <Stack gap="sm">
              <SegmentedControl
                fullWidth
                value={mode}
                onChange={(v) => {
                  setMode(v as 'patient' | 'walkIn')
                  setRxNoteId(null)
                }}
                data={[
                  { value: 'patient', label: 'Registered patient' },
                  { value: 'walkIn', label: 'Walk-in' },
                ]}
                aria-label="Customer"
              />
              {mode === 'patient' &&
                (patient ? (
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
                      data={[{ value: 'cash', label: 'Cash (self-pay)' }, ...(panels ?? []).filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }))]}
                      value={payerId}
                      onChange={(v) => {
                        setPayerId(v ?? 'cash')
                        setApprovalNo('')
                      }}
                      allowDeselect={false}
                      description={patient.panelId && payerId === patient.panelId ? 'The patient’s registered panel' : undefined}
                    />
                    {payerPanel?.requirements.priorApproval && <TextInput label="Approval no." required value={approvalNo} onChange={(e) => setApprovalNo(e.currentTarget.value)} />}
                    {patient.allergies.length > 0 && (
                      <Alert color="red" p="xs" icon={<IconAlertTriangle size={16} />}>
                        Allergies: {patient.allergies.join(', ')}
                      </Alert>
                    )}
                    <Button variant="light" leftSection={<IconFileText size={16} />} onClick={() => setRxOpen(true)}>
                      Prescriptions
                    </Button>
                  </Stack>
                ) : (
                  <PatientPicker onPick={setPatient} autoFocus />
                ))}
              {mode === 'walkIn' && (
                <Stack gap="xs">
                  <Group gap={6}>
                    <IconUserQuestion size={18} />
                    <Text size="sm" c="dimmed">
                      Not registered. Cash only, paid in full.
                    </Text>
                  </Group>
                  <TextInput label="Customer name" withAsterisk value={walkIn.name} onChange={(e) => setWalkIn({ ...walkIn, name: e.currentTarget.value })} />
                  <Group grow>
                    <NumberInput
                      label="Age"
                      min={0}
                      max={130}
                      allowDecimal={false}
                      value={walkIn.ageYears ?? ''}
                      onChange={(v) => setWalkIn({ ...walkIn, ageYears: typeof v === 'number' ? v : undefined })}
                    />
                    <Select
                      label="Gender"
                      data={[
                        { value: 'M', label: 'Male' },
                        { value: 'F', label: 'Female' },
                        { value: 'O', label: 'Other' },
                      ]}
                      value={walkIn.gender ?? null}
                      onChange={(v) => setWalkIn({ ...walkIn, gender: (v ?? undefined) as WalkInInput['gender'] })}
                      clearable
                    />
                  </Group>
                  <TextInput label="Mobile" value={walkIn.mobile ?? ''} onChange={(e) => setWalkIn({ ...walkIn, mobile: e.currentTarget.value })} />
                </Stack>
              )}
              <TextInput label="Prescribed by" placeholder="Doctor's name (optional)" value={prescribedBy} onChange={(e) => setPrescribedBy(e.currentTarget.value)} />
              {rxNoteId && (
                <Badge variant="light" color="teal">
                  Against a prescription
                </Badge>
              )}
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col style={pane} span={{ base: 12, md: 8 }}>
          <Card withBorder radius="md">
            <Stack gap="sm">
              <SaleItemSearch storeId={storeId} onPick={(r) => addItem(r)} />
              <Table verticalSpacing={6} fz="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Item</Table.Th>
                    <Table.Th>Batch</Table.Th>
                    <Table.Th w={110}>Qty</Table.Th>
                    <Table.Th ta="right">Amount</Table.Th>
                    <Table.Th w={40} />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {lines.length === 0 && (
                    <Table.Tr>
                      <Table.Td colSpan={5}>
                        <Text c="dimmed" ta="center" py="md">
                          Search an item above{mode === 'patient' && patient ? ', or bring in a prescription' : ''}.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  )}
                  {lines.map((l, i) => {
                    const matched = p?.lines.filter((x) => x.item?.itemId === l.itemId && (!l.batchId || x.item?.batchId === l.batchId)) ?? []
                    const amount = matched.length ? matched.reduce((s, x) => s + x.amountPaise, 0) : undefined
                    return (
                      <Table.Tr key={`${l.itemId}-${l.batchId ?? 'auto'}-${i}`}>
                        <Table.Td>
                          <Group gap={6}>
                            <Text size="sm" fw={600}>
                              {l.name}
                            </Text>
                            {l.highAlert && (
                              <Badge size="xs" color="red">
                                High alert
                              </Badge>
                            )}
                            {l.schedule && l.schedule !== 'none' && (
                              <Badge size="xs" variant="light">
                                Sch. {l.schedule}
                              </Badge>
                            )}
                          </Group>
                          <Text size="xs" c={l.qty > l.available ? 'red' : 'dimmed'}>
                            {l.available} in stock
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <BatchSelect storeId={storeId} itemId={l.itemId} value={l.batchId} onChange={(b) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, batchId: b } : x)))} />
                        </Table.Td>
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
              {previewError && (
                <Alert color="red" p="xs" icon={<IconAlertTriangle size={16} />}>
                  {previewError}
                </Alert>
              )}
              {p && p.lines.some((x) => x.item) && (
                <Text size="xs" c="dimmed">
                  Batches used: {p.lines.map((x) => `${x.name} ${x.item?.batchNo} (exp ${x.item ? formatDay(x.item.expiry) : ''}) × ${x.qty}`).join(' · ')}
                </Text>
              )}
              <Group align="flex-end" justify="space-between">
                <Group align="flex-end">
                  <NumberInput label="Discount %" min={0} max={100} w={110} value={discountPercent} onChange={(v) => setDiscountPercent(typeof v === 'number' ? v : 0)} />
                  {discountPercent > 0 && (
                    <Select label="Reason" withAsterisk data={(reasons ?? []).map((r) => ({ value: r.label, label: r.label }))} value={discountReason} onChange={setDiscountReason} w={220} />
                  )}
                </Group>
                <Stack gap={0} align="flex-end">
                  {p && p.discountPaise > 0 && (
                    <Text size="sm" c="dimmed">
                      MRP {formatINR(p.patientGrossPaise)} − discount {formatINR(p.discountPaise)}
                    </Text>
                  )}
                  <Title order={2} aria-label="Bill total">
                    {formatINR(p?.patientNetPaise ?? 0)}
                  </Title>
                  <Text size="xs" c="dimmed">
                    MRP includes GST
                  </Text>
                </Stack>
              </Group>
              {p?.discountNeedsApproval && (
                <Alert color="yellow" p="xs">
                  This discount is above your limit: the bill waits for approval before it can be paid.
                </Alert>
              )}
              <Group justify="flex-end">
                <Button variant="default" leftSection={<IconRefresh size={16} />} onClick={reset}>
                  Clear
                </Button>
                <Button size="md" disabled={!input || !p || (discountPercent > 0 && !discountReason)} loading={create.isPending} onClick={save}>
                  Save bill {p ? formatINR(p.patientNetPaise) : ''}
                </Button>
              </Group>
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
      {rxOpen && patient && storeId && <PrescriptionsModal patientId={patient.id} storeId={storeId} onUse={useRx} onClose={() => setRxOpen(false)} />}
      {paying && <PaymentModal bill={paying} upiId="" printPath={pharmacyPrintPath} onClose={() => setPaying(null)} />}
    </Stack>
  )
}

function SaleItemSearch({ storeId, onPick }: { storeId: string | null; onPick: (r: SaleSearchRow) => void }) {
  const [q, setQ] = useState('')
  const [debounced] = useDebouncedValue(q, 200)
  const { data } = useSaleSearch(storeId, debounced)
  const rows = debounced.trim().length >= 2 ? (data ?? []) : []
  return (
    <Select
      label="Add item"
      placeholder="Name, generic, code or barcode"
      searchable
      searchValue={q}
      onSearchChange={setQ}
      value={null}
      filter={({ options }) => options}
      data={rows.map((r) => ({
        value: r.itemId,
        label: `${r.name} · ${r.qty > 0 ? `${r.qty} ${r.unit}` : 'out of stock'}${r.mrpPaise ? ` · ${formatINR(r.mrpPaise)}` : ''}${r.rackName ? ` · rack ${r.rackName}` : ''}`,
        disabled: r.qty <= 0,
      }))}
      nothingFoundMessage={debounced.trim().length >= 2 ? 'No item found' : undefined}
      onChange={(id) => {
        const r = rows.find((x) => x.itemId === id)
        if (r) {
          onPick(r)
          setQ('')
        }
      }}
      aria-label="Search item to sell"
      data-autofocus
    />
  )
}

function BatchSelect({ storeId, itemId, value, onChange }: { storeId: string | null; itemId: string; value: string | null; onChange: (id: string | null) => void }) {
  const { data } = useItemBatches(storeId, itemId)
  const usable = (data ?? []).filter((b) => !b.expired)
  return (
    <Select
      size="xs"
      placeholder="Earliest expiry"
      clearable
      data={usable.map((b) => ({ value: b.id, label: `${b.batchNo} · exp ${formatDay(b.expiry)} · ${b.qty} · ${formatINR(b.mrpPaise)}` }))}
      value={value}
      onChange={onChange}
      w={230}
      aria-label="Batch"
      comboboxProps={{ width: 300 }}
    />
  )
}

function PrescriptionsModal({ patientId, storeId, onUse, onClose }: { patientId: string; storeId: string; onUse: (rx: PrescriptionForSale) => void; onClose: () => void }) {
  const { data, isLoading } = usePrescriptionsFor(patientId, storeId, true)
  const today = todayIST()
  const rows = useMemo(() => data ?? [], [data])
  return (
    <Modal opened onClose={onClose} title="Prescriptions (last 30 days)" size="xl">
      <Stack>
        {!isLoading && rows.length === 0 && <Text c="dimmed">No signed prescription in the last 30 days.</Text>}
        {rows.map((rx) => (
          <Card key={rx.noteId} withBorder radius="md" p="sm">
            <Group justify="space-between" mb="xs">
              <Stack gap={0}>
                <Text fw={600}>{rx.doctorName}</Text>
                <Text size="xs" c="dimmed">
                  Signed {formatDateTime(rx.signedAt)}
                  {rx.signedAt.slice(0, 10) === today ? ' (today)' : ''}
                </Text>
              </Stack>
              <Group gap="xs">
                {rx.dispensedAt && (
                  <Badge color="gray" variant="light">
                    Dispensed {formatDateTime(rx.dispensedAt)}
                  </Badge>
                )}
                <Button size="xs" onClick={() => onUse(rx)} disabled={!rx.items.some((i) => i.inStock > 0)}>
                  Add items in stock
                </Button>
              </Group>
            </Group>
            <Table fz="sm" verticalSpacing={4}>
              <Table.Tbody>
                {rx.items.map((it, i) => (
                  <Table.Tr key={it.key ?? i}>
                    <Table.Td>
                      <Text size="sm">{it.name}</Text>
                      <Text size="xs" c="dimmed">
                        {it.generic}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {it.dose} · {it.frequency} · {it.duration}
                    </Table.Td>
                    <Table.Td>{it.prescribedQty ? `Qty ${it.prescribedQty}` : ''}</Table.Td>
                    <Table.Td ta="right">
                      {it.inStock > 0 ? (
                        <Text size="sm">{it.inStock} in stock</Text>
                      ) : (
                        <Badge color="red" variant="light">
                          Not in stock
                        </Badge>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        ))}
      </Stack>
    </Modal>
  )
}

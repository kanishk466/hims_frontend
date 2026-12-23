import { ActionIcon, Alert, Badge, Button, Card, Divider, Grid, Group, NumberInput, PinInput, Select, SimpleGrid, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import { IconAlertTriangle, IconPlus, IconTrash } from '@tabler/icons-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { BillDraft, BillPreview, BillingContext, DirectBillDraft } from '@/api/billing'
import { Can } from '@/auth/Can'
import { MoneyInput } from '@/components/MoneyInput'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import { PANEL_TYPE_LABELS, PANEL_TYPES, SERVICE_GROUP_LABELS, SERVICE_GROUPS, type ServiceGroup } from '@/types/masters'
import { DISPATCH_MODES, REFERRAL_TYPES, SERVICE_TYPES, type BillDetailsInput, type BillDraftLine, type BillView, type DispatchMode, type PatientBrief, type ReferralType, type ServiceType } from '@/types/opd'
import { useDepartments, useDoctors, usePanels, useServices, useValueList } from '../masters/queries'
import { useBillPreview, useCreateBill, useCreateDirectBill, useDirectBillPreview } from './queries'

/** What the bill is for: a checked-in visit, or (client change, 09-Dec) any registered patient directly. */
export type BillTarget = { kind: 'visit'; visitId: string; ctx: BillingContext } | { kind: 'direct'; patient: PatientBrief }

const SELF = 'SELF'
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }))

/** Read-only amount, laid out like the counter's amounts panel. */
function Amount({ label, value, emphasis, color }: { label: string; value: string; emphasis?: boolean; color?: string }) {
  return (
    <Group justify="space-between" gap="xs" wrap="nowrap" aria-label={label}>
      <Text size="sm" c={color ?? 'dimmed'}>
        {label}
      </Text>
      <Text size={emphasis ? 'lg' : 'sm'} fw={emphasis ? 800 : 600} c={color} ff="monospace">
        {value}
      </Text>
    </Group>
  )
}

/**
 * The bill being built at the counter (OPD Spec screen 5, reworked by the client change of
 * 09-Dec): billing details on top, services with Type / Category / Department filters and a
 * count, then the amounts panel (co-pay, gross, net, patient and panel payable, discount,
 * paid, balance, change and return), discount reason and approver, mobile/remarks.
 */
export function BillBuilder({ target, onCreated }: { target: BillTarget; onCreated: (b: BillView) => void }) {
  const ctx = target.kind === 'visit' ? target.ctx : null
  const { data: services } = useServices()
  const { data: reasons } = useValueList('discountReason')
  const { data: categories } = useValueList('patientCategory')
  const { data: panels } = usePanels()
  const { data: departments } = useDepartments()
  const { data: doctors } = useDoctors()
  const createForVisit = useCreateBill()
  const createDirect = useCreateDirectBill()
  const saving = createForVisit.isPending || createDirect.isPending

  // Discount: a visit's billing context says the patient's category discount; a direct bill reads it from the category list.
  const directCategory = target.kind === 'direct' ? categories?.find((c) => c.code === target.patient.category) : undefined
  const categoryPercent = ctx ? ctx.categoryDiscountPercent : Number(directCategory?.meta.discountPercent ?? 0)
  const categoryLabel = ctx ? ctx.categoryLabel : (directCategory?.label ?? '')

  const [lines, setLines] = useState<BillDraftLine[]>(ctx?.suggested ?? [])
  const [pctTouched, setPctTouched] = useState<number | null>(null)
  const pct = pctTouched ?? categoryPercent
  const [reasonTouched, setReasonTouched] = useState<string | null | undefined>(undefined)
  const guessedReason = categoryPercent > 0 ? (reasons?.find((r) => r.label.toLowerCase().includes(categoryLabel.toLowerCase().split(' ')[0] ?? ''))?.code ?? null) : null
  const reason = reasonTouched === undefined ? guessedReason : reasonTouched
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [creditOpen, setCreditOpen] = useState(false)
  const [creditUsername, setCreditUsername] = useState('')
  const [creditPin, setCreditPin] = useState('')

  // Billing details (both kinds).
  const [referralType, setReferralType] = useState<ReferralType>('walkIn')
  const [referredBy, setReferredBy] = useState('')
  const [serviceType, setServiceType] = useState<ServiceType | null>(null)
  const [dispatchMode, setDispatchMode] = useState<DispatchMode>('handOver')
  const [remarks, setRemarks] = useState('')
  // Direct bill only: who pays, department, doctor.
  // App modifications (11-Dec): the patient's registered panel is picked until the user changes it.
  const ownPanel = target.kind === 'direct' && target.patient.panelId ? panels?.find((p) => p.id === target.patient.panelId && p.active) : undefined
  const [panelChoice, setPanelChoice] = useState<{ group: string; id: string | null } | null>(null)
  const panelGroup = panelChoice?.group ?? ownPanel?.type ?? 'cash'
  const panelId = panelChoice ? panelChoice.id : (ownPanel?.id ?? null)
  const setPanelGroup = (group: string) => setPanelChoice({ group, id: null })
  const setPanelId = (id: string | null) => setPanelChoice({ group: panelGroup, id })
  const [approvalNo, setApprovalNo] = useState('')
  const [departmentId, setDepartmentId] = useState<string | null>(null)
  const [doctorId, setDoctorId] = useState<string>(SELF)

  // Service filters.
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)
  const [deptFilter, setDeptFilter] = useState<string | null>(null)
  const [searchBy, setSearchBy] = useState<'name' | 'code'>('name')
  const [serviceSearch, setServiceSearch] = useState('')
  // Cash handed over, for change/return.
  const [tendered, setTendered] = useState<number | undefined>(undefined)

  const details: BillDetailsInput = {
    referralType,
    ...(referralType !== 'walkIn' && referredBy.trim() ? { referredBy: referredBy.trim() } : {}),
    ...(serviceType ? { serviceType } : {}),
    dispatchMode,
    ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
  }
  const draft: BillDraft = { lines, discountPercent: pct, discountReason: reason ?? undefined, details }
  const payerId = panelGroup === 'cash' ? 'cash' : (panelId ?? '')
  const selectedPanel = panels?.find((p) => p.id === panelId)
  const directDraft: DirectBillDraft | null =
    target.kind === 'direct'
      ? {
          ...draft,
          patientId: target.patient.id,
          payerId: payerId || 'cash',
          ...(approvalNo.trim() ? { panelApprovalNo: approvalNo.trim() } : {}),
          ...(departmentId ? { departmentId } : {}),
          doctorId: doctorId === SELF ? null : doctorId,
        }
      : null
  const visitPreview = useBillPreview(target.kind === 'visit' ? target.visitId : null, draft)
  const directPreview = useDirectBillPreview(directDraft && (panelGroup === 'cash' || panelId) ? directDraft : null)
  const { data: preview, error } = target.kind === 'visit' ? visitPreview : directPreview
  const shown: BillPreview | undefined = lines.length ? preview : undefined

  const svc = (id: string) => services?.find((s) => s.id === id)
  const deptDoctors = (doctors ?? []).filter((d) => d.active && (!departmentId || d.departmentId === departmentId))
  const serviceOptions = useMemo(
    () =>
      (services ?? [])
        .filter((s) => !s.auto && s.active !== false)
        .filter((s) => typeFilter === 'all' || (typeFilter === 'package' ? s.group === 'package' : s.group !== 'package'))
        .filter((s) => !categoryFilter || s.group === categoryFilter)
        .filter((s) => !deptFilter || s.departmentId === deptFilter)
        .map((s) => ({ value: s.id, label: searchBy === 'code' ? `${s.code} – ${s.name}` : `${s.name} (${s.code})` })),
    [services, typeFilter, categoryFilter, deptFilter, searchBy],
  )

  const missingReferral = referralType !== 'walkIn' && !referredBy.trim()
  const missingPanel = target.kind === 'direct' && panelGroup !== 'cash' && !panelId
  const missingApproval = target.kind === 'direct' && !!selectedPanel?.requirements.priorApproval && !approvalNo.trim()
  const canSave = lines.length > 0 && !(pct > 0 && !reason) && !missingReferral && !missingPanel && !missingApproval

  const overrides = {
    ...(overrideOpen && supUsername && supPin ? { supervisorOverride: { username: supUsername, pin: supPin } } : {}),
    ...(creditOpen && creditUsername && creditPin ? { creditOverride: { username: creditUsername, pin: creditPin } } : {}),
  }
  const done = (b: BillView) => {
    notifySaved(
      b.discount?.status === 'approved' && overrideOpen
        ? `Bill ${b.billNo} saved. Discount approved by ${b.discount.decidedByName}.`
        : b.discount?.status === 'pending'
          ? `Bill ${b.billNo} saved. The discount is waiting for approval.`
          : b.status === 'paid'
            ? `Bill ${b.billNo}: nothing to collect.`
            : `Bill ${b.billNo} saved.`,
    )
    onCreated(b)
  }
  const save = () => {
    if (!canSave || saving) return
    if (target.kind === 'visit') createForVisit.mutate({ visitId: target.visitId, draft: { ...draft, ...overrides } }, { onSuccess: done, onError: (e) => showApiError(e) })
    else createDirect.mutate({ ...directDraft!, ...overrides }, { onSuccess: done, onError: (e) => showApiError(e) })
  }
  useHotkeys([['mod+Enter', save]], [])

  const balance = shown?.patientNetPaise ?? 0
  const returnPaise = tendered !== undefined ? Math.max(0, tendered - balance) : 0
  const approvedBy = overrideOpen && supUsername ? supUsername : shown?.discountNeedsApproval ? 'Needs approval' : pct > 0 ? 'Within your limit' : ''

  let header: ReactNode
  if (target.kind === 'visit') {
    const v = target.ctx.visit
    header = (
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs" verticalSpacing={4}>
        <Text size="sm">
          <Text span c="dimmed">
            Payer:{' '}
          </Text>
          {v.payerName}
        </Text>
        <Text size="sm">
          <Text span c="dimmed">
            Clinic/Dept.:{' '}
          </Text>
          {v.departmentName}
        </Text>
        <Text size="sm">
          <Text span c="dimmed">
            Doctor:{' '}
          </Text>
          {v.doctorName}
        </Text>
      </SimpleGrid>
    )
  } else {
    header = (
      <Grid gap="sm">
        <Grid.Col span={{ base: 12, sm: 4 }}>
          <Select
            label="Panel group"
            data={[{ value: 'cash', label: 'Cash' }, ...PANEL_TYPES.map((t) => ({ value: t, label: PANEL_TYPE_LABELS[t] }))]}
            value={panelGroup}
            onChange={(g) => {
              setPanelGroup(g ?? 'cash')
              setApprovalNo('')
            }}
            allowDeselect={false}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>
          <Select
            label="Panel"
            placeholder={panelGroup === 'cash' ? 'Cash patient' : 'Select'}
            data={(panels ?? []).filter((p) => p.active && p.type === panelGroup).map((p) => ({ value: p.id, label: p.name }))}
            value={panelId}
            onChange={setPanelId}
            disabled={panelGroup === 'cash'}
            searchable
            required={panelGroup !== 'cash'}
            error={missingPanel && lines.length ? 'Choose the panel' : undefined}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>
          {selectedPanel?.requirements.priorApproval ? (
            <TextInput label="Approval no." value={approvalNo} onChange={(e) => setApprovalNo(e.currentTarget.value)} required error={missingApproval && lines.length ? `${selectedPanel.name} needs a prior-approval number` : undefined} />
          ) : null}
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>
          <Select
            label="Clinic/Dept."
            placeholder="Select"
            data={(departments ?? []).filter((d) => d.active).map((d) => ({ value: d.id, label: d.name }))}
            value={departmentId}
            onChange={(id) => {
              setDepartmentId(id)
              if (doctorId !== SELF && doctors?.find((d) => d.id === doctorId)?.departmentId !== id) setDoctorId(SELF)
            }}
            searchable
            clearable
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>
          <Select
            label="Doctor"
            data={[{ value: SELF, label: 'SELF (no doctor)' }, ...deptDoctors.map((d) => ({ value: d.id, label: d.name }))]}
            value={doctorId}
            onChange={(id) => {
              const next = id ?? SELF
              setDoctorId(next)
              const doc = doctors?.find((d) => d.id === next)
              if (doc && !departmentId) setDepartmentId(doc.departmentId)
            }}
            allowDeselect={false}
            searchable
          />
        </Grid.Col>
      </Grid>
    )
  }

  return (
    <Card withBorder radius="md">
      <Stack>
        <Text fw={600}>Billing details</Text>
        {header}
        <Grid gap="sm">
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <Select label="Referral type" data={options(REFERRAL_TYPES)} value={referralType} onChange={(v) => setReferralType((v as ReferralType) ?? 'walkIn')} allowDeselect={false} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <TextInput
              label="Refer doc/hosp."
              placeholder={referralType === 'walkIn' ? 'Walk-in: none' : referralType === 'doctor' ? "Doctor's name" : "Hospital's name"}
              value={referralType === 'walkIn' ? '' : referredBy}
              onChange={(e) => setReferredBy(e.currentTarget.value)}
              disabled={referralType === 'walkIn'}
              error={missingReferral && lines.length ? 'Enter the referring doctor or hospital' : undefined}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <Select label="Service type" placeholder="Select" data={options(SERVICE_TYPES)} value={serviceType} onChange={(v) => setServiceType(v as ServiceType | null)} clearable />
          </Grid.Col>
        </Grid>

        <Divider />
        <Grid gap="sm" align="flex-end">
          <Grid.Col span={{ base: 6, sm: 2 }}>
            <Select
              label="Type"
              data={[
                { value: 'all', label: 'ALL' },
                { value: 'service', label: 'Services' },
                { value: 'package', label: 'Packages' },
              ]}
              value={typeFilter}
              onChange={(v) => setTypeFilter(v ?? 'all')}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 3 }}>
            <Select
              label="Category"
              placeholder="Select"
              data={SERVICE_GROUPS.filter((g) => g !== 'consultation').map((g) => ({ value: g, label: SERVICE_GROUP_LABELS[g as ServiceGroup] }))}
              value={categoryFilter}
              onChange={setCategoryFilter}
              clearable
            />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 3 }}>
            <Select label="Depart/Subcat." placeholder="Select" data={(departments ?? []).map((d) => ({ value: d.id, label: d.name }))} value={deptFilter} onChange={setDeptFilter} clearable searchable />
          </Grid.Col>
          <Grid.Col span={{ base: 6, sm: 4 }}>
            <Select label="Dispatch mode" data={options(DISPATCH_MODES)} value={dispatchMode} onChange={(v) => setDispatchMode((v as DispatchMode) ?? 'handOver')} allowDeselect={false} />
          </Grid.Col>
          <Grid.Col span={{ base: 4, sm: 2 }}>
            <Select
              label="Search"
              data={[
                { value: 'name', label: 'Name' },
                { value: 'code', label: 'Code' },
              ]}
              value={searchBy}
              onChange={(v) => setSearchBy((v as 'name' | 'code') ?? 'name')}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 8, sm: 8 }}>
            <Select
              placeholder={`Add a service by ${searchBy} (type to search)…`}
              leftSection={<IconPlus size={14} />}
              searchable
              data={serviceOptions}
              value={null}
              // The typed text is cleared once a service is added, ready for the next one.
              searchValue={serviceSearch}
              onSearchChange={setServiceSearch}
              onChange={(id) => {
                if (!id) return
                setLines((l) => [...l, { serviceId: id, qty: 1 }])
                setServiceSearch('')
              }}
              aria-label="Add a service"
              nothingFoundMessage="No service matches these filters"
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 2 }}>
            <Badge size="lg" color="red" variant="filled" fullWidth aria-label="Count">
              Count : {lines.length}
            </Badge>
          </Grid.Col>
        </Grid>

        {lines.length > 0 && (
          <Table verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Service</Table.Th>
                <Table.Th w={70}>Qty</Table.Th>
                <Table.Th ta="right">Rate</Table.Th>
                <Table.Th ta="right">Panel</Table.Th>
                <Table.Th ta="right">Patient</Table.Th>
                <Table.Th w={40} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lines.map((l, i) => {
                const p = shown?.lines[i]
                const s = svc(l.serviceId)
                return (
                  <Table.Tr key={`${l.serviceId}-${i}`}>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {p?.name ?? s?.name}
                      </Text>
                      {p && (
                        <Tooltip label={p.priceNote} multiline maw={360}>
                          <Text size="xs" c="dimmed" style={{ cursor: 'help' }} truncate maw={300}>
                            {l.orderId ? 'Ordered by doctor · ' : ''}
                            {p.priceNote}
                          </Text>
                        </Tooltip>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <NumberInput size="xs" min={1} max={20} value={l.qty} onChange={(x) => setLines((ls) => ls.map((y, j) => (j === i ? { ...y, qty: Number(x) || 1 } : y)))} aria-label="Quantity" />
                    </Table.Td>
                    <Table.Td ta="right">
                      {s?.openPrice ? (
                        <MoneyInput size="xs" w={110} value={l.ratePaise ?? p?.ratePaise} onChange={(x) => setLines((ls) => ls.map((y, j) => (j === i ? { ...y, ratePaise: x ?? 0 } : y)))} aria-label="Rate" />
                      ) : (
                        formatINR(p?.ratePaise ?? 0)
                      )}
                    </Table.Td>
                    <Table.Td ta="right">{p?.panelPaise ? formatINR(p.panelPaise) : '—'}</Table.Td>
                    <Table.Td ta="right" fw={600}>
                      {formatINR(p?.patientPaise ?? 0)}
                    </Table.Td>
                    <Table.Td>
                      <ActionIcon variant="subtle" color="red" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={`Remove ${s?.name}`}>
                        <IconTrash size={14} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        )}

        <Divider />
        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Stack gap="sm">
              <NumberInput
                label="Discount in %"
                suffix=" %"
                min={0}
                max={100}
                allowDecimal={false}
                value={pct}
                onChange={(x) => setPctTouched(Number(x) || 0)}
                description={ctx ? `Your limit: ${ctx.myDiscountLimit}%` : undefined}
              />
              <Select label="Disc. reason" data={(reasons ?? []).map((r) => ({ value: r.code, label: r.label }))} value={reason} onChange={(v) => setReasonTouched(v)} disabled={pct === 0} clearable error={pct > 0 && !reason ? 'Choose a reason' : undefined} />
              <TextInput label="Approved by" value={approvedBy} readOnly variant="filled" aria-label="Approved by" />
              <TextInput label="Mobile/Remarks" value={remarks} onChange={(e) => setRemarks(e.currentTarget.value)} maxLength={200} />
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 7 }}>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" verticalSpacing={6} aria-label="Amounts">
              <Amount label="Co-pay percent" value={`${(shown?.copayPercent ?? 0).toFixed(2)} %`} />
              <Amount label="Co-pay amount" value={formatINR(shown?.copayPaise ?? 0)} />
              <Amount label="Gross amount" value={formatINR(shown?.grossPaise ?? 0)} />
              <Amount label="Net amount" value={formatINR((shown?.grossPaise ?? 0) - (shown?.discountPaise ?? 0))} />
              <Amount label="Patient payable" value={formatINR(shown?.patientNetPaise ?? 0)} />
              <Amount label="Panel payable" value={formatINR(shown?.panelPaise ?? 0)} />
              <Amount label="Discount amt" value={formatINR(shown?.discountPaise ?? 0)} />
              <Amount label="Paid amount" value={formatINR(0)} />
              <Amount label="Round off" value={formatINR(0)} />
              <Amount label="Currency round" value={formatINR(0)} />
              <Amount label="Balance amount" value={formatINR(balance)} emphasis />
              <MoneyInput label="Change (cash given)" size="xs" value={tendered} onChange={(x) => setTendered(x ?? undefined)} aria-label="Cash given" />
              <Amount label="Return amt" value={formatINR(returnPaise)} color={returnPaise > 0 ? 'red.7' : undefined} />
            </SimpleGrid>
            {shown?.discountNeedsApproval && (
              <Text size="xs" c="yellow.8" ta="right" mt={4}>
                {formatINR(shown.patientGrossPaise)} to collect until the discount is approved
              </Text>
            )}
          </Grid.Col>
        </Grid>

        {shown?.panelCredit?.exceeded && (
          <Alert color="orange" icon={<IconAlertTriangle />} p="xs">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="sm">
                  {shown.panelCredit.panelName} has {formatINR(shown.panelCredit.openPaise)} open dues already; this bill takes it to {formatINR(shown.panelCredit.openPaise + shown.panelCredit.thisBillPaise)}, above its {formatINR(shown.panelCredit.limitPaise)} credit limit. A supervisor must approve it.
                </Text>
                {!creditOpen && (
                  <Button size="compact-xs" variant="default" onClick={() => setCreditOpen(true)}>
                    Use a supervisor's PIN
                  </Button>
                )}
              </Group>
              {creditOpen && (
                <Group gap="xs" align="center" wrap="wrap">
                  <TextInput size="xs" placeholder="Supervisor's username" value={creditUsername} onChange={(e) => setCreditUsername(e.currentTarget.value)} aria-label="Supervisor's username for the panel credit limit" w={180} />
                  <PinInput size="xs" length={4} type="number" value={creditPin} onChange={setCreditPin} aria-label="Supervisor's PIN for the panel credit limit" />
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    onClick={() => {
                      setCreditOpen(false)
                      setCreditUsername('')
                      setCreditPin('')
                    }}
                  >
                    Cancel
                  </Button>
                </Group>
              )}
            </Stack>
          </Alert>
        )}
        {shown?.discountNeedsApproval && (
          <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="sm">{pct}% is above your limit. The bill will wait for an approver (Admin, Accounts or MD); collect payment after approval.</Text>
                {!overrideOpen && (
                  <Button size="compact-xs" variant="default" onClick={() => setOverrideOpen(true)}>
                    Use a supervisor's PIN instead
                  </Button>
                )}
              </Group>
              {overrideOpen && (
                <Group gap="xs" align="center" wrap="wrap">
                  <TextInput size="xs" placeholder="Supervisor's username" value={supUsername} onChange={(e) => setSupUsername(e.currentTarget.value)} aria-label="Supervisor's username" w={180} />
                  <PinInput size="xs" length={4} type="number" value={supPin} onChange={setSupPin} aria-label="Supervisor's PIN" />
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    onClick={() => {
                      setOverrideOpen(false)
                      setSupUsername('')
                      setSupPin('')
                    }}
                  >
                    Cancel
                  </Button>
                </Group>
              )}
            </Stack>
          </Alert>
        )}
        {error && lines.length > 0 && <Alert color="red">{(error as Error).message}</Alert>}
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            Ctrl+Enter saves the bill
          </Text>
          <Can permission="opd.billing.create">
            <Button size="md" onClick={save} loading={saving} disabled={!canSave}>
              Save bill
            </Button>
          </Can>
        </Group>
      </Stack>
    </Card>
  )
}

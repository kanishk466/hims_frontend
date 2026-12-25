import { Alert, Anchor, Badge, Button, Card, FileInput, Grid, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea, Timeline, Title } from '@mantine/core'
import { IconFileUpload, IconPaperclip, IconPlus, IconPrinter, IconUsers } from '@tabler/icons-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { consentFile } from '@/api/ivf'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { usePanels, useValueList } from '@/features/masters/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { CYCLE_STATUS_COLORS, CYCLE_TYPE_LABELS, type ConsentStatus, type CoupleView, type CycleType } from '@/types/ivf'
import { CoupleFormModal } from './CoupleFormModal'
import { consentPrintPath } from './ivfLib'
import { useCouple, useCreateCycle, useEnrol, useIvfDoctors, useIvfPackages, useUploadConsent } from './queries'
import { openBlobInNewTab } from '@/lib/openTab'

const STAGE_LABELS: Record<ConsentStatus['stage'], string> = {
  registration: 'Registration',
  enrolment: 'Package / enrolment',
  stimulation: 'Stimulation',
  opu: 'Egg pick-up & sperm',
  fertilization: 'Fertilization & culture',
  freezing: 'Freezing',
  fet: 'Thawing & FET',
  optional: 'When applicable',
}

/** One couple (21-Dec): partners and history, package and IVF No., cycles, consents, frozen material. */
export function IvfCouplePage() {
  const { id } = useParams()
  const { data: c } = useCouple(id)
  const [modal, setModal] = useState<'edit' | 'enrol' | 'cycle' | null>(null)
  const nav = useNavigate()
  if (!c) return null
  const open = c.cycleList.find((x) => x.status !== 'closed' && x.status !== 'cancelled')
  return (
    <Stack gap="lg">
      <PageHeader
        title={`${c.female.name} & ${c.male.name}`}
        meta={
          <Group gap="xs">
            <Badge variant="light" ff="monospace">
              {c.coupleNo}
            </Badge>
            {c.ivfNo ? (
              <Badge color="pink" ff="monospace">
                {c.ivfNo}
              </Badge>
            ) : (
              <Badge color="gray" variant="light">
                Not enrolled
              </Badge>
            )}
          </Group>
        }
        actions={
          <Can permission="ivf.couples.edit">
            <Button variant="default" leftSection={<IconUsers size={16} />} onClick={() => setModal('edit')}>
              Edit couple & history
            </Button>
          </Can>
        }
      />
      <Grid gap="md">
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder radius="md" h="100%">
            <SimpleGrid cols={2}>
              <PartnerCard title="Female partner" p={c.female} lines={femaleLines(c)} />
              <PartnerCard title="Male partner" p={c.male} lines={maleLines(c)} />
            </SimpleGrid>
            <Text size="sm" mt="sm">
              {[
                c.infertilityYears !== null ? `Trying for ${c.infertilityYears} year${c.infertilityYears === 1 ? '' : 's'}` : null,
                c.infertilityType ? `${c.infertilityType} infertility` : null,
                c.marriageDate ? `married ${formatDay(c.marriageDate)}` : null,
                c.doctorName ? `doctor ${c.doctorName}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {c.previousTreatments && (
              <Text size="sm" c="dimmed">
                Previous treatment: {c.previousTreatments}
              </Text>
            )}
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder radius="md" h="100%">
            <Group justify="space-between" mb="xs">
              <Title order={4}>Package</Title>
              {!c.ivfNo || c.bill?.status === 'cancelled' ? (
                <Can permission="ivf.enrolment.create">
                  <Button size="xs" onClick={() => setModal('enrol')}>
                    Prescribe package
                  </Button>
                </Can>
              ) : null}
            </Group>
            {c.package ? (
              <Stack gap={6}>
                <Text fw={600}>
                  {c.package.name}{' '}
                  <Badge size="sm" variant="light">
                    {c.package.treatmentLabel}
                  </Badge>
                </Text>
                {c.package.inclusions && (
                  <Text size="xs" c="dimmed">
                    Includes: {c.package.inclusions}
                  </Text>
                )}
                {c.bill && (
                  <SimpleGrid cols={3} spacing="xs">
                    <Money label={`Bill ${c.bill.billNo}`} v={c.bill.netPaise} />
                    <Money label="Paid" v={c.bill.paidPaise} />
                    <Money label="Due" v={c.bill.balancePaise} color={c.bill.balancePaise > 0 ? 'red' : 'teal'} />
                  </SimpleGrid>
                )}
                {c.paymentPlan && <Text size="sm">Payment plan: {c.paymentPlan}</Text>}
                <Text size="xs" c="dimmed">
                  Instalments are paid at the cashier (Billing → Bills, bill {c.bill?.billNo}).
                </Text>
              </Stack>
            ) : (
              <Text size="sm" c="dimmed">
                No package yet. Prescribing one issues the IVF No. and bills the package to {c.female.name}.
              </Text>
            )}
          </Card>
        </Grid.Col>
      </Grid>

      <Card withBorder radius="md">
        <Group justify="space-between" mb="xs">
          <Title order={4}>Cycles</Title>
          {c.ivfNo && !open && (
            <Can permission="ivf.cycles.create">
              <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setModal('cycle')}>
                Start cycle
              </Button>
            </Can>
          )}
        </Group>
        <Table verticalSpacing={6} fz="sm" highlightOnHover aria-label="Cycles">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Cycle</Table.Th>
              <Table.Th>Type</Table.Th>
              <Table.Th>Started</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th ta="right">Eggs</Table.Th>
              <Table.Th ta="right">2PN</Table.Th>
              <Table.Th ta="right">Transferred</Table.Th>
              <Table.Th ta="right">Frozen</Table.Th>
              <Table.Th>Outcome</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!c.cycleList.length && (
              <Table.Tr>
                <Table.Td colSpan={9}>
                  <Text c="dimmed" ta="center" py="sm">
                    {c.ivfNo ? 'No cycle yet.' : 'Prescribe a package to start cycles.'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {c.cycleList.map((x) => (
              <Table.Tr key={x.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/ivf/cycles/${x.id}`)}>
                <Table.Td ff="monospace">{x.cycleNo}</Table.Td>
                <Table.Td>{x.type.toUpperCase()}</Table.Td>
                <Table.Td>{formatDay(x.startDate)}</Table.Td>
                <Table.Td>
                  <Badge variant="light" color={CYCLE_STATUS_COLORS[x.status]}>
                    {x.statusLabel}
                  </Badge>
                </Table.Td>
                <Table.Td ta="right">{x.oocytes ?? '—'}</Table.Td>
                <Table.Td ta="right">{x.twoPn ?? '—'}</Table.Td>
                <Table.Td ta="right">{x.transferred || '—'}</Table.Td>
                <Table.Td ta="right">{x.frozen || '—'}</Table.Td>
                <Table.Td>{x.outcome ?? '—'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {c.straws.stored > 0 && (
          <Text size="sm" mt="xs">
            In storage: {c.straws.embryos} embryo{c.straws.embryos === 1 ? '' : 's'}
            {c.straws.oocytes ? `, ${c.straws.oocytes} eggs` : ''}
            {c.straws.sperm ? `, ${c.straws.sperm} sperm vial${c.straws.sperm === 1 ? '' : 's'}` : ''} in {c.straws.stored} straw{c.straws.stored === 1 ? '' : 's'}.{' '}
            <Anchor component={Link} to={`/ivf/cryo?couple=${c.id}`} size="sm">
              See in cryo storage
            </Anchor>
          </Text>
        )}
      </Card>

      <Consents c={c} openCycleId={open?.id} />

      <Card withBorder radius="md">
        <Title order={4} mb="xs">
          History
        </Title>
        <Timeline bulletSize={12} lineWidth={2} active={c.history.length - 1}>
          {c.history.map((h, i) => (
            <Timeline.Item key={i} title={h.action}>
              <Text size="xs" c="dimmed">
                {formatDateTime(h.at)} · {h.by}
              </Text>
            </Timeline.Item>
          ))}
        </Timeline>
      </Card>
      {modal === 'edit' && <CoupleFormModal couple={c} onClose={() => setModal(null)} />}
      {modal === 'enrol' && <EnrolModal c={c} onClose={() => setModal(null)} />}
      {modal === 'cycle' && <StartCycleModal c={c} onClose={() => setModal(null)} onStarted={(cid) => nav(`/ivf/cycles/${cid}`)} />}
    </Stack>
  )
}

function femaleLines(c: CoupleView) {
  const h = c.femaleHistory
  return [
    h.lmp ? `LMP ${formatDay(h.lmp)}` : null,
    h.cycleLengthDays ? `${h.cycleLengthDays}-day cycles${h.cycleRegular === false ? ' (irregular)' : h.cycleRegular ? ' (regular)' : ''}` : null,
    h.gravida !== undefined ? `G${h.gravida} P${h.para ?? 0} A${h.abortions ?? 0} L${h.living ?? 0}` : null,
    h.medical ? `Medical: ${h.medical}` : null,
    h.smoking || h.alcohol ? [h.smoking ? 'smokes' : '', h.alcohol ? 'alcohol' : ''].filter(Boolean).join(', ') : null,
  ].filter((x): x is string => !!x)
}
function maleLines(c: CoupleView) {
  const h = c.maleHistory
  return [
    h.medical ? `Medical: ${h.medical}` : null,
    h.sexual ? `Sexual: ${h.sexual}` : null,
    h.occupation ?? null,
    h.smoking || h.alcohol ? [h.smoking ? 'smokes' : '', h.alcohol ? 'alcohol' : ''].filter(Boolean).join(', ') : null,
  ].filter((x): x is string => !!x)
}

function PartnerCard({ title, p, lines }: { title: string; p: CoupleView['female']; lines: string[] }) {
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed">
        {title}
      </Text>
      <Text fw={600}>{p.name}</Text>
      <Text size="xs" c="dimmed">
        {p.uhid} · {p.ageText} · {p.mobile}
      </Text>
      {lines.map((l) => (
        <Text key={l} size="xs">
          {l}
        </Text>
      ))}
    </Stack>
  )
}

function Money({ label, v, color }: { label: string; v: number; color?: string }) {
  return (
    <Card withBorder radius="sm" p="xs">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={700} c={color}>
        {formatINR(v)}
      </Text>
    </Card>
  )
}

function EnrolModal({ c, onClose }: { c: CoupleView; onClose: () => void }) {
  const { data: pkgs } = useIvfPackages(true)
  const { data: doctors } = useIvfDoctors()
  const { data: panels } = usePanels()
  const { data: reasons } = useValueList('discountReason')
  const [packageId, setPackageId] = useState<string | null>(null)
  const [doctorId, setDoctorId] = useState<string | null>(c.doctorId)
  const [payerId, setPayerId] = useState('cash')
  const [discountPercent, setDiscount] = useState(0)
  const [discountReason, setReason] = useState<string | null>(null)
  const [paymentPlan, setPlan] = useState('')
  const enrol = useEnrol()
  const pkg = pkgs?.find((p) => p.id === packageId)
  return (
    <Modal opened onClose={onClose} title="Prescribe IVF package" size="lg">
      <Stack gap="sm">
        <Select label="Package" withAsterisk data={(pkgs ?? []).map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.pricePaise)}` }))} value={packageId} onChange={setPackageId} searchable />
        {pkg && (
          <Alert color="gray" p="xs">
            <Text size="sm">
              {pkg.treatmentLabel}, {pkg.cyclesIncluded} cycle{pkg.cyclesIncluded === 1 ? '' : 's'}. Includes: {pkg.inclusions || '—'}
            </Text>
            {pkg.exclusions && <Text size="sm">Not included: {pkg.exclusions}</Text>}
          </Alert>
        )}
        <Group grow>
          <Select label="Doctor" data={(doctors ?? []).map((d) => ({ value: d.id, label: d.name }))} value={doctorId} onChange={setDoctorId} clearable />
          <Select
            label="Payer"
            data={[{ value: 'cash', label: 'Cash (self-pay)' }, ...(panels ?? []).filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }))]}
            value={payerId}
            onChange={(v) => setPayerId(v ?? 'cash')}
            allowDeselect={false}
          />
        </Group>
        <Group grow align="flex-end">
          <NumberInput label="Discount %" min={0} max={100} value={discountPercent} onChange={(v) => setDiscount(typeof v === 'number' ? v : 0)} />
          {discountPercent > 0 && <Select label="Discount reason" withAsterisk data={(reasons ?? []).map((r) => ({ value: r.label, label: r.label }))} value={discountReason} onChange={setReason} />}
        </Group>
        <Textarea
          label="Payment plan (printed on the financial consent)"
          placeholder="e.g. ₹50,000 now, ₹70,000 before egg pick-up, rest before transfer"
          autosize
          minRows={2}
          value={paymentPlan}
          onChange={(e) => setPlan(e.currentTarget.value)}
        />
        <Text size="xs" c="dimmed">
          The IVF No. is issued and the package billed to {c.female.name}. The couple pays it in instalments at the cashier.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!packageId || (discountPercent > 0 && !discountReason)}
            loading={enrol.isPending}
            onClick={() =>
              enrol.mutate(
                {
                  id: c.id,
                  body: {
                    packageId: packageId!,
                    ...(doctorId ? { doctorId } : {}),
                    payerId,
                    discountPercent,
                    ...(discountReason ? { discountReason } : {}),
                    ...(paymentPlan.trim() ? { paymentPlan: paymentPlan.trim() } : {}),
                  },
                },
                {
                  onSuccess: (r) => {
                    notifySaved(`Enrolled: IVF No. ${r.ivfNo}, bill ${r.bill?.billNo}.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Prescribe & bill
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function StartCycleModal({ c, onClose, onStarted }: { c: CoupleView; onClose: () => void; onStarted: (id: string) => void }) {
  const [type, setType] = useState<CycleType | null>(c.package?.treatment === 'fet' ? 'fet' : c.package?.treatment === 'icsi' || c.package?.treatment === 'donorEgg' ? 'icsi' : 'ivf')
  const [protocol, setProtocol] = useState('')
  const [startDate, setStart] = useState(todayIST())
  const { data: doctors } = useIvfDoctors()
  const [doctorId, setDoctorId] = useState<string | null>(c.doctorId)
  const create = useCreateCycle()
  return (
    <Modal opened onClose={onClose} title={`Start cycle ${c.cycleList.length + 1}`}>
      <Stack gap="sm">
        <Select
          label="Cycle type"
          data={(['ivf', 'icsi', 'fet'] as const).map((t) => ({ value: t, label: CYCLE_TYPE_LABELS[t], disabled: t === 'fet' && c.straws.embryos === 0 }))}
          value={type}
          onChange={(v) => setType(v as CycleType)}
          allowDeselect={false}
          description={c.straws.embryos === 0 ? 'FET needs frozen embryos in storage.' : `${c.straws.embryos} frozen embryo${c.straws.embryos === 1 ? '' : 's'} in storage.`}
        />
        <Select
          label="Protocol"
          data={type === 'fet' ? ['Natural cycle', 'HRT (estradiol + progesterone)', 'Stimulated'] : ['Antagonist', 'Long agonist', 'Short agonist', 'Mild / minimal stimulation', 'Natural cycle']}
          value={protocol || null}
          onChange={(v) => setProtocol(v ?? '')}
          clearable
        />
        <TextInput
          type="date"
          label={type === 'fet' ? 'Start (day 1 of preparation)' : 'Start (day 1 / day 2 of period)'}
          value={startDate}
          max={todayIST()}
          onChange={(e) => setStart(e.currentTarget.value)}
        />
        <Select label="Doctor" data={(doctors ?? []).map((d) => ({ value: d.id, label: d.name }))} value={doctorId} onChange={setDoctorId} clearable />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!type || !startDate}
            loading={create.isPending}
            onClick={() =>
              create.mutate(
                { coupleId: c.id, body: { type: type!, startDate, ...(protocol ? { protocol } : {}), ...(doctorId ? { doctorId } : {}) } },
                {
                  onSuccess: (x) => {
                    notifySaved(`Cycle ${x.cycleNo} started.`)
                    onClose()
                    onStarted(x.id)
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Start cycle
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Consents: what is due, print each, file the signed scan. */
function Consents({ c, openCycleId }: { c: CoupleView; openCycleId?: string }) {
  const canUpload = useCan('ivf.consents.create')
  const canPrint = useCan('ivf.consents.print')
  const [upload, setUpload] = useState<ConsentStatus | null>(null)
  const due = c.consents.filter((x) => x.due)
  const view = async (consentId: string) => {
    try {
      await openBlobInNewTab(() => consentFile(c.id, consentId))
    } catch (e) {
      showApiError(e)
    }
  }
  return (
    <Card withBorder radius="md">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Consents</Title>
        {due.length > 0 && (
          <Badge color="orange" variant="light">
            {due.length} due
          </Badge>
        )}
      </Group>
      <Table verticalSpacing={4} fz="sm" aria-label="Consents">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Consent</Table.Th>
            <Table.Th>When</Table.Th>
            <Table.Th>Signed copy</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {c.consents.map((x) => (
            <Table.Tr key={x.key}>
              <Table.Td>
                <Text size="sm">{x.title}</Text>
              </Table.Td>
              <Table.Td>
                <Text size="xs" c="dimmed">
                  {STAGE_LABELS[x.stage]}
                </Text>
              </Table.Td>
              <Table.Td>
                {x.signed.length ? (
                  <Group gap={6}>
                    {x.signed.map((s) => (
                      <Anchor key={s.id} size="xs" onClick={() => void view(s.id)} aria-label={`View signed ${x.title} of ${formatDay(s.signedOn)}`}>
                        <IconPaperclip size={12} /> {formatDay(s.signedOn)}
                      </Anchor>
                    ))}
                  </Group>
                ) : x.due ? (
                  <Badge size="sm" color="orange" variant="light">
                    Due
                  </Badge>
                ) : (
                  <Text size="xs" c="dimmed">
                    —
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                <Group gap={4} justify="flex-end" wrap="nowrap">
                  {canPrint && (
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      leftSection={<IconPrinter size={12} />}
                      component="a"
                      href={consentPrintPath(c.id, x.key, openCycleId)}
                      target="_blank"
                      aria-label={`Print ${x.title}`}
                    >
                      Print
                    </Button>
                  )}
                  {canUpload && (
                    <Button size="compact-xs" variant="subtle" leftSection={<IconFileUpload size={12} />} onClick={() => setUpload(x)} aria-label={`Upload signed ${x.title}`}>
                      Upload
                    </Button>
                  )}
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {upload && <UploadConsentModal coupleId={c.id} consent={upload} cycleId={openCycleId} onClose={() => setUpload(null)} />}
    </Card>
  )
}

function UploadConsentModal({ coupleId, consent, cycleId, onClose }: { coupleId: string; consent: ConsentStatus; cycleId?: string; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [signedOn, setSignedOn] = useState(todayIST())
  const up = useUploadConsent()
  return (
    <Modal opened onClose={onClose} title={`Signed ${consent.title}`}>
      <Stack gap="sm">
        <FileInput
          label="Scan or photo of the signed form"
          description="PDF, JPEG, PNG or WebP, up to 2 MB"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          value={file}
          onChange={setFile}
          withAsterisk
        />
        <TextInput type="date" label="Signed on" value={signedOn} max={todayIST()} onChange={(e) => setSignedOn(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!file}
            loading={up.isPending}
            onClick={() =>
              up.mutate(
                { coupleId, key: consent.key, file: file!, signedOn, ...(cycleId ? { cycleId } : {}) },
                {
                  onSuccess: () => {
                    notifySaved(`${consent.title} filed.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Upload
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

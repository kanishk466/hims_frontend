import { Alert, Anchor, Badge, Button, Card, Group, Modal, SimpleGrid, Stack, Tabs, Text, Textarea, Timeline } from '@mantine/core'
import { IconPrinter } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime, formatDay } from '@/lib/dates'
import { CYCLE_STATUS_COLORS, CYCLE_TYPE_LABELS, type CycleView } from '@/types/ivf'
import { EmbryosTab, FertilizationTab, FreezeTab, OpuTab, OutcomeTab, SpermTab, StimulationTab, ThawTab, TransferTab } from './IvfLabTabs'
import { cyclePrintPath } from './ivfLib'
import { useCycle, useCycleStep } from './queries'

/** One IVF / ICSI / FET cycle (21-Dec): stimulation → egg pick-up → lab → transfer / freezing → outcome. */
export function IvfCyclePage() {
  const { id } = useParams()
  const { data: x } = useCycle(id)
  const canCycle = useCan('ivf.cycles.edit')
  const canLab = useCan('ivf.lab.edit')
  const canCryo = useCan(['ivf.lab.edit', 'ivf.cryo.edit'])
  const canCancel = useCan('ivf.cycles.cancel')
  const canPrint = useCan('ivf.cycles.print')
  const [cancelling, setCancelling] = useState(false)
  if (!x) return null
  const fet = x.type === 'fet'
  const open = x.status !== 'closed' && x.status !== 'cancelled'
  // The tabs remount when the cycle is saved, so each form starts from the saved record.
  const k = x.history.length
  return (
    <Stack gap="lg">
      <PageHeader
        title={`Cycle ${x.cycleNo}`}
        meta={
          <Group gap="xs">
            <Badge variant="light">{CYCLE_TYPE_LABELS[x.type]}</Badge>
            <Badge color={CYCLE_STATUS_COLORS[x.status]}>{x.statusLabel}</Badge>
            {open && <Badge variant="outline">Day {x.day}</Badge>}
          </Group>
        }
        actions={
          <Group gap="xs">
            {canPrint && (
              <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={cyclePrintPath(x.id)} target="_blank">
                Cycle summary
              </Button>
            )}
            {canCancel && open && !x.transfer && (
              <Button variant="light" color="red" onClick={() => setCancelling(true)}>
                Cancel cycle
              </Button>
            )}
          </Group>
        }
      />
      <Card withBorder radius="md">
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <Field label="Couple">
            <Anchor component={Link} to={`/ivf/couples/${x.coupleId}`}>
              {x.female.name} & {x.male.name}
            </Anchor>
            <Text size="xs" c="dimmed">
              {x.coupleNo} · {x.ivfNo}
            </Text>
          </Field>
          <Field label="Protocol">{x.protocol || '—'}</Field>
          <Field label="Started">{formatDay(x.startDate)}</Field>
          <Field label="Doctor">{x.doctorName || '—'}</Field>
        </SimpleGrid>
        <Summary x={x} />
      </Card>
      {x.consentsDue.length > 0 && open && (
        <Alert color="orange" title="Consents due">
          {x.consentsDue.map((c) => c.title).join(', ')}.{' '}
          <Anchor component={Link} to={`/ivf/couples/${x.coupleId}`} size="sm">
            Print and file them on the couple page
          </Anchor>
        </Alert>
      )}
      {x.status === 'cancelled' && <Alert color="red">Cancelled: {x.cancelReason}</Alert>}
      <Card withBorder radius="md">
        <Tabs defaultValue={defaultTab(x)} keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="stim">{fet ? 'Endometrial prep' : 'Stimulation'}</Tabs.Tab>
            {!fet && <Tabs.Tab value="opu">Egg pick-up</Tabs.Tab>}
            {!fet && <Tabs.Tab value="sperm">Sperm</Tabs.Tab>}
            {!fet && <Tabs.Tab value="fert">Fertilization</Tabs.Tab>}
            {fet && <Tabs.Tab value="thaw">Thaw</Tabs.Tab>}
            <Tabs.Tab value="embryos">Embryos {x.embryos.length ? `(${x.embryos.length})` : ''}</Tabs.Tab>
            <Tabs.Tab value="transfer">Transfer</Tabs.Tab>
            <Tabs.Tab value="freeze">Freezing {x.straws.length ? `(${x.straws.length})` : ''}</Tabs.Tab>
            <Tabs.Tab value="outcome">Outcome</Tabs.Tab>
            <Tabs.Tab value="history">History</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="stim" pt="md">
            <StimulationTab key={k} x={x} canEdit={canCycle} />
          </Tabs.Panel>
          <Tabs.Panel value="opu" pt="md">
            <OpuTab key={k} x={x} canEdit={canLab || canCycle} />
          </Tabs.Panel>
          <Tabs.Panel value="sperm" pt="md">
            <SpermTab key={k} x={x} canEdit={canLab} />
          </Tabs.Panel>
          <Tabs.Panel value="fert" pt="md">
            <FertilizationTab key={k} x={x} canEdit={canLab} />
          </Tabs.Panel>
          <Tabs.Panel value="thaw" pt="md">
            <ThawTab key={k} x={x} canEdit={canCryo} />
          </Tabs.Panel>
          <Tabs.Panel value="embryos" pt="md">
            <EmbryosTab key={k} x={x} canEdit={canLab} />
          </Tabs.Panel>
          <Tabs.Panel value="transfer" pt="md">
            <TransferTab key={k} x={x} canEdit={canLab || canCycle} />
          </Tabs.Panel>
          <Tabs.Panel value="freeze" pt="md">
            <FreezeTab key={k} x={x} canEdit={canCryo} />
          </Tabs.Panel>
          <Tabs.Panel value="outcome" pt="md">
            <OutcomeTab key={k} x={x} canEdit={canCycle} />
          </Tabs.Panel>
          <Tabs.Panel value="history" pt="md">
            <Timeline bulletSize={12} lineWidth={2} active={x.history.length - 1}>
              {x.history.map((h, i) => (
                <Timeline.Item key={i} title={h.action}>
                  <Text size="xs" c="dimmed">
                    {formatDateTime(h.at)} · {h.by}
                  </Text>
                </Timeline.Item>
              ))}
            </Timeline>
          </Tabs.Panel>
        </Tabs>
      </Card>
      {cancelling && <CancelModal x={x} onClose={() => setCancelling(false)} />}
    </Stack>
  )
}

/** Opens on the step the cycle is at. */
function defaultTab(x: CycleView) {
  if (x.status === 'closed' || x.status === 'transferred') return 'outcome'
  if (x.type === 'fet') return x.thaw ? 'transfer' : x.stimulation.drugs?.length ? 'thaw' : 'stim'
  if (!x.opu) return 'stim'
  if (!x.sperm) return 'sperm'
  if (!x.fertilization) return 'fert'
  return x.status === 'frozenAll' ? 'outcome' : 'embryos'
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div">
        {children}
      </Text>
    </Stack>
  )
}

function Summary({ x }: { x: CycleView }) {
  const parts = [
    x.opu ? `${x.opu.total} eggs (MII ${x.opu.mii})` : null,
    x.fertilization ? `${x.fertilization.twoPn} fertilized` : null,
    x.thaw ? `${x.thaw.straws.reduce((t, s) => t + s.survived, 0)} thawed embryos survived` : null,
    x.transferred ? `${x.transferred} transferred` : null,
    x.frozen ? `${x.frozen} frozen` : null,
    x.outcome,
  ].filter(Boolean)
  if (!parts.length) return null
  return (
    <Text size="sm" mt="sm" fw={500}>
      {parts.join(' → ')}
    </Text>
  )
}

function CancelModal({ x, onClose }: { x: CycleView; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const m = useCycleStep()
  return (
    <Modal opened onClose={onClose} title={`Cancel cycle ${x.cycleNo}`}>
      <Stack gap="sm">
        <Text size="sm">Use this when the cycle stops before a transfer or freezing (poor response, OHSS risk, no eggs, the couple's decision).</Text>
        <Textarea label="Reason" withAsterisk autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Keep cycle
          </Button>
          <Button
            color="red"
            disabled={reason.trim().length < 3}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                { id: x.id, step: 'cancel', body: { reason: reason.trim() } },
                {
                  onSuccess: () => {
                    notifySaved(`Cycle ${x.cycleNo} cancelled.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Cancel cycle
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

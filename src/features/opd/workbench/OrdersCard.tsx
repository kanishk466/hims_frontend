import { ActionIcon, Anchor, Badge, Button, Group, Select, Stack, Text } from '@mantine/core'
import { IconX } from '@tabler/icons-react'
import type { Consultation } from '@/api/emr'
import { Can } from '@/auth/Can'
import { showApiError } from '@/lib/apiErrors'
import { useServices } from '../../masters/queries'
import { useCancelOrder, useOrderServices } from '../queries'
import { useLabVisitStatus } from '@/features/lab/queries'
import { LabStatusBadge } from '@/features/lab/shared'
import { useRadVisitStatus } from '@/features/radiology/queries'
import { RAD_REPORT, RAD_STATUS } from '@/types/radiology'

const ORDER_STATUS_COLORS = {
  ordered: 'orange',
  billed: 'teal',
  cancelled: 'gray',
} as Record<string, string>
const ORDER_STATUS_LABELS = {
  ordered: 'to be billed',
  billed: 'billed',
  cancelled: 'cancelled',
} as Record<string, string>

/** Tests and procedures (OPD-09): appear at the billing counter as pending charges. */
export function OrdersCard({ c }: { c: Consultation }) {
  const { data: services } = useServices()
  const order = useOrderServices()
  const cancel = useCancelOrder()
  const visitId = c.visit.id
  const orderable = (services ?? []).filter((s) => s.active && s.group !== 'consultation' && s.group !== 'package')
  const live = c.orders.filter((o) => o.status !== 'cancelled')
  // Laboratory (14-Dec): where each lab test stands, and its report once approved.
  const { data: lab } = useLabVisitStatus(visitId, live.length > 0)
  const labOf = (orderId: string, serviceId: string) => lab?.find((l) => l.orderId === orderId) ?? lab?.find((l) => l.serviceId === serviceId)
  // Radiology (15-Dec): where each study stands, and its report once approved.
  const { data: rad } = useRadVisitStatus(visitId, live.length > 0)
  const radOf = (orderId: string, serviceId: string) => rad?.find((l) => l.orderId === orderId) ?? rad?.find((l) => l.serviceId === serviceId)
  const place = (ids: string[]) => order.mutate({ visitId, serviceIds: ids }, { onError: (e) => showApiError(e) })

  return (
    <Stack gap="xs">
      <Can permission="opd.orders.create">
        <Group gap="xs">
          {c.orderSets.map((s) => (
            <Button key={s.id} size="compact-sm" variant="light" onClick={() => place(s.serviceIds)} loading={order.isPending && order.variables?.serviceIds === s.serviceIds}>
              + {s.name}
            </Button>
          ))}
        </Group>
        <Select
          placeholder="Order a test or procedure: type its name or code"
          aria-label="Order a test"
          searchable
          value={null}
          data={orderable.map((s) => ({
            value: s.id,
            label: `${s.name} (${s.code})`,
          }))}
          onChange={(id) => id && place([id])}
          nothingFoundMessage="No such service"
        />
      </Can>
      {live.length === 0 && (
        <Text size="sm" c="dimmed">
          No tests ordered.
        </Text>
      )}
      {live.map((o) => (
        <Group key={o.id} justify="space-between">
          <Group gap="xs">
            <Text size="sm">{o.serviceName}</Text>
            <Badge size="xs" variant="light" color={ORDER_STATUS_COLORS[o.status]}>
              {ORDER_STATUS_LABELS[o.status]}
            </Badge>
            {(() => {
              const l = labOf(o.id, o.serviceId)
              if (!l) return null
              return (
                <>
                  <LabStatusBadge status={l.status} />
                  {l.abnormal > 0 && (
                    <Badge size="xs" color="orange">
                      {l.abnormal} abnormal
                    </Badge>
                  )}
                  {l.status === 'approved' && (
                    <Anchor size="xs" href={`/print/lab-report/${visitId}`} target="_blank">
                      View report
                    </Anchor>
                  )}
                  {/* Microbiology (17-Dec): a culture's preliminary report, before the final one. */}
                  {l.prelim && (
                    <Anchor size="xs" href={`/print/lab-report/${visitId}`} target="_blank">
                      Preliminary report
                    </Anchor>
                  )}
                </>
              )
            })()}
            {(() => {
              const r = radOf(o.id, o.serviceId)
              if (!r) return null
              return r.reportStatus === 'approved' ? (
                <Anchor size="xs" href={`/print/rad-report/${r.id}`} target="_blank" title={r.finding ?? undefined}>
                  View report
                </Anchor>
              ) : (
                <Badge size="xs" variant="light" color={r.reportStatus === 'draft' ? RAD_REPORT.draft.color : RAD_STATUS[r.status].color}>
                  {r.reportStatus === 'draft' ? 'Report being written' : RAD_STATUS[r.status].label === 'Out' ? 'Done, report pending' : RAD_STATUS[r.status].label}
                </Badge>
              )
            })()}
          </Group>
          {o.status === 'ordered' && (
            <Can permission="opd.orders.cancel">
              <ActionIcon loading={cancel.isPending} variant="subtle" color="gray" aria-label={`Cancel ${o.serviceName}`} onClick={() => cancel.mutate(o.id, { onError: (e) => showApiError(e) })}>
                <IconX size={16} />
              </ActionIcon>
            </Can>
          )}
        </Group>
      ))}
    </Stack>
  )
}

import { ActionIcon, Badge, Button, Card, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { approveIndent, cancelIndent, createIndent, receiveIndent } from '@/api/ipd'
import { useCan } from '@/auth/useCan'
import { itemLabel } from '@/features/pharmacy/lib'
import { ItemSearch } from '@/features/pharmacy/shared'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import { INDENT_STATUS_COLORS, INDENT_STATUS_LABELS, type AdmissionView, type IndentView } from '@/types/ipd'
import { PatientReturns } from './IpdReturns'
import { useAdmissionIndents, useIndentStores, useIpdMutation } from './queries'

type Row = { itemId: string; name: string; unit: string; qty: number; dose: string }
const isOpen = (a: AdmissionView) => a.status === 'admitted' || a.status === 'dischargeAdvised'

/** Medication orders (22-Dec): the ward asks a pharmacy store, the in-charge approves, the pharmacy issues, the ward receives. */
export function MedicationTab({ a }: { a: AdmissionView }) {
  const canCreate = useCan('ipd.medication.create')
  const canApprove = useCan('ipd.medication.approve')
  const { data } = useAdmissionIndents(a.id)
  const [adding, setAdding] = useState(false)
  const act = useIpdMutation((v: { id: string; what: 'approve' | 'receive' | 'cancel' }) =>
    v.what === 'approve' ? approveIndent(v.id) : v.what === 'receive' ? receiveIndent(v.id) : cancelIndent(v.id, 'Not needed'),
  )
  const run = (id: string, what: 'approve' | 'receive' | 'cancel', done: string) => act.mutate({ id, what }, { onSuccess: () => notifySaved(done), onError: (e) => showApiError(e) })
  return (
    <Stack gap="sm">
      {canCreate && isOpen(a) && !a.finalBill && (
        <Group>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
            New medication order
          </Button>
        </Group>
      )}
      {!data?.length && (
        <Text c="dimmed" size="sm">
          No medication orders yet.
        </Text>
      )}
      {data?.map((x) => (
        <Card key={x.id} withBorder radius="sm" p="sm">
          <Group justify="space-between" mb={4}>
            <Group gap="xs">
              <Text fw={600} ff="monospace">
                {x.indentNo}
              </Text>
              <Badge variant="light" color={INDENT_STATUS_COLORS[x.status]}>
                {INDENT_STATUS_LABELS[x.status]}
              </Badge>
              {x.priority === 'urgent' && <Badge color="red">Urgent</Badge>}
              <Text size="xs" c="dimmed">
                {x.storeName} · {formatDateTime(x.createdAt)} · {x.createdByName}
                {x.doctorName ? ` · advised by ${x.doctorName}` : ''}
              </Text>
            </Group>
            <Group gap="xs">
              {x.status === 'requested' && canApprove && (
                <Button size="xs" loading={act.isPending} onClick={() => run(x.id, 'approve', `${x.indentNo} sent to the pharmacy.`)}>
                  Approve
                </Button>
              )}
              {x.status === 'issued' && canCreate && (
                <Button size="xs" color="teal" loading={act.isPending} onClick={() => run(x.id, 'receive', `${x.indentNo} received.`)}>
                  Acknowledge received
                </Button>
              )}
              {(x.status === 'requested' || x.status === 'approved') && canCreate && (
                <Button size="xs" variant="subtle" color="red" loading={act.isPending} onClick={() => run(x.id, 'cancel', `${x.indentNo} cancelled.`)}>
                  Cancel
                </Button>
              )}
            </Group>
          </Group>
          <IndentItems x={x} />
        </Card>
      ))}
      <PatientReturns a={a} />
      {adding && <IndentModal a={a} onClose={() => setAdding(false)} />}
    </Stack>
  )
}

export function IndentItems({ x }: { x: IndentView }) {
  const issued = x.status === 'issued' || x.status === 'received'
  return (
    <Table verticalSpacing={2} fz="sm" aria-label={`Items of ${x.indentNo}`}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Medicine</Table.Th>
          <Table.Th>Dose</Table.Th>
          <Table.Th ta="right">Ordered</Table.Th>
          {issued && <Table.Th ta="right">Issued</Table.Th>}
          {issued && <Table.Th>Batches</Table.Th>}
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
            {issued && <Table.Td ta="right">{i.issuedQty}</Table.Td>}
            {issued && <Table.Td>{i.batches.map((b) => `${b.batchNo} × ${b.qty} @ ${formatINR(b.mrpPaise)}`).join(', ')}</Table.Td>}
          </Table.Tr>
        ))}
      </Table.Tbody>
      {issued && x.amountPaise > 0 && (
        <Table.Tfoot>
          <Table.Tr>
            <Table.Td colSpan={5} ta="right">
              <Text size="sm" fw={600}>
                Charged on the IPD bill: {formatINR(x.amountPaise)}
              </Text>
            </Table.Td>
          </Table.Tr>
        </Table.Tfoot>
      )}
    </Table>
  )
}

function IndentModal({ a, onClose }: { a: AdmissionView; onClose: () => void }) {
  const { data: stores } = useIndentStores()
  const [storeId, setStoreId] = useState<string | null>(null)
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine')
  const [doctorName, setDoctor] = useState(a.doctorName)
  const [rows, setRows] = useState<Row[]>([])
  const m = useIpdMutation((v: Parameters<typeof createIndent>[1]) => createIndent(a.id, v))
  const store = storeId ?? (stores?.length === 1 ? stores[0]!.id : null)
  return (
    <Modal opened onClose={onClose} title="New medication order" size="lg">
      <Stack gap="sm">
        <Group grow align="flex-end">
          <Select label="Pharmacy store" withAsterisk data={(stores ?? []).map((s) => ({ value: s.id, label: s.name }))} value={store} onChange={setStoreId} allowDeselect={false} />
          <SegmentedControl
            data={[
              { value: 'routine', label: 'Routine' },
              { value: 'urgent', label: 'Urgent' },
            ]}
            value={priority}
            onChange={(v) => setPriority(v as 'routine' | 'urgent')}
            aria-label="Priority"
          />
          <TextInput label="Advised by" value={doctorName} onChange={(e) => setDoctor(e.currentTarget.value)} />
        </Group>
        <ItemSearch
          label="Add medicine"
          onPick={(d) => {
            if (rows.some((r) => r.itemId === d.id)) return
            setRows([...rows, { itemId: d.id, name: itemLabel(d), unit: d.unit, qty: 1, dose: '' }])
          }}
        />
        {a.patient.allergies.length > 0 && (
          <Text size="sm" c="red">
            Allergies: {a.patient.allergies.join(', ')}
          </Text>
        )}
        <Table verticalSpacing={4} fz="sm" aria-label="Medicines to order">
          <Table.Tbody>
            {rows.map((r, i) => (
              <Table.Tr key={r.itemId}>
                <Table.Td>{r.name}</Table.Td>
                <Table.Td w={150}>
                  <TextInput
                    size="xs"
                    placeholder="1-0-1 × 5 days"
                    value={r.dose}
                    onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, dose: e.currentTarget.value } : x)))}
                    aria-label={`${r.name} dose`}
                  />
                </Table.Td>
                <Table.Td w={110}>
                  <NumberInput
                    size="xs"
                    min={1}
                    max={9999}
                    value={r.qty}
                    onChange={(v) => setRows(rows.map((x, k) => (k === i ? { ...x, qty: Number(v) || 1 } : x)))}
                    aria-label={`${r.name} quantity`}
                    suffix={` ${r.unit}`}
                  />
                </Table.Td>
                <Table.Td w={40}>
                  <ActionIcon variant="subtle" color="red" onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label={`Remove ${r.name}`}>
                    <IconTrash size={14} />
                  </ActionIcon>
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
            disabled={!store || !rows.length}
            loading={m.isPending}
            onClick={() =>
              m.mutate(
                { storeId: store!, priority, doctorName, items: rows.map((r) => ({ itemId: r.itemId, qty: r.qty, dose: r.dose })) },
                {
                  onSuccess: (x) => {
                    notifySaved(`${x.indentNo} raised: it goes to the pharmacy once approved.`)
                    onClose()
                  },
                  onError: (e) => showApiError(e),
                },
              )
            }
          >
            Send order
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

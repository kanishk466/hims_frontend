import { ActionIcon, Badge, Button, Card, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Switch, Table, Text, TextInput, Textarea } from '@mantine/core'
import { IconArrowDown, IconArrowUp, IconHeading, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import type { LabTestInput, LabTestItem, LabTestRow } from '@/types/lab'
import { useLabLists, useLabParameters, useLabTests, useSaveLabTest } from './queries'
import { SectionName, Vial } from './shared'

/**
 * Laboratory (14-Dec): Lab tests. Every investigation service (Services & tariffs keeps its
 * code, name and rate) gets its lab details: section, sample and container, the parameters on
 * its result sheet in order, TAT, print options, interpretation and template.
 */
export function LabTestsPage() {
  const { data: rows } = useLabTests()
  const canEdit = useCan('masters.labTests.edit')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<LabTestRow | null>(null)
  const s = q.trim().toLowerCase()
  const shown = (rows ?? []).filter((r) => !s || r.service.name.toLowerCase().includes(s) || r.service.code.toLowerCase().includes(s))
  return (
    <Stack gap="lg">
      <PageHeader
        title="Lab tests"
        meta={rows ? `${rows.filter((r) => r.test).length} of ${rows.length} investigations set up` : undefined}
        actions={
          <Button component={Link} to="/masters/lab-parameters" variant="default">
            Parameters
          </Button>
        }
      />
      <TextInput placeholder="Search by name or code" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={320} />
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Code</Table.Th>
              <Table.Th>Investigation</Table.Th>
              <Table.Th>Section</Table.Th>
              <Table.Th>Container</Table.Th>
              <Table.Th>Parameters</Table.Th>
              <Table.Th>TAT</Table.Th>
              <Table.Th>Rate</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((r) => (
              <Table.Tr key={r.service.id} style={{ cursor: canEdit ? 'pointer' : undefined }} onClick={() => canEdit && setEditing(r)} aria-label={`Edit ${r.service.name}`}>
                <Table.Td ff="monospace">{r.service.code}</Table.Td>
                <Table.Td>
                  {r.service.name}
                  {!r.service.active && (
                    <Badge ml={6} size="xs" color="gray">
                      Inactive service
                    </Badge>
                  )}
                </Table.Td>
                {r.test ? (
                  <>
                    <Table.Td>
                      <SectionName code={r.test.section} />
                    </Table.Td>
                    <Table.Td>
                      <Vial container={r.test.container} withLabel />
                    </Table.Td>
                    <Table.Td>{r.test.reportType === 'text' ? 'Text report' : r.test.reportType === 'culture' ? 'Culture' : r.test.items.filter((i) => i.kind === 'parameter').length}</Table.Td>
                    <Table.Td>{r.test.tatMinutes >= 60 ? `${Math.round((r.test.tatMinutes / 60) * 10) / 10} h` : `${r.test.tatMinutes} min`}</Table.Td>
                  </>
                ) : (
                  <Table.Td colSpan={4}>
                    <Text size="sm" c="dimmed">
                      Not a lab test (no lab details) — it is not sent to the lab.
                    </Text>
                  </Table.Td>
                )}
                <Table.Td>{formatINR(r.service.ratePaise)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      {editing && <TestModal row={editing} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

function TestModal({ row, onClose }: { row: LabTestRow; onClose: () => void }) {
  const { data: lists } = useLabLists()
  const { data: params } = useLabParameters()
  const save = useSaveLabTest()
  const t = row.test
  const [f, setF] = useState<Omit<LabTestInput, 'items'>>({
    section: t?.section ?? '',
    reportType: t?.reportType ?? 'values',
    method: t?.method ?? '',
    sampleType: t?.sampleType ?? '',
    container: t?.container ?? '',
    gender: t?.gender ?? 'B',
    template: t?.template ?? '',
    interpretation: t?.interpretation ?? '',
    printSeparate: t?.printSeparate ?? false,
    printOrder: t?.printOrder ?? 100,
    tatMinutes: t?.tatMinutes ?? 240,
    active: t?.active ?? true,
  })
  const [items, setItems] = useState<LabTestItem[]>(t?.items ?? [])
  const [pick, setPick] = useState<string | null>(null)
  const [heading, setHeading] = useState('')
  const byId = new Map((params ?? []).map((p) => [p.id, p]))
  const move = (i: number, d: -1 | 1) =>
    setItems((xs) => {
      const next = [...xs]
      const j = i + d
      if (j < 0 || j >= next.length) return xs
      ;[next[i], next[j]] = [next[j]!, next[i]!]
      return next
    })
  const opts = (l: { code: string; label: string }[] | undefined) => (l ?? []).map((x) => ({ value: x.code, label: x.label }))
  const submit = () =>
    save.mutate(
      { serviceId: row.service.id, body: { ...f, method: f.method || null, template: f.template || null, interpretation: f.interpretation || null, items } },
      {
        onSuccess: () => {
          notifySaved(`${row.service.name}: lab details saved.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={`${row.service.name} (${row.service.code})`} size="70rem">
      <Stack gap="sm">
        <Group grow align="flex-start">
          <Select label="Section" withAsterisk data={opts(lists?.sections)} value={f.section || null} onChange={(v) => setF({ ...f, section: v ?? '' })} />
          <Select label="Sample type" withAsterisk data={opts(lists?.sampleTypes)} value={f.sampleType || null} onChange={(v) => setF({ ...f, sampleType: v ?? '' })} />
          <Select
            label="Container"
            withAsterisk
            data={opts(lists?.containers)}
            value={f.container || null}
            onChange={(v) => setF({ ...f, container: v ?? '' })}
            leftSection={f.container ? <Vial container={f.container} /> : undefined}
          />
          <Select
            label="For"
            data={[
              { value: 'B', label: 'Both' },
              { value: 'M', label: 'Male' },
              { value: 'F', label: 'Female' },
            ]}
            value={f.gender}
            onChange={(v) => setF({ ...f, gender: (v ?? 'B') as 'B' })}
            allowDeselect={false}
          />
        </Group>
        <Group grow align="flex-end">
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Report
            </Text>
            <SegmentedControl
              value={f.reportType}
              onChange={(v) => setF({ ...f, reportType: v as 'values' })}
              data={[
                { value: 'values', label: 'Values (parameters)' },
                { value: 'text', label: 'Text (template)' },
                { value: 'culture', label: 'Culture (organisms)' },
              ]}
            />
          </Stack>
          <TextInput label="Method" value={f.method ?? ''} onChange={(e) => setF({ ...f, method: e.currentTarget.value })} />
          <NumberInput label="TAT (minutes)" description="Received → approved" min={10} value={f.tatMinutes} onChange={(v) => setF({ ...f, tatMinutes: Number(v) || 60 })} />
          <NumberInput label="Print order" min={0} value={f.printOrder} onChange={(v) => setF({ ...f, printOrder: Number(v) || 0 })} />
        </Group>
        <Group>
          <Switch label="Print on its own page" checked={f.printSeparate} onChange={(e) => setF({ ...f, printSeparate: e.currentTarget.checked })} />
          <Switch label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.currentTarget.checked })} />
        </Group>
        {f.reportType === 'values' && (
          <>
            <Text fw={600} size="sm">
              Result sheet
            </Text>
            <Table withTableBorder verticalSpacing={4}>
              <Table.Tbody>
                {items.map((it, i) => {
                  const p = it.parameterId ? byId.get(it.parameterId) : undefined
                  return (
                    <Table.Tr key={i}>
                      <Table.Td w={30}>{i + 1}</Table.Td>
                      <Table.Td>
                        {it.kind === 'header' ? (
                          <Text fw={700} size="sm">
                            {it.label}
                          </Text>
                        ) : (
                          <Text size="sm">
                            {p?.name ?? 'Unknown parameter'}{' '}
                            <Text span size="xs" c="dimmed">
                              {p?.code} {p?.unit ? `· ${p.unit}` : ''} {p?.formula ? `· = ${p.formula}` : ''}
                            </Text>
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td w={120}>
                        <Group gap={2} wrap="nowrap">
                          <ActionIcon variant="subtle" onClick={() => move(i, -1)} aria-label="Move up">
                            <IconArrowUp size={14} />
                          </ActionIcon>
                          <ActionIcon variant="subtle" onClick={() => move(i, 1)} aria-label="Move down">
                            <IconArrowDown size={14} />
                          </ActionIcon>
                          <ActionIcon variant="subtle" color="red" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} aria-label="Remove row">
                            <IconTrash size={14} />
                          </ActionIcon>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
            <Group align="flex-end">
              <Select
                label="Add parameter"
                searchable
                w={340}
                data={(params ?? []).filter((p) => p.active && !items.some((i) => i.parameterId === p.id)).map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))}
                value={pick}
                onChange={(v) => {
                  if (v) setItems((xs) => [...xs, { kind: 'parameter', parameterId: v }])
                  setPick(null)
                }}
              />
              <TextInput label="Add heading" placeholder="Differential count" value={heading} onChange={(e) => setHeading(e.currentTarget.value)} w={240} />
              <Button
                variant="light"
                leftSection={<IconHeading size={14} />}
                disabled={!heading.trim()}
                onClick={() => {
                  setItems((xs) => [...xs, { kind: 'header', label: heading.trim() }])
                  setHeading('')
                }}
              >
                Add heading
              </Button>
              <Button component={Link} to="/masters/lab-parameters" variant="subtle" leftSection={<IconPlus size={14} />}>
                New parameter
              </Button>
            </Group>
          </>
        )}
        {f.reportType === 'culture' && (
          <Text size="sm" c="dimmed">
            Culture & sensitivity: the bench marks microscopy, plating and incubation; the result is the organisms grown with the S / I / R and MIC of their mapped antibiotics (Microbiology master).
          </Text>
        )}
        {f.reportType === 'text' && (
          <Textarea label="Template" description="The report starts from this text." autosize minRows={6} value={f.template ?? ''} onChange={(e) => setF({ ...f, template: e.currentTarget.value })} />
        )}
        <Textarea
          label="Interpretation"
          description="Printed under the result."
          autosize
          minRows={2}
          value={f.interpretation ?? ''}
          onChange={(e) => setF({ ...f, interpretation: e.currentTarget.value })}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

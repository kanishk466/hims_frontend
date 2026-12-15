import { Badge, Button, Card, Group, Modal, NumberInput, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import type { RadTestRow } from '@/types/radiology'
import { useRadLists, useRadTemplates, useRadTests, useSaveRadTest } from './queries'
import { SectionName } from './shared'

/**
 * Radiology (15-Dec): Investigation master. Every investigation service that is not a lab test
 * (Services & tariffs keeps its code, name and rate) gets its radiology details: section,
 * preparation, contrast and TAT. Sections (sub-groups) are a value list.
 */
export function RadTestsPage() {
  const { data: rows } = useRadTests()
  const { data: templates } = useRadTemplates()
  const canEdit = useCan('masters.radTests.edit')
  const canLists = useCan('masters.valueLists.view')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<RadTestRow | null>(null)
  const s = q.trim().toLowerCase()
  const shown = (rows ?? []).filter((r) => !s || r.service.name.toLowerCase().includes(s) || r.service.code.toLowerCase().includes(s))
  return (
    <Stack gap="lg">
      <PageHeader
        title="Radiology tests"
        meta={rows ? `${rows.filter((r) => r.test).length} of ${rows.length} investigations set up` : undefined}
        actions={
          <Group gap="xs">
            {canLists && (
              <Button component={Link} to="/masters/value-lists?list=radSection" variant="default">
                Sections
              </Button>
            )}
            <Button component={Link} to="/masters/rad-templates" variant="default">
              Templates
            </Button>
          </Group>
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
              <Table.Th>Preparation</Table.Th>
              <Table.Th>Templates</Table.Th>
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
                  {r.test && !r.test.active && (
                    <Badge ml={6} size="xs" color="gray">
                      Off
                    </Badge>
                  )}
                  {r.test?.contrast && (
                    <Badge ml={6} size="xs" color="orange" variant="light">
                      Contrast
                    </Badge>
                  )}
                </Table.Td>
                {r.test ? (
                  <>
                    <Table.Td>
                      <SectionName code={r.test.section} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" lineClamp={1}>
                        {r.test.preparation ?? ''}
                      </Text>
                    </Table.Td>
                    <Table.Td>{(templates ?? []).filter((t) => t.testId === r.test!.id).length}</Table.Td>
                    <Table.Td>{r.test.tatMinutes >= 60 ? `${Math.round((r.test.tatMinutes / 60) * 10) / 10} h` : `${r.test.tatMinutes} min`}</Table.Td>
                  </>
                ) : (
                  <Table.Td colSpan={4}>
                    <Text size="sm" c="dimmed">
                      Not a radiology test — it is not sent to radiology.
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

function TestModal({ row, onClose }: { row: RadTestRow; onClose: () => void }) {
  const { data: lists } = useRadLists()
  const save = useSaveRadTest()
  const t = row.test
  const [section, setSection] = useState<string | null>(t?.section ?? null)
  const [preparation, setPreparation] = useState(t?.preparation ?? '')
  const [contrast, setContrast] = useState(t?.contrast ?? false)
  const [tat, setTat] = useState<number>(t?.tatMinutes ?? 120)
  const [active, setActive] = useState(t?.active ?? true)
  return (
    <Modal opened onClose={onClose} title={`${row.service.name} — radiology details`}>
      <Stack gap="sm">
        <Select label="Section" withAsterisk data={(lists?.sections ?? []).map((s) => ({ value: s.code, label: s.label }))} value={section} onChange={setSection} />
        <TextInput
          label="Preparation (told to the patient)"
          placeholder="e.g. 6 hours fasting, full bladder"
          value={preparation}
          onChange={(e) => setPreparation(e.currentTarget.value)}
          maxLength={300}
        />
        <NumberInput label="Turn-around time (minutes, patient in → report approved)" min={10} max={43200} value={tat} onChange={(v) => setTat(Number(v) || 120)} />
        <Switch label="With contrast" checked={contrast} onChange={(e) => setContrast(e.currentTarget.checked)} />
        <Switch label="Sent to radiology (off = billed only)" checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!section}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { serviceId: row.service.id, body: { section: section!, preparation: preparation.trim() || null, contrast, tatMinutes: tat, active } },
                {
                  onSuccess: () => {
                    notifySaved(`${row.service.name} saved.`)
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

import { Badge, Button, Card, Center, Group, Loader, Modal, NumberInput, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core'
import { IconPlus, IconSearch } from '@tabler/icons-react'
import { Suspense, useState } from 'react'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { RadTemplate } from '@/types/radiology'
import { htmlText } from './lib'
import { useRadLists, useRadTemplates, useRadTests, useSaveRadTemplate } from './queries'
import { LazyRichEditor, SectionName } from './shared'

/** Radiology (15-Dec): Investigation templates — ready reports for a test, or for every test of a section. */
export function RadTemplatesPage() {
  const { data: templates } = useRadTemplates()
  const { data: tests } = useRadTests()
  const { data: lists } = useRadLists()
  const canCreate = useCan('masters.radTests.create')
  const canEdit = useCan('masters.radTests.edit')
  const [section, setSection] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<RadTemplate | 'new' | null>(null)
  const testName = (id: string | null) => (id ? (tests?.find((t) => t.test?.id === id)?.service.name ?? '') : '')
  const s = q.trim().toLowerCase()
  const shown = (templates ?? []).filter((t) => (!section || t.section === section) && (!s || t.name.toLowerCase().includes(s) || testName(t.testId).toLowerCase().includes(s)))
  return (
    <Stack gap="lg">
      <PageHeader
        title="Radiology templates"
        meta={templates ? `${templates.length} template${templates.length === 1 ? '' : 's'}` : undefined}
        actions={
          canCreate && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
              New template
            </Button>
          )
        }
      />
      <Group gap="sm" align="flex-end">
        <Select label="Section" placeholder="All" clearable w={200} data={(lists?.sections ?? []).map((x) => ({ value: x.code, label: x.label }))} value={section} onChange={setSection} />
        <TextInput label="Search" placeholder="Template or test" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={280} />
      </Group>
      <Card withBorder radius="md" p={0}>
        <Table highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Template</Table.Th>
              <Table.Th>Section</Table.Th>
              <Table.Th>For test</Table.Th>
              <Table.Th>Finding</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((t) => (
              <Table.Tr key={t.id} style={{ cursor: canEdit ? 'pointer' : undefined }} onClick={() => canEdit && setEditing(t)} aria-label={`Edit ${t.name}`}>
                <Table.Td>
                  {t.name}
                  {!t.active && (
                    <Badge ml={6} size="xs" color="gray">
                      Off
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  <SectionName code={t.section} />
                </Table.Td>
                <Table.Td>
                  {t.testId ? (
                    testName(t.testId)
                  ) : (
                    <Text c="dimmed" size="sm">
                      Any test of the section
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <Text size="sm" lineClamp={1}>
                    {t.finding ?? ''}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
            {!shown.length && (
              <Table.Tr>
                <Table.Td colSpan={4}>
                  <Text c="dimmed" ta="center" py="md" size="sm">
                    No templates.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Card>
      {editing && <TemplateModal t={editing === 'new' ? null : editing} defaultSection={section} onClose={() => setEditing(null)} />}
    </Stack>
  )
}

function TemplateModal({ t, defaultSection, onClose }: { t: RadTemplate | null; defaultSection: string | null; onClose: () => void }) {
  const { data: lists } = useRadLists()
  const { data: tests } = useRadTests()
  const save = useSaveRadTemplate()
  const [name, setName] = useState(t?.name ?? '')
  const [section, setSection] = useState<string | null>(t?.section ?? defaultSection)
  const [testId, setTestId] = useState<string | null>(t?.testId ?? null)
  const [body, setBody] = useState(t?.body ?? '')
  const [finding, setFinding] = useState(t?.finding ?? '')
  const [sortOrder, setSortOrder] = useState<number>(t?.sortOrder ?? 100)
  const [active, setActive] = useState(t?.active ?? true)
  const testOptions = (tests ?? []).filter((r) => r.test && r.test.section === section).map((r) => ({ value: r.test!.id, label: r.service.name }))
  return (
    <Modal opened onClose={onClose} title={t ? `Edit ${t.name}` : 'New template'} size="xl">
      <Stack gap="sm">
        <Group grow align="flex-start">
          <TextInput label="Name" withAsterisk value={name} onChange={(e) => setName(e.currentTarget.value)} maxLength={100} placeholder="e.g. Fatty liver grade I" />
          <Select
            label="Section"
            withAsterisk
            data={(lists?.sections ?? []).map((x) => ({ value: x.code, label: x.label }))}
            value={section}
            onChange={(v) => {
              setSection(v)
              setTestId(null)
            }}
          />
          <Select label="For test" placeholder="Any test of the section" clearable searchable data={testOptions} value={testId} onChange={setTestId} />
        </Group>
        <Suspense
          fallback={
            <Center mih={280}>
              <Loader size="sm" />
            </Center>
          }
        >
          <LazyRichEditor value={body} onChange={setBody} minHeight={280} label="Template" />
        </Suspense>
        <Text size="xs" c="dimmed">
          Leave __ where a value is measured each time (size, weeks…): a report cannot be approved until the blanks are filled.
        </Text>
        <TextInput label="Finding (impression)" maxLength={200} value={finding} onChange={(e) => setFinding(e.currentTarget.value)} />
        <Group>
          <NumberInput label="Order in the list" w={160} min={0} max={100000} value={sortOrder} onChange={(v) => setSortOrder(Number(v) || 0)} />
          <Switch label="In use" mt={24} checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim() || !section || !htmlText(body)}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { id: t?.id, body: { name: name.trim(), section: section!, testId, body, finding: finding.trim() || null, sortOrder, active } },
                {
                  onSuccess: () => {
                    notifySaved('Template saved.')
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

import { Alert, Button, Card, Group, Loader, Select, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconArrowLeft, IconFileSpreadsheet, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { DateRange } from '@/features/pharmacy/shared'
import { exportReport } from '@/features/reports/excel'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { showApiError } from '@/lib/apiErrors'
import type { ReportResult } from '@/types/reports'
import { labQueryFromParams } from './lib'
import { useLabLists, useLabReport, useLabReports } from './queries'

/** Laboratory (14-Dec): lab reports. Filters live in the URL so a report can be bookmarked or printed. */
export function LabReportsPage() {
  const { data: reports } = useLabReports()
  const { data: lists } = useLabLists()
  const [params, setParams] = useSearchParams()
  const key = params.get('report')
  const info = reports?.find((r) => r.key === key)
  const q = labQueryFromParams(params)
  const { data: r, error, isFetching } = useLabReport(info ? info.key : null, q)
  const canPrint = useCan('lab.reports.print')
  const [exporting, setExporting] = useState(false)
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  if (!info)
    return (
      <Stack gap="lg">
        <PageHeader title="Lab reports" />
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {(reports ?? []).map((rep) => (
            <UnstyledButton key={rep.key} onClick={() => set({ report: rep.key })}>
              <Card withBorder radius="md" h="100%">
                <Text fw={600}>{rep.title}</Text>
                <Text size="sm" c="dimmed">
                  {rep.description}
                </Text>
              </Card>
            </UnstyledButton>
          ))}
        </SimpleGrid>
      </Stack>
    )
  const asReport = (x: ReportResult) => x
  return (
    <Stack gap="md">
      <PageHeader
        title={info.title}
        actions={
          <>
            <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              All reports
            </Button>
            {canPrint && (
              <>
                <Button
                  variant="default"
                  leftSection={<IconFileSpreadsheet size={16} />}
                  disabled={!r}
                  loading={exporting}
                  onClick={async () => {
                    setExporting(true)
                    await exportReport(asReport(r!)).catch((e) => showApiError(e))
                    setExporting(false)
                  }}
                >
                  Excel
                </Button>
                <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={`/print/lab-report-list/${info.key}?${params.toString()}`} target="_blank" disabled={!r}>
                  Print
                </Button>
              </>
            )}
          </>
        }
      />
      <Card withBorder radius="md" p="sm">
        <Group gap="sm" align="flex-end" wrap="wrap">
          <DateRange from={q.from} to={q.to} onChange={({ from, to }) => set({ from, to })} />
          {info.key !== 'sampleRejection' && info.key !== 'infectionControl' && (
            <Select
              label="Section"
              placeholder="All"
              clearable
              w={180}
              data={(lists?.sections ?? []).map((s) => ({ value: s.code, label: s.label }))}
              value={q.section ?? null}
              onChange={(v) => set({ section: v })}
            />
          )}
          {isFetching && <Loader size="xs" />}
        </Group>
      </Card>
      {error && <Alert color="red">{isApiError(error) ? error.message : 'Could not run the report.'}</Alert>}
      {r && <ReportBody r={r} />}
    </Stack>
  )
}

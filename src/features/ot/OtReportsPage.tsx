import { Alert, Button, Card, Group, Loader, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconArrowLeft, IconFileSpreadsheet, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { asReport, queryFromParams } from '@/features/pharmacy/lib'
import { DateRange } from '@/features/pharmacy/shared'
import { exportReport } from '@/features/reports/excel'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { showApiError } from '@/lib/apiErrors'
import { useOtReport, useOtReports } from './queries'

/** OT reports (22-Dec): surgical, schedule (operation list), cancelled, surgeon-wise. Stock and consumption are in the pharmacy reports. */
export function OtReportsPage() {
  const { data: reports } = useOtReports()
  const [params, setParams] = useSearchParams()
  const key = params.get('report')
  const info = reports?.find((r) => r.key === key)
  const q = queryFromParams(params)
  const { data: r, error, isFetching } = useOtReport(key, { from: q.from, to: q.to }, !!info)
  const canPrint = useCan('ot.reports.print')
  const canStock = useCan('pharmacy.reports.view')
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
        <PageHeader title="OT reports" />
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
          {canStock && (
            <UnstyledButton component="a" href="/pharmacy/reports">
              <Card withBorder radius="md" h="100%">
                <Text fw={600}>Current stock, issue and consumption</Text>
                <Text size="sm" c="dimmed">
                  The OT store&apos;s stock, items issued to it and items it used up: in the pharmacy reports (choose the OT as the department).
                </Text>
              </Card>
            </UnstyledButton>
          )}
        </SimpleGrid>
      </Stack>
    )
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
                <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={`/print/ot-report/${info.key}?${params.toString()}`} target="_blank" disabled={!r}>
                  Print
                </Button>
              </>
            )}
          </>
        }
      />
      <Card withBorder radius="md" p="sm">
        <Group gap="sm" align="flex-end">
          <DateRange from={q.from} to={q.to} onChange={({ from, to }) => set({ from, to })} />
          {isFetching && <Loader size="xs" />}
        </Group>
      </Card>
      {error && <Alert color="red">{isApiError(error) ? error.message : 'Could not run the report.'}</Alert>}
      {r && <ReportBody r={asReport(r)} />}
    </Stack>
  )
}

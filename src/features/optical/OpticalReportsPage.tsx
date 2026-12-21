import { Alert, Button, Card, Group, Loader, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconArrowLeft, IconFileSpreadsheet, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { asReport, itemLabel, queryFromParams } from '@/features/pharmacy/lib'
import { DateRange, ItemSearch, StoreSelect } from '@/features/pharmacy/shared'
import { OPTICAL_SCOPE, StoreScopeContext } from '@/features/pharmacy/storeScope'
import { exportReport } from '@/features/reports/excel'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { showApiError } from '@/lib/apiErrors'
import { useOpticalReport, useOpticalReports } from './queries'

/** Optical reports (21-Dec): stock reports on the optical store, and orders, prescriptions and margin. */
export function OpticalReportsPage() {
  return (
    <StoreScopeContext.Provider value={OPTICAL_SCOPE}>
      <Reports />
    </StoreScopeContext.Provider>
  )
}

function Reports() {
  const { data: reports } = useOpticalReports()
  const [params, setParams] = useSearchParams()
  const key = params.get('report')
  const info = reports?.find((r) => r.key === key)
  const q = queryFromParams(params)
  const [itemName, setItemName] = useState<string | null>(null)
  const needsItem = info?.needs?.includes('item')
  const { data: r, error, isFetching } = useOpticalReport(key, q, !!info && (!needsItem || !!q.itemId))
  const canPrint = useCan('optical.reports.print')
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
        <PageHeader title="Optical reports" />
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

  const printParams = new URLSearchParams(params)
  if (r?.query.storeId) printParams.set('store', r.query.storeId)
  const printUrl = `/print/optical-report/${info.key}?${printParams.toString()}`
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
                <Button variant="default" leftSection={<IconPrinter size={16} />} component="a" href={printUrl} target="_blank" disabled={!r}>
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
          {info.needs?.includes('store') && <StoreSelect label="Optical store" value={q.storeId ?? r?.query.storeId ?? null} onChange={(v) => set({ store: v })} />}
          {needsItem && (
            <ItemSearch
              label={itemName ? `Item: ${itemName}` : 'Item'}
              w={320}
              onPick={(d) => {
                setItemName(itemLabel(d))
                set({ item: d.id })
              }}
            />
          )}
          {isFetching && <Loader size="xs" />}
        </Group>
      </Card>
      {needsItem && !q.itemId && <Alert color="gray">Choose an item to see its bin card.</Alert>}
      {error && <Alert color="red">{isApiError(error) ? error.message : 'Could not run the report.'}</Alert>}
      {r && <ReportBody r={asReport(r)} />}
    </Stack>
  )
}

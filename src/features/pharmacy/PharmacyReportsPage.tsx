import { Alert, Button, Card, Group, Loader, NumberInput, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconArrowLeft, IconFileSpreadsheet, IconPrinter } from '@tabler/icons-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { exportReport } from '@/features/reports/excel'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { showApiError } from '@/lib/apiErrors'
import { usePharmacyReport, usePharmacyReports, useStores } from './queries'
import { asReport, itemLabel, queryFromParams } from './lib'
import { DateRange, ItemSearch, LocationSelect, StoreSelect } from './shared'

/** Pharmacy reports (10-Dec). Filters live in the URL so a report can be bookmarked or printed. */
export function PharmacyReportsPage() {
  const { data: reports } = usePharmacyReports()
  const [params, setParams] = useSearchParams()
  const key = params.get('report')
  const info = reports?.find((r) => r.key === key)
  const { data: stores } = useStores()
  const parsed = queryFromParams(params)
  // A per-store report (stock, bin card, expiry…) starts on the first store, never "all stores" mixed.
  const q = info?.needs?.includes('store') && !parsed.storeId && stores?.[0] ? { ...parsed, storeId: stores[0].id } : parsed
  const [itemName, setItemName] = useState<string | null>(null)
  const needsItem = info?.needs?.includes('item')
  const { data: r, error, isFetching } = usePharmacyReport(key, q, !!info && (!needsItem || !!q.itemId))
  const canPrint = useCan('pharmacy.reports.print')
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
        <PageHeader title="Pharmacy reports" subtitle="Stock, sales, collections, departments and movement." />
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
  if (q.storeId) printParams.set('store', q.storeId)
  const printUrl = `/print/pharmacy-report/${info.key}?${printParams.toString()}`
  return (
    <Stack gap="md">
      <PageHeader
        title={info.title}
        subtitle={info.description}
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
          <StoreSelect label="Store" value={q.storeId ?? null} onChange={(v) => set({ store: v })} clearable={!info.needs?.includes('store')} placeholder="All stores" allowDeselect={!info.needs?.includes('store')} />
          {info.needs?.includes('department') && <LocationSelect label="Department" clearable placeholder="All departments" value={q.departmentId ?? null} onChange={(v) => set({ dept: v })} />}
          {info.needs?.includes('days') && (
            <NumberInput label="Expiring within (days)" w={170} min={1} max={730} value={q.days ?? 90} onChange={(v) => set({ days: typeof v === 'number' ? String(v) : null })} />
          )}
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

import { useParams, useSearchParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { Letterhead } from '@/features/print/Letterhead'
import { PrintSheet } from '@/features/print/PrintLayout'
import { useLetterhead } from '@/features/print/queries'
import { ReportBody } from '@/features/reports/ReportViewPage'
import { formatDateTime, formatDay } from '@/lib/dates'
import { asReport, queryFromParams } from './lib'
import { usePharmacyReport } from './queries'

/** A4 print of a pharmacy report with the filters it was run with. */
export function PharmacyReportPrint() {
  const { key } = useParams() as { key: string }
  const [p] = useSearchParams()
  const q = queryFromParams(p)
  const { data: r, error } = usePharmacyReport(key, q)
  const { data: lh } = useLetterhead()
  return (
    <PrintSheet title={r?.title ?? 'Report'} size="a4" ready={!!(r && lh)} error={isApiError(error) ? error.message : undefined}>
      {r && lh && (
        <>
          <Letterhead c={lh} />
          <div style={{ fontSize: 16, fontWeight: 700 }}>{r.title}</div>
          <div className="muted" style={{ marginBottom: 8 }}>
            {formatDay(q.from)} to {formatDay(q.to)} · printed {formatDateTime(r.generatedAt)}
          </div>
          <ReportBody r={asReport(r)} forPrint />
        </>
      )}
    </PrintSheet>
  )
}

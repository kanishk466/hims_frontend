import type { Finding, FindingStatus, RevenueKind, RevenueOverview, RevenueSettings, RunResult } from '@/types/revenue'
import { request } from './client'

/** Revenue guard (23-Dec). */
export type FindingQuery = { status: FindingStatus; rule?: string; kind?: RevenueKind; q?: string }
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const revenueOverview = (): Promise<RevenueOverview> => request('/revenue/overview')
export const revenueFindings = (q: FindingQuery): Promise<Finding[]> => request(`/revenue/findings${qs(q)}`)
export const runRevenueCheck = (): Promise<RunResult> => request('/revenue/run', { method: 'POST', body: {} })
export const markFindingOk = (id: string, reason: string): Promise<Finding> => request(`/revenue/findings/${id}/ok`, { method: 'POST', body: { reason } })
export const reopenFinding = (id: string): Promise<Finding> => request(`/revenue/findings/${id}/reopen`, { method: 'POST', body: {} })
export const saveRevenueSettings = (body: RevenueSettings): Promise<RevenueOverview> => request('/revenue/settings', { method: 'POST', body })

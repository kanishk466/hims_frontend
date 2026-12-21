import type { GlassRx } from '@/types/eye'
import type { OpticalOrder, OpticalOrderRow, OpticalReportInfo, OpticalReportResult, OpticalRx, OrderInput, PrescriptionRow } from '@/types/optical'
import type { PharmacyReportQuery } from '@/types/pharmacy'
import { request } from './client'

/** Optical store (21-Dec): the backend's /optical routes. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export interface OrdersQuery {
  from?: string
  to?: string
  status?: string
  q?: string
  patientId?: string
  open?: boolean
}

export const opticalStores = (): Promise<{ id: string; name: string }[]> => request('/optical/stores')
export const opticalPrescriptions = (q: { from?: string; to?: string; q?: string; patientId?: string }): Promise<PrescriptionRow[]> => request(`/optical/prescriptions${qs(q)}`)
export const rxVersions = (visitId: string): Promise<OpticalRx[]> => request(`/optical/prescriptions/${visitId}/versions`)
export const rxVersion = (id: string): Promise<OpticalRx> => request(`/optical/rx-versions/${id}`)
export const saveRxVersion = (body: { visitId: string; rx: Partial<GlassRx>; reason: string }): Promise<OpticalRx> => request('/optical/rx-versions', { method: 'POST', body })
export const opticalOrders = (q: OrdersQuery): Promise<OpticalOrderRow[]> => request(`/optical/orders${qs(q)}`)
export const opticalOrder = (id: string): Promise<OpticalOrder> => request(`/optical/orders/${id}`)
export const createOpticalOrder = (body: OrderInput): Promise<OpticalOrder> => request('/optical/orders', { method: 'POST', body })
export const setOpticalStatus = (id: string, body: { status: string; note?: string }): Promise<OpticalOrder> => request(`/optical/orders/${id}/status`, { method: 'POST', body })
export const addFreeItems = (id: string, body: { lines: { itemId: string; qty: number }[] }): Promise<OpticalOrder> => request(`/optical/orders/${id}/free-items`, { method: 'POST', body })
export const returnOpticalItems = (
  id: string,
  body: { lines: { billLineId: string; qty: number }[]; reason: string; refundTo: 'cash' | 'advance' },
): Promise<{ noteNo: string; refundPaise: number; refundReceiptNo: string | null; order: OpticalOrder }> => request(`/optical/orders/${id}/return`, { method: 'POST', body })
export const reverseOpticalOrder = (
  id: string,
  body: { reason: string; refundTo: 'original' | 'cash' | 'advance'; supervisorOverride?: { username: string; pin: string }; selfApprovalReason?: string },
): Promise<OpticalOrder> => request(`/optical/orders/${id}/reverse`, { method: 'POST', body })
export const opticalReports = (): Promise<OpticalReportInfo[]> => request('/optical/reports')
export const runOpticalReport = (key: string, q: PharmacyReportQuery): Promise<OpticalReportResult> =>
  request(`/optical/reports/${key}${qs({ from: q.from, to: q.to, storeId: q.storeId, itemId: q.itemId })}`)

import type { IsoDateTime } from './common'
import type { EyePatient, GlassRx } from './eye'
import type { BillView } from './opd'
import type { PharmacyReportResult, ReturnableLine } from './pharmacy'

/** Calendar date, YYYY-MM-DD. */
type IsoDate = string

/** Optical store (21-Dec): the backend's /optical routes. */
export const OPTICAL_STAGES = ['pending', 'confirmed', 'sentToStore', 'callForFrame', 'overseasPlaced', 'sentToLab', 'sentToQuality', 'sentToFitting', 'readyForDelivery', 'delivered'] as const
export type OpticalStatus = (typeof OPTICAL_STAGES)[number] | 'returned' | 'reversed'

export const OPTICAL_STATUS_LABELS: Record<OpticalStatus, string> = {
  pending: 'Pending (deposit not paid)',
  confirmed: 'Order confirmed',
  sentToStore: 'Sent to store',
  callForFrame: 'Call to bring frame',
  overseasPlaced: 'Overseas placed',
  sentToLab: 'Sent to lab',
  sentToQuality: 'Sent to quality',
  sentToFitting: 'Sent to fitting',
  readyForDelivery: 'Ready for delivery',
  delivered: 'Delivered',
  returned: 'Returned',
  reversed: 'Reversed',
}

export const OPTICAL_STATUS_COLORS: Record<OpticalStatus, string> = {
  pending: 'yellow',
  confirmed: 'blue',
  sentToStore: 'indigo',
  callForFrame: 'orange',
  overseasPlaced: 'grape',
  sentToLab: 'violet',
  sentToQuality: 'cyan',
  sentToFitting: 'teal',
  readyForDelivery: 'lime',
  delivered: 'green',
  returned: 'gray',
  reversed: 'red',
}

/** The stages a confirmed order can be moved to, in order. */
export type OpticalNextStatus = Exclude<OpticalStatus, 'pending' | 'confirmed' | 'returned' | 'reversed'>
export const OPTICAL_NEXT: OpticalNextStatus[] = ['sentToStore', 'callForFrame', 'overseasPlaced', 'sentToLab', 'sentToQuality', 'sentToFitting', 'readyForDelivery', 'delivered']
/** Stages that are often skipped (shown as a choice, not the default next step). */
export const OPTICAL_OPTIONAL: OpticalStatus[] = ['callForFrame', 'overseasPlaced']

export const OPTICAL_CATEGORIES = ['Frame', 'Lens', 'Sunglass', 'Contact lens', 'Accessory'] as const

export interface OpticalOrderRow {
  id: string
  orderNo: string
  status: OpticalStatus
  statusLabel: string
  patient: EyePatient
  storeId: string
  billId: string | null
  billNo: string
  payerId: string
  payerName: string
  items: string
  netPaise: number
  paidPaise: number
  balancePaise: number
  panelPaise: number
  depositPaise: number
  expectedDate: IsoDate | null
  deliveredAt: IsoDateTime | null
  createdAt: IsoDateTime
  createdByName: string
  ageDays: number
}

export interface OpticalRx {
  versionId: string | null
  version: number
  visitId: string
  visitNo: string
  visitDate: IsoDate
  doctorName: string
  rx: Partial<GlassRx>
  byName: string
  at: IsoDateTime
  reason: string
}

export interface OpticalOrder extends OpticalOrderRow {
  visitId: string | null
  rxVersionId: string | null
  lines: { itemId: string; name: string; category: string; qty: number }[]
  freeItems: { itemId: string; name: string; batchId: string; qty: number; at: IsoDateTime; byName: string }[]
  history: { at: IsoDateTime; status: OpticalStatus | 'note'; by: string; note?: string }[]
  remarks: string
  bill: BillView | null
  rx: OpticalRx | null
  returnable: ReturnableLine[]
}

export interface PrescriptionRow {
  visitId: string
  visitNo: string
  visitDate: IsoDate
  patient: EyePatient
  doctorName: string
  latest: OpticalRx
  versions: number
  orders: { id: string; orderNo: string; status: OpticalStatus }[]
}

export interface OrderInput {
  storeId: string
  patientId: string
  visitId?: string
  rxVersionId?: string
  payerId: string
  panelApprovalNo?: string
  lines: { itemId: string; qty: number; batchId?: string }[]
  discountPercent: number
  discountReason?: string
  supervisorOverride?: { username: string; pin: string }
  depositPaise: number
  expectedDate?: IsoDate
  remarks?: string
}

export interface OpticalReportInfo {
  key: string
  title: string
  description: string
  needs?: ('store' | 'item')[]
}
export type OpticalReportResult = PharmacyReportResult

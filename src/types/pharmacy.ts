import type { IsoDateTime } from './common'
import type { ReportChart, ReportColumn, ReportRow, ReportTile } from './reports'

/** Calendar date, YYYY-MM-DD. */
type IsoDate = string

/** Pharmacy (10-Dec). Shapes mirror the backend's src/pharmacy services. */

export interface Store {
  id: string
  name: string
  code: string
  type: 'pharmacy'
  active: boolean
}

export interface Location {
  id: string
  name: string
  type: string
}

export interface Generic {
  id: string
  name: string
  active: boolean
}

export interface Supplier {
  id: string
  name: string
  gstin: string | null
  drugLicenseNo: string | null
  phone: string | null
  address: string | null
  active: boolean
}
export interface SupplierInput {
  name: string
  gstin?: string
  drugLicenseNo?: string
  phone?: string
  address?: string
}

export type StockStatus = 'ok' | 'low' | 'out' | 'over'
export const STOCK_STATUS_LABELS: Record<StockStatus, string> = { ok: 'OK', low: 'Low', out: 'Out of stock', over: 'Above max' }
export const STOCK_STATUS_COLORS: Record<StockStatus, string> = { ok: 'teal', low: 'orange', out: 'red', over: 'grape' }

export interface StockRow {
  itemId: string
  name: string
  code: string | null
  generic: string
  itemType: string
  unit: string
  rackName: string | null
  shelfName: string | null
  qty: number
  expiredQty: number
  batches: number
  nearestExpiry: IsoDate | null
  mrpPaise: number | null
  costValuePaise: number
  mrpValuePaise: number
  minLevel: number
  maxLevel: number
  reorderLevel: number
  reorderQty: number
  status: StockStatus
}

export interface BatchRow {
  id: string
  storeId: string
  itemId: string
  batchNo: string
  expiry: IsoDate
  qty: number
  costPaise: number
  mrpPaise: number
  gstPercent: number
  expired: boolean
  daysToExpiry: number
}

export interface SaleSearchRow {
  itemId: string
  name: string
  code: string | null
  generic: string
  form: string
  unit: string
  itemType: string
  schedule: string
  highAlert: boolean
  qty: number
  mrpPaise: number | null
  nearestExpiry: IsoDate | null
  rackName: string | null
}

export interface PrescriptionForSale {
  noteId: string
  visitId: string
  signedAt: IsoDateTime
  doctorName: string
  dispensedAt: IsoDateTime | null
  items: { key?: string; itemId: string; name: string; generic: string; dose: string; frequency: string; duration: string; prescribedQty: number | null; inStock: number; mrpPaise: number | null }[]
}

export interface StockEntryLineInput {
  itemId: string
  batchNo: string
  expiry: IsoDate
  qty: number
  freeQty: number
  costPaise: number
  mrpPaise: number
  gstPercent: number
}
export interface StockEntryInput {
  kind: 'purchase' | 'opening'
  storeId: string
  supplierId?: string
  invoiceNo?: string
  invoiceDate?: IsoDate
  remarks?: string
  lines: StockEntryLineInput[]
}
export interface StockEntry {
  id: string
  entryNo: string
  kind: 'purchase' | 'opening'
  storeId: string
  supplierId: string | null
  supplierName: string | null
  invoiceNo: string | null
  invoiceDate: IsoDate | null
  lines: (StockEntryLineInput & { name: string; batchId: string })[]
  totalCostPaise: number
  remarks: string | null
  at: IsoDateTime
  byName: string
}

export interface LevelsInput {
  itemIds: string[]
  minLevel?: number
  maxLevel?: number
  reorderLevel?: number
  reorderQty?: number
  rackName?: string
  shelfName?: string
}
export interface AdjustmentInput {
  kind: 'adjust' | 'supplierReturn'
  storeId: string
  reason: string
  lines: { batchId: string; qty: number }[]
}
export interface ReorderRow {
  itemId: string
  name: string
  unit: string
  qty: number
  suggestQty: number
}

export interface WalkInInput {
  name: string
  ageYears?: number
  gender?: 'M' | 'F' | 'O'
  mobile?: string
}
export interface SaleInput {
  storeId: string
  patientId?: string
  walkIn?: WalkInInput
  payerId: string
  panelApprovalNo?: string
  prescribedBy?: string
  prescriptionNoteId?: string
  remarks?: string
  lines: { itemId: string; qty: number; batchId?: string }[]
  discountPercent: number
  discountReason?: string
  supervisorOverride?: { username: string; pin: string }
}

export interface SaleRow {
  id: string
  billNo: string
  at: IsoDateTime
  patientId: string
  patientName: string
  uhid: string | null
  walkIn: boolean
  mobile: string | null
  payerName: string
  storeName: string
  items: number
  grossPaise: number
  netPaise: number
  paidPaise: number
  balancePaise: number
  returnedPaise: number
  status: string
  receiptNos: string[]
  createdByName: string
}

export interface ReturnableLine {
  billLineId: string
  itemId: string
  name: string
  batchNo: string
  expiry: IsoDate
  unit: string
  soldQty: number
  returnedQty: number
  returnableQty: number
  ratePaise: number
  patientPaise: number
}
export interface ReturnInput {
  billId: string
  lines: { billLineId: string; qty: number }[]
  reason: string
  refundTo: 'cash' | 'advance'
}
export interface ReturnResult {
  noteId: string
  noteNo: string
  refundPaise: number
  refundReceiptNo: string | null
}
export interface ReturnRow {
  id: string
  noteNo: string
  at: IsoDateTime
  billId: string
  billNo: string
  patientName: string
  uhid: string | null
  items: { name: string; qty: number }[]
  amountPaise: number
  reason: string
  byName: string
}

export type RequisitionStatus = 'pending' | 'approved' | 'partial' | 'issued' | 'rejected' | 'cancelled'
export const REQUISITION_STATUS_LABELS: Record<RequisitionStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  partial: 'Partly issued',
  issued: 'Issued',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}
export const REQUISITION_STATUS_COLORS: Record<RequisitionStatus, string> = {
  pending: 'yellow',
  approved: 'blue',
  partial: 'cyan',
  issued: 'teal',
  rejected: 'red',
  cancelled: 'gray',
}
export interface RequisitionLine {
  itemId: string
  name: string
  unit: string
  requestedQty: number
  approvedQty: number | null
  issuedQty: number
  remarks?: string
}
export interface Requisition {
  id: string
  reqNo: string
  departmentId: string
  departmentName: string
  storeId: string
  storeName: string
  priority: 'normal' | 'urgent'
  lines: RequisitionLine[]
  status: RequisitionStatus
  narration: string | null
  createdByName: string
  createdAt: IsoDateTime
  decidedByName: string | null
  decidedAt: IsoDateTime | null
  decisionNote: string | null
  lastIssuedAt: IsoDateTime | null
}
export interface RequisitionInput {
  departmentId: string
  storeId: string
  priority: 'normal' | 'urgent'
  narration?: string
  lines: { itemId: string; qty: number; remarks?: string }[]
}
export interface DeptReturnInput {
  departmentId: string
  storeId: string
  reason: string
  lines: { batchId: string; qty: number }[]
}
export interface DeptReturnRow {
  docNo: string
  at: IsoDateTime
  departmentName: string
  storeName: string
  reason: string | null
  byName: string
  items: { name: string; batchNo: string; qty: number }[]
}
export interface ConsumeInput {
  storeId: string
  note?: string
  lines: { itemId: string; qty: number }[]
}

export interface PharmacyReportInfo {
  key: string
  title: string
  description: string
  needs?: ('store' | 'item' | 'department' | 'days')[]
}
export interface PharmacyReportQuery {
  from: IsoDate
  to: IsoDate
  storeId?: string
  itemId?: string
  departmentId?: string
  days?: number
}
export interface PharmacyReportResult {
  key: string
  title: string
  query: PharmacyReportQuery
  tiles: ReportTile[]
  chart?: ReportChart
  chartTitle?: string
  columns: ReportColumn[]
  rows: ReportRow[]
  totals?: ReportRow
  note?: string
  generatedAt: IsoDateTime
  clinicName: string
}

import type { BillView } from '@/types/opd'
import type { BillPreview } from './billing'
import type {
  AdjustmentInput,
  BatchRow,
  ConsumeInput,
  DeptReturnInput,
  DeptReturnRow,
  Generic,
  LevelsInput,
  Location,
  Manufacturer,
  ManufacturerInput,
  PharmacyReportInfo,
  PurchaseOrder,
  PurchaseOrderInput,
  PurchaseRequest,
  PurchaseRequestInput,
  ReturnRequest,
  StockTake,
  PharmacyReportQuery,
  PharmacyReportResult,
  PrescriptionForSale,
  ReorderRow,
  Requisition,
  RequisitionInput,
  ReturnableLine,
  ReturnInput,
  ReturnResult,
  ReturnRow,
  SaleInput,
  SaleRow,
  SaleSearchRow,
  StockEntry,
  StockEntryInput,
  StockRow,
  Store,
  Supplier,
  SupplierInput,
} from '@/types/pharmacy'
import { request } from './client'

/** Pharmacy (10-Dec): every call goes to the backend's /pharmacy routes. */

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const listStores = (): Promise<Store[]> => request('/pharmacy/stores')
export const listLocations = (): Promise<Location[]> => request('/pharmacy/locations')
/** Role-wise stores (12-Dec): departments still holding pharmacy stock/history from before, and moving them to a role. */
export interface LegacyLocation {
  id: string
  name: string
  batches: number
  stockQty: number
  openRequisitions: number
}
export const listLegacyLocations = (): Promise<LegacyLocation[]> => request('/pharmacy/legacy-locations')
export const moveLegacyLocation = (departmentId: string, roleId: string): Promise<{ ok: true }> => request(`/pharmacy/legacy-locations/${departmentId}/move`, { method: 'POST', body: { roleId } })

export const listGenericsMaster = (includeInactive = false): Promise<Generic[]> => request(`/pharmacy/generics${qs({ includeInactive })}`)
export const createGeneric = (body: { name: string; strength?: string; strengthUnit?: string }): Promise<Generic> => request('/pharmacy/generics', { method: 'POST', body })
export const updateGeneric = (id: string, body: { name?: string; strength?: string; strengthUnit?: string; active?: boolean }): Promise<Generic> =>
  request(`/pharmacy/generics/${id}`, { method: 'PATCH', body })

export const listSuppliers = (includeInactive = false): Promise<Supplier[]> => request(`/pharmacy/suppliers${qs({ includeInactive })}`)
export const createSupplier = (input: SupplierInput): Promise<Supplier> => request('/pharmacy/suppliers', { method: 'POST', body: input })
export const updateSupplier = (id: string, body: Partial<SupplierInput> & { active?: boolean }): Promise<Supplier> => request(`/pharmacy/suppliers/${id}`, { method: 'PATCH', body })

export const getStock = (q: { storeId: string; q?: string; itemType?: string; includeZero?: boolean; status?: string }): Promise<StockRow[]> => request(`/pharmacy/stock${qs(q)}`)
export const getItemBatches = (storeId: string, itemId: string): Promise<BatchRow[]> => request(`/pharmacy/stock/${storeId}/items/${itemId}/batches`)
export const listStockEntries = (q: { from?: string; to?: string; storeId?: string; status?: string; q?: string }): Promise<StockEntry[]> => request(`/pharmacy/stock-entries${qs(q)}`)
export const createStockEntry = (input: StockEntryInput): Promise<StockEntry> => request('/pharmacy/stock-entries', { method: 'POST', body: input })
export const updateStockEntry = (id: string, input: StockEntryInput): Promise<StockEntry> => request(`/pharmacy/stock-entries/${id}`, { method: 'PUT', body: input })
export const postStockEntry = (id: string): Promise<StockEntry> => request(`/pharmacy/stock-entries/${id}/post`, { method: 'POST', body: {} })
export const deleteStockEntry = (id: string): Promise<{ ok: true }> => request(`/pharmacy/stock-entries/${id}`, { method: 'DELETE' })
export const setLevels = (input: LevelsInput): Promise<{ updated: number }> => request('/pharmacy/stock/levels', { method: 'POST', body: input })
export const renewExpiry = (batchId: string, body: { expiry: string; reason: string }): Promise<BatchRow> => request(`/pharmacy/batches/${batchId}/expiry`, { method: 'POST', body })
export const adjustStock = (input: AdjustmentInput): Promise<{ docNo: string; lines: number }> => request('/pharmacy/stock/adjustments', { method: 'POST', body: input })
export const reorderSuggestions = (storeId: string): Promise<ReorderRow[]> => request(`/pharmacy/stock/reorder${qs({ storeId })}`)

export const searchForSale = (q: { storeId: string; q: string }): Promise<SaleSearchRow[]> => request(`/pharmacy/search${qs(q)}`)
export const prescriptionsFor = (patientId: string, storeId: string): Promise<PrescriptionForSale[]> => request(`/pharmacy/patients/${patientId}/prescriptions${qs({ storeId })}`)
export const previewSale = (input: SaleInput): Promise<BillPreview> => request('/pharmacy/sales/preview', { method: 'POST', body: input })
export const createSale = (input: SaleInput): Promise<BillView> => request('/pharmacy/sales', { method: 'POST', body: input })
export const listSales = (q: { from?: string; to?: string }): Promise<SaleRow[]> => request(`/pharmacy/sales${qs(q)}`)

export const lookupReturnable = (no: string): Promise<{ bill: BillView; lines: ReturnableLine[] }> => request(`/pharmacy/returns/lookup${qs({ no })}`)
export const createReturn = (input: ReturnInput): Promise<ReturnResult> => request('/pharmacy/returns', { method: 'POST', body: input })
export const listReturns = (q: { from?: string; to?: string }): Promise<ReturnRow[]> => request(`/pharmacy/returns${qs(q)}`)

export const listRequisitions = (q: { from?: string; to?: string; status?: string; departmentId?: string; reqNo?: string }): Promise<Requisition[]> => request(`/pharmacy/requisitions${qs(q)}`)
export const createRequisition = (input: RequisitionInput): Promise<Requisition> => request('/pharmacy/requisitions', { method: 'POST', body: input })
export const decideRequisition = (id: string, body: { approve: boolean; note?: string; lines: { itemId: string; approvedQty: number }[] }): Promise<Requisition> =>
  request(`/pharmacy/requisitions/${id}/decide`, { method: 'POST', body })
export const cancelRequisition = (id: string, reason: string): Promise<Requisition> => request(`/pharmacy/requisitions/${id}/cancel`, { method: 'POST', body: { reason } })
export const issueRequisition = (id: string, lines: { itemId: string; qty: number }[]): Promise<Requisition> => request(`/pharmacy/requisitions/${id}/issue`, { method: 'POST', body: { lines } })
export const deptReturn = (input: DeptReturnInput): Promise<{ docNo: string }> => request('/pharmacy/dept-returns', { method: 'POST', body: input })
export const listDeptReturns = (q: { from?: string; to?: string; departmentId?: string }): Promise<DeptReturnRow[]> => request(`/pharmacy/dept-returns${qs(q)}`)
export const consume = (input: ConsumeInput): Promise<{ docNo: string }> => request('/pharmacy/consumption', { method: 'POST', body: input })

export const listPharmacyReports = (): Promise<PharmacyReportInfo[]> => request('/pharmacy/reports')
export const runPharmacyReport = (key: string, q: PharmacyReportQuery): Promise<PharmacyReportResult> => request(`/pharmacy/reports/${key}${qs({ ...q })}`)

// ---------------------------------------------------------------- Main Drug Store (13-Dec)
export const listPurchaseRequests = (q: { from?: string; to?: string; status?: string; storeId?: string; storeType?: string; q?: string }): Promise<PurchaseRequest[]> =>
  request(`/pharmacy/purchase-requests${qs(q)}`)
export const createPurchaseRequest = (input: PurchaseRequestInput): Promise<PurchaseRequest> => request('/pharmacy/purchase-requests', { method: 'POST', body: input })
export const decidePurchaseRequests = (body: { ids: string[]; approve: boolean; reason?: string; lines?: { index: number; qty: number }[] }): Promise<PurchaseRequest[]> =>
  request('/pharmacy/purchase-requests/decide', { method: 'POST', body })
export const cancelPurchaseRequest = (id: string, reason: string): Promise<PurchaseRequest> => request(`/pharmacy/purchase-requests/${id}/cancel`, { method: 'POST', body: { reason } })

export const listPurchaseOrders = (q: { from?: string; to?: string; status?: string; supplierId?: string; storeId?: string; q?: string }): Promise<PurchaseOrder[]> =>
  request(`/pharmacy/purchase-orders${qs(q)}`)
export const getPurchaseOrder = (id: string): Promise<PurchaseOrder> => request(`/pharmacy/purchase-orders/${id}`)
export const createPurchaseOrder = (input: PurchaseOrderInput): Promise<PurchaseOrder> => request('/pharmacy/purchase-orders', { method: 'POST', body: input })
export const approvePurchaseOrder = (id: string): Promise<PurchaseOrder> => request(`/pharmacy/purchase-orders/${id}/approve`, { method: 'POST', body: {} })
export const cancelPurchaseOrder = (id: string, reason: string): Promise<PurchaseOrder> => request(`/pharmacy/purchase-orders/${id}/cancel`, { method: 'POST', body: { reason } })

export const listStockTakes = (q: { from?: string; to?: string; status?: string; storeId?: string }): Promise<StockTake[]> => request(`/pharmacy/stock-takes${qs(q)}`)
export const createStockTake = (input: { storeId: string; remarks?: string; lines: { batchId: string; countedQty: number }[] }): Promise<StockTake> =>
  request('/pharmacy/stock-takes', { method: 'POST', body: input })
export const decideStockTake = (id: string, body: { approve: boolean; reason?: string }): Promise<StockTake> => request(`/pharmacy/stock-takes/${id}/decide`, { method: 'POST', body })

export const listReturnRequests = (q: { from?: string; to?: string; status?: string; storeId?: string; fromRoleId?: string }): Promise<ReturnRequest[]> => request(`/pharmacy/return-requests${qs(q)}`)
export const createReturnRequest = (input: { fromRoleId: string; storeId: string; reason: string; lines: { batchId: string; qty: number }[] }): Promise<ReturnRequest> =>
  request('/pharmacy/return-requests', { method: 'POST', body: input })
export const decideReturnRequest = (id: string, body: { approve: boolean; reason?: string }): Promise<ReturnRequest> => request(`/pharmacy/return-requests/${id}/decide`, { method: 'POST', body })
export const cancelReturnRequest = (id: string): Promise<ReturnRequest> => request(`/pharmacy/return-requests/${id}/cancel`, { method: 'POST', body: {} })

export const directIssue = (input: { storeId: string; departmentId: string; note?: string; lines: { itemId: string; qty: number }[] }): Promise<Requisition> =>
  request('/pharmacy/direct-issue', { method: 'POST', body: input })
export const changeBatchPrice = (batchId: string, body: { costPaise?: number; mrpPaise?: number; reason: string }): Promise<{ id: string; costPaise: number; mrpPaise: number }> =>
  request(`/pharmacy/batches/${batchId}/price`, { method: 'POST', body })

export const listManufacturers = (all = false): Promise<Manufacturer[]> => request(`/pharmacy/manufacturers${qs({ all })}`)
export const saveManufacturer = (id: string | null, input: ManufacturerInput): Promise<Manufacturer> =>
  request(id ? `/pharmacy/manufacturers/${id}` : '/pharmacy/manufacturers', { method: id ? 'PUT' : 'POST', body: input })
export const getStockEntry = (id: string): Promise<StockEntry> => request(`/pharmacy/stock-entries/${id}`)

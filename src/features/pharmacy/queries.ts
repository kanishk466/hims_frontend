import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/pharmacy'
import type { PharmacyReportQuery } from '@/types/pharmacy'

/** Anything that moves stock or money refreshes every pharmacy list and the OPD bill caches. */
function usePharmacyMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const k of ['pharmacy', 'bills', 'billing', 'patients', 'patient', 'account', 'receipts', 'reports', 'dayEnd']) qc.invalidateQueries({ queryKey: [k] })
    },
  })
}

export const useStores = () => useQuery({ queryKey: ['pharmacy', 'stores'], queryFn: api.listStores, staleTime: 60_000 })
export const useLocations = () => useQuery({ queryKey: ['pharmacy', 'locations'], queryFn: api.listLocations, staleTime: 60_000 })
export const useLegacyLocations = (enabled: boolean) => useQuery({ queryKey: ['pharmacy', 'legacy'], queryFn: api.listLegacyLocations, enabled })
export const useMoveLegacyLocation = () => usePharmacyMutation(({ departmentId, roleId }: { departmentId: string; roleId: string }) => api.moveLegacyLocation(departmentId, roleId))

export const useGenericsMaster = (includeInactive = false) => useQuery({ queryKey: ['pharmacy', 'generics', includeInactive], queryFn: () => api.listGenericsMaster(includeInactive) })
export const useCreateGeneric = () => usePharmacyMutation(api.createGeneric)
export const useUpdateGeneric = () => usePharmacyMutation(({ id, body }: { id: string; body: { name?: string; strength?: string; strengthUnit?: string; active?: boolean } }) => api.updateGeneric(id, body))

export const useSuppliers = (includeInactive = false) => useQuery({ queryKey: ['pharmacy', 'suppliers', includeInactive], queryFn: () => api.listSuppliers(includeInactive) })
export const useSaveSupplier = () =>
  usePharmacyMutation(({ id, input }: { id?: string; input: Parameters<typeof api.createSupplier>[0] & { active?: boolean } }) => (id ? api.updateSupplier(id, input) : api.createSupplier(input)))

export const useStock = (q: { storeId: string | null; q?: string; itemType?: string; includeZero?: boolean; status?: string }) =>
  useQuery({ queryKey: ['pharmacy', 'stock', q], queryFn: () => api.getStock({ ...q, storeId: q.storeId! }), enabled: !!q.storeId, placeholderData: keepPreviousData })
export const useItemBatches = (storeId: string | null, itemId: string | null) =>
  useQuery({ queryKey: ['pharmacy', 'batches', storeId, itemId], queryFn: () => api.getItemBatches(storeId!, itemId!), enabled: !!storeId && !!itemId })
export const useStockEntries = (q: { from?: string; to?: string; storeId?: string; status?: string; q?: string }) => useQuery({ queryKey: ['pharmacy', 'entries', q], queryFn: () => api.listStockEntries(q) })
export const useCreateStockEntry = () => usePharmacyMutation(api.createStockEntry)
export const useUpdateStockEntry = () => usePharmacyMutation(({ id, input }: { id: string; input: Parameters<typeof api.updateStockEntry>[1] }) => api.updateStockEntry(id, input))
export const usePostStockEntry = () => usePharmacyMutation(api.postStockEntry)
export const useDeleteStockEntry = () => usePharmacyMutation(api.deleteStockEntry)
export const useSetLevels = () => usePharmacyMutation(api.setLevels)
export const useRenewExpiry = () => usePharmacyMutation(({ batchId, expiry, reason }: { batchId: string; expiry: string; reason: string }) => api.renewExpiry(batchId, { expiry, reason }))
export const useAdjustStock = () => usePharmacyMutation(api.adjustStock)
export const useReorder = (storeId: string | null, enabled = true) =>
  useQuery({ queryKey: ['pharmacy', 'reorder', storeId], queryFn: () => api.reorderSuggestions(storeId!), enabled: !!storeId && enabled })

export const useSaleSearch = (storeId: string | null, q: string) =>
  useQuery({ queryKey: ['pharmacy', 'search', storeId, q], queryFn: () => api.searchForSale({ storeId: storeId!, q }), enabled: !!storeId && q.trim().length >= 2, placeholderData: keepPreviousData })
export const usePrescriptionsFor = (patientId: string | null, storeId: string | null, enabled: boolean) =>
  useQuery({ queryKey: ['pharmacy', 'rx', patientId, storeId], queryFn: () => api.prescriptionsFor(patientId!, storeId!), enabled: enabled && !!patientId && !!storeId })
export const useCreateSale = () => usePharmacyMutation(api.createSale)
export const useSales = (q: { from?: string; to?: string }) => useQuery({ queryKey: ['pharmacy', 'sales', q], queryFn: () => api.listSales(q) })

export const useCreateReturn = () => usePharmacyMutation(api.createReturn)
export const useReturns = (q: { from?: string; to?: string }) => useQuery({ queryKey: ['pharmacy', 'returns', q], queryFn: () => api.listReturns(q) })

export const useRequisitions = (q: { from?: string; to?: string; status?: string; departmentId?: string }) =>
  useQuery({ queryKey: ['pharmacy', 'requisitions', q], queryFn: () => api.listRequisitions(q) })
export const useCreateRequisition = () => usePharmacyMutation(api.createRequisition)
export const useDecideRequisition = () => usePharmacyMutation(({ id, ...body }: { id: string; approve: boolean; note?: string; lines: { itemId: string; approvedQty: number }[] }) => api.decideRequisition(id, body))
export const useCancelRequisition = () => usePharmacyMutation(({ id, reason }: { id: string; reason: string }) => api.cancelRequisition(id, reason))
export const useIssueRequisition = () => usePharmacyMutation(({ id, lines }: { id: string; lines: { itemId: string; qty: number }[] }) => api.issueRequisition(id, lines))
export const useDeptReturn = () => usePharmacyMutation(api.deptReturn)
export const useDeptReturns = (q: { from?: string; to?: string }) => useQuery({ queryKey: ['pharmacy', 'deptReturns', q], queryFn: () => api.listDeptReturns(q) })
export const useConsume = () => usePharmacyMutation(api.consume)

export const usePharmacyReports = () => useQuery({ queryKey: ['pharmacy', 'reports'], queryFn: api.listPharmacyReports, staleTime: 300_000 })
export const usePharmacyReport = (key: string | null, q: PharmacyReportQuery, enabled = true) =>
  useQuery({ queryKey: ['pharmacy', 'report', key, q], queryFn: () => api.runPharmacyReport(key!, q), enabled: !!key && enabled, retry: false })

// Main Drug Store (13-Dec)
export const usePurchaseRequests = (q: Parameters<typeof api.listPurchaseRequests>[0], enabled = true) =>
  useQuery({ queryKey: ['pharmacy', 'purchaseRequests', q], queryFn: () => api.listPurchaseRequests(q), enabled })
export const useCreatePurchaseRequest = () => usePharmacyMutation(api.createPurchaseRequest)
export const useDecidePurchaseRequests = () => usePharmacyMutation(api.decidePurchaseRequests)
export const useCancelPurchaseRequest = () => usePharmacyMutation(({ id, reason }: { id: string; reason: string }) => api.cancelPurchaseRequest(id, reason))

export const usePurchaseOrders = (q: Parameters<typeof api.listPurchaseOrders>[0], enabled = true) =>
  useQuery({ queryKey: ['pharmacy', 'purchaseOrders', q], queryFn: () => api.listPurchaseOrders(q), enabled })
export const usePurchaseOrder = (id: string | null) => useQuery({ queryKey: ['pharmacy', 'purchaseOrder', id], queryFn: () => api.getPurchaseOrder(id!), enabled: !!id })
export const useCreatePurchaseOrder = () => usePharmacyMutation(api.createPurchaseOrder)
export const useApprovePurchaseOrder = () => usePharmacyMutation(api.approvePurchaseOrder)
export const useCancelPurchaseOrder = () => usePharmacyMutation(({ id, reason }: { id: string; reason: string }) => api.cancelPurchaseOrder(id, reason))

export const useStockTakes = (q: Parameters<typeof api.listStockTakes>[0]) => useQuery({ queryKey: ['pharmacy', 'stockTakes', q], queryFn: () => api.listStockTakes(q) })
export const useCreateStockTake = () => usePharmacyMutation(api.createStockTake)
export const useDecideStockTake = () => usePharmacyMutation(({ id, ...body }: { id: string; approve: boolean; reason?: string }) => api.decideStockTake(id, body))

export const useReturnRequests = (q: Parameters<typeof api.listReturnRequests>[0]) => useQuery({ queryKey: ['pharmacy', 'returnRequests', q], queryFn: () => api.listReturnRequests(q) })
export const useCreateReturnRequest = () => usePharmacyMutation(api.createReturnRequest)
export const useDecideReturnRequest = () => usePharmacyMutation(({ id, ...body }: { id: string; approve: boolean; reason?: string }) => api.decideReturnRequest(id, body))
export const useCancelReturnRequest = () => usePharmacyMutation(api.cancelReturnRequest)

export const useDirectIssue = () => usePharmacyMutation(api.directIssue)
export const useChangeBatchPrice = () => usePharmacyMutation(({ batchId, ...body }: { batchId: string; costPaise?: number; mrpPaise?: number; reason: string }) => api.changeBatchPrice(batchId, body))

export const useManufacturers = (all = false) => useQuery({ queryKey: ['pharmacy', 'manufacturers', all], queryFn: () => api.listManufacturers(all) })
export const useSaveManufacturer = () => usePharmacyMutation(({ id, input }: { id: string | null; input: Parameters<typeof api.saveManufacturer>[1] }) => api.saveManufacturer(id, input))
export const useStockEntry = (id: string | null) => useQuery({ queryKey: ['pharmacy', 'entry', id], queryFn: () => api.getStockEntry(id!), enabled: !!id })

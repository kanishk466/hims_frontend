import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/optical'
import type { PharmacyReportQuery } from '@/types/pharmacy'

/** Optical (21-Dec): a change refreshes the optical lists, the stock (items left the shelf) and the bills. */
function useOpticalMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['optical'] })
      void qc.invalidateQueries({ queryKey: ['pharmacy'] })
      void qc.invalidateQueries({ queryKey: ['billing'] })
    },
  })
}

export const useOpticalStores = () => useQuery({ queryKey: ['optical', 'stores'], queryFn: api.opticalStores, staleTime: 60_000 })
export const useOpticalPrescriptions = (q: Parameters<typeof api.opticalPrescriptions>[0], enabled = true) =>
  useQuery({ queryKey: ['optical', 'prescriptions', q], queryFn: () => api.opticalPrescriptions(q), placeholderData: keepPreviousData, enabled })
export const useRxVersions = (visitId: string | null | undefined) => useQuery({ queryKey: ['optical', 'rx', visitId], queryFn: () => api.rxVersions(visitId!), enabled: !!visitId })
export const useRxVersion = (id: string | null | undefined) => useQuery({ queryKey: ['optical', 'rxVersion', id], queryFn: () => api.rxVersion(id!), enabled: !!id })
export const useSaveRxVersion = () => useOpticalMutation(api.saveRxVersion)
export const useOpticalOrders = (q: api.OrdersQuery, enabled = true) =>
  useQuery({ queryKey: ['optical', 'orders', q], queryFn: () => api.opticalOrders(q), placeholderData: keepPreviousData, refetchInterval: 30_000, enabled })
export const useOpticalOrder = (id: string | null | undefined) => useQuery({ queryKey: ['optical', 'order', id], queryFn: () => api.opticalOrder(id!), enabled: !!id })
export const useCreateOpticalOrder = () => useOpticalMutation(api.createOpticalOrder)
export const useSetOpticalStatus = () => useOpticalMutation(({ id, body }: { id: string; body: Parameters<typeof api.setOpticalStatus>[1] }) => api.setOpticalStatus(id, body))
export const useAddFreeItems = () => useOpticalMutation(({ id, body }: { id: string; body: Parameters<typeof api.addFreeItems>[1] }) => api.addFreeItems(id, body))
export const useReturnOpticalItems = () => useOpticalMutation(({ id, body }: { id: string; body: Parameters<typeof api.returnOpticalItems>[1] }) => api.returnOpticalItems(id, body))
export const useReverseOpticalOrder = () => useOpticalMutation(({ id, body }: { id: string; body: Parameters<typeof api.reverseOpticalOrder>[1] }) => api.reverseOpticalOrder(id, body))
export const useOpticalReports = () => useQuery({ queryKey: ['optical', 'reports'], queryFn: api.opticalReports, staleTime: 300_000 })
export const useOpticalReport = (key: string | null, q: PharmacyReportQuery, enabled = true) =>
  useQuery({ queryKey: ['optical', 'report', key, q], queryFn: () => api.runOpticalReport(key!, q), enabled: !!key && enabled, retry: false })

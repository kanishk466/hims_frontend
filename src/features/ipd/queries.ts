import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/ipd'
import type { RecordKind } from '@/types/ipd'

/** IPD (22-Dec): any change refreshes every IPD view, the bills and the lab/radiology lists. */
export function useIpdMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ipd'] })
      void qc.invalidateQueries({ queryKey: ['billing'] })
      void qc.invalidateQueries({ queryKey: ['lab'] })
    },
  })
}

export const useIpdContext = () => useQuery({ queryKey: ['ipd', 'context'], queryFn: api.ipdContext })
export const useIpdServices = (enabled = true) => useQuery({ queryKey: ['ipd', 'services'], queryFn: api.ipdServices, staleTime: 300_000, enabled })
export const useIpdBeds = () => useQuery({ queryKey: ['ipd', 'beds'], queryFn: api.ipdBeds, refetchInterval: 60_000 })
export const useAdmissions = (q: Parameters<typeof api.admissions>[0]) => useQuery({ queryKey: ['ipd', 'admissions', q], queryFn: () => api.admissions(q), placeholderData: keepPreviousData })
export const usePatientAdmissions = (patientId: string | undefined, enabled = true) =>
  useQuery({ queryKey: ['ipd', 'patient', patientId], queryFn: () => api.patientAdmissions(patientId!), enabled: !!patientId && enabled, retry: false })
export const useAdmission = (id: string | undefined) => useQuery({ queryKey: ['ipd', 'admission', id], queryFn: () => api.admission(id!), enabled: !!id })
export const useRunningBill = (id: string | undefined, enabled = true) => useQuery({ queryKey: ['ipd', 'bill', id], queryFn: () => api.runningBill(id!), enabled: !!id && enabled })
export const useInvestigations = (id: string | undefined, enabled = true) => useQuery({ queryKey: ['ipd', 'investigations', id], queryFn: () => api.investigations(id!), enabled: !!id && enabled })
export const useRecords = <T>(id: string | undefined, kind: RecordKind, enabled = true) =>
  useQuery({ queryKey: ['ipd', 'records', id, kind], queryFn: () => api.records<T>(id!, kind), enabled: !!id && enabled })
export const useIoBalance = (id: string | undefined, enabled = true) => useQuery({ queryKey: ['ipd', 'io', id], queryFn: () => api.ioBalance(id!), enabled: !!id && enabled })
export const useIndentStores = () => useQuery({ queryKey: ['ipd', 'indentStores'], queryFn: api.indentStores, staleTime: 300_000 })
export const useAdmissionIndents = (id: string | undefined, enabled = true) => useQuery({ queryKey: ['ipd', 'indents', id], queryFn: () => api.admissionIndents(id!), enabled: !!id && enabled })
export const usePharmacyIndents = (q: Parameters<typeof api.pharmacyIndents>[0]) =>
  useQuery({ queryKey: ['ipd', 'pharmacyIndents', q], queryFn: () => api.pharmacyIndents(q), placeholderData: keepPreviousData, refetchInterval: 60_000 })
export const useIpdReports = () => useQuery({ queryKey: ['ipd', 'reports'], queryFn: api.ipdReports, staleTime: 300_000 })
export const useIpdReport = (key: string | null, q: { from: string; to: string }, enabled = true) =>
  useQuery({ queryKey: ['ipd', 'report', key, q], queryFn: () => api.runIpdReport(key!, q), enabled: !!key && enabled, retry: false })

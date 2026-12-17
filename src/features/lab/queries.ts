import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/lab'
import type { LabListQuery } from '@/types/lab'

/** Anything that moves a sample or a result refreshes every lab list. */
function useLabMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['lab'] }) })
}

export const useLabLists = () => useQuery({ queryKey: ['lab', 'lists'], queryFn: api.labLists, staleTime: 60_000 })
export const useLabParameters = () => useQuery({ queryKey: ['lab', 'parameters'], queryFn: api.listLabParameters })
export const useSaveLabParameter = () =>
  useLabMutation(({ id, body }: { id?: string; body: Parameters<typeof api.createLabParameter>[0] }) => (id ? api.updateLabParameter(id, body) : api.createLabParameter(body)))
export const useLabTests = () => useQuery({ queryKey: ['lab', 'tests'], queryFn: api.listLabTests })
export const useSaveLabTest = () => useLabMutation(({ serviceId, body }: { serviceId: string; body: Parameters<typeof api.saveLabTest>[1] }) => api.saveLabTest(serviceId, body))

export const useCollectionList = (q: LabListQuery) => useQuery({ queryKey: ['lab', 'collection', q], queryFn: () => api.collectionList(q), placeholderData: keepPreviousData, refetchInterval: 15_000 })
export const useCollect = () => useLabMutation(api.collectSamples)
export const useSampleLabels = (ids: string[]) => useQuery({ queryKey: ['lab', 'labels', ids], queryFn: () => api.sampleLabels(ids), enabled: ids.length > 0 })
export const useSamples = (q: LabListQuery) => useQuery({ queryKey: ['lab', 'samples', q], queryFn: () => api.listSamples(q), placeholderData: keepPreviousData, refetchInterval: 15_000 })
export const useReceive = () => useLabMutation(api.receiveSamples)
export const useRejectSample = () => useLabMutation(({ id, reason }: { id: string; reason: string }) => api.rejectSample(id, reason))

export const useWorklist = (q: LabListQuery) => useQuery({ queryKey: ['lab', 'worklist', q], queryFn: () => api.worklist(q), placeholderData: keepPreviousData, refetchInterval: 15_000 })
export const useLabVisit = (visitId: string | null) => useQuery({ queryKey: ['lab', 'visit', visitId], queryFn: () => api.labVisit(visitId!), enabled: !!visitId })
export const useLabVisitStatus = (visitId: string | null, enabled = true) =>
  useQuery({ queryKey: ['lab', 'status', visitId], queryFn: () => api.labVisitStatus(visitId!), enabled: !!visitId && enabled })
export const usePatientLabReports = (patientId: string | null, enabled = true) =>
  useQuery({ queryKey: ['lab', 'patient', patientId], queryFn: () => api.patientLabReports(patientId!), enabled: !!patientId && enabled })
export const useSaveResult = () => useLabMutation(({ id, body }: { id: string; body: Parameters<typeof api.saveLabResult>[1] }) => api.saveLabResult(id, body))
export const useApprove = () => useLabMutation(api.approveLab)
export const useSendBack = () => useLabMutation(({ id, reason }: { id: string; reason: string }) => api.sendBackLab(id, reason))
export const useHold = () => useLabMutation(({ id, hold }: { id: string; hold: boolean }) => api.holdLab(id, hold))

export const useDispatchList = (q: LabListQuery) => useQuery({ queryKey: ['lab', 'dispatch', q], queryFn: () => api.dispatchList(q), placeholderData: keepPreviousData })
export const useDispatch = () => useLabMutation(api.dispatchReports)

export const useLabReports = () => useQuery({ queryKey: ['lab', 'reports'], queryFn: api.labReports, staleTime: 300_000 })
export const useLabReport = (key: string | null, q: { from: string; to: string; section?: string }) =>
  useQuery({ queryKey: ['lab', 'report', key, q], queryFn: () => api.runLabReport(key!, q), enabled: !!key, placeholderData: keepPreviousData })

// Microbiology (17-Dec).
export const useMicroItems = () => useQuery({ queryKey: ['lab', 'micro'], queryFn: api.listMicroItems, staleTime: 60_000 })
export const useSaveMicroItem = () =>
  useLabMutation(({ id, body }: { id?: string; body: Parameters<typeof api.createMicroItem>[0] }) => (id ? api.updateMicroItem(id, body) : api.createMicroItem(body)))
export const useMapMicroItem = () => useLabMutation(({ id, antibioticIds }: { id: string; antibioticIds: string[] }) => api.mapMicroItem(id, antibioticIds))
export const useCultureList = (q: LabListQuery) => useQuery({ queryKey: ['lab', 'culture', q], queryFn: () => api.cultureList(q), placeholderData: keepPreviousData, refetchInterval: 30_000 })
export const useCultureStage = () => useLabMutation(({ id, body }: { id: string; body: Parameters<typeof api.cultureStage>[1] }) => api.cultureStage(id, body))
export const useSaveCulture = () => useLabMutation(({ id, body }: { id: string; body: Parameters<typeof api.saveCultureResult>[1] }) => api.saveCultureResult(id, body))
export const useCulturePrelim = () => useLabMutation(({ id, text }: { id: string; text: string }) => api.culturePrelim(id, text))

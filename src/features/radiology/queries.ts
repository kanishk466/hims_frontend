import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/radiology'
import type { RadListQuery } from '@/types/radiology'

/** Anything that moves a study or a report refreshes every radiology list. */
function useRadMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['rad'] }) })
}

export const useRadLists = () => useQuery({ queryKey: ['rad', 'lists'], queryFn: api.radLists, staleTime: 60_000 })
export const useRadTests = () => useQuery({ queryKey: ['rad', 'tests'], queryFn: api.listRadTests })
export const useSaveRadTest = () => useRadMutation(({ serviceId, body }: { serviceId: string; body: Parameters<typeof api.saveRadTest>[1] }) => api.saveRadTest(serviceId, body))
export const useRadTemplates = () => useQuery({ queryKey: ['rad', 'templates'], queryFn: api.listRadTemplates })
export const useSaveRadTemplate = () =>
  useRadMutation(({ id, body }: { id?: string; body: Parameters<typeof api.createRadTemplate>[0] }) => (id ? api.updateRadTemplate(id, body) : api.createRadTemplate(body)))

export const useAcceptance = (q: RadListQuery) => useQuery({ queryKey: ['rad', 'acceptance', q], queryFn: () => api.acceptanceList(q), placeholderData: keepPreviousData, refetchInterval: 15_000 })
export const useMoveQueue = () => useRadMutation(({ id, body }: { id: string; body: Parameters<typeof api.moveQueue>[1] }) => api.moveQueue(id, body))
export const useRejectStudy = () => useRadMutation(({ id, reason }: { id: string; reason: string }) => api.rejectStudy(id, reason))
export const useReopenStudy = () => useRadMutation(api.reopenStudy)

export const useRadWorklist = (q: RadListQuery) => useQuery({ queryKey: ['rad', 'worklist', q], queryFn: () => api.radWorklist(q), placeholderData: keepPreviousData, refetchInterval: 15_000 })
export const useRadDetail = (id: string | null) => useQuery({ queryKey: ['rad', 'detail', id], queryFn: () => api.radDetail(id!), enabled: !!id })
export const useSaveRadReport = () => useRadMutation(({ id, body }: { id: string; body: Parameters<typeof api.saveRadReport>[1] }) => api.saveRadReport(id, body))
export const useApproveRad = () => useRadMutation(({ id, body }: { id: string; body: Parameters<typeof api.approveRad>[1] }) => api.approveRad(id, body))
export const useUnapproveRad = () => useRadMutation(({ id, reason }: { id: string; reason: string }) => api.unapproveRad(id, reason))
export const useHoldRad = () => useRadMutation(({ id, hold }: { id: string; hold: boolean }) => api.holdRad(id, hold))
export const useAddRadFile = () => useRadMutation(({ id, file }: { id: string; file: File }) => api.addRadFile(id, file))
export const useRemoveRadFile = () => useRadMutation(({ id, docId }: { id: string; docId: string }) => api.removeRadFile(id, docId))
export const useRadFileBlob = (id: string | null, docId: string | null) =>
  useQuery({ queryKey: ['radFile', id, docId], queryFn: () => api.radFileBlob(id!, docId!), enabled: !!id && !!docId, staleTime: Infinity, retry: false })

export const useMySignature = (enabled = true) => useQuery({ queryKey: ['rad', 'signature'], queryFn: api.mySignature, enabled })
export const useUploadSignature = () => useRadMutation(api.uploadSignature)
export const useRemoveSignature = () => useRadMutation(api.removeSignature)
export const useSignatureBlob = (userId: string | null, enabled: boolean) =>
  useQuery({ queryKey: ['radSignature', userId], queryFn: () => api.signatureBlob(userId!), enabled: !!userId && enabled, staleTime: 300_000, retry: false })

export const useRadVisitStatus = (visitId: string | null, enabled = true) =>
  useQuery({ queryKey: ['rad', 'status', visitId], queryFn: () => api.radVisitStatus(visitId!), enabled: !!visitId && enabled })
export const usePatientRadReports = (patientId: string | null, enabled = true) =>
  useQuery({ queryKey: ['rad', 'patient', patientId], queryFn: () => api.patientRadReports(patientId!), enabled: !!patientId && enabled })

export const useRadDispatchList = (q: RadListQuery) => useQuery({ queryKey: ['rad', 'dispatch', q], queryFn: () => api.radDispatchList(q), placeholderData: keepPreviousData })
export const useDispatchRad = () => useRadMutation(api.dispatchRad)

export const useRadReports = () => useQuery({ queryKey: ['rad', 'reports'], queryFn: api.radReports, staleTime: 300_000 })
export const useRadReport = (key: string | null, q: { from: string; to: string; section?: string }) =>
  useQuery({ queryKey: ['rad', 'report', key, q], queryFn: () => api.runRadReport(key!, q), enabled: !!key, placeholderData: keepPreviousData })

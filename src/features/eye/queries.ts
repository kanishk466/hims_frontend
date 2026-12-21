import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/eye'

/** Eye (20-Dec): anything that changes eye data refreshes every eye list. */
function useEyeMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['eye'] }) })
}

export const useEyeWorksheet = (q: api.WorksheetQuery) =>
  useQuery({ queryKey: ['eye', 'worksheet', q], queryFn: () => api.eyeWorksheet(q), placeholderData: keepPreviousData, refetchInterval: 20_000 })
export const useEyeVisit = (visitId: string | undefined) => useQuery({ queryKey: ['eye', 'visit', visitId], queryFn: () => api.eyeVisit(visitId!), enabled: !!visitId })
export const useSaveWorkup = () => useEyeMutation(({ visitId, body }: { visitId: string; body: Parameters<typeof api.saveWorkup>[1] }) => api.saveWorkup(visitId, body))
export const useSaveExam = () => useEyeMutation(({ visitId, body }: { visitId: string; body: Parameters<typeof api.saveExam>[1] }) => api.saveExam(visitId, body))
export const useAddAdvice = () => useEyeMutation(({ visitId, body }: { visitId: string; body: Parameters<typeof api.addAdvice>[1] }) => api.addAdvice(visitId, body))
export const useCancelAdvice = () => useEyeMutation(api.cancelAdvice)
export const useCounselling = (q: { status?: string; q?: string }) => useQuery({ queryKey: ['eye', 'counselling', q], queryFn: () => api.counsellingList(q), placeholderData: keepPreviousData })
export const useSaveCounselling = () => useEyeMutation(({ id, body }: { id: string; body: Parameters<typeof api.saveCounselling>[1] }) => api.saveCounselling(id, body))
export const useCreateEstimate = () => useEyeMutation(({ adviceId, body }: { adviceId: string; body: Parameters<typeof api.createEstimate>[1] }) => api.createEstimate(adviceId, body))
export const useEstimate = (id: string | undefined) => useQuery({ queryKey: ['eye', 'estimate', id], queryFn: () => api.getEstimate(id!), enabled: !!id })
export const useCancelEstimate = () => useEyeMutation(api.cancelEstimate)
export const useEyeHistory = (patientId: string | null) => useQuery({ queryKey: ['eye', 'history', patientId], queryFn: () => api.eyeHistory(patientId!), enabled: !!patientId })

export const useSurgeryPackages = (all = false) => useQuery({ queryKey: ['eye', 'packages', all], queryFn: () => api.listSurgeryPackages(all), staleTime: 60_000 })
export const useSaveSurgeryPackage = () =>
  useEyeMutation(({ id, body }: { id?: string; body: Parameters<typeof api.createSurgeryPackage>[0] }) => (id ? api.updateSurgeryPackage(id, body) : api.createSurgeryPackage(body)))

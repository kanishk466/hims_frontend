import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/privacy'

/** DPDP (24-Dec): every change refreshes everything under ['privacy']. */
export function usePrivacyMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ['privacy'] }) })
}
export const usePrivacyOverview = () => useQuery({ queryKey: ['privacy', 'overview'], queryFn: api.privacyOverview })
export const usePatientConsents = (id: string | null | undefined) => useQuery({ queryKey: ['privacy', 'patient', id], queryFn: () => api.patientConsents(id!), enabled: !!id })
export const useNotices = () => useQuery({ queryKey: ['privacy', 'notices'], queryFn: api.listNotices })
export const usePrivacyRequests = (view: 'open' | 'overdue' | 'closed' | 'all', q?: string) => useQuery({ queryKey: ['privacy', 'requests', view, q], queryFn: () => api.listRequests(view, q) })
export const useBreaches = (enabled = true) => useQuery({ queryKey: ['privacy', 'breaches'], queryFn: api.listBreaches, enabled })

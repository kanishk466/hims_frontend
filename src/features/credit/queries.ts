import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/credit'

/** Credit control (23-Dec): any change refreshes every credit screen. */
export function useCreditMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ['credit'] }) })
}
export const useCreditContext = () => useQuery({ queryKey: ['credit', 'context'], queryFn: api.creditContext, staleTime: 120_000 })
export const useCandidates = (q: api.CandidateQuery | null) => useQuery({ queryKey: ['credit', 'candidates', q], queryFn: () => api.candidates(q!), enabled: !!q, placeholderData: keepPreviousData })
export const useInvoices = (q: api.InvoiceQuery, enabled = true) => useQuery({ queryKey: ['credit', 'invoices', q], queryFn: () => api.invoices(q), enabled, placeholderData: keepPreviousData })
export const useInvoice = (id: string | undefined) => useQuery({ queryKey: ['credit', 'invoice', id], queryFn: () => api.invoice(id!), enabled: !!id })
export const useSettlements = (q: { from: string; to: string; panelId?: string; q?: string }) =>
  useQuery({ queryKey: ['credit', 'settlements', q], queryFn: () => api.settlements(q), placeholderData: keepPreviousData })
export const useAdvances = (q: { panelId?: string; status?: string }) => useQuery({ queryKey: ['credit', 'advances', q], queryFn: () => api.advances(q), placeholderData: keepPreviousData })
export const useReceivables = () => useQuery({ queryKey: ['credit', 'receivables'], queryFn: api.receivables })

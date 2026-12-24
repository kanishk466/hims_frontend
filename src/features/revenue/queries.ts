import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/revenue'

/** Revenue guard (23-Dec): any change refreshes the overview and the lists. */
export function useRevenueMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ['revenue'] }) })
}
export const useRevenueOverview = () => useQuery({ queryKey: ['revenue', 'overview'], queryFn: api.revenueOverview })
export const useFindings = (q: api.FindingQuery) => useQuery({ queryKey: ['revenue', 'findings', q], queryFn: () => api.revenueFindings(q), placeholderData: keepPreviousData })

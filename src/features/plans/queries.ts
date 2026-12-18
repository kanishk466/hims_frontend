import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listAllPlans, listPlans, updatePlan } from '@/api/plans'
import type { PlanInput } from '@/types/plans'

/** Active plans (the Upgrade page). */
export const usePlans = () => useQuery({ queryKey: ['plans', 'active'], queryFn: listPlans, staleTime: 300_000 })

/** Every plan (platform admin). */
export const useAllPlans = () => useQuery({ queryKey: ['plans', 'all'], queryFn: listAllPlans })

export function useUpdatePlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ key, input }: { key: string; input: PlanInput }) => updatePlan(key, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
  })
}

import type { PlanInfo, PlanInput, PlansCatalogue } from '@/types/plans'
import { request } from './client'

/** GET /plans — the active plans and their features (any logged-in user; the Upgrade page). */
export function listPlans(): Promise<PlansCatalogue> {
  return request('/plans')
}

/** GET /platform/plans — every plan, for the platform admin. */
export function listAllPlans(): Promise<PlansCatalogue> {
  return request('/platform/plans')
}

/** PATCH /platform/plans/:key */
export function updatePlan(key: string, input: PlanInput): Promise<PlanInfo> {
  return request(`/platform/plans/${key}`, { method: 'PATCH', body: input })
}

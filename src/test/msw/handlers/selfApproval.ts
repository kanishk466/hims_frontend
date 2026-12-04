import { ApiError } from '@/api/client'
import type { Clinic } from '@/types/clinic'

/** Mirrors the backend's `selfApprovalOf` (BUG-032): whoever asked cannot decide their
 *  own request, unless the clinic is in single-user mode and they typed a reason. */
export function selfApprovalOf(clinic: Clinic | undefined, requesterId: string, deciderId: string, reason: string | undefined): void {
  if (requesterId !== deciderId) return
  if (clinic?.opdSettings?.singleUserMode && reason?.trim()) return
  throw new ApiError(403, 'self', clinic?.opdSettings?.singleUserMode ? 'Type a reason to decide your own request.' : 'Needs another approver or a supervisor PIN.')
}

/** BUG-034: refunds above the clinic's threshold need a second person or a supervisor PIN. */
export function refundNeedsSecond(clinic: Clinic | undefined, amountPaise: number): boolean {
  return amountPaise > (clinic?.opdSettings?.refundApprovalAbovePaise ?? 0)
}

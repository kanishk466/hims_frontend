import dayjs from 'dayjs'
import { todayIST } from '@/lib/dates'

/** Client hint for the sick-leave backdate rule (spec §5.10). The server rule stays authoritative. */
export function sickLeaveBlock(code: string, values: Record<string, unknown>): string | null {
  if (code !== 'cert_sick_leave') return null
  const from = typeof values.leaveFrom === 'string' ? values.leaveFrom : ''
  if (!from) return null
  const daysBack = dayjs(todayIST()).diff(dayjs(from), 'day')
  const reason = typeof values.backdateReason === 'string' ? values.backdateReason.trim() : ''
  if (daysBack > 3 && !reason) return 'Leave started more than 3 days ago. Add a backdate reason to finalize.'
  return null
}

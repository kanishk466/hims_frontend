import { todayIST } from '@/lib/dates'

/** An approximate date of birth for an age in years (same day and month, that many years ago). */
export function addYearsApprox(ageYears: number, today = todayIST()): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const mm = m === 2 && d === 29 ? 28 : d
  return `${String(y - ageYears).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(mm).padStart(2, '0')}`
}

/** Where confirming a booking goes: the Check-in tab with the patient and booking picked. */
export const checkInPathFor = (patientId: string, a: { id: string; doctorId: string }) => `/opd/appointments?tab=checkin&patient=${patientId}&appointment=${a.id}&doctor=${a.doctorId}`

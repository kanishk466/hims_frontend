import type { RoomBookingStatus } from '@/types/hospital'
import type { BillView } from '@/types/opd'

/** Billing manual (22-Dec): shared labels, print paths and totals. */
export const BOOKING_STATUS: Record<RoomBookingStatus, { label: string; color: string }> = {
  booked: { label: 'Confirmed', color: 'blue' },
  admitted: { label: 'Admission done', color: 'teal' },
  cancelled: { label: 'Cancelled', color: 'gray' },
  expired: { label: 'Expired', color: 'red' },
}
export const bookingSlipPath = (id: string) => `/print/room-booking/${id}`
export const visitPassPath = (id: string) => `/print/visit-pass/${id}`

/** Totals of one bill (cancelled bills count nothing). */
export function billTotals(b: BillView) {
  if (b.status === 'cancelled') return { gross: 0, panel: 0, discount: 0, net: 0, paid: 0, balance: 0 }
  const net = b.patientNetPaise + (b.adjustmentPaise ?? 0)
  return { gross: b.grossPaise, panel: b.panelPaise, discount: b.patientGrossPaise - b.patientNetPaise, net, paid: b.paidPaise, balance: net - b.paidPaise }
}

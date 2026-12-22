import type { OtView } from '@/types/ot'

/** OT (22-Dec): small shared helpers. */
export const otNotePrintPath = (id: string) => `/print/ot-note/${id}`
export const otCasePath = (id: string) => `/ot/cases/${id}`
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const ANAESTHESIA_TYPES = ['General', 'Spinal', 'Epidural', 'Combined spinal-epidural', 'Regional block', 'Local', 'Sedation', 'MAC']
export const STAFF_TYPES = ['Operating surgeon', 'Assistant surgeon', 'Anaesthetist', 'Scrub nurse', 'Circulating nurse', 'OT technician', 'Anaesthesia technician']
/** "2026-12-23T10:30" from an ISO time, in India. */
export const localInput = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16) : '')
/** An India-time "YYYY-MM-DDTHH:mm" back to ISO. */
export const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+05:30`).toISOString() : null)
export const nowLocal = () => localInput(new Date().toISOString())
export const hhmm = (iso: string | null | undefined) => (iso ? localInput(iso).slice(11, 16) : '')
/** A count sheet starts from the standard swab and instrument list. */
export const COUNT_ITEMS = [
  'Raytec swabs',
  'Sponges',
  'Neuro patties',
  'Peanuts',
  'Gauze strips',
  'Tonsil balls',
  'Atraumatic needles',
  'Blades',
  'Hypo needles',
  'Reels',
  'Vessel loops',
  'Syringes',
  'Cautery tips',
  'Scalpel handles',
  'Scissors',
  'Dissecting forceps',
  'Hemostats',
  'Tissue forceps',
  'Needle holders',
  'Sponge holders',
  'Towel clips',
  'Retractors',
  'Suction tips',
]

/** Records are written while the booking is received or done (and the server's 7-day lock). */
export const writable = (b: OtView) => b.status === 'received' || b.status === 'done'

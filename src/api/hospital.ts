import type {
  AdmissionOrderRow,
  CorpseDetail,
  CorpseView,
  ExpiredRow,
  Freezer,
  Kin,
  OutsideCorpseInput,
  PostmortemStatus,
  RoomBookingInput,
  RoomBookingView,
  TicketContext,
  TicketInput,
  TicketView,
  TrackerRow,
  TransportContext,
  TransportInput,
  TransportQuote,
  TransportView,
  Vehicle,
  VehicleInput,
  VisitPassView,
} from '@/types/hospital'
import type { AdmissionView } from '@/types/ipd'
import { request } from './client'

/** Billing manual (22-Dec): room booking, visit pass, date tool, tracker, admission orders, ticketing, transport, mortuary. */
const qs = (params: object) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
const post = <T>(url: string, body: unknown = {}): Promise<T> => request(url, { method: 'POST', body })
const put = <T>(url: string, body: unknown): Promise<T> => request(url, { method: 'PUT', body })

// ---------------------------------------------------------------- IPD desk
export type BookingQuery = { from?: string; to?: string; status?: 'all' | 'booked' | 'cancelled' | 'admitted' | 'expired'; wardId?: string; q?: string }
export const roomBookings = (q: BookingQuery): Promise<RoomBookingView[]> => request(`/ipd/room-bookings${qs(q)}`)
export const roomBooking = (id: string): Promise<RoomBookingView> => request(`/ipd/room-bookings/${id}`)
export const createRoomBooking = (body: RoomBookingInput): Promise<RoomBookingView> => post('/ipd/room-bookings', body)
export const rescheduleRoomBooking = (id: string, body: { admissionDate: string; admissionTime: string; wardId: string; bedId?: string | null; reason: string }): Promise<RoomBookingView> =>
  post(`/ipd/room-bookings/${id}/reschedule`, body)
export const cancelRoomBooking = (id: string, reason: string): Promise<RoomBookingView> => post(`/ipd/room-bookings/${id}/cancel`, { reason })

export const visitPasses = (admissionId: string): Promise<VisitPassView[]> => request(`/ipd/admissions/${admissionId}/visit-passes`)
export const visitPass = (id: string): Promise<VisitPassView> => request(`/ipd/visit-passes/${id}`)
export const issueVisitPass = (admissionId: string, body: { visitorName: string; relation: string; mobile: string }): Promise<VisitPassView> =>
  post(`/ipd/admissions/${admissionId}/visit-passes`, body)
export const returnVisitPass = (id: string): Promise<VisitPassView> => post(`/ipd/visit-passes/${id}/return`)

export type DatesInput = { admittedAt?: string; dischargedAt?: string; dischargeType?: string; reason: string }
export const editAdmissionDates = (id: string, body: DatesInput): Promise<AdmissionView> => put(`/ipd/admissions/${id}/dates`, body)
export const dischargeTracker = (q: { status: 'open' | 'all'; from?: string; to?: string }): Promise<TrackerRow[]> => request(`/ipd/discharge-tracker${qs(q)}`)
export const admissionOrders = (q: { from: string; to: string; q?: string }): Promise<AdmissionOrderRow[]> => request(`/ipd/admission-orders${qs(q)}`)

// ---------------------------------------------------------------- ticketing
export const ticketContext = (): Promise<TicketContext> => request('/tickets/context')
export const tickets = (q: { scope: 'mine' | 'desk'; status: string }): Promise<TicketView[]> => request(`/tickets${qs(q)}`)
export const ticket = (id: string): Promise<TicketView> => request(`/tickets/${id}`)
export const createTicket = (body: TicketInput): Promise<TicketView> => post('/tickets', body)
export const ticketAction = (id: string, action: 'reply' | 'assign' | 'process' | 'forward' | 'close' | 'reopen', body: object): Promise<TicketView> => post(`/tickets/${id}/${action}`, body)

// ---------------------------------------------------------------- transport
export const transportContext = (): Promise<TransportContext> => request('/transport/context')
export const vehicles = (all = false): Promise<Vehicle[]> => request(`/transport/vehicles${all ? '?all=true' : ''}`)
export const saveVehicle = (id: string | null, body: VehicleInput): Promise<Vehicle> => (id ? put(`/transport/vehicles/${id}`, body) : post('/transport/vehicles', body))
export type TransportQuery = { status?: string; kind?: 'all' | 'department' | 'patient'; from?: string; to?: string }
export const transportRequests = (q: TransportQuery): Promise<TransportView[]> => request(`/transport/requests${qs(q)}`)
export const transportRequest = (id: string): Promise<TransportView> => request(`/transport/requests/${id}`)
export const createTransport = (body: TransportInput): Promise<TransportView> => post('/transport/requests', body)
export const cancelTransport = (id: string, reason: string): Promise<TransportView> => post(`/transport/requests/${id}/cancel`, { reason })
export const dispatchTransport = (id: string, body: { vehicleId: string; driverName: string; startKm: number | null }): Promise<TransportView> => post(`/transport/requests/${id}/dispatch`, body)
export const completeTransport = (id: string, body: { endKm: number | null; km: number | null; placeVisited: string }): Promise<TransportView> => post(`/transport/requests/${id}/complete`, body)
export const transportQuote = (id: string, discountPaise: number): Promise<TransportQuote> => request(`/transport/requests/${id}/quote${qs({ discountPaise })}`)
export const payTransport = (id: string, discountPaise: number): Promise<TransportView> => post(`/transport/requests/${id}/pay`, { discountPaise })

// ---------------------------------------------------------------- mortuary
export const freezers = (all = false): Promise<Freezer[]> => request(`/mortuary/freezers${all ? '?all=true' : ''}`)
export const saveFreezer = (id: string | null, body: { name: string; capacity: number; ratePerDayPaise: number; active: boolean }): Promise<Freezer> =>
  id ? put(`/mortuary/freezers/${id}`, body) : post('/mortuary/freezers', body)
export const mortuaryServices = (): Promise<{ id: string; code: string; name: string; ratePaise: number }[]> => request('/mortuary/services')
export const expiredPatients = (): Promise<ExpiredRow[]> => request('/mortuary/expired')
export const corpses = (q: { status?: string; source?: string; q?: string }): Promise<CorpseView[]> => request(`/mortuary/corpses${qs(q)}`)
export const corpse = (id: string): Promise<CorpseDetail> => request(`/mortuary/corpses/${id}`)
export const receiveCorpse = (body: { admissionId: string; broughtBy: string; remarks: string; kin: Kin; medicName: string }): Promise<CorpseView> => post('/mortuary/corpses/receive', body)
export const outsideCorpse = (body: OutsideCorpseInput): Promise<CorpseView> => post('/mortuary/corpses/outside', body)
export const depositCorpse = (id: string, body: { freezerId: string; rack: string }): Promise<CorpseView> => post(`/mortuary/corpses/${id}/deposit`, body)
export const setPostmortem = (id: string, postmortem: PostmortemStatus): Promise<CorpseView> => post(`/mortuary/corpses/${id}/postmortem`, { postmortem })
export const addMortuaryCharge = (id: string, body: { serviceId: string; qty: number }): Promise<CorpseView> => post(`/mortuary/corpses/${id}/charges`, body)
export const cancelMortuaryCharge = (chargeId: string): Promise<CorpseView> => post(`/mortuary/charges/${chargeId}/cancel`)
export const settleCorpse = (id: string): Promise<CorpseView> => post(`/mortuary/corpses/${id}/settle`)
export const releaseCorpse = (id: string, body: { collectedBy: string; remarks: string }): Promise<CorpseView> => post(`/mortuary/corpses/${id}/release`, body)

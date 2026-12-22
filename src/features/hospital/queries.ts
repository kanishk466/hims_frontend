import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/hospital'

/** Billing manual (22-Dec): any change refreshes these screens, the IPD (charges, bookings) and billing. */
export function useHsMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of ['hs', 'ipd', 'billing']) void qc.invalidateQueries({ queryKey: [key] })
    },
  })
}

export const useRoomBookings = (q: api.BookingQuery) => useQuery({ queryKey: ['hs', 'bookings', q], queryFn: () => api.roomBookings(q), placeholderData: keepPreviousData })
export const useRoomBooking = (id: string | null | undefined) => useQuery({ queryKey: ['hs', 'booking', id], queryFn: () => api.roomBooking(id!), enabled: !!id })
export const useVisitPasses = (admissionId: string | undefined, enabled = true) =>
  useQuery({ queryKey: ['hs', 'passes', admissionId], queryFn: () => api.visitPasses(admissionId!), enabled: !!admissionId && enabled })
export const useVisitPass = (id: string | undefined) => useQuery({ queryKey: ['hs', 'pass', id], queryFn: () => api.visitPass(id!), enabled: !!id })
export const useTracker = (q: { status: 'open' | 'all'; from?: string; to?: string }) => useQuery({ queryKey: ['hs', 'tracker', q], queryFn: () => api.dischargeTracker(q), refetchInterval: 60_000 })
export const useAdmissionOrders = (q: { from: string; to: string; q?: string }) => useQuery({ queryKey: ['hs', 'orders', q], queryFn: () => api.admissionOrders(q), placeholderData: keepPreviousData })

export const useTicketContext = () => useQuery({ queryKey: ['hs', 'ticketContext'], queryFn: api.ticketContext, staleTime: 120_000 })
export const useTickets = (q: { scope: 'mine' | 'desk'; status: string }) => useQuery({ queryKey: ['hs', 'tickets', q], queryFn: () => api.tickets(q), placeholderData: keepPreviousData })
export const useTicket = (id: string | null) => useQuery({ queryKey: ['hs', 'ticket', id], queryFn: () => api.ticket(id!), enabled: !!id })

export const useTransportContext = () => useQuery({ queryKey: ['hs', 'transportContext'], queryFn: api.transportContext })
export const useVehicles = (all = false) => useQuery({ queryKey: ['hs', 'vehicles', all], queryFn: () => api.vehicles(all) })
export const useTransportRequests = (q: api.TransportQuery) => useQuery({ queryKey: ['hs', 'transport', q], queryFn: () => api.transportRequests(q), placeholderData: keepPreviousData })
export const useTransportQuote = (id: string | null, discountPaise: number) =>
  useQuery({ queryKey: ['hs', 'quote', id, discountPaise], queryFn: () => api.transportQuote(id!, discountPaise), enabled: !!id })

export const useFreezers = (all = false) => useQuery({ queryKey: ['hs', 'freezers', all], queryFn: () => api.freezers(all) })
export const useMortuaryServices = () => useQuery({ queryKey: ['hs', 'mortuaryServices'], queryFn: api.mortuaryServices, staleTime: 300_000 })
export const useExpired = (enabled: boolean) => useQuery({ queryKey: ['hs', 'expired'], queryFn: api.expiredPatients, enabled })
export const useCorpses = (q: { status?: string; source?: string; q?: string }) => useQuery({ queryKey: ['hs', 'corpses', q], queryFn: () => api.corpses(q), placeholderData: keepPreviousData })
export const useCorpse = (id: string | undefined) => useQuery({ queryKey: ['hs', 'corpse', id], queryFn: () => api.corpse(id!), enabled: !!id })

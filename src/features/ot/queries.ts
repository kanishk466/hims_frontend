import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/ot'
import type { OtRecordKind } from '@/types/ot'

/** OT (22-Dec): any change refreshes the OT, CSSD and IPD views (charges land on the running bill). */
export function useOtMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of ['ot', 'cssd', 'ipd', 'messages', 'billing']) void qc.invalidateQueries({ queryKey: [key] })
    },
  })
}

export const useOtContext = () => useQuery({ queryKey: ['ot', 'context'], queryFn: api.otContext, staleTime: 120_000 })
export const useTheatres = () => useQuery({ queryKey: ['ot', 'theatres'], queryFn: api.theatres })
export const useSurgeonSlots = () => useQuery({ queryKey: ['ot', 'surgeonSlots'], queryFn: api.surgeonSlots })
export const useOtTemplates = () => useQuery({ queryKey: ['ot', 'templates'], queryFn: api.otTemplates })
export const useOtSlots = (date: string, doctorId: string | undefined, enabled = true) => useQuery({ queryKey: ['ot', 'slots', date, doctorId], queryFn: () => api.otSlots(date, doctorId), enabled })
export const useOtBookings = (q: api.BookingQuery) => useQuery({ queryKey: ['ot', 'bookings', q], queryFn: () => api.otBookings(q), placeholderData: keepPreviousData })
export const useOtBooking = (id: string | undefined) => useQuery({ queryKey: ['ot', 'booking', id], queryFn: () => api.otBooking(id!), enabled: !!id })
export const useAdmissionBookings = (admissionId: string | undefined) =>
  useQuery({ queryKey: ['ot', 'ofAdmission', admissionId], queryFn: () => api.admissionBookings(admissionId!), enabled: !!admissionId })
export const useOtBoard = (date?: string) => useQuery({ queryKey: ['ot', 'board', date], queryFn: () => api.otBoard(date), refetchInterval: 30_000 })
export const useOtRecords = <T = Record<string, unknown>>(id: string | undefined, kinds: OtRecordKind[], enabled = true) =>
  useQuery({ queryKey: ['ot', 'records', id, kinds.join(',')], queryFn: () => api.otRecords<T>(id!, kinds), enabled: !!id && enabled })
export const useOtFiles = (id: string | undefined) => useQuery({ queryKey: ['ot', 'files', id], queryFn: () => api.otFiles(id!), enabled: !!id })
export const useIssueLocations = () => useQuery({ queryKey: ['ot', 'issueLocations'], queryFn: api.issueLocations })
export const useIssueStock = (locationId: string | null, q: string) =>
  useQuery({ queryKey: ['ot', 'stock', locationId, q], queryFn: () => api.issueStock(locationId!, q), enabled: !!locationId, placeholderData: keepPreviousData })
export const useIssued = (id: string | undefined) => useQuery({ queryKey: ['ot', 'issued', id], queryFn: () => api.issuedLines(id!), enabled: !!id })
export const useEncounters = (id: string | undefined) => useQuery({ queryKey: ['ot', 'encounters', id], queryFn: () => api.encounters(id!), enabled: !!id })
export const useFlowSheet = (id: string | undefined, days: number) => useQuery({ queryKey: ['ot', 'flow', id, days], queryFn: () => api.flowSheet(id!, days), enabled: !!id })
export const useOtReports = () => useQuery({ queryKey: ['ot', 'reports'], queryFn: api.otReports, staleTime: 300_000 })
export const useOtReport = (key: string | null, q: { from: string; to: string }, enabled = true) =>
  useQuery({ queryKey: ['ot', 'report', key, q], queryFn: () => api.runOtReport(key!, q), enabled: !!key && enabled })

export const useCssdSets = (all = false) => useQuery({ queryKey: ['cssd', 'sets', all], queryFn: () => api.cssdSets(all) })
export const useCssdRequests = (q: { status?: string; from?: string; to?: string; q?: string }) =>
  useQuery({ queryKey: ['cssd', 'requests', q], queryFn: () => api.cssdRequests(q), placeholderData: keepPreviousData })
export const useBookingCssd = (bookingId: string | undefined) => useQuery({ queryKey: ['cssd', 'booking', bookingId], queryFn: () => api.bookingCssd(bookingId!), enabled: !!bookingId })

export const useInbox = (filter: 'all' | 'unread' | 'read') => useQuery({ queryKey: ['messages', 'inbox', filter], queryFn: () => api.inbox(filter) })
export const useUnreadCount = (enabled: boolean) => useQuery({ queryKey: ['messages', 'unread'], queryFn: api.unreadCount, enabled, refetchInterval: 120_000 })
export const useSentCirculars = (enabled: boolean) => useQuery({ queryKey: ['messages', 'sent'], queryFn: api.sentCirculars, enabled })
export const useRecipients = (enabled: boolean) => useQuery({ queryKey: ['messages', 'recipients'], queryFn: api.recipients, enabled, staleTime: 300_000 })
export const useCircular = (id: string | null) => useQuery({ queryKey: ['messages', 'one', id], queryFn: () => api.openCircular(id!), enabled: !!id })
export const useLandlines = (all = false) => useQuery({ queryKey: ['messages', 'landlines', all], queryFn: () => api.landlines(all) })

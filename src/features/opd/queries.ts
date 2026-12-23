import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { bookAppointment, cancelAppointment, getDaySlots, listAppointments, rescheduleAppointment } from '@/api/appointments'
import {
  cancelBill,
  createBill,
  createCreditNote,
  createDebitNote,
  decideDiscount,
  decideNote,
  getApprovalsInbox,
  getBill,
  getBillingContext,
  getBillingSettings,
  getNotePrintView,
  listBills,
  payLater,
  previewBill,
  previewDirectBill,
  createDirectBill,
  takePayment,
  type BillDraft,
  type DirectBillDraft,
} from '@/api/billing'
import { addAddendum, cancelOrder, completeConsultation, sendForReview, getConsultation, getPrescriptionView, orderServices, saveNote, saveRxTemplate, searchIcd10 } from '@/api/emr'
import { admitKnownPatient, changeCasualtyBed, changeCasualtyPayer, closeCasualty, confirmTemporaryPatient, getEmergencyContext, listCasualty, mergeTemporaryPatient, recordMlc, registerEmergency, type CasualtyFilters } from '@/api/emergency'
import { depositAdvance, getAdvanceBalance, getPatientAccount, getStatementView, refundAdvance, settle } from '@/api/ledger'
import { captureBiometric, createPatient, getPatient, removePatientDocument, searchPatients, searchRegistered, updatePatient, uploadPatientDocument, verifyAbha, type RegisteredFilters } from '@/api/patients'
import { getReceiptPrintView, searchReceipts, type ReceiptSearchFilters } from '@/api/receipts'
import { getVitals, saveVitals } from '@/api/vitals'
import { sendMessage, type SendMessageInput } from '@/api/messages'
import {
  callNext,
  callVisit,
  cancelVisit,
  checkIn,
  getVisit,
  listVisits,
  markNoShow,
  previewCheckIn,
  recallVisit,
  referVisit,
  skipVisit,
  transferVisit,
  tvBoard,
  searchVisits,
  type VisitQuery,
  type VisitSearch,
} from '@/api/visits'
import type { AdmitKnownInput, CasualtyOutcome, PatientDocument, AdvanceDepositInput, AdvanceRefundInput, AppointmentInput, CancelBillInput, CheckInInput, CreditNoteInput, DebitNoteInput, EmergencyInput, NoteContent, PatientInput, PayLaterInput, PaymentInput, ReferralInput, SettleInput, VitalsInput } from '@/types/opd'

/** Every OPD change can affect lists on other screens: refresh the OPD queries together. */
const OPD_KEYS = ['casualty', 'beds', 'registered', 'pharmacy', 'visits', 'visit', 'billing', 'bills', 'consultation', 'vitals', 'appointments', 'slots', 'patients', 'patient', 'tv', 'checkInPreview', 'emergency', 'dayEnd', 'reports', 'account', 'approvals', 'receipts']
function useOpdRefresh() {
  const qc = useQueryClient()
  return () => {
    for (const k of OPD_KEYS) qc.invalidateQueries({ queryKey: [k] })
  }
}
function useOpdMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const refresh = useOpdRefresh()
  return useMutation({ mutationFn: fn, onSuccess: refresh })
}

/* Patients */
export const usePatientSearch = (q: string, enabled = true) =>
  useQuery({ queryKey: ['patients', q], queryFn: () => searchPatients(q), enabled, placeholderData: keepPreviousData })
/** Every registered patient, newest first (billing counter, client change 09-Dec). */
export const useAllPatients = (enabled = true) => useQuery({ queryKey: ['patients', 'all'], queryFn: () => searchPatients('', 200, true), enabled })
export const usePatient = (id: string | null | undefined) => useQuery({ queryKey: ['patient', id], queryFn: () => getPatient(id!), enabled: !!id })
export const useSavePatient = () => useOpdMutation(({ id, input }: { id?: string; input: PatientInput }) => (id ? updatePatient(id, input) : createPatient(input)))
export const useVerifyAbha = () => useOpdMutation((id: string) => verifyAbha(id))
/* App modifications (11-Dec) */
export const useRegisteredPatients = (f: RegisteredFilters, enabled = true) => useQuery({ queryKey: ['registered', f], queryFn: () => searchRegistered(f), placeholderData: keepPreviousData, enabled })
export const useUploadPatientDocument = () =>
  useOpdMutation(({ id, kind, file, name }: { id: string; kind: PatientDocument['kind']; file: Blob; name?: string }) => uploadPatientDocument(id, kind, file, name))
export const useRemovePatientDocument = () => useOpdMutation(({ id, docId }: { id: string; docId: string }) => removePatientDocument(id, docId))
export const useCaptureBiometric = () => useOpdMutation((id: string) => captureBiometric(id))
/** Simulated SMS/WhatsApp send: no list refresh needed (nothing else changes). */
export const useSendMessage = () => useMutation({ mutationFn: (input: SendMessageInput) => sendMessage(input) })

/* Appointments */
export const useDaySlots = (doctorId: string | null, date: string) =>
  useQuery({ queryKey: ['slots', doctorId, date], queryFn: () => getDaySlots(doctorId!, date), enabled: !!doctorId, placeholderData: keepPreviousData })
export const useAppointments = (date: string, doctorId?: string) => useQuery({ queryKey: ['appointments', date, doctorId], queryFn: () => listAppointments(date, doctorId) })
export const useBookAppointment = () => useOpdMutation((input: AppointmentInput) => bookAppointment(input))
export const useRescheduleAppointment = () => useOpdMutation(({ id, to }: { id: string; to: { doctorId: string; date: string; slot: string } }) => rescheduleAppointment(id, to))
export const useCancelAppointment = () => useOpdMutation(({ id, reason }: { id: string; reason: string }) => cancelAppointment(id, reason))

/* Visits, queue */
export const useVisits = (q: VisitQuery, refetchInterval?: number) =>
  // A live worklist (refetchInterval set) asks again on every visit to the screen, so a list
  // cached a minute ago does not hide a patient who has arrived since.
  useQuery({ queryKey: ['visits', q], queryFn: () => listVisits(q), refetchInterval, refetchOnMount: refetchInterval ? 'always' : true, placeholderData: keepPreviousData })
export const useVisitSearch = (q: VisitSearch, refetchInterval?: number) =>
  useQuery({ queryKey: ['visits', 'search', q], queryFn: () => searchVisits(q), refetchInterval, refetchOnMount: refetchInterval ? 'always' : true, placeholderData: keepPreviousData })
export const useVisit = (id: string | null | undefined) => useQuery({ queryKey: ['visit', id], queryFn: () => getVisit(id!), enabled: !!id })
export const useCheckInPreview = (q: { patientId?: string; doctorId?: string | null; payerId: string; category?: string; visitType?: string }) =>
  useQuery({
    queryKey: ['checkInPreview', q],
    queryFn: () => previewCheckIn({ patientId: q.patientId!, doctorId: q.doctorId!, payerId: q.payerId, category: q.category ?? 'general', visitType: q.visitType }),
    enabled: !!q.patientId && !!q.doctorId,
    placeholderData: keepPreviousData,
  })
export const useCheckIn = () => useOpdMutation((input: CheckInInput) => checkIn(input))
export const useCallVisit = () => useOpdMutation((id: string) => callVisit(id))
export const useCallNext = () => useOpdMutation((doctorId: string) => callNext(doctorId))
export const useSkipVisit = () => useOpdMutation((id: string) => skipVisit(id))
export const useRecallVisit = () => useOpdMutation((id: string) => recallVisit(id))
export const useTransferVisit = () => useOpdMutation(({ id, doctorId, reason }: { id: string; doctorId: string; reason: string }) => transferVisit(id, doctorId, reason))
export const useReferVisit = () => useOpdMutation(({ id, input }: { id: string; input: ReferralInput }) => referVisit(id, input))
export const useNoShow = () => useOpdMutation((id: string) => markNoShow(id))
export const useCancelVisit = () => useOpdMutation(({ id, reason }: { id: string; reason: string }) => cancelVisit(id, reason))
export const useTvBoard = () => useQuery({ queryKey: ['tv'], queryFn: tvBoard, refetchInterval: 2000 })

/* Billing */
export const useBillingContext = (visitId: string | null) => useQuery({ queryKey: ['billing', visitId], queryFn: () => getBillingContext(visitId!), enabled: !!visitId })
export const useBillPreview = (visitId: string | null, draft: BillDraft) =>
  useQuery({ queryKey: ['billing', 'preview', visitId, draft], queryFn: () => previewBill(visitId!, draft), enabled: !!visitId && draft.lines.length > 0, placeholderData: keepPreviousData, retry: false })
export const useBills = (date?: string) => useQuery({ queryKey: ['bills', date], queryFn: () => listBills(date) })
export const useBill = (id: string | null | undefined) => useQuery({ queryKey: ['bills', 'one', id], queryFn: () => getBill(id!), enabled: !!id })
/** Client change (09-Dec): direct billing of any registered patient. */
export const useDirectBillPreview = (draft: DirectBillDraft | null) =>
  useQuery({ queryKey: ['billing', 'directPreview', draft], queryFn: () => previewDirectBill(draft!), enabled: !!draft && draft.lines.length > 0, placeholderData: keepPreviousData, retry: false })
export const useCreateDirectBill = () => useOpdMutation((draft: DirectBillDraft) => createDirectBill(draft))
export const useCreateBill = () => useOpdMutation(({ visitId, draft }: { visitId: string; draft: BillDraft }) => createBill(visitId, draft))
export const useTakePayment = () => useOpdMutation(({ billId, input }: { billId: string; input: PaymentInput }) => takePayment(billId, input))
export const usePayLater = () => useOpdMutation(({ billId, input }: { billId: string; input: PayLaterInput }) => payLater(billId, input))
export const useDecideDiscount = () =>
  useOpdMutation(({ billId, approve, selfReason }: { billId: string; approve: boolean; selfReason?: string }) => decideDiscount(billId, approve, selfReason))
/** BUG-032/034: single-user mode and the refund threshold, on every counter screen. */
export const useBillingSettings = () => useQuery({ queryKey: ['billingSettings'], queryFn: getBillingSettings })
export const useCancelBill = () => useOpdMutation(({ billId, input }: { billId: string; input: CancelBillInput }) => cancelBill(billId, input))

/* Credit/debit notes + approvals inbox (P1 §5.5/§5.6/§6 screens 6/7) */
export const useCreateCreditNote = () => useOpdMutation(({ billId, input }: { billId: string; input: CreditNoteInput }) => createCreditNote(billId, input))
export const useCreateDebitNote = () => useOpdMutation(({ billId, input }: { billId: string; input: DebitNoteInput }) => createDebitNote(billId, input))
export const useDecideNote = () =>
  useOpdMutation(({ noteId, approve, reason, selfReason }: { noteId: string; approve: boolean; reason?: string; selfReason?: string }) =>
    decideNote(noteId, approve, reason, selfReason),
  )
export const useApprovalsInbox = () => useQuery({ queryKey: ['approvals'], queryFn: getApprovalsInbox })
export const useNotePrintView = (noteId: string | null | undefined) => useQuery({ queryKey: ['notes', 'print', noteId], queryFn: () => getNotePrintView(noteId!), enabled: !!noteId })

/* Receipt reprint search (P1 §6 screen 8) */
export const useSearchReceipts = (filters: ReceiptSearchFilters) =>
  useQuery({ queryKey: ['receipts', 'search', filters], queryFn: () => searchReceipts(filters), enabled: Object.values(filters).some(Boolean) })
export const useReceiptPrintView = (receiptId: string | null | undefined, duplicate = false) =>
  useQuery({ queryKey: ['receipts', 'print', receiptId, duplicate], queryFn: () => getReceiptPrintView(receiptId!, duplicate), enabled: !!receiptId })

/* Patient ledger (P1 §5.3/§5.4): advance + the account summary behind the account strip */
export const useAdvanceBalance = (patientId: string | null | undefined) =>
  useQuery({ queryKey: ['account', 'advance', patientId], queryFn: () => getAdvanceBalance(patientId!), enabled: !!patientId })
export const usePatientAccount = (patientId: string | null | undefined) =>
  useQuery({ queryKey: ['account', patientId], queryFn: () => getPatientAccount(patientId!), enabled: !!patientId })
export const useDepositAdvance = () => useOpdMutation(({ patientId, input }: { patientId: string; input: AdvanceDepositInput }) => depositAdvance(patientId, input))
export const useRefundAdvance = () => useOpdMutation(({ patientId, input }: { patientId: string; input: AdvanceRefundInput }) => refundAdvance(patientId, input))
export const useSettle = () => useOpdMutation(({ patientId, input }: { patientId: string; input: SettleInput }) => settle(patientId, input))
export const useStatementView = (patientId: string | null | undefined) =>
  useQuery({ queryKey: ['account', 'statement', patientId], queryFn: () => getStatementView(patientId!), enabled: !!patientId })

/* Vitals */
export const useVitals = (visitId: string | null) => useQuery({ queryKey: ['vitals', visitId], queryFn: () => getVitals(visitId!), enabled: !!visitId })
export const useSaveVitals = () => useOpdMutation(({ visitId, input }: { visitId: string; input: VitalsInput }) => saveVitals(visitId, input))

/* EMR */
export const useConsultation = (visitId: string | undefined) => useQuery({ queryKey: ['consultation', visitId], queryFn: () => getConsultation(visitId!), enabled: !!visitId })
export const useIcdSearch = (q: string) => useQuery({ queryKey: ['icd', q], queryFn: () => searchIcd10(q), enabled: q.trim().length >= 2, placeholderData: keepPreviousData })
/** Autosave: no list refresh (keeps typing smooth). */
export const useSaveNote = () => useMutation({ mutationFn: ({ visitId, content }: { visitId: string; content: NoteContent }) => saveNote(visitId, content) })
/** Completing the consultation finalizes or voids the visit's form drafts on the server, so the forms list and print views are refreshed too. */
export function useCompleteConsultation() {
  const qc = useQueryClient()
  const refresh = useOpdRefresh()
  return useMutation({
    mutationFn: ({ visitId, content }: { visitId: string; content: NoteContent }) => completeConsultation(visitId, content),
    onSuccess: (_note, { visitId }) => {
      refresh()
      qc.invalidateQueries({ queryKey: ['forms', 'visit', visitId] })
      qc.invalidateQueries({ queryKey: ['forms', 'print'] })
    },
  })
}
export const useSendForReview = () => useOpdMutation(({ visitId, content }: { visitId: string; content: NoteContent }) => sendForReview(visitId, content))
export const useAddAddendum = () => useOpdMutation(({ visitId, text }: { visitId: string; text: string }) => addAddendum(visitId, text))
export const useOrderServices = () => useOpdMutation(({ visitId, serviceIds }: { visitId: string; serviceIds: string[] }) => orderServices(visitId, serviceIds))
export const useCancelOrder = () => useOpdMutation((id: string) => cancelOrder(id))
export function useSaveRxTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ visitId, name, content }: { visitId: string; name: string; content: Pick<NoteContent, 'complaints' | 'diagnoses' | 'rx' | 'advice'> }) => saveRxTemplate(visitId, name, content),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['consultation'] }),
  })
}
export const usePrescriptionView = (visitId: string | undefined) => useQuery({ queryKey: ['consultation', 'rx', visitId], queryFn: () => getPrescriptionView(visitId!), enabled: !!visitId })

/* Emergency (OPD-14) */
export const useEmergencyContext = () => useQuery({ queryKey: ['emergency'], queryFn: getEmergencyContext, refetchInterval: 15_000 })
export const useRegisterEmergency = () => useOpdMutation((input: EmergencyInput) => registerEmergency(input))
export const useRecordMlc = () => useOpdMutation(({ visitId, mlc }: { visitId: string; mlc: { policeStation: string; mlcNo: string; officerName?: string } }) => recordMlc(visitId, mlc))
export const useMergeTemporaryPatient = () => useOpdMutation(({ tempId, targetId, payerId }: { tempId: string; targetId: string; payerId?: string }) => mergeTemporaryPatient(tempId, targetId, payerId))
export const useAdmitKnown = () => useOpdMutation((input: AdmitKnownInput) => admitKnownPatient(input))
export const useCasualtyList = (f: CasualtyFilters) => useQuery({ queryKey: ['casualty', f], queryFn: () => listCasualty(f), placeholderData: keepPreviousData, refetchInterval: 60_000 })
export const useCloseCasualty = () => useOpdMutation(({ id, outcome, note }: { id: string; outcome: CasualtyOutcome; note?: string }) => closeCasualty(id, outcome, note))
export const useChangeCasualtyBed = () => useOpdMutation(({ id, bedId }: { id: string; bedId: string | null }) => changeCasualtyBed(id, bedId))
export const useChangeCasualtyPayer = () => useOpdMutation(({ id, payerId }: { id: string; payerId: string }) => changeCasualtyPayer(id, payerId))
export const useConfirmTemporaryPatient = () => useOpdMutation(({ id, input }: { id: string; input: PatientInput }) => confirmTemporaryPatient(id, input))

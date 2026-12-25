/**
 * OPD entities (OPD Spec → Core data entities). The Visit is the centre: vitals,
 * notes, prescription, orders and bills all hang off one visit.
 */
import { z } from 'zod'
import { todayIST } from '@/lib/dates'
import { mobileSchema, optionalEmail, optionalMobile, optionalPattern, optionalText } from '@/lib/validators'
import { supervisorPinSchema } from './auth'
import type { IsoDateTime, Paise } from './common'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/* ---------- Hospital OPD settings (OPD Spec → Business rules) ---------- */

export interface OpdSettings {
  /** Pay before consultation (default) or after. */
  paymentTiming: 'before' | 'after'
  /** Free follow-ups allowed inside the free window (visit type "freeFollowUp" validity). */
  freeFollowUpsAllowed: number
  /** Booked patients get priority tokens. */
  appointmentPriority: boolean
  /** Vitals before consultation: warning only (false) or required (true). */
  vitalsMandatory: boolean
  /** Cancel bills the same day only; later needs Clinic Admin. */
  billCancelSameDayOnly: boolean
  /** UPI id shown on the counter QR. */
  upiId: string
  /** Day-end: a cash shortage or excess above this needs a reason. */
  cashVarianceTolerancePaise: number
  /** BUG-032: off by default; when on, the only approver may decide their own request
   *  with a typed reason (shown in the audit log and the Discounts / Credit-debit note
   *  reports). */
  singleUserMode: boolean
  /** BUG-034: a refund above this (in paise) needs a second person or a supervisor PIN.
   *  0 = always, the default. Applies to advance refunds and bill-cancel refunds. */
  refundApprovalAbovePaise: number
}

export const DEFAULT_OPD_SETTINGS: OpdSettings = {
  paymentTiming: 'before',
  freeFollowUpsAllowed: 1,
  appointmentPriority: true,
  vitalsMandatory: false,
  billCancelSameDayOnly: true,
  upiId: '',
  cashVarianceTolerancePaise: 1000,
  singleUserMode: false,
  refundApprovalAbovePaise: 0,
}

/* ---------- Patient ---------- */

export const GENDERS = ['M', 'F', 'O'] as const
export const GENDER_LABELS: Record<(typeof GENDERS)[number], string> = { M: 'Male', F: 'Female', O: 'Other' }

const patientInputObject = z.object({
  salutation: z.string().optional(),
  name: z.string().trim().min(2, 'Enter the patient’s full name'),
  gender: z.enum(GENDERS, { error: 'Choose gender' }),
  /** Either an exact DOB, or an age that gives an approximate DOB. */
  dob: z.string().regex(DATE_RE, 'Enter date of birth or age'),
  dobApprox: z.boolean(),
  mobile: mobileSchema,
  altMobile: optionalMobile,
  email: optionalEmail,
  addressLine: optionalText,
  city: optionalText,
  pinCode: optionalPattern(/^\d{6}$/, 'Enter a 6-digit PIN code'),
  bloodGroup: z.string().optional().nullable(),
  idProofType: z.string().optional().nullable(),
  idProofNo: optionalText,
  abhaNumber: optionalPattern(/^\d{2}-\d{4}-\d{4}-\d{4}$/, 'ABHA number is 14 digits: 12-3456-7890-1234'),
  guardianName: optionalText,
  guardianRelation: z.string().optional().nullable(),
  referralSource: z.string().optional().nullable(),
  category: z.string().min(1),
  allergies: z.array(z.string()),
  chronicConditions: z.array(z.string()),
  /** Confirm creating although possible duplicates were shown (needs opd.registration.approve). */
  confirmNotDuplicate: z.boolean().optional(),
  /** A supervisor's PIN allowing a registration that matches an existing patient. */
  supervisorOverride: supervisorPinSchema.optional(),
  // ---- App modifications (11-Dec) ----
  isInternational: z.boolean().optional(),
  passportNo: optionalText,
  country: optionalText,
  permanentAddress: optionalText,
  emergencyName: optionalText,
  emergencyMobile: optionalMobile,
  emergencyAddress: optionalText,
  /** The patient's own panel (default payer); null = cash. */
  panelId: z.string().optional().nullable(),
  panelCardNo: optionalText,
  // ---- App modifications (13-Dec) ----
  /** Form only: Cash / Corporate / TPA / …; the panel list shows that type. Not stored. */
  panelType: z.string().optional().nullable(),
  panelPolicyNo: optionalText,
  panelCardName: optionalText,
  panelCardExpiry: z.string().optional().nullable(),
  /** Multiple panels (17-Dec): the patient's other panels, each with its card. */
  otherPanels: z
    .array(
      z.object({
        panelId: z.string().min(1, 'Choose the panel'),
        cardNo: z.string().trim().min(1, 'Enter the card no.').max(40),
        policyNo: optionalText,
        cardName: optionalText,
        cardExpiry: z.string().optional().nullable(),
      }),
    )
    .max(5, 'At most 5 more panels')
    .optional(),
  guardianMobile: optionalMobile,
  birthPlace: optionalText,
  religion: z.string().optional().nullable(),
  language: z.string().optional().nullable(),
  identityMark1: optionalText,
  identityMark2: optionalText,
  remarks: optionalText,
  addressCountry: optionalText,
  /** Registering a family member of this patient. */
  familyOf: z.string().optional(),
})

type PatientShape = z.infer<typeof patientInputObject>
/** A patient's other panel (17-Dec). */
export type PatientPanel = NonNullable<PatientShape['otherPanels']>[number]
const samePanelOnce = (ids: (string | null | undefined)[]) => {
  const got = ids.filter(Boolean)
  return new Set(got).size === got.length
}
/** Rules across fields, shared by the API input and the registration form. */
const patientRules = <S extends z.ZodType<PatientShape>>(schema: S) =>
  schema
    .refine((p) => p.dob <= todayIST(), { path: ['dob'], message: 'Date of birth cannot be in the future' })
    .refine((p) => !p.isInternational || !!p.passportNo, { path: ['passportNo'], message: 'Enter the passport number' })
    .refine((p) => !p.isInternational || !!p.country, { path: ['country'], message: 'Choose the country' })
    .refine((p) => !p.panelCardNo || !!p.panelId, { path: ['panelId'], message: 'Choose the panel for this card number' })
    .refine((p) => !p.panelType || p.panelType === 'cash' || !!p.panelId, { path: ['panelId'], message: 'Choose the panel' })
    .refine((p) => !p.panelId || !!p.panelCardNo?.trim(), { path: ['panelCardNo'], message: 'Enter the card no.' })
    .refine((p) => !p.otherPanels?.length || !!p.panelId, { path: ['panelId'], message: 'Choose the default panel first' })
    .refine((p) => samePanelOnce([p.panelId, ...(p.otherPanels ?? []).map((x) => x.panelId)]), { path: ['otherPanels'], message: 'The same panel is added twice' })

export const patientInputSchema = patientRules(patientInputObject)
export type PatientInput = z.infer<typeof patientInputSchema>

/** The registration form (App modifications, 13-Dec): title and guardian / next of kin are
 *  mandatory there. The API keeps accepting records without them (emergency, imports). */
export const patientFormSchema = patientInputSchema
  .refine((p) => !!p.salutation, { path: ['salutation'], message: 'Choose the title' })
  .refine((p) => !!p.guardianName?.trim(), { path: ['guardianName'], message: 'Enter the guardian / next of kin' })

export interface PatientDocument {
  id: string
  patientId: string
  kind: 'photo' | 'idProof' | 'report' | 'insurance' | 'consent' | 'other' | 'otImage'
  name: string
  mimeType: string
  sizeBytes: number
  active: boolean
  uploadedById: string
  uploadedByName: string
  uploadedAt: IsoDateTime
}

export const PATIENT_DOC_KIND_LABELS: Record<PatientDocument['kind'], string> = {
  photo: 'Photo',
  idProof: 'ID proof',
  report: 'Report',
  insurance: 'Insurance / panel card',
  consent: 'Consent',
  other: 'Other',
  otImage: 'OT image',
}

export interface Patient extends Omit<PatientInput, 'confirmNotDuplicate' | 'supervisorOverride' | 'familyOf'> {
  /** Photo (a patient_documents row); null = none. */
  photoDocId?: string | null
  /** SIMULATED biometric capture. */
  biometricCapturedAt?: IsoDateTime | null
  biometricRef?: string | null
  /** Members of one family share the first member's id. */
  familyId?: string | null
  id: string
  clinicId: string
  uhid: string
  /** Emergency registration with minimal data (OPD-14): TMP- number until identified. */
  temporary?: boolean
  /** The TMP- number this record had before it was confirmed. */
  previousUhid?: string
  /** Merged into another record: this one is kept for history but hidden from search. */
  mergedIntoId?: string
  mergedAt?: IsoDateTime
  /** Simulated ABDM verification (needs Integrations → ABDM/ABHA on); cleared if the ABHA number changes. */
  abhaVerifiedAt?: IsoDateTime
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
}

/** Small patient card used across OPD screens. */
export interface PatientBrief {
  id: string
  uhid: string
  name: string
  gender: Patient['gender']
  dob: string
  dobApprox: boolean
  mobile: string
  category: string
  allergies: string[]
  lastVisitDate?: string
  temporary?: boolean
  salutation?: string | null
  panelId?: string | null
  panelCardNo?: string | null
  /** Multiple panels (17-Dec): the patient's other panels. */
  otherPanels?: PatientPanel[]
  /** The patient's own panel, by name (search results). */
  panelName?: string | null
  photoDocId?: string | null
  registeredAt?: IsoDateTime
}

/* ---------- Appointment ---------- */

export const APPOINTMENT_STATUSES = ['booked', 'arrived', 'cancelled', 'noShow'] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

/** Client change (09-Dec): book someone not registered yet with basic details only. */
export const appointmentGuestSchema = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(100),
  gender: z.enum(['M', 'F', 'O'], { error: 'Choose gender' }),
  ageYears: z.number().int().min(0).max(120).nullable().optional(),
  mobile: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number'),
})
export type AppointmentGuest = z.infer<typeof appointmentGuestSchema>

export const appointmentInputSchema = z
  .object({
    patientId: z.string().min(1).optional(),
    guest: appointmentGuestSchema.optional(),
    doctorId: z.string().min(1, 'Choose a doctor'),
    date: z.string().regex(DATE_RE),
    slot: z.string().regex(/^\d{2}:\d{2}$/),
    note: optionalText,
  })
  .refine((a) => !!a.patientId !== !!a.guest, { path: ['patientId'], message: 'Choose a registered patient or fill in the basic details' })
export type AppointmentInput = z.infer<typeof appointmentInputSchema>

export interface Appointment extends Omit<AppointmentInput, 'patientId' | 'guest'> {
  /** Null while the booking is for someone not registered yet. */
  patientId: string | null
  guest?: { name: string; gender: 'M' | 'F' | 'O'; ageYears: number | null; mobile: string } | null
  id: string
  clinicId: string
  status: AppointmentStatus
  source: 'counter' | 'phone'
  visitId?: string
  cancelReason?: string
  history: { at: IsoDateTime; by: string; action: string }[]
  createdAt: IsoDateTime
}

export interface Slot {
  time: string
  scheduleId: string
  room?: string
  appointment?: Appointment & { patient: PatientBrief }
  /** Past slots of today can't be booked. */
  past: boolean
}

export interface DaySlots {
  doctorId: string
  date: string
  onLeave: string | null
  sessions: { scheduleId: string; start: string; end: string; room?: string; maxPatients?: number; walkInQuota?: number; booked: number; slots: Slot[] }[]
}

/* ---------- Visit ---------- */

export const VISIT_STATUSES = ['checkedIn', 'billed', 'vitalsDone', 'inConsultation', 'review', 'completed', 'cancelled', 'noShow'] as const
export type VisitStatus = (typeof VISIT_STATUSES)[number]
export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = {
  checkedIn: 'Checked in',
  billed: 'Billed',
  vitalsDone: 'Vitals done',
  inConsultation: 'In consultation',
  review: 'Review',
  completed: 'Completed',
  cancelled: 'Cancelled',
  noShow: 'No-show',
}
export const VISIT_STATUS_COLORS: Record<VisitStatus, string> = {
  checkedIn: 'gray',
  billed: 'blue',
  vitalsDone: 'cyan',
  inConsultation: 'orange',
  review: 'yellow',
  completed: 'teal',
  cancelled: 'red',
  noShow: 'red',
}

export const checkInInputSchema = z.object({
  patientId: z.string().min(1, 'Choose a patient'),
  doctorId: z.string().min(1, 'Choose a doctor'),
  visitType: z.string().min(1, 'Choose the visit type'),
  /** "cash" or a panel id */
  payerId: z.string().min(1),
  category: z.string().min(1),
  appointmentId: z.string().optional(),
  panelApprovalNo: optionalText,
  panelDocuments: z.array(z.string()).optional(),
  /** Internal referral: no new consultation fee. */
  referredFromVisitId: z.string().optional(),
  waiveConsultation: z.boolean().optional(),
})
export type CheckInInput = z.infer<typeof checkInInputSchema>

/** Doctor-to-doctor referral, same episode: a new free visit for the other doctor (OPD workbench). */
export const referralInputSchema = z.object({
  toDoctorId: z.string().min(1, 'Choose a doctor'),
  note: z.string().trim().max(200).optional(),
  urgency: z.enum(['routine', 'urgent']).optional(),
  impression: z.string().trim().max(500).optional(),
})
export type ReferralInput = z.infer<typeof referralInputSchema>

export interface Visit {
  id: string
  clinicId: string
  visitNo: string
  patientId: string
  doctorId: string
  departmentId: string
  date: string
  visitType: string
  payerId: string
  category: string
  tokenNo: number
  /** Token as shown and called: "7", or "E2" for casualty. */
  token: string
  priority: boolean
  /** Casualty visit (OPD-14): own E-token queue, may be seen before paying. */
  emergency?: boolean
  /** Medico-legal case: cannot be cancelled or marked no-show. */
  mlc?: MlcInfo
  /** Position in the doctor's queue (skip moves a token back). */
  queueOrder: number
  status: VisitStatus
  consultPaid: boolean
  appointmentId?: string
  panelApprovalNo?: string
  panelDocuments?: string[]
  referredFromVisitId?: string
  waiveConsultation?: boolean
  checkedInAt: IsoDateTime
  calledAt?: IsoDateTime
  completedAt?: IsoDateTime
  cancelReason?: string
  history: { at: IsoDateTime; by: string; action: string }[]
}

export interface MlcInfo {
  policeStation: string
  mlcNo: string
  officerName?: string
  recordedAt: IsoDateTime
  recordedBy: string
}

/** A visit with names, for lists. */
export interface VisitRow extends Visit {
  patient: PatientBrief
  doctorName: string
  departmentName: string
  /** 20-Dec: 'eye' for an Ophthalmology department (absent from older servers). */
  departmentSpecialty?: string | null
  room?: string
  visitTypeLabel: string
  payerName: string
  hasVitals: boolean
  /** Triage code recorded with the vitals, if any (null when not recorded). */
  triage?: TriageCode | null
  pendingCharges: number
  waitingMinutes: number
}

/** What check-in suggests for a patient + doctor (OPD-05 free follow-up detection). */
export interface VisitSuggestion {
  visitType: string
  reason: string
  lastVisit?: { date: string; doctorName: string; visitType: string }
}

/* ---------- Vitals ---------- */

const num = (min: number, max: number, label: string) =>
  z
    .number({ error: `Enter ${label}` })
    .min(min, `${label} looks wrong`)
    .max(max, `${label} looks wrong`)
    .optional()

/** Doctor Module doc, Physical Examination: the readings that are not plain numbers. Labels: src/lib/opd/vitalsExtra.ts. */
export const MUAC_BANDS = ['red', 'yellow', 'green'] as const
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const
export const DANGER_SIGNS = ['unableToDrink', 'vomitsEverything', 'hadConvulsions', 'lethargicOrUnconscious', 'convulsingNow'] as const
export const HIGH_RISK_SIGNS = ['abnormalAvpu', 'stridorOrUnableToSwallow', 'heartRateAbnormal', 'temperatureAbnormal', 'respiratoryDistress', 'vomitsCannotDrink'] as const
/** Client change (28-Nov): triage code on the vitals screen. Red = emergency, yellow = priority, green = non-urgent. */
export const TRIAGE_CODES = ['red', 'yellow', 'green'] as const
export type TriageCode = (typeof TRIAGE_CODES)[number]

export const vitalsExtraSchema = z.object({
  gcs: z.number().int().min(3, 'GCS is 3 to 15').max(15, 'GCS is 3 to 15').optional(),
  muac: z.enum(MUAC_BANDS).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  dangerSigns: z.array(z.enum(DANGER_SIGNS)).optional(),
  highRiskSigns: z.array(z.enum(HIGH_RISK_SIGNS)).optional(),
  alcohol: z.boolean().optional(),
  smoking: z.boolean().optional(),
  lmp: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date')
    .optional(),
  lmpUnknown: z.boolean().optional(),
  pregnant: z.enum(['yes', 'no']).optional(),
  pregnancyBasis: z.enum(['reported', 'tested']).optional(),
  vaccination: z.enum(['unknown', 'yes', 'no']).optional(),
  vaccinationNote: z.string().trim().max(500).optional(),
  triage: z.enum(TRIAGE_CODES).optional(),
})
export type VitalsExtra = z.infer<typeof vitalsExtraSchema>

export const vitalsInputSchema = z
  .object({
    bpSys: num(50, 260, 'systolic BP'),
    bpDia: num(30, 160, 'diastolic BP'),
    pulse: num(20, 250, 'pulse'),
    tempF: num(90, 110, 'temperature'),
    spo2: num(50, 100, 'SpO₂'),
    rr: num(5, 60, 'respiratory rate'),
    weightKg: num(0.5, 300, 'weight'),
    heightCm: num(30, 250, 'height'),
    painScore: num(0, 10, 'pain score'),
    sugar: num(20, 700, 'blood sugar'),
    notes: optionalText,
    extra: vitalsExtraSchema.optional(),
  })
  .refine((v) => v.bpSys === undefined || v.bpDia === undefined || v.bpSys > v.bpDia, { path: ['bpDia'], message: 'Diastolic must be lower than systolic' })
  .refine((v) => Object.entries(v).some(([k, x]) => k !== 'notes' && k !== 'extra' && x !== undefined) || hasExtra(v.extra), { path: ['bpSys'], message: 'Enter at least one reading' })

/** True when any of the extra readings was entered (empty lists and blank text do not count). */
export function hasExtra(x: VitalsExtra | null | undefined): boolean {
  return !!x && Object.values(x).some((v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0))
}
export type VitalsInput = z.infer<typeof vitalsInputSchema>

export interface Vitals extends VitalsInput {
  id: string
  clinicId: string
  visitId: string
  bmi?: number
  recordedBy: string
  recordedByName: string
  recordedAt: IsoDateTime
}

/* ---------- Clinical note, prescription, orders ---------- */

export interface Diagnosis {
  code: string
  name: string
  type: 'provisional' | 'final'
}

export interface RxItem {
  drugId: string
  brand: string
  generic: string
  strength: string
  form: string
  dose: string
  frequency: string
  route: string
  timing: string
  duration: number
  durationUnit: 'D' | 'W' | 'M'
  qty?: number
  instructions?: string
  /** Doctor Module doc "Refil (In Month)": months the prescription may be refilled. */
  refillMonths?: number
}

export interface NoteContent {
  complaints: string[]
  complaintText: string
  hpi: string
  pastHistory: string
  familyHistory: string
  personalHistory: string
  examination: string
  diagnoses: Diagnosis[]
  advice: string
  followUpDate: string | null
  rx: RxItem[]
  /** Doctor Module doc "Doctor Notes": working notes, never printed. */
  doctorNotes?: string
  /** Doctor Module doc "Confidential Data": only with opd.forms.confidential; never printed. */
  confidentialNote?: string
}

export const EMPTY_NOTE: NoteContent = {
  complaints: [],
  complaintText: '',
  hpi: '',
  pastHistory: '',
  familyHistory: '',
  personalHistory: '',
  examination: '',
  diagnoses: [],
  advice: '',
  followUpDate: null,
  rx: [],
}

export interface ClinicalNote extends NoteContent {
  id: string
  clinicId: string
  visitId: string
  patientId: string
  doctorId: string
  lockedAt?: IsoDateTime
  addenda: { text: string; at: IsoDateTime; by: string; byName: string }[]
  updatedAt: IsoDateTime
}

export type OrderStatus = 'ordered' | 'billed' | 'cancelled'

export interface Order {
  id: string
  clinicId: string
  visitId: string
  patientId: string
  serviceId: string
  serviceName: string
  group: string
  status: OrderStatus
  orderedBy: string
  orderedAt: IsoDateTime
  billId?: string
}

export interface RxTemplate {
  id: string
  clinicId: string
  name: string
  /** null = shared with all doctors */
  doctorId: string | null
  complaints: string[]
  diagnoses: Diagnosis[]
  rx: RxItem[]
  advice: string
}

export interface OrderSet {
  id: string
  name: string
  serviceIds: string[]
}

/* ---------- Billing ---------- */

export interface BillLine {
  id: string
  serviceId: string
  code: string
  name: string
  group: string
  qty: number
  ratePaise: Paise
  amountPaise: Paise
  /** Part of the line the panel pays (0 for cash patients). */
  panelPaise: Paise
  patientPaise: Paise
  orderId?: string
  priceNote: string
  /** Pharmacy bills (10-Dec): the batch the line was sold from. */
  item?: BillItemLine
}

export interface BillItemLine {
  itemId: string
  batchId: string
  batchNo: string
  expiry: string
  storeId: string
  unit: string
  mrpPaise: Paise
  gstPercent: number
  hsnCode: string | null
}

/** P1 §3.1: 'partlyPaid' added alongside outstanding/pay-later (step 2). */
export type BillStatus = 'unpaid' | 'partlyPaid' | 'paid' | 'cancelled'

/* Client change (09-Dec): billing details typed at the counter. */
export const REFERRAL_TYPES = { walkIn: 'Walk-In', doctor: 'Referred by doctor', hospital: 'Referred by hospital' } as const
export const SERVICE_TYPES = { routine: 'Routine', urgent: 'Urgent', emergency: 'Emergency' } as const
export const DISPATCH_MODES = { handOver: 'Hand-Over', email: 'Email', whatsapp: 'WhatsApp', courier: 'Courier' } as const
export type ReferralType = keyof typeof REFERRAL_TYPES
export type ServiceType = keyof typeof SERVICE_TYPES
export type DispatchMode = keyof typeof DISPATCH_MODES

export interface BillDetailsInput {
  referralType: ReferralType
  referredBy?: string
  serviceType?: ServiceType
  dispatchMode: DispatchMode
  remarks?: string
}

export interface BillDetails extends BillDetailsInput {
  /** Direct bills only. */
  departmentName?: string
  /** Direct bills only: the doctor named on the bill, or "SELF". */
  doctorName?: string
  /** Pharmacy bills (10-Dec). */
  pharmacy?: PharmacyBillDetails
  /** IVF (21-Dec): the package bill of an enrolled couple, paid in instalments. */
  ivf?: { coupleId: string; ivfNo: string; packageName: string }
}

export interface PharmacyBillDetails {
  storeId: string
  storeName: string
  walkIn?: { name: string; ageYears?: number; gender?: 'M' | 'F' | 'O'; mobile?: string }
  prescriptionNoteId?: string
  prescribedBy?: string
  dispenserName: string
  /** Optical (21-Dec): the optical order this bill is for, and the deposit asked at booking. */
  optical?: { orderId: string; orderNo: string; depositPaise: number }
}

export interface DiscountRequest {
  percent: number
  amountPaise: Paise
  reason: string
  status: 'auto' | 'pending' | 'approved' | 'rejected'
  requestedBy: string
  requestedByName: string
  decidedBy?: string
  decidedByName?: string
  decidedAt?: IsoDateTime
  /** BUG-032: typed when the requester approved it themself in single-user mode. */
  selfReason?: string
}

/** P1 §5.1/§5.2 — a bill is "cleared" (consultation may start, orders go to lab) once it's
 *  fully paid, or its unpaid part is approved as outstanding / pay later. */
export type BillClearance = 'none' | 'paid' | 'creditApproved'
export type CreditApprovalKind = 'outstanding' | 'payLater'

export interface CreditApproval {
  amountPaise: Paise
  reason: string
  approvedBy: string
  approvedByName: string
  at: IsoDateTime
  kind: CreditApprovalKind
}

export interface Bill {
  id: string
  clinicId: string
  billNo: string
  visitId: string
  patientId: string
  payerId: string
  lines: BillLine[]
  grossPaise: Paise
  panelPaise: Paise
  /** Patient share before discount. */
  patientGrossPaise: Paise
  discount: DiscountRequest | null
  /** What the patient must pay = patientGross − approved discount. */
  patientNetPaise: Paise
  /** Cached sum of this bill's `BillAllocation` rows (P1 §3.1, T10) — derived:
   *  balancePaise = patientNetPaise + adjustmentPaise − paidPaise. */
  paidPaise: Paise
  status: BillStatus
  /** P1 §5.1/§5.2, not yet set by any screen (step 2). */
  clearance?: BillClearance
  creditApproval?: CreditApproval | null
  /** P1 §3.1, §5.5/§5.6 — net of approved debit (+) and credit (−) notes on the patient
   *  share, not yet set by any screen (step 5). */
  adjustmentPaise?: Paise
  /** Billing details typed at the counter (client change, 09-Dec). */
  details?: BillDetails | null
  cancelReason?: string
  cancelledBy?: string
  cancelledAt?: IsoDateTime
  createdBy: string
  createdByName: string
  createdAt: IsoDateTime
}

export interface PaymentLine {
  mode: string
  amountPaise: Paise
  reference?: string
}

/** P1 §2, §3.2 — a payment, a bill-cancellation refund, or (from step 3) an advance
 *  deposit/refund, which belongs to a patient rather than a bill. */
export type ReceiptKind = 'payment' | 'advance' | 'refund' | 'advanceRefund'

export interface Receipt {
  id: string
  clinicId: string
  receiptNo: string
  /** Null for an advance deposit/refund (P1 §3.2) — those belong to a patient, not a bill. */
  billId: string | null
  patientId?: string | null
  lines: PaymentLine[]
  totalPaise: Paise
  /** Negative receipt = refund (on bill cancellation) or advance refund. */
  kind: ReceiptKind
  /** The part of this receipt that went to the patient's advance (P1 §3.2) — a pure advance
   *  deposit has `advancePaise === totalPaise`; a `takePayment` with `useAdvancePaise` has no
   *  `advancePaise` on its receipt (that part never became a receipt line — see §5.1). */
  advancePaise?: Paise
  receivedBy: string
  receivedByName: string
  at: IsoDateTime
}

/** P1 §2, §3.3 (new table, step 1) — links money to a bill: from a receipt (a payment or a
 *  refund) or from the patient's advance. A negative amount is money taken back off a bill
 *  (it goes back to the patient's advance). No screen creates or reads these directly yet;
 *  they exist so the ledger concept (and the reports that read this table) can be modeled. */
export const ALLOCATION_SOURCES = ['receipt', 'advance'] as const
export type AllocationSource = (typeof ALLOCATION_SOURCES)[number]

export interface BillAllocation {
  id: string
  clinicId: string
  patientId: string
  billId: string
  /** Signed: positive applies money to the bill, negative takes it back off (to advance). */
  amountPaise: Paise
  source: AllocationSource
  receiptId: string | null
  noteId: string | null
  reason: string
  createdBy: string
  createdByName: string
  createdAt: IsoDateTime
}

/** P1 §2, §3.4, §5.5/§5.6 (new table, step 1) — an approved change to a bill made after it
 *  was created: a credit note removes a service or gives a discount; a debit note adds a
 *  missed charge. No screen creates or reads these yet (step 5). */
export const NOTE_KINDS = ['credit', 'debit'] as const
export type NoteKind = (typeof NOTE_KINDS)[number]
export const NOTE_STATUSES = ['pending', 'approved', 'rejected'] as const
export type NoteStatus = (typeof NOTE_STATUSES)[number]

export interface BillNoteLine {
  billLineId?: string
  serviceId: string
  name: string
  qty: number
  amountPaise: Paise
  /** Part the panel pays/absorbs (0 for cash patients; stored now, used in P2). */
  panelPaise: Paise
  patientPaise: Paise
}

export interface BillNote {
  id: string
  clinicId: string
  patientId: string
  billId: string
  noteNo: string
  kind: NoteKind
  lines: BillNoteLine[]
  /** Credit notes only: a flat discount amount rather than specific lines. */
  discountPaise: Paise | null
  /** Total effect on the patient share (what bill.adjustmentPaise moves by on approval). */
  patientPaise: Paise
  /** Total effect on the panel share — stored now, used in P2. */
  panelPaise: Paise
  reason: string
  status: NoteStatus
  requestedBy: string
  requestedByName: string
  decidedBy: string | null
  decidedByName: string | null
  decidedAt: IsoDateTime | null
  /** BUG-032: typed when the requester approved it themself in single-user mode. */
  selfApprovedReason?: string | null
  createdAt: IsoDateTime
}

export interface BillDraftLine {
  serviceId: string
  qty: number
  /** Only for open-price services. */
  ratePaise?: number
  orderId?: string
}

/** P1 §5.1 — a payment may now be less than the bill's balance, leaving the rest outstanding
 *  (with a reason, and a supervisor PIN once it's above the cashier's own role limit), and
 *  §5.4 — `useAdvancePaise` applies money already in the patient's advance first, ahead of
 *  any cash/UPI/card lines; a bill can now be paid entirely from advance, with no payment
 *  lines at all. */
export const paymentInputSchema = z
  .object({
    lines: z.array(
      z.object({
        mode: z.string().min(1),
        amountPaise: z.number().int().positive('Enter an amount'),
        reference: optionalText,
      }),
    ),
    useAdvancePaise: z.number().int().nonnegative().optional(),
    keepOutstanding: z.object({ reason: z.string().trim().min(1, 'Choose a reason') }).optional(),
    supervisorOverride: supervisorPinSchema.optional(),
  })
  .refine((v) => v.lines.length > 0 || (v.useAdvancePaise ?? 0) > 0, { message: 'Add at least one payment line, or use advance', path: ['lines'] })
export type PaymentInput = z.infer<typeof paymentInputSchema>

/** P1 §5.2 — defer the whole bill instead of collecting anything now. */
export const payLaterInputSchema = z.object({
  reason: z.string().trim().min(1, 'Choose a reason'),
  supervisorOverride: supervisorPinSchema.optional(),
})
export type PayLaterInput = z.infer<typeof payLaterInputSchema>

/** P1 §5.7 — refundTo decides where a paid bill's money goes back to on cancellation:
 *  'original' (BUG-050: the mode it was paid in, UPI keeping its reference — the default),
 *  'cash' (a cash refund Receipt) or 'advance' (no cash moves at all, the money becomes the
 *  patient's advance). BUG-049: an earlier day's bill needs a supervisor's PIN. */
export const cancelBillInputSchema = z.object({
  reason: z.string().trim().min(1, 'Choose a reason'),
  refundTo: z.enum(['original', 'cash', 'advance']).default('original'),
  refundReference: z.string().trim().optional(),
  supervisorOverride: supervisorPinSchema.optional(),
  /** BUG-032: typed when the same person approves an earlier-day cancellation or a
   *  refund above the threshold in single-user mode. */
  selfApprovalReason: optionalText,
})
export type CancelBillInput = z.infer<typeof cancelBillInputSchema>

/** P1 §5.4 — deposit money into a patient's advance, not tied to any one bill. */
export const advanceDepositInputSchema = z.object({
  lines: z
    .array(
      z.object({
        mode: z.string().min(1),
        amountPaise: z.number().int().positive('Enter an amount'),
        reference: optionalText,
      }),
    )
    .min(1),
  note: optionalText,
})
export type AdvanceDepositInput = z.infer<typeof advanceDepositInputSchema>

/** P1 §5.4 — refund part or all of a patient's advance. Always needs `opd.advance.approve`,
 *  directly or via a supervisor PIN — unlike outstanding/pay-later there's no self-approve-
 *  within-limit tier here; every refund needs approval. */
export const advanceRefundInputSchema = z.object({
  amountPaise: z.number().int().positive('Enter an amount'),
  mode: z.string().min(1),
  reason: z.string().trim().min(1, 'Choose a reason'),
  supervisorOverride: supervisorPinSchema.optional(),
  /** BUG-032: typed when the same person approves it in single-user mode. */
  selfApprovalReason: optionalText,
})
export type AdvanceRefundInput = z.infer<typeof advanceRefundInputSchema>

/** P1 §5.3 — settle several of a patient's bills with one payment, any excess optionally
 *  parked in the patient's advance. `sum(lines) = sum(allocations) + toAdvancePaise` is the
 *  contract's whole shape; everything else (which bills, whether each is fully paid) falls
 *  out of the per-bill allocation amounts. */
export const settleInputSchema = z
  .object({
    allocations: z.array(z.object({ billId: z.string(), amountPaise: z.number().int().positive('Enter an amount') })).min(1, 'Pick at least one bill'),
    lines: z
      .array(
        z.object({
          mode: z.string().min(1),
          amountPaise: z.number().int().positive('Enter an amount'),
          reference: optionalText,
        }),
      )
      .min(1, 'Add at least one payment line'),
    toAdvancePaise: z.number().int().nonnegative().optional(),
  })
  .refine(
    (v) => {
      const lines = v.lines.reduce((s, l) => s + l.amountPaise, 0)
      const allocations = v.allocations.reduce((s, a) => s + a.amountPaise, 0)
      return lines === allocations + (v.toAdvancePaise ?? 0)
    },
    { message: 'The payment total must equal the bills settled plus any amount kept as advance', path: ['lines'] },
  )
  .refine((v) => new Set(v.allocations.map((a) => a.billId)).size === v.allocations.length, {
    message: 'Each bill can only appear once in a settlement',
    path: ['allocations'],
  })
export type SettleInput = z.infer<typeof settleInputSchema>

/** P1 §5.5 — a credit note is either against specific bill lines (qty taken off each, pro
 *  rata) or a flat discount on the patient share — never both, never neither. Pending until
 *  approved by `opd.creditNotes.approve`, unless a `supervisorOverride` PIN is given at
 *  creation for an on-the-spot decision (same shape as a discount's supervisorOverride — the
 *  approver must be someone other than the requester). */
export const creditNoteInputSchema = z
  .object({
    lines: z.array(z.object({ billLineId: z.string().min(1), qty: z.number().int().positive() })).optional(),
    discountPaise: z.number().int().positive().optional(),
    reason: z.string().trim().min(1, 'Choose a reason'),
    supervisorOverride: supervisorPinSchema.optional(),
  })
  .refine((v) => (v.lines && v.lines.length > 0 ? !v.discountPaise : !!v.discountPaise), {
    message: 'Credit either specific lines or a flat discount amount, not both and not neither',
    path: ['lines'],
  })
export type CreditNoteInput = z.infer<typeof creditNoteInputSchema>

/** P1 §5.6 — a debit note adds a missed charge, priced through the same lookup the bill
 *  itself uses. No pending state: creating one already needs `opd.creditNotes.approve`
 *  directly (checked at the route), so it takes effect immediately. */
export const debitNoteInputSchema = z.object({
  lines: z.array(z.object({ serviceId: z.string().min(1), qty: z.number().int().positive(), ratePaise: z.number().int().optional() })).min(1, 'Add at least one service'),
  reason: z.string().trim().min(1, 'Choose a reason'),
})
export type DebitNoteInput = z.infer<typeof debitNoteInputSchema>

/** Approve or reject a pending credit note — same shape as a bill's decideDiscountInput. */
export const decideNoteInputSchema = z.object({
  approve: z.boolean(),
  reason: optionalText,
  /** BUG-032: typed when the requester approves it themself in single-user mode. */
  selfApprovalReason: optionalText,
})
export type DecideNoteInput = z.infer<typeof decideNoteInputSchema>

/** Everything the bill and receipt print needs. */
export interface BillView extends Bill {
  patient: PatientBrief
  visit: Pick<Visit, 'visitNo' | 'tokenNo' | 'token' | 'date' | 'visitType' | 'mlc'> & { doctorName: string; visitTypeLabel: string }
  payerName: string
  receipts: Receipt[]
}

/** `takePayment` returns a `Receipt` when money physically moved, or the updated `BillView`
 *  when nothing did (the whole balance came from the patient's advance, P1 §5.4) — a
 *  `Receipt` is specifically money that moved (§2), so there is nothing to create. Tell the
 *  two apart by `receiptNo`, which only a `Receipt` has. */
export type PaymentResult = Receipt | BillView

/* ---------- ICD-10 ---------- */

export interface Icd10 {
  code: string
  name: string
}

/* ---------- Emergency (OPD-14) ---------- */

export const emergencyInputSchema = z
  .object({
    /** Name if known; blank = "Unknown male/female". */
    name: optionalText,
    gender: z.enum(GENDERS, { error: 'Choose gender' }),
    approxAge: z.number({ error: 'Enter approximate age' }).int().min(0, 'Age looks wrong').max(120, 'Age looks wrong'),
    /** Attendant's mobile, if any. */
    mobile: optionalMobile,
    broughtBy: optionalText,
    /** App modifications (11-Dec): full address the patient was brought from. */
    broughtFrom: optionalText,
    complaint: optionalText,
    doctorId: z.string().min(1, 'Choose the duty doctor'),
    /** "cash" (default when absent) or a panel id. */
    payerId: z.string().optional(),
    /** App modifications (13-Dec): panel type (form only) and the card details when the payer is a panel. */
    panelType: z.string().optional().nullable(),
    panelCardNo: optionalText,
    panelPolicyNo: optionalText,
    panelCardName: optionalText,
    panelCardExpiry: z.string().optional().nullable(),
    bedId: z.string().optional().nullable(),
    isMlc: z.boolean(),
    policeStation: optionalText,
    mlcNo: optionalText,
    officerName: optionalText,
  })
  .refine((v) => !v.isMlc || !!v.policeStation, { path: ['policeStation'], message: 'Enter the police station' })
  .refine((v) => !v.isMlc || !!v.mlcNo, { path: ['mlcNo'], message: 'Enter the MLC number' })
  .refine((v) => !v.panelType || v.panelType === 'cash' || (!!v.payerId && v.payerId !== 'cash'), { path: ['payerId'], message: 'Choose the panel' })
export type EmergencyInput = z.infer<typeof emergencyInputSchema>

/** App modifications (11-Dec): admit a registered patient to casualty. */
export const admitKnownSchema = z
  .object({
    patientId: z.string().min(1, 'Choose the patient'),
    doctorId: z.string().min(1, 'Choose the duty doctor'),
    payerId: z.string().min(1),
    /** App modifications (13-Dec): panel type (form only) and the card details when the payer is a panel. */
    panelType: z.string().optional().nullable(),
    panelCardNo: optionalText,
    panelPolicyNo: optionalText,
    panelCardName: optionalText,
    panelCardExpiry: z.string().optional().nullable(),
    bedId: z.string().optional().nullable(),
    broughtBy: optionalText,
    broughtFrom: optionalText,
    complaint: optionalText,
    isMlc: z.boolean(),
    policeStation: optionalText,
    mlcNo: optionalText,
    officerName: optionalText,
  })
  .refine((v) => !v.isMlc || !!v.policeStation, { path: ['policeStation'], message: 'Enter the police station' })
  .refine((v) => !v.isMlc || !!v.mlcNo, { path: ['mlcNo'], message: 'Enter the MLC number' })
  .refine((v) => !v.panelType || v.panelType === 'cash' || (!!v.payerId && v.payerId !== 'cash'), { path: ['payerId'], message: 'Choose the panel' })
export type AdmitKnownInput = z.infer<typeof admitKnownSchema>

export const CASUALTY_OUTCOMES = ['discharged', 'shifted', 'referred', 'lama', 'expired'] as const
export type CasualtyOutcome = (typeof CASUALTY_OUTCOMES)[number]
export const CASUALTY_OUTCOME_LABELS: Record<CasualtyOutcome, string> = {
  discharged: 'Discharged home',
  shifted: 'Shifted (ward / ICU / OT)',
  referred: 'Referred to another hospital',
  lama: 'Left against medical advice',
  expired: 'Expired',
}

export interface BedOption {
  id: string
  label: string
  wardId: string
  wardName: string
  roomName: string
  roomNo: string
  bedNo: string
  casualtyWard: boolean
  /** EMG number of the admission on it; null = free. */
  occupiedByEmgNo: string | null
}

export interface CasualtyRow {
  id: string
  emgNo: string
  visitId: string
  patientId: string
  uhid: string
  patientName: string
  mobile: string
  temporary: boolean
  admittedAt: IsoDateTime
  doctorId: string
  doctorName: string
  admittedByName: string
  payerId: string
  payerName: string
  bedId: string | null
  bedLabel: string | null
  broughtBy: string | null
  broughtFrom: string | null
  complaint: string | null
  mlc: boolean
  outcome: CasualtyOutcome | null
  outcomeLabel: string | null
  outcomeNote: string | null
  closedAt: IsoDateTime | null
  closedByName: string | null
  tatMinutes: number
}

import type { IsoDateTime } from './common'
import type { PharmacyReportResult } from './pharmacy'

/** IVF (21-Dec): the backend's /ivf routes. */
type IsoDate = string

export const TREATMENTS = ['ivf', 'icsi', 'iui', 'fet', 'donorEgg', 'donorSperm'] as const
export type Treatment = (typeof TREATMENTS)[number]
export const TREATMENT_LABELS: Record<Treatment, string> = {
  ivf: 'IVF',
  icsi: 'ICSI',
  iui: 'IUI',
  fet: 'Frozen embryo transfer (FET)',
  donorEgg: 'Donor egg IVF',
  donorSperm: 'Donor sperm',
}
export type CycleType = 'ivf' | 'icsi' | 'fet'
export const CYCLE_TYPE_LABELS: Record<CycleType, string> = { ivf: 'IVF', icsi: 'ICSI', fet: 'FET (frozen embryo transfer)' }
export type CycleStatus = 'stimulation' | 'retrieval' | 'lab' | 'transferred' | 'frozenAll' | 'closed' | 'cancelled'
export const CYCLE_STATUS_COLORS: Record<CycleStatus, string> = { stimulation: 'blue', retrieval: 'indigo', lab: 'violet', transferred: 'teal', frozenAll: 'cyan', closed: 'gray', cancelled: 'red' }
export const OUTCOMES = ['pending', 'biochemical', 'clinical', 'ongoing', 'miscarriage', 'ectopic', 'negative', 'liveBirth'] as const
export type Outcome = (typeof OUTCOMES)[number]
export const OUTCOME_LABELS: Record<Outcome, string> = {
  pending: 'Awaiting result',
  biochemical: 'Biochemical pregnancy',
  clinical: 'Clinical pregnancy (sac seen)',
  ongoing: 'Ongoing pregnancy',
  miscarriage: 'Miscarriage',
  ectopic: 'Ectopic',
  negative: 'Not pregnant',
  liveBirth: 'Live birth',
}
export const EMBRYO_FATES = ['culture', 'transferred', 'frozen', 'discarded', 'arrested'] as const
export type EmbryoFate = (typeof EMBRYO_FATES)[number]
export const EMBRYO_DAYS = ['d1', 'd2', 'd3', 'd5', 'd6'] as const
export type EmbryoDay = (typeof EMBRYO_DAYS)[number]

export interface IvfPatient {
  id: string
  name: string
  uhid: string
  gender: string
  ageText: string
  mobile: string
}

export interface FemaleHistory {
  lmp?: IsoDate
  cycleLengthDays?: number
  cycleRegular?: boolean
  gravida?: number
  para?: number
  abortions?: number
  living?: number
  medical?: string
  surgical?: string
  family?: string
  smoking?: boolean
  alcohol?: boolean
  occupation?: string
}
export interface MaleHistory {
  medical?: string
  surgical?: string
  sexual?: string
  family?: string
  smoking?: boolean
  alcohol?: boolean
  occupation?: string
}

export interface CoupleRow {
  id: string
  coupleNo: string
  ivfNo: string | null
  status: 'registered' | 'enrolled' | 'closed'
  female: IvfPatient
  male: IvfPatient
  doctorName: string
  packageName: string
  infertilityYears: number | null
  cycles: number
  openCycle: { id: string; cycleNo: string; status: CycleStatus; statusLabel: string } | null
  createdAt: IsoDateTime
}

export interface ConsentStatus {
  key: string
  title: string
  stage: 'registration' | 'enrolment' | 'stimulation' | 'opu' | 'fertilization' | 'freezing' | 'fet' | 'optional'
  signed: { id: string; signedOn: IsoDate; recordedByName: string; cycleId: string | null; documentId: string }[]
  due: boolean
}

export interface IvfEvent {
  at: IsoDateTime
  by: string
  action: string
}

export interface CoupleView extends CoupleRow {
  marriageDate: IsoDate | null
  infertilityType: 'primary' | 'secondary' | null
  previousTreatments: string
  femaleHistory: FemaleHistory
  maleHistory: MaleHistory
  doctorId: string | null
  remarks: string
  package: { id: string; code: string; name: string; treatment: Treatment; cyclesIncluded: number; inclusions: string; treatmentLabel: string } | null
  bill: { id: string; billNo: string; netPaise: number; paidPaise: number; balancePaise: number; status: string } | null
  paymentPlan: string
  enrolledAt: IsoDateTime | null
  cycleList: CycleRow[]
  consents: ConsentStatus[]
  straws: { stored: number; embryos: number; oocytes: number; sperm: number }
  history: IvfEvent[]
}

export interface CoupleInput {
  femalePatientId: string
  malePatientId: string
  marriageDate?: IsoDate
  infertilityYears?: number
  infertilityType?: 'primary' | 'secondary'
  previousTreatments?: string
  femaleHistory: FemaleHistory
  maleHistory: MaleHistory
  doctorId?: string
  remarks?: string
}

export interface IvfPackage {
  id: string
  serviceId: string
  code: string
  name: string
  treatment: Treatment
  treatmentLabel: string
  pricePaise: number
  cyclesIncluded: number
  inclusions: string
  exclusions: string
  active: boolean
}
export type PackageInput = Omit<IvfPackage, 'id' | 'serviceId' | 'treatmentLabel'>

export interface CycleRow {
  id: string
  cycleNo: string
  coupleId: string
  coupleNo: string
  ivfNo: string
  type: CycleType
  protocol: string
  startDate: IsoDate
  status: CycleStatus
  statusLabel: string
  female: IvfPatient
  male: IvfPatient
  doctorName: string
  day: number
  oocytes: number | null
  mii: number | null
  twoPn: number | null
  transferred: number
  frozen: number
  outcome: string | null
}

export interface Stimulation {
  drugs: { name: string; dose: string; fromDay: number; toDay: number }[]
  scans: { date: IsoDate; day: number; rightFollicles: string; leftFollicles: string; endometriumMm?: number; e2?: number; lh?: number; p4?: number; notes: string }[]
  triggerAt?: string
  triggerDrug?: string
  adverse?: string
}
export interface Opu {
  at: string
  anaesthesia: string
  follicles: number
  total: number
  mii: number
  mi: number
  gv: number
  degenerate: number
  complications: string
  remarks: string
}
export interface Sperm {
  at: string
  source: 'fresh' | 'frozen' | 'donor' | 'surgical'
  collection: string
  volumeMl?: number
  countMillion?: number
  motilityPct?: number
  progressivePct?: number
  morphologyPct?: number
  processing: 'swimUp' | 'density' | 'none'
  finalMotileMillion?: number
  remarks: string
}
export interface Fertilization {
  at: string
  ivfEggs: number
  icsiEggs: number
  twoPn: number
  remarks: string
}
export interface Observation {
  cells?: string
  fragmentationPct?: number
  grade?: string
  note?: string
}
export interface Embryo {
  no: number
  d1?: Observation
  d2?: Observation
  d3?: Observation
  d5?: Observation
  d6?: Observation
  fate: EmbryoFate
}
export interface Transfer {
  at: string
  embryoNos: number[]
  stage: 'cleavage' | 'blastocyst'
  grade: string
  catheter: string
  embryologist: string
  doctorName: string
  difficulty: 'easy' | 'moderate' | 'difficult'
  complications: string
  lutealSupport: string
  remarks: string
}
export interface FreezeInput {
  material: 'embryo' | 'oocyte' | 'sperm'
  method: 'vitrification' | 'slowFreeze'
  at: string
  storageYears: number
  straws: { strawCode: string; tank: string; canister: string; position: string; embryoNos: number[]; count: number; stage: string; grade: string }[]
  remarks: string
}
export interface OutcomeInput {
  betaHcgDate?: IsoDate
  betaHcgValue?: number
  scanDate?: IsoDate
  sacs?: number
  heartbeats?: number
  outcome: Outcome
  complications: string
  ohss: 'none' | 'mild' | 'moderate' | 'severe'
  nextPlan: string
  remarks: string
  close: boolean
}

export interface Straw {
  id: string
  coupleId: string
  coupleNo: string
  ivfNo: string
  female: string
  male: string
  cycleNo: string
  material: 'embryo' | 'oocyte' | 'sperm'
  strawCode: string
  tank: string
  canister: string
  position: string
  count: number
  embryoNos: number[]
  stage: string
  grade: string
  method: 'vitrification' | 'slowFreeze'
  frozenAt: IsoDateTime
  storageUntil: IsoDate
  status: 'stored' | 'thawed' | 'discarded'
  thawedAt: IsoDateTime | null
  survived: number | null
  remarks: string
  frozenByName: string
}

export interface CycleView extends CycleRow {
  stimulation: Partial<Stimulation>
  opu: (Opu & { by: string }) | null
  sperm: (Sperm & { by: string }) | null
  fertilization: (Fertilization & { by: string }) | null
  embryos: Embryo[]
  transfer: (Transfer & { by: string }) | null
  thaw: { at: string; straws: { strawId: string; strawCode: string; count: number; survived: number }[]; remarks: string; by: string } | null
  outcomeRecord: (OutcomeInput & { by: string; at: string }) | null
  remarks: string
  cancelReason: string | null
  history: IvfEvent[]
  straws: Straw[]
  availableStraws: Straw[]
  consentsDue: { key: string; title: string }[]
}

export interface ConsentPrintData {
  key: string
  title: string
  paragraphs: string[]
  declaration: string
  signatories: string[]
  coupleNo: string
  ivfNo: string | null
  cycleNo: string | null
  female: IvfPatient
  male: IvfPatient
}

export interface IvfReportInfo {
  key: string
  title: string
  description: string
}
export type IvfReportResult = PharmacyReportResult

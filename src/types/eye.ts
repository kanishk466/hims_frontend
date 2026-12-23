/** Eye (20-Dec): mirrors the backend's eye/dto/eye.schemas.ts and eye.service.ts. */

export type Pair = { od: string; os: string }
export const EMPTY_PAIR: Pair = { od: '', os: '' }

export interface GlassRx {
  distance: { od: { sph: string; cyl: string; axis: string; prism: string; va: string }; os: { sph: string; cyl: string; axis: string; prism: string; va: string } }
  add: Pair
  near: { od: { sph: string; cyl: string; axis: string; nv: string }; os: { sph: string; cyl: string; axis: string; nv: string } }
  pd: { distance: string; near: string }
  lensType: string
  use: string
  frame: string
  remarks: string
}

export interface IopReading {
  time: string
  method: string
  od: string
  os: string
  cctOd: string
  cctOs: string
  remarks: string
}

export interface WorkupData {
  vision: {
    distance?: { unaided?: Pair; withGlass?: Pair; pinhole?: Pair; bcva?: Pair; withCl?: Pair }
    near?: { unaided?: Pair; withGlass?: Pair; bcva?: Pair }
  }
  oldGlass: { od?: Partial<Record<'sph' | 'cyl' | 'axis' | 'va' | 'add', string>>; os?: Partial<Record<'sph' | 'cyl' | 'axis' | 'va' | 'add', string>>; type?: string; use?: string }
  autoRef: {
    undilated?: { od: { sph: string; cyl: string; axis: string }; os: { sph: string; cyl: string; axis: string } }
    dilated?: { od: { sph: string; cyl: string; axis: string }; os: { sph: string; cyl: string; axis: string } }
    keratometry?: { od: Partial<Record<'k1' | 'k1Axis' | 'k2' | 'k2Axis', string>>; os: Partial<Record<'k1' | 'k1Axis' | 'k2' | 'k2Axis', string>> }
    remarks?: string
  }
  finalGlass: Partial<GlassRx>
  iop: IopReading[]
  colourVision: Pair
  pupil: Pair
  eyeMovement: Pair
  plpr: Pair
  external: Pair
  remarks: string
}

export const emptyWorkup = (): WorkupData => ({
  vision: {},
  oldGlass: {},
  autoRef: {},
  finalGlass: {},
  iop: [],
  colourVision: { ...EMPTY_PAIR },
  pupil: { ...EMPTY_PAIR },
  eyeMovement: { ...EMPTY_PAIR },
  plpr: { ...EMPTY_PAIR },
  external: { ...EMPTY_PAIR },
  remarks: '',
})

export const EYE_FINDINGS = [
  ['adnexa', 'Adnexa'],
  ['eyelid', 'Eyelid'],
  ['conjunctiva', 'Conjunctiva'],
  ['cornea', 'Cornea'],
  ['sclera', 'Sclera'],
  ['anteriorChamber', 'Anterior chamber'],
  ['iris', 'Iris'],
  ['pupil', 'Pupil'],
  ['lens', 'Lens'],
  ['vitreous', 'Vitreous'],
  ['fundus', 'Fundus'],
  ['macula', 'Macula'],
  ['opticNerve', 'Optic nerve'],
  ['retina', 'Retina'],
] as const
export type EyeFinding = (typeof EYE_FINDINGS)[number][0]
/** "Load normal findings" fills each structure with what a normal eye shows. */
export const NORMAL_FINDINGS: Record<EyeFinding, string> = {
  adnexa: 'Normal',
  eyelid: 'Normal',
  conjunctiva: 'Quiet',
  cornea: 'Clear',
  sclera: 'Normal',
  anteriorChamber: 'Normal depth, quiet',
  iris: 'Normal pattern',
  pupil: 'Round, regular, reacting',
  lens: 'Clear',
  vitreous: 'Clear',
  fundus: 'Normal',
  macula: 'Foveal reflex present',
  opticNerve: 'CDR 0.3, healthy rim',
  retina: 'Attached',
}

export const IOP_METHODS = ['NCT', 'AT', 'ICARE', 'Tonopen', 'Perkins', 'Digital', 'Schiotz']
export const LENS_TYPES = ['Single vision', 'Bifocal (D-top)', 'Kryptok bifocal', 'Progressive', 'Office / computer']
export const GLASS_USES = ['Constant use', 'Distance only', 'Reading only', 'Computer']
export const PAYMENT_PAYERS = ['Cash', 'Insurance / TPA', 'Corporate', 'Government scheme']

export interface EyePatient {
  id: string
  name: string
  uhid: string
  gender: string
  ageText: string
  mobile: string
}

export type OptometryStatus = 'pending' | 'inProgress' | 'done'
export type AdviceStatus = 'advised' | 'counselled' | 'estimated' | 'declined' | 'cancelled'

export interface WorksheetRow {
  visitId: string
  visitNo: string
  date: string
  token: string
  checkedInAt: string
  patient: EyePatient
  doctorId: string
  doctorName: string
  visitStatus: string
  optometry: OptometryStatus
  examined: boolean
  glassRx: boolean
  surgery: AdviceStatus | null
}

export interface EyeWorkup {
  id: string
  visitId: string
  patientId: string
  data: WorkupData
  doneAt: string | null
  updatedByName: string
  updatedAt: string
}

export interface EyeExam {
  id: string
  visitId: string
  doctorId: string
  findings: Partial<Record<EyeFinding, Pair>>
  ocularHistory: string
  oneEyed: boolean
  notes: string
  glassRx: Partial<GlassRx> | null
  updatedByName: string
  updatedAt: string
}

export interface CounsellingRecord {
  explained: { procedure?: boolean; outcomes?: boolean; risks?: boolean; consent?: boolean }
  iol: { type?: string; company?: string; power?: string }
  payer: string
  tentativeDate: string | null
  outcome: 'accepted' | 'thinking' | 'declined'
  notes: string
  byName: string
  at: string
}

export type SurgeryEye = 'OD' | 'OS' | 'OU'
export const SURGERY_EYE_LABEL: Record<SurgeryEye, string> = { OD: 'Right eye (OD)', OS: 'Left eye (OS)', OU: 'Both eyes (OU)' }
export const PRIORITY_LABEL: Record<string, string> = { routine: 'Routine', soon: 'Within 2 weeks', urgent: 'Urgent' }

export interface SurgeryAdvice {
  id: string
  visitId: string
  patientId: string
  doctorId: string
  packageId: string | null
  surgeryName: string
  eye: SurgeryEye
  priority: string
  diagnosis: string
  indication: string
  preOpInstructions: string
  notes: string
  status: AdviceStatus
  counselling: CounsellingRecord | null
  createdByName: string
  createdAt: string
}

export interface AdviceInput {
  packageId: string | null
  surgeryName: string
  eye: SurgeryEye
  priority: string
  diagnosis: string
  indication: string
  preOpInstructions: string
  notes: string
}

export interface AdviceRow extends SurgeryAdvice {
  patient: EyePatient
  doctorName: string
  visitNo: string
  estimate: { id: string; estimateNo: string; netPaise: number; createdAt: string } | null
}

export interface EyeVisit {
  visit: {
    id: string
    visitNo: string
    date: string
    token: string
    status: string
    doctorId: string
    doctorName: string
    departmentName: string
    doctorQualification?: string
    doctorRegistrationNo?: string
    doctorCouncil?: string
  }
  patient: EyePatient & { allergies: string[]; chronicConditions: string[] }
  workup: EyeWorkup | null
  previousWorkup: (EyeWorkup & { visitDate: string }) | null
  exam: EyeExam | null
  advice: SurgeryAdvice[]
}

export const ESTIMATE_HEADS = [
  ['surgeon', 'Surgeon charges'],
  ['ot', 'Operation theatre'],
  ['anaesthesia', 'Anaesthesia'],
  ['nursing', 'Nursing'],
  ['implant', 'Implant / lens (IOL)'],
  ['medicines', 'Medicines'],
  ['consumables', 'Consumables'],
  ['lab', 'Laboratory'],
  ['radiology', 'Radiology'],
  ['room', 'Room / day care'],
  ['misc', 'Miscellaneous'],
] as const
export type EstimateHead = (typeof ESTIMATE_HEADS)[number][0]
export const headLabel = (h: string) => ESTIMATE_HEADS.find(([k]) => k === h)?.[1] ?? h

export interface EstimateLine {
  head: EstimateHead
  label: string
  amountPaise: number
}

export interface SurgeryPackage {
  id: string
  code: string
  name: string
  lines: EstimateLine[]
  active: boolean
}
export type SurgeryPackageInput = Omit<SurgeryPackage, 'id'>

export interface CounsellingInput {
  explained: CounsellingRecord['explained']
  iol: CounsellingRecord['iol']
  payer: string
  tentativeDate: string | null
  outcome: CounsellingRecord['outcome']
  notes: string
}

export interface EstimateInput {
  lines: { head: EstimateHead; label?: string; amountPaise: number }[]
  discountPaise: number
  payer: string
  validDays: number
  notes: string
}

export interface EyeEstimate {
  id: string
  adviceId: string
  estimateNo: string
  lines: EstimateLine[]
  grossPaise: number
  discountPaise: number
  netPaise: number
  payer: string
  validUntil: string
  notes: string
  status: 'active' | 'cancelled'
  createdByName: string
  createdAt: string
  patient: EyePatient
  advice: { surgeryName: string; eye: string; doctorName: string; diagnosis: string }
}

export interface EyeHistory {
  patient: EyePatient
  workups: (EyeWorkup & { visitNo: string; date: string; doctorName: string })[]
  exams: (EyeExam & { visitNo: string; date: string; doctorName: string })[]
  advice: (SurgeryAdvice & { visitNo: string; date: string; doctorName: string })[]
  estimates: Omit<EyeEstimate, 'patient' | 'advice'>[]
}

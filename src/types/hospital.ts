/** Billing manual (22-Dec): room booking, visit pass, discharge tracker, admission orders, ticketing, transport, mortuary. */
export interface HEvent {
  at: string
  by: string
  action: string
}

export type RoomBookingStatus = 'booked' | 'cancelled' | 'admitted' | 'expired'
export interface RoomBookingView {
  id: string
  bookingNo: string
  patient: { id: string; name: string; uhid: string; ageText: string; gender: string; mobile: string; address: string }
  admissionDate: string
  admissionTime: string
  admissionType: 'planned' | 'emergency' | 'daycare'
  wardId: string
  wardName: string
  bedId: string | null
  bedNo: string
  doctorId: string | null
  doctorName: string
  payerId: string
  payerName: string
  referredSource: string
  reason: string
  status: RoomBookingStatus
  rescheduleCount: number
  admissionId: string | null
  history: HEvent[]
  createdAt: string
  createdByName: string
}
export interface RoomBookingInput {
  patientId: string
  admissionDate: string
  admissionTime: string
  admissionType: 'planned' | 'emergency' | 'daycare'
  wardId: string
  bedId?: string | null
  doctorId?: string | null
  payerId: string
  referredSource: string
  reason: string
}

export interface VisitPassView {
  id: string
  passNo: string
  admissionId: string
  ipdNo: string
  patient: { name: string; uhid: string }
  ward: string
  visitorName: string
  relation: string
  mobile: string
  issuedAt: string
  issuedByName: string
  returnedAt: string | null
  returnedByName: string | null
}

export interface TrackerRow {
  admissionId: string
  ipdNo: string
  patient: { name: string; uhid: string }
  doctorName: string
  bed: string
  dischargeType: string
  advisedAt: string
  expectedAt: string
  pharmacyClear: boolean
  billGeneratedAt: string | null
  billNo: string | null
  billPaid: boolean
  dischargedAt: string | null
  status: string
  tatMinutes: number
  delayed: boolean
}

export interface AdmissionOrderRow {
  admissionId: string
  ipdNo: string
  patient: { name: string; uhid: string; ageText: string; gender: string }
  doctorName: string
  admittedAt: string
  open: boolean
  investigations: number
  medicationOrders: number
  services: number
  surgeries: number
}

// ---------------------------------------------------------------- ticketing
export type TicketStatus = 'pending' | 'assigned' | 'processed' | 'closed' | 'reopened' | 'forwarded'
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical'
export interface TicketView {
  id: string
  ticketNo: string
  fromRoleId: string | null
  fromRoleName: string
  toRoleId: string
  toRoleName: string
  issueType: string
  location: string
  locationCode: string
  description: string
  priority: TicketPriority
  peopleAffected: string
  status: TicketStatus
  statusLabel: string
  assignedToId: string | null
  assignedToName: string | null
  forwardedTo: string | null
  closedAt: string | null
  downTimeMinutes: number | null
  replies: { at: string; by: string; text: string }[]
  history: HEvent[]
  createdByName: string
  createdAt: string
  updatedAt: string
  ageMinutes: number
  canRaiser: boolean
  canDesk: boolean
}
export interface TicketContext {
  departments: { id: string; name: string }[]
  myDepartments: { id: string; name: string }[]
  deskDepartments: string[]
  staff: { id: string; name: string; roleId: string }[]
  priorities: TicketPriority[]
}
export interface TicketInput {
  fromRoleId?: string | null
  toRoleId: string
  issueType: string
  location: string
  locationCode: string
  description: string
  priority: TicketPriority
  peopleAffected: string
}

// ---------------------------------------------------------------- transport
export type VehicleType = 'normal' | 'ambulance'
export interface Vehicle {
  id: string
  name: string
  model: string
  vehicleNo: string
  type: VehicleType
  driverName: string
  baseFarePaise: number
  ratePerKmPaise: number
  lastKm: number
  active: boolean
  out: boolean
}
export type VehicleInput = Omit<Vehicle, 'id' | 'lastKm' | 'out'>
export type TransportStatus = 'pending' | 'out' | 'complete' | 'cancelled'
export interface TransportView {
  id: string
  requestNo: string
  kind: 'department' | 'patient'
  fromRoleName: string
  patient: { id: string; name: string; uhid: string; mobile: string } | null
  vehicleType: VehicleType
  travelAt: string
  purpose: string
  address: string
  comment: string
  status: TransportStatus
  statusLabel: string
  vehicle: { id: string; name: string; vehicleNo: string; type: VehicleType } | null
  driverName: string
  departedAt: string | null
  arrivedAt: string | null
  placeVisited: string
  startKm: number | null
  endKm: number | null
  km: number | null
  amountPaise: number | null
  billId: string | null
  billNo: string | null
  chargeId: string | null
  history: HEvent[]
  createdAt: string
  createdByName: string
}
export interface TransportContext {
  myDepartments: { id: string; name: string }[]
  vehicles: Record<VehicleType, { total: number; available: number }>
}
export interface TransportInput {
  kind: 'department' | 'patient'
  fromRoleId?: string | null
  patientId?: string | null
  vehicleType: VehicleType
  travelAt: string
  purpose: string
  address: string
  comment: string
}
export interface TransportQuote {
  km: number
  baseFarePaise: number
  ratePerKmPaise: number
  grossPaise: number
  discountPaise: number
  amountPaise: number
  admission: { id: string; ipdNo: string } | null
}

// ---------------------------------------------------------------- mortuary
export interface Freezer {
  id: string
  name: string
  capacity: number
  ratePerDayPaise: number
  active: boolean
  occupied: number
  free: number
}
export type CorpseStatus = 'received' | 'deposited' | 'released'
export type PostmortemStatus = 'none' | 'requested' | 'sent' | 'completed'
export interface Kin {
  name?: string
  relation?: string
  contact?: string
  email?: string
  address?: string
}
export interface CorpseView {
  id: string
  corpseNo: string
  source: 'hospital' | 'outside'
  patient: { id: string; name: string; uhid: string; ageText: string; gender: string; mobile: string; address: string }
  admissionId: string | null
  ipdNo: string
  diedAt: string
  placeOfDeath: string
  causeOfDeath: string
  religion: string
  nationality: string
  nationalId: string
  permitNo: string
  medicName: string
  kin: Kin
  broughtBy: string
  broughtFrom: string
  remarks: string
  infectiousRemark: string
  receivedAt: string
  receivedByName: string
  freezerId: string | null
  freezerName: string
  rack: string
  depositedAt: string | null
  freezerDays: number
  postmortem: PostmortemStatus
  status: CorpseStatus
  statusLabel: string
  billId: string | null
  billNo: string | null
  billDuePaise: number | null
  releasedAt: string | null
  collectedBy: string
  releasedByName: string | null
  history: HEvent[]
}
export interface CorpseDetail extends CorpseView {
  bill: { freezer: { days: number; ratePaise: number; amountPaise: number; freezerName: string } | null; services: MortuaryCharge[]; totalPaise: number }
  charges: MortuaryCharge[]
}
export interface MortuaryCharge {
  id: string
  serviceId: string
  name: string
  qty: number
  ratePaise: number
  at: string
  byName: string
  status: 'active' | 'cancelled'
}
export interface ExpiredRow {
  admissionId: string
  ipdNo: string
  patient: { id: string; name: string; uhid: string; ageText: string; gender: string }
  ward: string
  diedAt: string
  status: string
}
export interface OutsideCorpseInput {
  name: string
  gender: 'M' | 'F' | 'O'
  approxAge: number
  diedAt: string
  religion: string
  nationality: string
  address: string
  mobile: string
  permitNo: string
  nationalId: string
  kin: Kin
  placeOfDeath: string
  causeOfDeath: string
  broughtBy: string
  broughtFrom: string
  medicName: string
  infectiousRemark: string
  remarks: string
  freezerId?: string | null
  rack: string
}

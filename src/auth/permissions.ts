/**
 * The single list of every permission in the system.
 * Code format: <module>.<screen>.<action>, e.g. "opd.registration.create".
 *
 * The role permission grid (step 3) is generated from this catalogue, so add new
 * screens here first. Never use a permission string that is not listed here —
 * the `Permission` type makes that a compile error.
 */

export const ACTIONS = ['view', 'create', 'edit', 'cancel', 'print', 'approve', 'void', 'confidential', 'consent'] as const
export type Action = (typeof ACTIONS)[number]

export const ACTION_LABELS: Record<Action, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  cancel: 'Cancel',
  print: 'Print',
  approve: 'Approve',
  void: 'Void',
  confidential: 'Confidential',
  consent: 'Consent outcome',
}

export const PERMISSION_CATALOGUE = [
  {
    module: 'platform',
    label: 'Platform (super-admin only)',
    platformOnly: true,
    screens: [{ key: 'clinics', label: 'Clinics', actions: ['view', 'create', 'edit'] }],
  },
  {
    module: 'home',
    label: 'Home',
    platformOnly: false,
    screens: [{ key: 'dashboard', label: 'Dashboard', actions: ['view'] }],
  },
  {
    module: 'opd',
    label: 'OPD',
    platformOnly: false,
    screens: [
      // approve (11-Dec): may allow a registration that matches an existing patient.
      { key: 'registration', label: 'Patient registration', actions: ['view', 'create', 'edit', 'print', 'approve'] },
      { key: 'appointments', label: 'Appointments', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'checkin', label: 'Check-in & tokens', actions: ['view', 'create', 'cancel', 'print'] },
      { key: 'queue', label: 'Doctor queue', actions: ['view', 'edit'] },
      { key: 'tvDisplay', label: 'TV queue display', actions: ['view'] },
      { key: 'billing', label: 'Billing counter', actions: ['view', 'create', 'cancel', 'print', 'approve'] },
      { key: 'settlement', label: 'Patient settlement', actions: ['view', 'create'] },
      { key: 'advance', label: 'Patient advance', actions: ['view', 'create', 'approve'] },
      // P1 §5.5/§5.6/§6 screens 6/7, step 5 — 'create' raises a credit note (pending unless a
      // supervisor PIN decides it on the spot) or, held together with 'approve', a debit note
      // (no pending state — approve is already needed to create one). 'approve' alone also
      // decides a pending credit note from the approvals inbox.
      { key: 'creditNotes', label: 'Credit/debit notes', actions: ['view', 'create', 'approve'] },
      { key: 'vitals', label: 'Vitals', actions: ['view', 'create', 'edit'] },
      { key: 'workbench', label: 'Doctor workbench', actions: ['view', 'create', 'edit'] },
      { key: 'prescription', label: 'e-Prescription', actions: ['view', 'create', 'edit', 'print'] },
      { key: 'orders', label: 'Test orders', actions: ['view', 'create', 'cancel'] },
      { key: 'emergency', label: 'Emergency registration (casualty)', actions: ['view', 'create', 'edit'] },
      { key: 'dayEnd', label: 'Day-end closing', actions: ['view', 'create', 'approve', 'print'] },
      { key: 'forms', label: 'Clinical forms', actions: ['view', 'create', 'edit', 'void', 'print', 'confidential', 'consent'] },
    ],
  },
  {
    module: 'pharmacy',
    label: 'Pharmacy',
    platformOnly: false,
    screens: [
      { key: 'issue', label: 'Patient issue (sales)', actions: ['view', 'create', 'print'] },
      { key: 'returns', label: 'Patient returns', actions: ['view', 'create'] },
      { key: 'stock', label: 'Stock entry & stock tools', actions: ['view', 'create', 'edit'] },
      { key: 'requisitions', label: 'Department requisitions', actions: ['view', 'create', 'approve'] },
      { key: 'deptIssue', label: 'Issue to department', actions: ['view', 'create'] },
      { key: 'consume', label: 'Consume items', actions: ['view', 'create'] },
      { key: 'reports', label: 'Pharmacy reports', actions: ['view', 'print'] },
      // Main Drug Store (13-Dec).
      { key: 'purchaseRequests', label: 'Purchase request (Approve = HOD)', actions: ['view', 'create', 'approve', 'cancel'] },
      { key: 'purchaseApproval', label: 'Purchase request final approval', actions: ['view', 'approve'] },
      { key: 'purchaseOrders', label: 'Purchase order', actions: ['view', 'create', 'approve', 'cancel', 'print'] },
      { key: 'stockTake', label: 'Stock take (physical verification)', actions: ['view', 'create', 'approve'] },
      { key: 'returnRequests', label: 'Department return requisition', actions: ['view', 'create', 'approve'] },
    ],
  },
  // Laboratory (14-Dec).
  {
    module: 'lab',
    label: 'Laboratory',
    platformOnly: false,
    screens: [
      { key: 'collection', label: 'Sample collection (Print = barcode labels)', actions: ['view', 'create', 'print'] },
      { key: 'receiving', label: 'Sample receiving (Cancel = reject a sample)', actions: ['view', 'create', 'cancel'] },
      { key: 'results', label: 'Result entry (Approve = pathologist)', actions: ['view', 'create', 'approve', 'print'] },
      { key: 'dispatch', label: 'Report dispatch', actions: ['view', 'create'] },
      { key: 'reports', label: 'Lab reports', actions: ['view', 'print'] },
    ],
  },
  // Radiology (15-Dec).
  {
    module: 'radiology',
    label: 'Radiology',
    platformOnly: false,
    screens: [
      { key: 'acceptance', label: 'Radiology acceptance (Create = call / in / out, Cancel = reject)', actions: ['view', 'create', 'cancel'] },
      { key: 'results', label: 'Radiology reports (Approve = radiologist)', actions: ['view', 'create', 'approve', 'print'] },
      { key: 'dispatch', label: 'Radiology report dispatch', actions: ['view', 'create'] },
      { key: 'reports', label: 'Radiology MIS reports', actions: ['view', 'print'] },
    ],
  },
  // Eye (20-Dec).
  {
    module: 'eye',
    label: 'Eye',
    platformOnly: false,
    screens: [
      { key: 'worksheet', label: 'Eye worksheet', actions: ['view'] },
      { key: 'optometry', label: 'Optometrist workup', actions: ['view', 'create', 'edit'] },
      { key: 'exam', label: 'Eye examination, glass Rx and surgery advice (doctor)', actions: ['view', 'create', 'edit'] },
      { key: 'glassRx', label: 'Spectacle prescription', actions: ['view', 'print'] },
      { key: 'counselling', label: 'Surgery counselling', actions: ['view', 'create', 'edit'] },
      { key: 'estimates', label: 'Surgery estimates', actions: ['view', 'create', 'cancel', 'print'] },
    ],
  },
  // Optical store (21-Dec).
  {
    module: 'optical',
    label: 'Optical store',
    platformOnly: false,
    screens: [
      { key: 'orders', label: 'Optical orders (booking, tracking, delivery)', actions: ['view', 'create', 'edit', 'print'] },
      { key: 'returns', label: 'Optical return (create) and order reverse (cancel)', actions: ['view', 'create', 'cancel'] },
      { key: 'prescriptions', label: 'Glass prescription reprint and changes', actions: ['view', 'edit', 'print'] },
      { key: 'stock', label: 'Optical stock, prices and adjustments', actions: ['view', 'edit'] },
      { key: 'stockTake', label: 'Optical stock take', actions: ['view', 'create', 'approve'] },
      { key: 'reports', label: 'Optical reports', actions: ['view', 'print'] },
      { key: 'requisitions', label: 'Optical internal requisition (to the main store)', actions: ['view', 'create', 'approve'] },
    ],
  },
  // Nursing ward / IPD (22-Dec).
  {
    module: 'ipd',
    label: 'IPD / nursing ward',
    platformOnly: false,
    screens: [
      { key: 'admission', label: 'Patient admission and room shift', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'patients', label: 'IPD patient list and nursing frame', actions: ['view', 'print'] },
      { key: 'nursing', label: 'Nursing charts (vitals, notes, intake/output, medicines given)', actions: ['view', 'edit'] },
      { key: 'doctorNotes', label: 'Doctor progress notes', actions: ['view', 'edit'] },
      { key: 'services', label: 'IPD services and minor procedures', actions: ['view', 'create', 'cancel'] },
      { key: 'investigations', label: 'Lab / radiology prescription', actions: ['view', 'create'] },
      { key: 'medication', label: 'Medication orders (indents to the pharmacy)', actions: ['view', 'create', 'approve'] },
      { key: 'indents', label: 'IPD indents at the pharmacy (issue)', actions: ['view', 'edit'] },
      { key: 'diagnosis', label: 'Final diagnosis and discharge summary', actions: ['view', 'edit'] },
      { key: 'discharge', label: 'Discharge advice and discharge', actions: ['view', 'create', 'print'] },
      { key: 'billing', label: 'IPD running bill and final bill', actions: ['view', 'create'] },
      { key: 'occupancy', label: 'Ward occupancy', actions: ['view'] },
      { key: 'reports', label: 'IPD reports', actions: ['view', 'print'] },
      { key: 'returns', label: 'IPD medicine return (ward sends, pharmacy accepts)', actions: ['view', 'create', 'approve'] },
      // Billing manual (22-Dec).
      { key: 'roomBooking', label: 'Advance room booking', actions: ['view', 'create', 'cancel'] },
      { key: 'visitPass', label: 'IPD visit pass', actions: ['view', 'create'] },
      { key: 'tools', label: 'Tools: correct admit / discharge date and discharge type', actions: ['view', 'edit'] },
    ],
  },
  // Credit control (23-Dec).
  {
    module: 'credit',
    label: 'Credit control',
    platformOnly: false,
    screens: [
      { key: 'invoices', label: 'Panel invoices: generate (docket), print, cancel', actions: ['view', 'create', 'cancel', 'print'] },
      { key: 'settlement', label: 'Invoice settlement and bulk settlement', actions: ['view', 'create'] },
      { key: 'advance', label: 'Panel advance (approve = clear / bounce a cheque)', actions: ['view', 'create', 'approve'] },
      { key: 'reports', label: 'Settled detail and panel receivables', actions: ['view'] },
    ],
  },
  // Revenue guard (23-Dec).
  {
    module: 'revenue',
    label: 'Revenue guard',
    platformOnly: false,
    screens: [{ key: 'guard', label: 'Revenue guard (edit = mark OK, turn rules off)', actions: ['view', 'edit'] }],
  },
  // DPDP (24-Dec).
  {
    module: 'privacy',
    label: 'Privacy (DPDP)',
    platformOnly: false,
    screens: [
      { key: 'consents', label: 'Patient consents', actions: ['view', 'edit'] },
      { key: 'requests', label: 'Privacy requests', actions: ['view', 'create', 'edit'] },
      { key: 'breaches', label: 'Data breaches', actions: ['view', 'create', 'edit'] },
      { key: 'notices', label: 'Consent notices', actions: ['view', 'edit'] },
    ],
  },
  // Billing manual (22-Dec): ticketing between departments, transport, mortuary.
  {
    module: 'ticketing',
    label: 'Ticketing',
    platformOnly: false,
    screens: [
      { key: 'tickets', label: 'Raise and follow tickets to other departments', actions: ['view', 'create'] },
      { key: 'desk', label: 'Ticket desk of my department: assign, process, forward', actions: ['view', 'edit'] },
    ],
  },
  {
    module: 'transport',
    label: 'Transport',
    platformOnly: false,
    screens: [
      { key: 'requests', label: 'Vehicle / ambulance requests', actions: ['view', 'create', 'cancel'] },
      { key: 'desk', label: 'Transport desk: send out, record the trip', actions: ['view', 'edit'] },
      { key: 'vehicles', label: 'Vehicle master (rate per KM)', actions: ['view', 'edit'] },
      { key: 'payment', label: 'Transport payment (bill the trip)', actions: ['view', 'create'] },
    ],
  },
  {
    module: 'mortuary',
    label: 'Mortuary',
    platformOnly: false,
    screens: [
      { key: 'corpses', label: 'Bodies: receive, deposit, release', actions: ['view', 'create', 'edit'] },
      { key: 'charges', label: 'Mortuary services and settlement', actions: ['view', 'create', 'cancel'] },
      { key: 'freezers', label: 'Freezer master (rate per day)', actions: ['view', 'edit'] },
    ],
  },
  // Operation theatre (22-Dec).
  {
    module: 'ot',
    label: 'Operation theatre',
    platformOnly: false,
    screens: [
      { key: 'master', label: 'OT master, surgeon slots and procedure templates', actions: ['view', 'edit'] },
      { key: 'booking', label: 'OT booking / request (approve, reschedule, cancel)', actions: ['view', 'create', 'edit', 'approve', 'cancel', 'print'] },
      { key: 'patients', label: 'OT patient search and receiving', actions: ['view', 'edit'] },
      { key: 'flowsheet', label: 'OT flowsheet (checklists, TAT, count sheet, images, transfusion)', actions: ['view', 'edit'] },
      { key: 'anaesthesia', label: 'Anaesthesia (pre-op assessment, technique, drugs, intra-op vitals)', actions: ['view', 'edit'] },
      { key: 'notes', label: 'Operation notes (marks the surgery done)', actions: ['view', 'edit', 'print'] },
      { key: 'issue', label: 'Patient issue from the OT store and IPD sales', actions: ['view', 'create'] },
      { key: 'board', label: 'OT status display for relatives', actions: ['view'] },
      { key: 'reports', label: 'OT reports', actions: ['view', 'print'] },
    ],
  },
  // CSSD (22-Dec).
  {
    module: 'cssd',
    label: 'CSSD',
    platformOnly: false,
    screens: [
      { key: 'sets', label: 'CSSD instrument sets', actions: ['view', 'create', 'edit'] },
      { key: 'requests', label: 'CSSD request / return and count sheet (OT side)', actions: ['view', 'create', 'cancel'] },
      { key: 'desk', label: 'CSSD desk: issue, receive back, sterilise', actions: ['view', 'edit'] },
    ],
  },
  // Messaging (22-Dec).
  {
    module: 'messaging',
    label: 'Messaging',
    platformOnly: false,
    screens: [
      { key: 'circulars', label: 'Circulars (send needs Create)', actions: ['view', 'create'] },
      { key: 'landline', label: 'Landline directory', actions: ['view', 'edit'] },
    ],
  },
  // IVF (21-Dec).
  {
    module: 'ivf',
    label: 'IVF',
    platformOnly: false,
    screens: [
      { key: 'couples', label: 'Couples (registration and history)', actions: ['view', 'create', 'edit', 'print'] },
      { key: 'enrolment', label: 'Package prescription (IVF No. and package bill)', actions: ['view', 'create'] },
      { key: 'cycles', label: 'Cycles (stimulation, transfer, outcome)', actions: ['view', 'create', 'edit', 'cancel', 'print'] },
      { key: 'lab', label: 'Embryology lab', actions: ['view', 'edit'] },
      { key: 'cryo', label: 'Cryo storage (tanks and straws)', actions: ['view', 'edit', 'cancel'] },
      { key: 'consents', label: 'IVF consents (print and file signed copies)', actions: ['view', 'create', 'print'] },
      { key: 'reports', label: 'IVF reports', actions: ['view', 'print'] },
    ],
  },
  {
    module: 'reports',
    label: 'Reports',
    platformOnly: false,
    screens: [
      { key: 'mdDashboard', label: 'MD dashboard', actions: ['view'] },
      { key: 'footfall', label: 'Daily footfall', actions: ['view', 'print'] },
      { key: 'collection', label: 'Collection by mode and cashier', actions: ['view', 'print'] },
      { key: 'doctorRevenue', label: 'Doctor-wise revenue', actions: ['view', 'print'] },
      { key: 'appointments', label: 'No-shows and cancellations', actions: ['view', 'print'] },
      { key: 'waitingTime', label: 'Waiting time', actions: ['view', 'print'] },
      { key: 'discounts', label: 'Discounts and cancelled bills', actions: ['view', 'print'] },
      { key: 'diagnoses', label: 'Top diagnoses', actions: ['view', 'print'] },
      { key: 'billRegister', label: 'OPD bill register', actions: ['view', 'print'] },
      { key: 'billCollectionDetail', label: 'Bill collection detail', actions: ['view', 'print'] },
      // P2 panel dues (BUG-039) — the insurer's unpaid share per panel.
      { key: 'panelDues', label: 'Panel dues', actions: ['view', 'print'] },
      { key: 'receiptCollection', label: 'Receipt-wise collection', actions: ['view', 'print'] },
      { key: 'outstanding', label: 'Outstanding', actions: ['view', 'print'] },
      { key: 'advanceUtilization', label: 'Advance utilization', actions: ['view', 'print'] },
      { key: 'creditDebitNotes', label: 'Credit/debit note report', actions: ['view', 'print'] },
      { key: 'refundDetails', label: 'Refund details', actions: ['view', 'print'] },
    ],
  },
  {
    module: 'masters',
    label: 'Masters',
    platformOnly: false,
    screens: [
      { key: 'departments', label: 'Departments', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'doctors', label: 'Doctors', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'schedules', label: 'Doctor schedules', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'services', label: 'Services', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'tariffs', label: 'Tariffs', actions: ['view', 'create', 'edit', 'cancel', 'approve'] },
      { key: 'panels', label: 'Panels (TPA / corporate)', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'drugs', label: 'Items (drugs & consumables)', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'suppliers', label: 'Suppliers', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'manufacturers', label: 'Manufacturers', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'beds', label: 'Room master (wards, rooms, beds)', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'labTests', label: 'Lab tests and parameters', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'radTests', label: 'Radiology tests and templates', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'surgeryPackages', label: 'Surgery packages', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'ivfPackages', label: 'IVF packages', actions: ['view', 'create', 'edit'] },
      { key: 'valueLists', label: 'Value lists', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'formTemplates', label: 'Form templates', actions: ['view', 'edit'] },
    ],
  },
  {
    module: 'admin',
    label: 'Administration',
    platformOnly: false,
    screens: [
      { key: 'setup', label: 'Clinic setup', actions: ['view', 'edit'] },
      { key: 'users', label: 'User Registration and Right', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'roles', label: 'Role & Menu Configuration', actions: ['view', 'create', 'edit', 'cancel'] },
      { key: 'audit', label: 'Audit log', actions: ['view'] },
    ],
  },
] as const

type Catalogue = (typeof PERMISSION_CATALOGUE)[number]
type ScreenPermission<M extends string, S> = S extends {
  key: infer K extends string
  actions: readonly (infer A extends string)[]
}
  ? `${M}.${K}.${A}`
  : never
type ModulePermission<C> = C extends { module: infer M extends string; screens: readonly (infer S)[] }
  ? ScreenPermission<M, S>
  : never

/** Every valid permission code, e.g. "opd.registration.create". */
export type Permission = ModulePermission<Catalogue>

/** Flat list of every permission code. */
export const ALL_PERMISSIONS: Permission[] = PERMISSION_CATALOGUE.flatMap((m) =>
  m.screens.flatMap((s) => s.actions.map((a) => `${m.module}.${s.key}.${a}` as Permission)),
)

/** Permissions a clinic role can hold (everything except platform). */
export const CLINIC_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter((p) => !p.startsWith('platform.'))

/** Permissions that belong to the platform super-admin. */
export const PLATFORM_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter((p) => p.startsWith('platform.'))

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS)
export function isPermission(code: string): code is Permission {
  return PERMISSION_SET.has(code)
}

/** Human label for a permission code, e.g. "OPD › Billing counter › Cancel". */
export function describePermission(code: Permission): string {
  const [mod, screen, action] = code.split('.')
  const m = PERMISSION_CATALOGUE.find((x) => x.module === mod)
  const s = m?.screens.find((x) => x.key === screen)
  return `${m?.label ?? mod} › ${s?.label ?? screen} › ${ACTION_LABELS[action as Action] ?? action}`
}

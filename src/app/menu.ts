import {
  IconShieldCheck,
  IconReportMoney,
  IconCoins,
  IconStack2,
  IconBuildingBank,
  IconTicket,
  IconCar,
  IconBus,
  IconFridge,
  IconProgressCheck,
  IconListCheck,
  IconCalendarDue,
  IconHeadset,
  IconClockEdit,
  IconCross,
  IconEye,
  IconBedFlat,
  IconLayoutGrid,
  IconBabyCarriage,
  IconSnowflake,
  IconDna2,
  IconUsersGroup,
  IconPackage,
  IconEyeglass,
  IconTruckDelivery,
  IconFileCertificate,
  IconClipboardData,
  IconMessageCircle2,
  IconScissors,
  IconBuildingFactory2,
  IconChecklist,
  IconFileInvoice,
  IconShoppingCart,
  IconBuildingHospital,
  IconPackages,
  IconCalendarEvent,
  IconCash,
  IconCategory,
  IconClipboardCheck,
  IconClipboardHeart,
  IconDeviceTv,
  IconHeartbeat,
  IconHistory,
  IconLayoutDashboard,
  IconList,
  IconListNumbers,
  IconPill,
  IconPrinter,
  IconReceipt2,
  IconSettings,
  IconShieldLock,
  IconStethoscope,
  IconUserPlus,
  IconWallet,
  IconCashBanknoteOff,
  IconUsers,
  IconUserSearch,
  IconBuildingCommunity,
  IconCalendarTime,
  IconAmbulance,
  IconBed,
  IconListDetails,
  IconCashRegister,
  IconChartBar,
  IconPrescription,
  IconBuildingWarehouse,
  IconPackageImport,
  IconArrowBackUp,
  IconClipboardList,
  IconPackageExport,
  IconReportMedical,
  IconTruck,
  IconMedicineSyrup,
  IconReceiptRupee,
  IconBox,
  IconDroplet,
  IconInbox,
  IconMicroscope,
  IconVirus,
  IconSend,
  IconChartDots,
  IconTestPipe,
  IconFlask,
  IconScan,
  IconDoorEnter,
  IconFileDescription,
  IconTemplate,
  IconCalendarPlus,
  IconUserCheck,
  IconSettingsCog,
  IconChartPie,
  IconTool,
  IconSpray,
  IconMessage,
  IconPhone,
  IconReceipt,
  type Icon,
} from '@tabler/icons-react'
import type { Permission } from '@/auth/permissions'

/**
 * The one place screens are declared. The sidebar, the router and Ctrl+K search
 * are all built from this list and filtered by each item's "view" permission.
 */
export interface MenuItem {
  key: string
  label: string
  path: string
  icon: Icon
  permission: Permission
  /** Build step in which the real screen arrives (placeholder until then). */
  step: number
  description: string
  /** Opens in its own tab without the sidebar (e.g. the waiting-room TV). */
  fullScreen?: boolean
  /** Other view permissions that also show this item (e.g. any one report opens Reports). */
  anyOf?: Permission[]
}

/** Every permission that shows a menu item (the user needs any one of them). */
export const itemPermissions = (i: MenuItem): Permission[] => [i.permission, ...(i.anyOf ?? [])]

export interface MenuGroup {
  key: string
  label: string
  items: MenuItem[]
}

export const MENU: MenuGroup[] = [
  {
    key: 'home',
    label: 'Home',
    items: [
      { key: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: IconLayoutDashboard, permission: 'home.dashboard.view', step: 1, description: 'Today at a glance and your access.' },
      // Revenue guard (23-Dec).
      { key: 'revenueGuard', label: 'Revenue guard', path: '/revenue-guard', icon: IconShieldCheck, permission: 'revenue.guard.view', step: 9, description: 'Work done but not billed, bills not collected, and discounts / refunds to review: with a Fix button for each.' },
      // DPDP (24-Dec).
      { key: 'privacy', label: 'Privacy & consent', path: '/privacy', icon: IconShieldLock, permission: 'privacy.consents.view', step: 9, description: 'DPDP: patient consents, privacy requests (90 days), data breaches (72-hour report) and consent notices.' },
    ],
  },
  {
    key: 'opd',
    label: 'OPD',
    items: [
      { key: 'emergency', label: 'Emergency', path: '/opd/emergency', icon: IconAmbulance, permission: 'opd.emergency.view', step: 7, description: 'Casualty: register an unknown patient in seconds with an E-token and MLC details; identify them later.' },
      { key: 'casualty', label: 'Casualty patient list', path: '/opd/casualty', icon: IconListDetails, permission: 'opd.emergency.view', step: 7, description: 'Every casualty admission with EMG number, bed, doctor and time since admission; discharge or shift from here.' },
      { key: 'patients', label: 'Patient History', path: '/opd/patients', icon: IconUserSearch, permission: 'opd.registration.view', step: 5, description: 'Search patients by name, mobile or UHID; register new patients with a duplicate check.' },
      { key: 'registration', label: 'Patient Registration', path: '/opd/registration', icon: IconUserPlus, permission: 'opd.registration.create', step: 5, description: 'Register a new patient: demographics, contact, ID and medical details.' },
      // Client change (09-Dec): Appointments and Check-in are one menu item with two tabs.
      { key: 'appointments', label: 'Appointments & Check-in', path: '/opd/appointments', icon: IconCalendarEvent, permission: 'opd.appointments.view', anyOf: ['opd.checkin.view'], step: 5, description: 'Book appointments by doctor and slot, confirm arrivals, and check walk-in patients in with a token.' },
      { key: 'queue', label: 'Queue', path: '/opd/queue', icon: IconListNumbers, permission: 'opd.queue.view', step: 5, description: 'Live queue per doctor: waiting, in consultation, done.' },
      { key: 'tv', label: 'TV display', path: '/tv', icon: IconDeviceTv, permission: 'opd.tvDisplay.view', step: 5, description: 'Full-screen token display for the waiting area.', fullScreen: true },
      { key: 'advanceDeposit', label: 'Advance deposit', path: '/opd/advance/deposit', icon: IconWallet, permission: 'opd.advance.create', step: 7, description: 'Search a patient and receive an advance amount against their UHID.' },
      { key: 'advanceRefund', label: 'Advance refund', path: '/opd/advance/refund', icon: IconCashBanknoteOff, permission: 'opd.advance.create', step: 7, description: 'Search a patient and refund part or all of their advance.' },
      { key: 'billing', label: 'Billing', path: '/opd/billing', icon: IconCash, permission: 'opd.billing.view', step: 5, description: 'Billing counter: fee rules, panel split, UPI/cash and receipts.' },
      {
        key: 'approvals',
        label: 'Approvals',
        path: '/opd/approvals',
        icon: IconClipboardCheck,
        permission: 'opd.billing.approve',
        anyOf: ['opd.creditNotes.approve', 'opd.advance.approve'],
        step: 7,
        description: 'Discounts above the requester’s own limit, and credit notes awaiting a decision.',
      },
      { key: 'receipts', label: 'Receipt reprint', path: '/opd/receipts', icon: IconPrinter, permission: 'opd.billing.print', step: 7, description: 'Search past receipts by patient, date or bill, and reprint a duplicate copy.' },
      { key: 'dayEnd', label: 'Day-end', path: '/opd/day-end', icon: IconCashRegister, permission: 'opd.dayEnd.view', step: 7, description: 'Cashiers count cash and hand over; Accounts accepts each closing and closes the day.' },
      { key: 'vitals', label: 'Vitals', path: '/opd/vitals', icon: IconHeartbeat, permission: 'opd.vitals.view', step: 5, description: 'Record BP, pulse, temperature, SpO₂, weight and height.' },
      { key: 'workbench', label: 'Doctor workbench', path: '/opd/workbench', icon: IconStethoscope, permission: 'opd.workbench.view', step: 5, description: 'Notes, ICD-10 diagnosis, e-prescription, test orders and prescription print.' },
    ],
  },
  {
    key: 'pharmacy',
    label: 'Pharmacy',
    items: [
      { key: 'pharmacyIssue', label: 'Patient issue', path: '/pharmacy/issue', icon: IconPrescription, permission: 'pharmacy.issue.create', step: 8, description: 'Pharmacy counter: sell to a registered patient (from their prescription) or a walk-in, batch by batch.' },
      { key: 'pharmacySales', label: 'View sales', path: '/pharmacy/sales', icon: IconReceiptRupee, permission: 'pharmacy.issue.view', step: 8, description: 'Pharmacy bills by date: print the invoice, take a balance or cancel.' },
      { key: 'ipdIndents', label: 'IPD indents', path: '/pharmacy/ipd-indents', icon: IconPill, permission: 'ipd.indents.view', step: 8, description: 'Ward medication orders approved by the nurse in-charge: issue them (earliest expiry first) to the patient’s IPD bill.' },
      { key: 'ipdReturns', label: 'IPD returns', path: '/pharmacy/ipd-returns', icon: IconArrowBackUp, permission: 'ipd.returns.view', anyOf: ['ipd.returns.approve'], step: 9, description: 'Unused medicines sent back by the ward or OT: accept (stock back into the batch, bill credited) or reject.' },
      { key: 'pharmacyReturns', label: 'Returns', path: '/pharmacy/returns', icon: IconArrowBackUp, permission: 'pharmacy.returns.view', anyOf: ['pharmacy.returns.create'], step: 8, description: 'Take items back against a bill or receipt; stock goes back and the money is refunded.' },
      { key: 'purchaseRequests', label: 'Purchase request', path: '/pharmacy/purchase-requests', icon: IconShoppingCart, permission: 'pharmacy.purchaseRequests.view', anyOf: ['pharmacy.purchaseRequests.create', 'pharmacy.purchaseApproval.view'], step: 8, description: 'Ask for items to be bought; HOD then Admin / Purchase approve (many at once); view with status.' },
      { key: 'purchaseOrders', label: 'Purchase order', path: '/pharmacy/purchase-orders', icon: IconFileInvoice, permission: 'pharmacy.purchaseOrders.view', anyOf: ['pharmacy.purchaseOrders.create'], step: 8, description: 'Order from a supplier, from approved requests or directly; approve and print.' },
      { key: 'stockEntry', label: 'Stock entry (GRN)', path: '/pharmacy/stock-entry', icon: IconPackageImport, permission: 'pharmacy.stock.create', anyOf: ['pharmacy.stock.view'], step: 8, description: 'Receive a supplier invoice (GRN) or enter opening stock, batch by batch.' },
      { key: 'stock', label: 'Stock & tools', path: '/pharmacy/stock', icon: IconBuildingWarehouse, permission: 'pharmacy.stock.view', step: 8, description: 'Stock on hand, levels, reorder list, expiry changes, count corrections and returns to suppliers.' },
      { key: 'stockTake', label: 'Stock take', path: '/pharmacy/stock-take', icon: IconChecklist, permission: 'pharmacy.stockTake.view', anyOf: ['pharmacy.stockTake.create', 'pharmacy.stockTake.approve'], step: 8, description: 'Physical verification: count batch by batch; stock changes when the count is approved.' },
      { key: 'requisitions', label: 'Requisitions', path: '/pharmacy/requisitions', icon: IconClipboardList, permission: 'pharmacy.requisitions.view', anyOf: ['pharmacy.requisitions.create', 'pharmacy.requisitions.approve'], step: 8, description: 'Roles ask a pharmacy store for items; an approver passes them.' },
      { key: 'deptIssue', label: 'Issue to role', path: '/pharmacy/dept-issue', icon: IconPackageExport, permission: 'pharmacy.deptIssue.view', anyOf: ['pharmacy.deptIssue.create'], step: 8, description: 'Issue approved requisitions; take returns from roles.' },
      { key: 'consume', label: 'Consume items', path: '/pharmacy/consume', icon: IconBox, permission: 'pharmacy.consume.create', step: 8, description: 'Record items a role used up.' },
      { key: 'pharmacyReports', label: 'Pharmacy reports', path: '/pharmacy/reports', icon: IconReportMedical, permission: 'pharmacy.reports.view', step: 8, description: 'Stock, expiry, sales, dues, collections, bin card, movement, consumption and requisitions.' },
    ],
  },
  // Laboratory (14-Dec): payment → sample → lab → result → approval → dispatch.
  {
    key: 'lab',
    label: 'Laboratory',
    items: [
      { key: 'labCollection', label: 'Sample collection', path: '/lab/collection', icon: IconDroplet, permission: 'lab.collection.view', step: 9, description: 'Paid lab tests waiting for a sample: collect (one barcode per container) and print labels.' },
      { key: 'labReceiving', label: 'Sample receiving', path: '/lab/receiving', icon: IconInbox, permission: 'lab.receiving.view', step: 9, description: 'Receive collected samples in the lab by barcode, or reject one for a fresh sample.' },
      { key: 'labCulture', label: 'Culture bench', path: '/lab/culture', icon: IconVirus, permission: 'lab.results.view', step: 9, description: 'Microbiology: microscopy (Gram stain), plating and incubation of each culture sample.' },
      { key: 'labResults', label: 'Result entry', path: '/lab/results', icon: IconMicroscope, permission: 'lab.results.view', step: 9, description: 'Enter results with ranges and flags; the pathologist approves, holds or sends back.' },
      { key: 'labDispatch', label: 'Report dispatch', path: '/lab/dispatch', icon: IconSend, permission: 'lab.dispatch.view', step: 9, description: 'Print approved reports and record who took them, with contact and time.' },
      { key: 'labReports', label: 'Lab reports', path: '/lab/reports', icon: IconChartDots, permission: 'lab.reports.view', step: 9, description: 'Sample collection, status, rejection, TAT, approvals, lab count and infection control.' },
    ],
  },
  // Radiology (15-Dec): payment → acceptance (queue) → report (radiologist approves) → dispatch.
  {
    key: 'radiology',
    label: 'Radiology',
    items: [
      { key: 'radAcceptance', label: 'Radiology acceptance', path: '/radiology/acceptance', icon: IconDoorEnter, permission: 'radiology.acceptance.view', step: 9, description: 'Paid X-ray, USG, CT and MRI studies: call the patient, mark absent, take in (accession no.), out or reject.' },
      { key: 'radResults', label: 'Radiology result entry', path: '/radiology/results', icon: IconScan, permission: 'radiology.results.view', step: 9, description: 'Write the report from a template with formatting, add images, approve with signature, hold or unapprove.' },
      { key: 'radDispatch', label: 'Radiology dispatch', path: '/radiology/dispatch', icon: IconSend, permission: 'radiology.dispatch.view', step: 9, description: 'Print approved reports and record who took them, with contact and time.' },
      { key: 'radReports', label: 'Radiology reports', path: '/radiology/reports', icon: IconFileDescription, permission: 'radiology.reports.view', step: 9, description: 'Test count, doctor-wise approved, study status, TAT and rejected studies.' },
    ],
  },
  // Eye (20-Dec): worksheet → optometrist → doctor's eye exam → counselling → estimate.
  {
    key: 'eye',
    label: 'Eye',
    items: [
      { key: 'eyeWorksheet', label: 'Eye worksheet', path: '/eye/worksheet', icon: IconEye, permission: 'eye.worksheet.view', step: 9, description: 'Paid eye patients with optometrist, doctor, glasses and surgery status; open the workup or the consultation.' },
      { key: 'eyeCounselling', label: 'Surgery counselling', path: '/eye/counselling', icon: IconMessageCircle2, permission: 'eye.counselling.view', step: 9, description: 'Explain advised eye surgery, record lens choice, consent and decision, and give the estimate.' },
    ],
  },
  // Optical store (21-Dec): booking → deposit at the cashier → tracking → delivery; returns; stock.
  {
    key: 'optical',
    label: 'Optical',
    items: [
      { key: 'opticalBooking', label: 'Optical booking', path: '/optical/booking', icon: IconEyeglass, permission: 'optical.orders.create', step: 9, description: 'Book glasses or sunglasses from the patient’s glass prescription: frame, lenses, deposit.' },
      { key: 'opticalOrders', label: 'Order tracking', path: '/optical/orders', icon: IconTruckDelivery, permission: 'optical.orders.view', step: 9, description: 'Each order from confirmed to delivered: store, lab, quality, fitting, ready, free items, delivery.' },
      { key: 'opticalReturns', label: 'Return & reverse', path: '/optical/returns', icon: IconArrowBackUp, permission: 'optical.returns.view', anyOf: ['optical.returns.create', 'optical.returns.cancel'], step: 9, description: 'Take back delivered items with a refund, or reverse an order that is not delivered.' },
      { key: 'opticalRx', label: 'Glass Rx reprint', path: '/optical/prescriptions', icon: IconFileCertificate, permission: 'optical.prescriptions.view', step: 9, description: 'Reprint spectacle prescriptions; a change made here is saved as a new version under your name.' },
      { key: 'opticalStock', label: 'Optical stock & tools', path: '/optical/stock', icon: IconBuildingWarehouse, permission: 'optical.stock.view', step: 9, description: 'Optical stock, selling and unit price changes, adjustments and expiry corrections.' },
      { key: 'opticalStockTake', label: 'Optical stock take', path: '/optical/stock-take', icon: IconChecklist, permission: 'optical.stockTake.view', anyOf: ['optical.stockTake.create', 'optical.stockTake.approve'], step: 9, description: 'Count the optical store; stock changes when the count is approved.' },
      { key: 'opticalRequisitions', label: 'Internal requisition', path: '/optical/requisitions', icon: IconClipboardList, permission: 'optical.requisitions.view', anyOf: ['optical.requisitions.create', 'optical.requisitions.approve'], step: 9, description: 'Ask the main store for frames, lenses and accessories; approve; follow the status to issue.' },
      { key: 'opticalReports', label: 'Optical reports', path: '/optical/reports', icon: IconClipboardData, permission: 'optical.reports.view', step: 9, description: 'Stock, bin card, issues, adjustments, refraction, CBM margin, order tracking, recommended patients.' },
    ],
  },
  // Nursing ward / IPD (22-Dec): admission → nursing frame → discharge; OT, occupancy, reports.
  {
    key: 'ipd',
    label: 'IPD / nursing ward',
    items: [
      { key: 'ipdAdmission', label: 'Patient admission', path: '/ipd/admission', icon: IconBedFlat, permission: 'ipd.admission.create', step: 9, description: 'Admit a registered patient: attending doctor, payer, ward and bed; issues the IPD No.' },
      { key: 'ipdPatients', label: 'IPD patients', path: '/ipd/patients', icon: IconBuildingHospital, permission: 'ipd.patients.view', step: 9, description: 'Patients on the ward: open the nursing frame for vitals, notes, services, medicines, lab, OT, billing and discharge.' },
      { key: 'ipdOccupancy', label: 'Ward occupancy', path: '/ipd/occupancy', icon: IconLayoutGrid, permission: 'ipd.occupancy.view', step: 9, description: 'Every bed, ward by ward: free, occupied or discharge advised.' },
      { key: 'ipdSales', label: 'IPD sales', path: '/ipd/sales', icon: IconReceipt, permission: 'ipd.billing.view', anyOf: ['ipd.indents.view', 'ot.issue.view'], step: 9, description: 'Medicines charged to admitted patients, from ward indents and OT issues.' },
      { key: 'ipdReports', label: 'IPD reports', path: '/ipd/reports', icon: IconChartBar, permission: 'ipd.reports.view', step: 9, description: 'Admitted patients, occupancy, discharges, ward status, panel-wise, bills not finalized, item cancel, bill register, dues.' },
      // Billing manual (22-Dec).
      { key: 'ipdRoomBooking', label: 'Advance room booking', path: '/ipd/room-booking', icon: IconCalendarDue, permission: 'ipd.roomBooking.view', anyOf: ['ipd.roomBooking.create'], step: 9, description: 'Book a ward or bed for a planned admission; print the slip; admit from the booking.' },
      { key: 'ipdTracker', label: 'Discharge tracker', path: '/ipd/discharge-tracker', icon: IconProgressCheck, permission: 'ipd.discharge.view', anyOf: ['ipd.billing.view'], step: 9, description: 'Each advised discharge: pharmacy clearance, bill generated and paid, discharged, and the time taken.' },
      { key: 'ipdOrders', label: 'Admission orders', path: '/ipd/admission-orders', icon: IconListCheck, permission: 'ipd.patients.view', anyOf: ['ipd.admission.view'], step: 9, description: 'Admissions in a period with the investigations, medication orders, services and surgeries ordered.' },
      { key: 'ipdTools', label: 'IPD tools', path: '/ipd/tools', icon: IconClockEdit, permission: 'ipd.tools.view', anyOf: ['ipd.tools.edit'], step: 9, description: 'Correct an admission’s admit / discharge date and time or discharge type, with the reason.' },
    ],
  },
  // Credit control (23-Dec).
  {
    key: 'credit',
    label: 'Credit control',
    items: [
      { key: 'creditGenerate', label: 'Generate invoice', path: '/credit/generate', icon: IconFileInvoice, permission: 'credit.invoices.create', step: 9, description: 'Pick a panel’s uninvoiced bills of one type and send them under a docket number.' },
      { key: 'creditInvoices', label: 'Panel invoices', path: '/credit/invoices', icon: IconReportMoney, permission: 'credit.invoices.view', anyOf: ['credit.settlement.view'], step: 9, description: 'Every panel invoice: print it, settle it bill-wise (TDS, write-off, deduction) or cancel it.' },
      { key: 'creditBulk', label: 'Invoice bulk settlement', path: '/credit/bulk', icon: IconStack2, permission: 'credit.settlement.create', step: 9, description: 'One payment from a panel spread over several of its invoices.' },
      { key: 'creditSettled', label: 'Invoice settled detail', path: '/credit/settlements', icon: IconChecklist, permission: 'credit.settlement.view', anyOf: ['credit.reports.view'], step: 9, description: 'Settlements in a period with received, TDS, write-off and deduction.' },
      { key: 'creditAdvance', label: 'Panel advance', path: '/credit/advance', icon: IconCoins, permission: 'credit.advance.view', anyOf: ['credit.advance.create'], step: 9, description: 'Advance from a panel or panel group; cheques count only once cleared.' },
      { key: 'creditReceivables', label: 'Panel receivables', path: '/credit/receivables', icon: IconBuildingBank, permission: 'credit.reports.view', step: 9, description: 'What each panel owes, by age (0–30, 31–60, 61–90, 90+ days), and its advance.' },
    ],
  },
  // Billing manual (22-Dec): ticketing, transport, mortuary.
  {
    key: 'ticketing',
    label: 'Ticketing',
    items: [
      { key: 'tickets', label: 'My tickets', path: '/tickets', icon: IconTicket, permission: 'ticketing.tickets.view', anyOf: ['ticketing.tickets.create'], step: 9, description: 'Raise a request to another department (IT, maintenance, biomedical…) and follow it to closure.' },
      { key: 'ticketDesk', label: 'Ticket desk', path: '/tickets/desk', icon: IconHeadset, permission: 'ticketing.desk.view', anyOf: ['ticketing.desk.edit'], step: 9, description: 'Tickets sent to your department: assign, process with the down time, forward.' },
    ],
  },
  {
    key: 'transport',
    label: 'Transport',
    items: [
      { key: 'transportRequests', label: 'Transport requests', path: '/transport/requests', icon: IconAmbulance, permission: 'transport.requests.view', anyOf: ['transport.requests.create'], step: 9, description: 'Ask for a vehicle or an ambulance for a department or a patient.' },
      { key: 'transportDesk', label: 'Transport desk', path: '/transport/desk', icon: IconBus, permission: 'transport.desk.view', anyOf: ['transport.desk.edit'], step: 9, description: 'Send a vehicle out and record the trip (KM, place) when it is back.' },
      { key: 'transportPayment', label: 'Transport payment', path: '/transport/payment', icon: IconReceiptRupee, permission: 'transport.payment.view', anyOf: ['transport.payment.create'], step: 9, description: 'Bill completed patient trips: base fare + KM × rate, to the IPD bill or a bill.' },
      { key: 'vehicles', label: 'Vehicles', path: '/transport/vehicles', icon: IconCar, permission: 'transport.vehicles.view', anyOf: ['transport.vehicles.edit'], step: 9, description: 'Vehicles and ambulances, drivers, base fare and rate per KM.' },
    ],
  },
  {
    key: 'mortuary',
    label: 'Mortuary',
    items: [
      { key: 'mortuary', label: 'Mortuary', path: '/mortuary', icon: IconCross, permission: 'mortuary.corpses.view', anyOf: ['mortuary.charges.view'], step: 9, description: 'Receive hospital deaths and outside bodies, freezer and post-mortem, services, settlement and release.' },
      { key: 'freezers', label: 'Freezers', path: '/mortuary/freezers', icon: IconFridge, permission: 'mortuary.freezers.view', anyOf: ['mortuary.freezers.edit'], step: 9, description: 'Freezers, how many bodies each holds and the rate per day.' },
    ],
  },
  {
    key: 'ot',
    label: 'Operation theatre',
    items: [
      { key: 'otBooking', label: 'OT booking', path: '/ot/booking', icon: IconCalendarPlus, permission: 'ot.booking.view', anyOf: ['ot.booking.create'], step: 9, description: 'Book a surgery in a free OT slot; the OT manager approves, reschedules or cancels.' },
      { key: 'otPatients', label: 'OT patient search', path: '/ot/patients', icon: IconUserCheck, permission: 'ot.patients.view', anyOf: ['ot.flowsheet.view', 'ot.anaesthesia.view', 'ot.notes.view'], step: 9, description: 'Confirmed bookings: receive the patient (map the IPD admission) and open the OT file.' },
      { key: 'otBoard', label: 'OT status display', path: '/ot/board', icon: IconDeviceTv, permission: 'ot.board.view', step: 9, description: 'Full-screen surgery progress for relatives outside the theatre (initials only).', fullScreen: true },
      { key: 'otReports', label: 'OT reports', path: '/ot/reports', icon: IconChartPie, permission: 'ot.reports.view', step: 9, description: 'Surgical OT report, OT schedule (operation list), cancelled bookings, surgeon-wise surgeries.' },
      { key: 'otMaster', label: 'OT master', path: '/ot/master', icon: IconSettingsCog, permission: 'ot.master.view', anyOf: ['ot.master.edit'], step: 9, description: 'Operation theatres and slot length, surgeons\u2019 kept slots, procedure templates.' },
    ],
  },
  {
    key: 'cssd',
    label: 'CSSD',
    items: [
      { key: 'cssdRequests', label: 'CSSD request / return', path: '/cssd/requests', icon: IconTool, permission: 'cssd.requests.view', anyOf: ['cssd.requests.create'], step: 9, description: 'The OT asks for instrument sets, counts what was used on the patient and sends them back.' },
      { key: 'cssdDesk', label: 'CSSD desk', path: '/cssd/desk', icon: IconSpray, permission: 'cssd.desk.view', anyOf: ['cssd.desk.edit'], step: 9, description: 'Issue sterile sets, receive them back with the count, record sterilisation.' },
      { key: 'cssdSets', label: 'CSSD sets', path: '/cssd/sets', icon: IconPackages, permission: 'cssd.sets.view', anyOf: ['cssd.sets.edit'], step: 9, description: 'Instrument sets: what one copy holds and how many copies the CSSD keeps.' },
    ],
  },
  {
    key: 'messaging',
    label: 'Messages',
    items: [
      { key: 'circulars', label: 'Circulars', path: '/messages', icon: IconMessage, permission: 'messaging.circulars.view', anyOf: ['messaging.circulars.create'], step: 9, description: 'Messages to users and departments; your inbox, read and unread.' },
      { key: 'landline', label: 'Landline directory', path: '/landline', icon: IconPhone, permission: 'messaging.landline.view', anyOf: ['messaging.landline.edit'], step: 9, description: 'Internal numbers and extensions, department by department.' },
    ],
  },

  // IVF (21-Dec): couple → package (IVF No., bill) → cycle → embryology lab → transfer / freezing → outcome.
  {
    key: 'ivf',
    label: 'IVF',
    items: [
      { key: 'ivfCouples', label: 'IVF couples', path: '/ivf/couples', icon: IconUsersGroup, permission: 'ivf.couples.view', step: 9, description: 'Register a couple (both partners as patients), history, package and IVF No., cycles and consents.' },
      { key: 'ivfCycles', label: 'IVF cycles', path: '/ivf/cycles', icon: IconBabyCarriage, permission: 'ivf.cycles.view', anyOf: ['ivf.lab.view'], step: 9, description: 'Running IVF, ICSI and FET cycles: stimulation, egg pick-up, embryology lab, transfer and outcome.' },
      { key: 'ivfCryo', label: 'Cryo storage', path: '/ivf/cryo', icon: IconSnowflake, permission: 'ivf.cryo.view', step: 9, description: 'Frozen embryos, eggs and sperm by tank and canister; storage expiry; discard with consent.' },
      { key: 'ivfReports', label: 'IVF reports', path: '/ivf/reports', icon: IconDna2, permission: 'ivf.reports.view', step: 9, description: 'Pregnancy and success rates, embryology KPIs, cryo inventory and couples.' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    items: [
      {
        key: 'reports',
        label: 'Reports',
        path: '/reports',
        icon: IconChartBar,
        permission: 'reports.footfall.view',
        anyOf: [
          'reports.collection.view',
          'reports.doctorRevenue.view',
          'reports.appointments.view',
          'reports.waitingTime.view',
          'reports.discounts.view',
          'reports.diagnoses.view',
          // P1 §7 reports: a role holding only these (no older report permission) must still
          // see the Reports menu entry to reach them.
          'reports.billRegister.view',
          'reports.billCollectionDetail.view',
          'reports.receiptCollection.view',
          'reports.outstanding.view',
          'reports.advanceUtilization.view',
          'reports.creditDebitNotes.view',
          'reports.refundDetails.view',
        ],
        step: 7,
        description: 'Footfall, collections, doctor revenue, no-shows, waiting time, discounts and top diagnoses.',
      },
    ],
  },
  {
    key: 'masters',
    label: 'Masters',
    items: [
      { key: 'departments', label: 'Departments', path: '/masters/departments', icon: IconCategory, permission: 'masters.departments.view', step: 4, description: 'Clinical departments such as General Medicine, Paediatrics, Orthopaedics.' },
      { key: 'doctors', label: 'Doctors', path: '/masters/doctors', icon: IconClipboardHeart, permission: 'masters.doctors.view', step: 4, description: 'Doctor profiles, registration numbers, fees and departments.' },
      { key: 'schedules', label: 'Schedules', path: '/masters/schedules', icon: IconCalendarTime, permission: 'masters.schedules.view', step: 4, description: 'OPD days, timings, slot length and leave per doctor.' },
      { key: 'services', label: 'Services & tariffs', path: '/masters/services', icon: IconReceipt2, permission: 'masters.services.view', step: 4, description: 'Billable services and their rates per tariff.' },
      { key: 'panels', label: 'Panels', path: '/masters/panels', icon: IconBuildingCommunity, permission: 'masters.panels.view', step: 4, description: 'TPA, insurance and corporate panels with their tariffs and co-pay rules.' },
      { key: 'drugs', label: 'Items (drugs)', path: '/masters/drugs', icon: IconPill, permission: 'masters.drugs.view', step: 4, description: 'Item master: medicines for e-prescription and pharmacy, consumables and general items, with unit, pack, GST and rack.' },
      { key: 'generics', label: 'Generics', path: '/masters/generics', icon: IconMedicineSyrup, permission: 'masters.drugs.view', step: 8, description: 'Salt names that group substitute items.' },
      { key: 'beds', label: 'Room master', path: '/masters/beds', icon: IconBed, permission: 'masters.beds.view', step: 4, description: 'Wards, rooms and beds used by the Emergency screen.' },
      { key: 'suppliers', label: 'Suppliers', path: '/masters/suppliers', icon: IconTruck, permission: 'masters.suppliers.view', step: 8, description: 'Distributors the pharmacy buys from, with GSTIN and drug licence.' },
      { key: 'manufacturers', label: 'Manufacturers', path: '/masters/manufacturers', icon: IconBuildingFactory2, permission: 'masters.manufacturers.view', step: 8, description: 'Makers of the items, chosen on the item master.' },
      { key: 'labTests', label: 'Lab tests', path: '/masters/lab-tests', icon: IconTestPipe, permission: 'masters.labTests.view', step: 9, description: 'Lab details of each investigation: section, sample, container, parameters, TAT and print.' },
      { key: 'microMaster', label: 'Microbiology master', path: '/masters/micro', icon: IconVirus, permission: 'masters.labTests.view', step: 9, description: 'Organisms, antibiotics and antibiotic groups, and which antibiotics are tested against each organism.' },
      { key: 'labParameters', label: 'Lab parameters', path: '/masters/lab-parameters', icon: IconFlask, permission: 'masters.labTests.view', step: 9, description: 'Observations with units, normal ranges by gender and age, short keys and formulas.' },
      { key: 'radTests', label: 'Radiology tests', path: '/masters/rad-tests', icon: IconScan, permission: 'masters.radTests.view', step: 9, description: 'Radiology details of each investigation: section (X-Ray, USG, CT, MRI), preparation, contrast and TAT.' },
      { key: 'surgeryPackages', label: 'Surgery packages', path: '/masters/surgery-packages', icon: IconScissors, permission: 'masters.surgeryPackages.view', step: 9, description: 'Eye surgeries and their usual charges head by head; the surgery estimate starts from these.' },
      { key: 'ivfPackages', label: 'IVF packages', path: '/masters/ivf-packages', icon: IconPackage, permission: 'masters.ivfPackages.view', step: 9, description: 'IVF, ICSI, FET, IUI and donor packages with price and inclusions; prescribing one bills it.' },
      { key: 'radTemplates', label: 'Radiology templates', path: '/masters/rad-templates', icon: IconTemplate, permission: 'masters.radTests.view', step: 9, description: 'Ready reports with formatting for a test or a whole section, with the impression.' },
      { key: 'valueLists', label: 'Value lists', path: '/masters/value-lists', icon: IconList, permission: 'masters.valueLists.view', step: 4, description: 'Small lists such as titles, ID proof types, payment modes and discount reasons.' },
    ],
  },
  {
    key: 'admin',
    label: 'Administration',
    items: [
      { key: 'setup', label: 'Clinic setup', path: '/admin/setup', icon: IconSettings, permission: 'admin.setup.view', step: 2, description: 'Setup wizard and clinic settings: profile, departments, doctors, schedules and users.' },
      { key: 'users', label: 'User Registration and Right', path: '/admin/users', icon: IconUsers, permission: 'admin.users.view', step: 3, description: 'Staff logins, their roles, what each may do on their menus, and "See as this user".' },
      { key: 'roles', label: 'Role & Menu Configuration', path: '/admin/roles', icon: IconShieldLock, permission: 'admin.roles.view', step: 3, description: 'Roles and the menus (screens) each role opens.' },
      { key: 'audit', label: 'Audit log', path: '/admin/audit', icon: IconHistory, permission: 'admin.audit.view', step: 3, description: 'Who created, changed or cancelled what, and when.' },
    ],
  },
  {
    key: 'platform',
    label: 'Platform',
    items: [
      { key: 'clinics', label: 'Clinics', path: '/platform/clinics', icon: IconBuildingHospital, permission: 'platform.clinics.view', step: 2, description: 'Create clinics and send the admin their invite.' },
      { key: 'plans', label: 'Plans', path: '/platform/plans', icon: IconPackages, permission: 'platform.clinics.view', step: 2, description: 'Subscription plans: price, what each unlocks, user limit.' },
    ],
  },
]

export const ALL_MENU_ITEMS: MenuItem[] = MENU.flatMap((g) => g.items)

/** Menu groups with only the items the user may view; empty groups dropped. */
export function filterMenu(can: (p: Permission) => boolean): MenuGroup[] {
  return MENU.map((g) => ({ ...g, items: g.items.filter((i) => itemPermissions(i).some(can)) })).filter((g) => g.items.length > 0)
}

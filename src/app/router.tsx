import { EyeEstimatePrint, GlassRxPrint } from '@/features/eye/EyePrints'
import { ConsentPrint } from '@/features/privacy/ConsentPrint'
import { IpdPatientPage } from '@/features/ipd/IpdPatientPage'
import { IpdAdmissionPrint, IpdBillPrint, IpdDischargePrint, IpdReportPrint } from '@/features/ipd/IpdPrints'
import { OtCasePage } from '@/features/ot/OtCasePage'
import { OtNotePrint, OtReportPrint } from '@/features/ot/OtPrints'
import { CombinedBillPrint } from '@/features/hospital/CombinedBillPrint'
import { InvoiceDetailPage } from '@/features/credit/CreditPages'
import { PanelInvoicePrint } from '@/features/credit/PanelInvoicePrint'
import { RoomBookingSlip, VisitPassPrint } from '@/features/hospital/IpdDeskPages'
import { CorpsePage } from '@/features/hospital/MortuaryPages'
import { IvfCouplePage } from '@/features/ivf/IvfCouplePage'
import { IvfCyclePage } from '@/features/ivf/IvfCyclePage'
import { IvfConsentPrint, IvfCyclePrint, IvfReportPrint } from '@/features/ivf/IvfPrints'
import { OpticalOrderPrint, OpticalReportPrint } from '@/features/optical/OpticalPrints'
import { OptometryPage } from '@/features/eye/OptometryPage'
import { createBrowserRouter, type RouteObject } from 'react-router-dom'
import type { Permission } from '@/auth/permissions'
import { RequirePermission } from '@/auth/RequirePermission'
import { UpgradePage } from '@/features/plans/UpgradePage'
import { ChangePasswordPage } from '@/features/account/ChangePasswordPage'
import { InvitePage } from '@/features/invite/InvitePage'
import { ResetLinkPage } from '@/features/invite/ResetLinkPage'
import { DemoLoginPage } from '@/features/login/DemoLoginPage'
import { LoginPage } from '@/features/login/LoginPage'
import { MfaChallengePage } from '@/features/login/MfaChallengePage'
import { DepartmentFormPage } from '@/features/masters/DepartmentFormPage'
import { DoctorFormPage } from '@/features/masters/DoctorFormPage'
import { PanelFormPage } from '@/features/masters/PanelFormPage'
import { ScheduleFormPage } from '@/features/masters/ScheduleFormPage'
import { ServiceFormPage } from '@/features/masters/ServiceFormPage'
import { TariffFormPage } from '@/features/masters/TariffFormPage'
import { AccountPage } from '@/features/opd/AccountPage'
import { CheckInRegisterPage } from '@/features/opd/CheckInRegisterPage'
import { EditPatientPage } from '@/features/opd/EditPatientPage'
import { IdentifyEmergencyPatientPage } from '@/features/opd/IdentifyEmergencyPatientPage'
import { PatientDetailPage } from '@/features/opd/PatientDetailPage'
import { RegisterPatientPage } from '@/features/opd/RegisterPatientPage'
import { CreateClinicFormPage } from '@/features/platform/CreateClinicFormPage'
import { EditClinicFormPage } from '@/features/platform/EditClinicFormPage'
import { ConsultationPage } from '@/features/opd/workbench/ConsultationPage'
import { BareLayout } from '@/features/print/PrintLayout'
import { DayEndPrint } from '@/features/print/DayEndPrint'
import { HandoverPrint } from '@/features/print/HandoverPrint'
import { NotePrint } from '@/features/print/NotePrint'
import { FormPrintPage } from '@/features/print/FormPrintPage'
import { ReceiptPrint } from '@/features/print/ReceiptPrint'
import { ReceiptSlipPrint } from '@/features/print/ReceiptSlipPrint'
import { ReportPrint } from '@/features/print/ReportPrint'
import { StatementPrint } from '@/features/print/StatementPrint'
import { ReportViewPage } from '@/features/reports/ReportViewPage'
import { RoleFormPage } from '@/features/roles/RoleFormPage'
import { RxPrint } from '@/features/print/RxPrint'
import { SlipPrint } from '@/features/print/SlipPrint'
import { UhidCardPrint } from '@/features/print/UhidCardPrint'
import { UserFormPage } from '@/features/users/UserFormPage'
import { PharmacyBillPrint } from '@/features/pharmacy/PharmacyBillPrint'
import { PharmacyReportPrint } from '@/features/pharmacy/PharmacyReportPrint'
import { LabLabelsPrint, LabReportListPrint, LabReportPrint } from '@/features/lab/LabPrints'
import { ResultEntryPage } from '@/features/lab/ResultEntryPage'
import { RadReportListPrint, RadReportPrint } from '@/features/radiology/RadPrints'
import { RadReportEntryPage } from '@/features/radiology/RadReportEntryPage'
import { GrnPrint, PurchaseOrderPrint } from '@/features/pharmacy/PurchasePrint'
import { CheckInRedirect } from '@/features/opd/FrontDeskPage'
import { HomeRedirect } from './HomeRedirect'
import { AppLayout } from './layout/AppLayout'
import { ALL_MENU_ITEMS, itemPermissions } from './menu'
import { ComingSoonPage } from './pages/ComingSoonPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { SCREENS } from './screens'

const guarded = (path: string, permission: Permission | Permission[], element: React.ReactNode): RouteObject => ({
  path,
  element: <RequirePermission permission={permission}>{element}</RequirePermission>,
})

/** Every menu item becomes a route guarded by its "view" permission. */
const menuRoute = (fullScreen: boolean) =>
  ALL_MENU_ITEMS.filter((i) => !!i.fullScreen === fullScreen).map((item) => guarded(item.path, itemPermissions(item), SCREENS[item.key] ?? <ComingSoonPage item={item} />))

/** Screens reached from inside a menu screen (detail pages). */
const detailRoutes: RouteObject[] = [
  guarded('/opd/patients/:id', 'opd.registration.view', <PatientDetailPage />),
  guarded(
    '/ipd/patients/:id',
    [
      'ipd.patients.view',
      'ipd.admission.view',
      'ipd.nursing.view',
      'ipd.doctorNotes.view',
      'ipd.billing.view',
      'ipd.medication.view',
      'ipd.discharge.view',
      'ipd.occupancy.view',
      'ot.patients.view',
      'ot.booking.view',
    ],
    <IpdPatientPage />,
  ),
  guarded('/credit/invoices/:id', ['credit.invoices.view', 'credit.settlement.view', 'credit.reports.view'], <InvoiceDetailPage />),
  guarded('/mortuary/:id', ['mortuary.corpses.view', 'mortuary.charges.view'], <CorpsePage />),
  guarded('/ot/cases/:id', ['ot.patients.view', 'ot.flowsheet.view', 'ot.anaesthesia.view', 'ot.notes.view'], <OtCasePage />),
  guarded('/ivf/couples/:id', ['ivf.couples.view', 'ivf.cycles.view', 'ivf.enrolment.view', 'ivf.consents.view'], <IvfCouplePage />),
  guarded('/ivf/cycles/:id', ['ivf.cycles.view', 'ivf.lab.view'], <IvfCyclePage />),
  guarded('/opd/patients/:id/account', 'opd.settlement.view', <AccountPage />),
  guarded('/opd/workbench/:visitId', 'opd.workbench.view', <ConsultationPage />),
  guarded('/eye/workup/:visitId', ['eye.optometry.view', 'eye.optometry.create'], <OptometryPage />),
  guarded('/opd/checkin', 'opd.checkin.view', <CheckInRedirect />),
  guarded('/lab/results/:visitId', 'lab.results.view', <ResultEntryPage />),
  guarded('/radiology/results/:id', 'radiology.results.view', <RadReportEntryPage />),
  { path: '/reports/:key', element: <ReportViewPage /> },
]

/** Stage 7a: Add/Edit forms that used to be modals, now their own routes. */
const formRoutes: RouteObject[] = [
  guarded('/masters/departments/new', 'masters.departments.create', <DepartmentFormPage />),
  guarded('/masters/departments/:id/edit', 'masters.departments.edit', <DepartmentFormPage />),
  guarded('/masters/doctors/new', 'masters.doctors.create', <DoctorFormPage />),
  guarded('/masters/doctors/:id/edit', 'masters.doctors.edit', <DoctorFormPage />),
  guarded('/masters/panels/new', 'masters.panels.create', <PanelFormPage />),
  guarded('/masters/panels/:id/edit', 'masters.panels.edit', <PanelFormPage />),
  guarded('/masters/services/new', 'masters.services.create', <ServiceFormPage />),
  guarded('/masters/services/:id/edit', 'masters.services.edit', <ServiceFormPage />),
  guarded('/masters/services/tariffs/new', 'masters.tariffs.create', <TariffFormPage />),
  guarded('/masters/services/tariffs/:fromId/change', 'masters.tariffs.create', <TariffFormPage />),
  guarded('/masters/schedules/:doctorId/new', 'masters.schedules.create', <ScheduleFormPage />),
  guarded('/masters/schedules/:doctorId/:scheduleId/edit', 'masters.schedules.edit', <ScheduleFormPage />),
  guarded('/admin/users/new', 'admin.users.create', <UserFormPage />),
  guarded('/admin/users/:id/edit', 'admin.users.edit', <UserFormPage />),
  guarded('/admin/roles/new', 'admin.roles.create', <RoleFormPage />),
  guarded('/admin/roles/new/:copyFromId', 'admin.roles.create', <RoleFormPage />),
  guarded('/platform/clinics/new', 'platform.clinics.create', <CreateClinicFormPage />),
  guarded('/platform/clinics/:id/edit', 'platform.clinics.edit', <EditClinicFormPage />),
  // Stage 7-Patients
  guarded('/opd/patients/new', 'opd.registration.create', <RegisterPatientPage />),
  guarded('/opd/patients/:id/edit', 'opd.registration.edit', <EditPatientPage />),
  guarded('/opd/checkin/register', 'opd.registration.create', <CheckInRegisterPage />),
  guarded('/opd/emergency/identify/:tempId', 'opd.emergency.edit', <IdentifyEmergencyPatientPage />),
  // Self-service — any signed-in user, no permission to guard it by.
  { path: '/account/change-password', element: <ChangePasswordPage /> },
  // 18-Dec: where a menu item the plan does not include leads.
  { path: '/upgrade', element: <UpgradePage /> },
]

/** Prints open without the app shell; the toolbar hides on paper. */
const printRoutes: RouteObject[] = [
  guarded('/print/slip/:visitId', 'opd.checkin.print', <SlipPrint />),
  guarded('/print/uhid/:patientId', 'opd.registration.print', <UhidCardPrint />),
  guarded('/print/receipt/:billId', 'opd.billing.print', <ReceiptPrint />),
  guarded('/print/receipt-slip/:receiptId', 'opd.billing.print', <ReceiptSlipPrint />),
  guarded('/print/note/:noteId', 'opd.billing.print', <NotePrint />),
  guarded('/print/form/:responseId', 'opd.forms.print', <FormPrintPage />),
  guarded('/print/rx/:visitId', 'opd.prescription.print', <RxPrint />),
  guarded('/print/consent/:patientId', 'privacy.consents.view', <ConsentPrint />),
  guarded('/print/glass-rx/:visitId', ['eye.glassRx.print', 'eye.glassRx.view', 'optical.prescriptions.print', 'optical.orders.view'], <GlassRxPrint />),
  guarded('/print/optical-order/:id', ['optical.orders.print', 'optical.orders.view'], <OpticalOrderPrint />),
  guarded('/print/optical-report/:key', 'optical.reports.print', <OpticalReportPrint />),
  guarded('/print/ivf-consent/:coupleId/:key', ['ivf.consents.print', 'ivf.consents.view'], <IvfConsentPrint />),
  guarded('/print/ivf-cycle/:id', ['ivf.cycles.print', 'ivf.cycles.view', 'ivf.lab.view'], <IvfCyclePrint />),
  guarded('/print/ivf-report/:key', 'ivf.reports.print', <IvfReportPrint />),
  guarded('/print/ipd-admission/:id', ['ipd.patients.print', 'ipd.admission.view'], <IpdAdmissionPrint />),
  guarded('/print/ipd-bill/:id', ['ipd.patients.print', 'ipd.billing.view'], <IpdBillPrint />),
  guarded('/print/ipd-discharge/:id', ['ipd.discharge.print', 'ipd.patients.print'], <IpdDischargePrint />),
  guarded('/print/room-booking/:id', ['ipd.roomBooking.view', 'ipd.roomBooking.create'], <RoomBookingSlip />),
  guarded('/print/visit-pass/:id', ['ipd.visitPass.view', 'ipd.visitPass.create'], <VisitPassPrint />),
  guarded('/print/panel-invoice/:id', 'credit.invoices.print', <PanelInvoicePrint />),
  guarded('/print/combined-bill', 'opd.billing.print', <CombinedBillPrint />),
  guarded('/print/ot-note/:id', ['ot.notes.print', 'ot.booking.print'], <OtNotePrint />),
  guarded('/print/ot-report/:key', 'ot.reports.print', <OtReportPrint />),
  guarded('/print/ipd-report/:key', 'ipd.reports.print', <IpdReportPrint />),
  guarded('/print/eye-estimate/:id', ['eye.estimates.print', 'eye.estimates.view'], <EyeEstimatePrint />),
  guarded('/print/day-end/:date', 'opd.dayEnd.print', <DayEndPrint />),
  guarded('/print/statement/:patientId', 'opd.settlement.view', <StatementPrint />),
  // Each report checks its own permission.
  { path: '/print/report/:key', element: <ReportPrint /> },
  guarded('/print/pharmacy/:billId', ['pharmacy.issue.print', 'opd.billing.print'], <PharmacyBillPrint />),
  guarded('/print/pharmacy-report/:key', 'pharmacy.reports.print', <PharmacyReportPrint />),
  guarded('/print/purchase-order/:id', ['pharmacy.purchaseOrders.print', 'pharmacy.purchaseOrders.view'], <PurchaseOrderPrint />),
  guarded('/print/grn/:id', ['pharmacy.stock.view', 'pharmacy.stock.create'], <GrnPrint />),
  guarded('/print/lab-labels', ['lab.collection.print', 'lab.collection.create', 'lab.receiving.view'], <LabLabelsPrint />),
  guarded('/print/lab-report/:visitId', ['lab.results.print', 'lab.dispatch.view', 'opd.workbench.view', 'opd.registration.view', 'opd.emergency.view', 'ipd.investigations.view'], <LabReportPrint />),
  guarded('/print/lab-report-list/:key', 'lab.reports.print', <LabReportListPrint />),
  guarded(
    '/print/rad-report/:id',
    ['radiology.results.print', 'radiology.results.view', 'radiology.dispatch.view', 'opd.workbench.view', 'opd.registration.view', 'opd.emergency.view', 'ipd.investigations.view'],
    <RadReportPrint />,
  ),
  guarded('/print/rad-report-list/:key', 'radiology.reports.print', <RadReportListPrint />),
  guarded('/print/handover/:closingId', ['opd.dayEnd.create', 'opd.dayEnd.print'], <HandoverPrint />),
]

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/login/demo', element: <DemoLoginPage /> },
  { path: '/login/mfa', element: <MfaChallengePage /> },
  { path: '/invite/:token', element: <InvitePage /> },
  { path: '/reset/:token', element: <ResetLinkPage /> },
  { element: <BareLayout />, children: [...menuRoute(true), ...printRoutes] },
  {
    path: '/',
    element: <AppLayout />,
    children: [{ index: true, element: <HomeRedirect /> }, ...menuRoute(false), ...detailRoutes, ...formRoutes, { path: '*', element: <NotFoundPage /> }],
  },
]

export const router = createBrowserRouter(routes)

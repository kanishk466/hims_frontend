import { CounsellingPage } from '@/features/eye/CounsellingPage'
import { RevenueGuardPage } from '@/features/revenue/RevenueGuardPage'
import { PrivacyPage } from '@/features/privacy/PrivacyPage'
import { BulkSettlementPage, GenerateInvoicePage, InvoicesPage, PanelAdvancePage, ReceivablesPage, SettlementsPage } from '@/features/credit/CreditPages'
import { AdmissionOrdersPage, DischargeTrackerPage, IpdToolsPage, RoomBookingPage } from '@/features/hospital/IpdDeskPages'
import { FreezersPage, MortuaryPage } from '@/features/hospital/MortuaryPages'
import { TicketDeskPage, TicketsPage } from '@/features/hospital/TicketingPages'
import { TransportDeskPage, TransportPaymentPage, TransportRequestsPage, VehiclesPage } from '@/features/hospital/TransportPages'
import { IpdAdmitPage } from '@/features/ipd/IpdAdmitPage'
import { IpdIndentsPage, IpdOccupancyPage, IpdReportsPage } from '@/features/ipd/IpdListPages'
import { IpdReturnsPage, IpdSalesPage } from '@/features/ipd/IpdReturns'
import { CssdDeskPage, CssdRequestsPage, CssdSetsPage } from '@/features/ot/CssdPages'
import { CircularsPage, LandlinePage } from '@/features/ot/MessagingPages'
import { OtBoardPage } from '@/features/ot/OtBoardPage'
import { OtBookingPage } from '@/features/ot/OtBookingPage'
import { OtMasterPage } from '@/features/ot/OtMasterPage'
import { OtPatientsPage } from '@/features/ot/OtPatientsPage'
import { OtReportsPage } from '@/features/ot/OtReportsPage'
import { IpdPatientsPage } from '@/features/ipd/IpdPatientsPage'
import { IvfCouplesPage } from '@/features/ivf/IvfCouplesPage'
import { IvfCryoPage, IvfCyclesPage, IvfPackagesPage, IvfReportsPage } from '@/features/ivf/IvfListPages'
import { OpticalBookingPage } from '@/features/optical/OpticalBookingPage'
import { OpticalOrdersPage } from '@/features/optical/OpticalOrdersPage'
import { OpticalPrescriptionsPage } from '@/features/optical/OpticalPrescriptionsPage'
import { OpticalReportsPage } from '@/features/optical/OpticalReportsPage'
import { OpticalReturnsPage } from '@/features/optical/OpticalReturnsPage'
import { OpticalRequisitionsPage, OpticalStockPage, OpticalStockTakePage } from '@/features/optical/OpticalStockPages'
import { EyeWorksheetPage } from '@/features/eye/EyeWorksheetPage'
import { SurgeryPackagesPage } from '@/features/eye/SurgeryPackagesPage'
import type { ReactNode } from 'react'
import { AuditPage } from '@/features/audit/AuditPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { DepartmentsPage } from '@/features/masters/DepartmentsPage'
import { DoctorsPage } from '@/features/masters/DoctorsPage'
import { DrugsPage } from '@/features/masters/DrugsPage'
import { PanelsPage } from '@/features/masters/PanelsPage'
import { SchedulesPage } from '@/features/masters/SchedulesPage'
import { ServicesPage } from '@/features/masters/ServicesPage'
import { ValueListsPage } from '@/features/masters/ValueListsPage'
import { FrontDeskPage } from '@/features/opd/FrontDeskPage'
import { ApprovalsInboxPage } from '@/features/opd/ApprovalsInboxPage'
import { BillingPage } from '@/features/opd/BillingPage'
import { AdvancePage } from '@/features/opd/AdvancePage'
import { RegisterPatientPage } from '@/features/opd/RegisterPatientPage'
import { ReceiptReprintPage } from '@/features/opd/ReceiptReprintPage'
import { DayEndPage } from '@/features/dayEnd/DayEndPage'
import { ReportsPage } from '@/features/reports/ReportsPage'
import { EmergencyPage } from '@/features/opd/EmergencyPage'
import { CasualtyListPage } from '@/features/opd/CasualtyListPage'
import { RoomMasterPage } from '@/features/masters/RoomMasterPage'
import { PatientsPage } from '@/features/opd/PatientsPage'
import { QueuePage } from '@/features/opd/QueuePage'
import { TvPage } from '@/features/opd/TvPage'
import { VitalsPage } from '@/features/opd/VitalsPage'
import { WorkbenchPage } from '@/features/opd/workbench/WorkbenchPage'
import { ClinicsPage } from '@/features/platform/ClinicsPage'
import { PlansPage } from '@/features/plans/PlansPage'
import { RolesPage } from '@/features/roles/RolesPage'
import { SetupWizardPage } from '@/features/setup/SetupWizardPage'
import { UsersPage } from '@/features/users/UsersPage'
import { ConsumePage } from '@/features/pharmacy/ConsumePage'
import { DeptIssuePage } from '@/features/pharmacy/DeptIssuePage'
import { PatientIssuePage } from '@/features/pharmacy/PatientIssuePage'
import { PharmacyReportsPage } from '@/features/pharmacy/PharmacyReportsPage'
import { DispatchPage } from '@/features/lab/DispatchPage'
import { AcceptancePage } from '@/features/radiology/AcceptancePage'
import { RadDispatchPage } from '@/features/radiology/RadDispatchPage'
import { RadReportsPage } from '@/features/radiology/RadReportsPage'
import { RadResultsPage } from '@/features/radiology/RadResultsPage'
import { RadTemplatesPage } from '@/features/radiology/RadTemplatesPage'
import { RadTestsPage } from '@/features/radiology/RadTestsPage'
import { LabParametersPage } from '@/features/lab/LabParametersPage'
import { LabReportsPage } from '@/features/lab/LabReportsPage'
import { LabTestsPage } from '@/features/lab/LabTestsPage'
import { ResultsPage } from '@/features/lab/ResultsPage'
import { SampleCollectionPage } from '@/features/lab/SampleCollectionPage'
import { SampleReceivingPage } from '@/features/lab/SampleReceivingPage'
import { RequisitionsPage } from '@/features/pharmacy/RequisitionsPage'
import { ReturnsPage } from '@/features/pharmacy/ReturnsPage'
import { SalesPage } from '@/features/pharmacy/SalesPage'
import { StockEntryPage } from '@/features/pharmacy/StockEntryPage'
import { StockPage } from '@/features/pharmacy/StockPage'
import { GenericsPage, ManufacturersPage, SuppliersPage } from '@/features/pharmacy/SuppliersPage'
import { PurchaseOrdersPage } from '@/features/pharmacy/PurchaseOrdersPage'
import { PurchaseRequestsPage } from '@/features/pharmacy/PurchaseRequestsPage'
import { StockTakePage } from '@/features/pharmacy/StockTakePage'
import { CultureBenchPage } from '@/features/lab/CultureBenchPage'
import { MicroMasterPage } from '@/features/lab/MicroMasterPage'

/**
 * Real screens, keyed by menu item key. Menu items without an entry here show
 * the "Coming in step N" placeholder.
 */
export const SCREENS: Record<string, ReactNode> = {
  dashboard: <DashboardPage />,
  revenueGuard: <RevenueGuardPage />,
  privacy: <PrivacyPage />,
  clinics: <ClinicsPage />,
  plans: <PlansPage />,
  setup: <SetupWizardPage />,
  users: <UsersPage />,
  roles: <RolesPage />,
  audit: <AuditPage />,
  departments: <DepartmentsPage />,
  doctors: <DoctorsPage />,
  schedules: <SchedulesPage />,
  services: <ServicesPage />,
  panels: <PanelsPage />,
  drugs: <DrugsPage />,
  valueLists: <ValueListsPage />,
  patients: <PatientsPage />,
  appointments: <FrontDeskPage />,
  registration: <RegisterPatientPage />,
  advanceDeposit: <AdvancePage mode="deposit" />,
  advanceRefund: <AdvancePage mode="refund" />,
  queue: <QueuePage />,
  tv: <TvPage />,
  billing: <BillingPage />,
  approvals: <ApprovalsInboxPage />,
  receipts: <ReceiptReprintPage />,
  vitals: <VitalsPage />,
  emergency: <EmergencyPage />,
  casualty: <CasualtyListPage />,
  beds: <RoomMasterPage />,
  dayEnd: <DayEndPage />,
  reports: <ReportsPage />,
  workbench: <WorkbenchPage />,
  pharmacyIssue: <PatientIssuePage />,
  pharmacySales: <SalesPage />,
  pharmacyReturns: <ReturnsPage />,
  stockEntry: <StockEntryPage />,
  stock: <StockPage />,
  requisitions: <RequisitionsPage />,
  deptIssue: <DeptIssuePage />,
  consume: <ConsumePage />,
  pharmacyReports: <PharmacyReportsPage />,
  generics: <GenericsPage />,
  suppliers: <SuppliersPage />,
  manufacturers: <ManufacturersPage />,
  purchaseRequests: <PurchaseRequestsPage />,
  purchaseOrders: <PurchaseOrdersPage />,
  stockTake: <StockTakePage />,
  labCollection: <SampleCollectionPage />,
  labReceiving: <SampleReceivingPage />,
  labResults: <ResultsPage />,
  labDispatch: <DispatchPage />,
  labReports: <LabReportsPage />,
  labTests: <LabTestsPage />,
  labParameters: <LabParametersPage />,
  labCulture: <CultureBenchPage />,
  microMaster: <MicroMasterPage />,
  radAcceptance: <AcceptancePage />,
  eyeWorksheet: <EyeWorksheetPage />,
  eyeCounselling: <CounsellingPage />,
  opticalBooking: <OpticalBookingPage />,
  opticalOrders: <OpticalOrdersPage />,
  opticalReturns: <OpticalReturnsPage />,
  opticalRx: <OpticalPrescriptionsPage />,
  opticalStock: <OpticalStockPage />,
  opticalStockTake: <OpticalStockTakePage />,
  opticalRequisitions: <OpticalRequisitionsPage />,
  opticalReports: <OpticalReportsPage />,
  ivfCouples: <IvfCouplesPage />,
  ivfCycles: <IvfCyclesPage />,
  ivfCryo: <IvfCryoPage />,
  ivfReports: <IvfReportsPage />,
  ipdAdmission: <IpdAdmitPage />,
  ipdPatients: <IpdPatientsPage />,
  ipdOccupancy: <IpdOccupancyPage />,
  ipdSales: <IpdSalesPage />,
  ipdReturns: <IpdReturnsPage />,
  creditGenerate: <GenerateInvoicePage />,
  creditInvoices: <InvoicesPage />,
  creditBulk: <BulkSettlementPage />,
  creditSettled: <SettlementsPage />,
  creditAdvance: <PanelAdvancePage />,
  creditReceivables: <ReceivablesPage />,
  ipdRoomBooking: <RoomBookingPage />,
  ipdTracker: <DischargeTrackerPage />,
  ipdOrders: <AdmissionOrdersPage />,
  ipdTools: <IpdToolsPage />,
  tickets: <TicketsPage />,
  ticketDesk: <TicketDeskPage />,
  transportRequests: <TransportRequestsPage />,
  transportDesk: <TransportDeskPage />,
  transportPayment: <TransportPaymentPage />,
  vehicles: <VehiclesPage />,
  mortuary: <MortuaryPage />,
  freezers: <FreezersPage />,
  otBooking: <OtBookingPage />,
  otPatients: <OtPatientsPage />,
  otBoard: <OtBoardPage />,
  otReports: <OtReportsPage />,
  otMaster: <OtMasterPage />,
  cssdRequests: <CssdRequestsPage />,
  cssdDesk: <CssdDeskPage />,
  cssdSets: <CssdSetsPage />,
  circulars: <CircularsPage />,
  landline: <LandlinePage />,
  ipdReports: <IpdReportsPage />,
  ipdIndents: <IpdIndentsPage />,
  ivfPackages: <IvfPackagesPage />,
  surgeryPackages: <SurgeryPackagesPage />,
  radResults: <RadResultsPage />,
  radDispatch: <RadDispatchPage />,
  radReports: <RadReportsPage />,
  radTests: <RadTestsPage />,
  radTemplates: <RadTemplatesPage />,
}

export const READY_SCREENS = new Set(Object.keys(SCREENS))

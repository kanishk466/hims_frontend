/** Subscription plans (18-Dec): mirrors the server's plans/plan-features.ts. */
export interface PlanFeatureInfo {
  key: string
  label: string
}

export interface PlanInfo {
  key: string
  name: string
  description: string
  /** List price per facility per month, GST extra; 0 = custom / free. */
  pricePaise: number
  features: string[]
  maxUsers: number | null
  sortOrder: number
  active: boolean
}

export interface PlansCatalogue {
  plans: PlanInfo[]
  features: PlanFeatureInfo[]
}

export interface PlanInput {
  name: string
  description: string
  pricePaise: number
  features: string[]
  maxUsers: number | null
  active: boolean
}

/** Permission prefixes each feature unlocks (same as the server), to say which feature a locked screen needs. */
export const FEATURE_PREFIXES: Record<string, string[]> = {
  emergency: ['opd.emergency.'],
  pharmacy: ['pharmacy.', 'masters.drugs.', 'masters.suppliers.', 'masters.manufacturers.'],
  lab: ['lab.', 'masters.labTests.'],
  radiology: ['radiology.', 'masters.radTests.'],
  advancedReports: [
    'reports.mdDashboard.',
    'reports.doctorRevenue.',
    'reports.waitingTime.',
    'reports.discounts.',
    'reports.diagnoses.',
    'reports.billCollectionDetail.',
    'reports.panelDues.',
    'reports.advanceUtilization.',
    'reports.creditDebitNotes.',
    'reports.refundDetails.',
  ],
  labMachine: [],
}

export const featureOfPermission = (p: string): string | null => Object.entries(FEATURE_PREFIXES).find(([, pre]) => pre.some((x) => p.startsWith(x)))?.[0] ?? null

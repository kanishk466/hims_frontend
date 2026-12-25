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
  /** 19-Dec: days the clinic keeps working fully after its end date (then read-only). */
  graceDays?: number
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
  graceDays?: number
  active: boolean
}

/** 19-Dec (subscription phase 2): where a clinic stands in its paid period; mirrors plans/plan-state.ts. */
export type PlanState = 'active' | 'expiring' | 'grace' | 'readOnly'

export interface PlanStatus {
  state: PlanState
  expiresAt: string | null
  graceEndsAt: string | null
  /** Days to the end date (active/expiring) or to the end of grace (grace); 0 when read-only; null with no end date. */
  daysLeft: number | null
}

export const PAYMENT_MODES = ['UPI', 'Bank transfer', 'Cheque', 'Cash', 'Card', 'Online'] as const

export interface RenewInput {
  months: number
  plan?: string
  amountPaise: number
  mode: string
  reference: string
  note: string
}

export interface PlanRenewal {
  id: string
  plan: string
  months: number
  amountPaise: number
  mode: string
  reference: string
  note: string
  previousExpiresAt: string | null
  expiresAt: string
  recordedBy: string
  createdAt: string
}

/** Same rule as the server: a paid period of `months` more, from the end date or today if that has passed. */
export function renewedUntil(current: string | null, months: number, now = new Date()): Date {
  const cur = current ? new Date(current) : null
  const from = cur && cur > now ? cur : new Date(now)
  const to = new Date(from)
  to.setMonth(to.getMonth() + months)
  if (to.getDate() !== from.getDate()) to.setDate(0)
  return to
}

/** YYYY-MM-DD of an ISO time, in India (the Platform end-date field). */
export const isoDayIndia = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)

/** Permission prefixes each feature unlocks (same as the server), to say which feature a locked screen needs. */
export const FEATURE_PREFIXES: Record<string, string[]> = {
  emergency: ['opd.emergency.'],
  pharmacy: ['pharmacy.', 'masters.drugs.', 'masters.suppliers.', 'masters.manufacturers.'],
  lab: ['lab.', 'masters.labTests.'],
  radiology: ['radiology.', 'masters.radTests.'],
  eye: ['eye.', 'masters.surgeryPackages.', 'optical.'],
  ivf: ['ivf.', 'masters.ivfPackages.'],
  ipd: ['ipd.'],
  ot: ['ot.', 'cssd.'],
  hospitalServices: ['transport.', 'mortuary.'],
  creditControl: ['credit.'],
  revenueGuard: ['revenue.'],
  privacy: ['privacy.'],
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

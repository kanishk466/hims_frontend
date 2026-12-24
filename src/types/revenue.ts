/** Revenue guard (23-Dec): mirrors the server's revenue module. */
export type RevenueKind = 'leak' | 'due' | 'review'
export type FindingStatus = 'open' | 'fixed' | 'ok'

export interface FindingLink {
  kind: 'billing' | 'ipd' | 'ot' | 'bill' | 'pharmacy' | 'credit'
  id: string
  visitId?: string
}

export interface Finding {
  id: string
  rule: string
  ruleLabel: string
  kind: RevenueKind
  refDate: string
  patientId: string | null
  patientName: string
  uhid: string | null
  title: string
  detail: string
  amountPaise: number
  link: FindingLink | null
  status: FindingStatus
  firstSeenAt: string
  lastSeenAt: string
  closedAt: string | null
  recoveredPaise: number
  okByName: string | null
  okReason: string | null
}

export interface RuleInfo {
  rule: string
  label: string
  kind: RevenueKind
  description: string
  windowed: boolean
  muted: boolean
}

export interface RevenueSettings {
  mutedRules: string[]
  discountPercent: number
  refundPaise: number
}

export interface RevenueOverview {
  lastRunAt: string | null
  lastRunByName: string | null
  kinds: Record<RevenueKind, { count: number; amountPaise: number }>
  byRule: { rule: string; label: string; kind: RevenueKind; count: number; amountPaise: number }[]
  thisMonth: { fixed: number; recoveredPaise: number }
  settings: RevenueSettings
  rules: RuleInfo[]
  windowDays: number
}

export interface RunResult extends RevenueOverview {
  opened: number
  fixed: number
  recoveredPaise: number
}

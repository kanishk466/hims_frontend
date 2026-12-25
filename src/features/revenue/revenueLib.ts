import type { Finding, RevenueKind } from '@/types/revenue'

export const KIND_LABELS: Record<RevenueKind, string> = { leak: 'Not billed', due: 'Not collected', review: 'To review' }

/** Where "Fix" opens, and what it says. */
export function fixLink(f: Finding): { to: string; label: string } | null {
  const l = f.link
  if (!l) return null
  switch (l.kind) {
    case 'billing':
      return { to: `/opd/billing?visit=${l.id}`, label: 'Bill it' }
    case 'bill':
      return l.visitId ? { to: `/opd/billing?visit=${l.visitId}${f.kind === 'due' ? `&pay=${l.id}` : ''}`, label: f.kind === 'due' ? 'Collect' : 'Open bill' } : null
    case 'pharmacy':
      return { to: '/pharmacy/sales', label: f.kind === 'due' ? 'Collect' : 'Open sales' }
    case 'ipd':
      return { to: `/ipd/patients/${l.id}`, label: f.kind === 'leak' ? 'Open running bill' : 'Open patient' }
    case 'ot':
      return { to: `/ot/cases/${l.id}`, label: 'Open OT case' }
    case 'credit':
      return { to: '/credit/generate', label: 'Invoice it' }
  }
}

import { todayIST } from '@/lib/dates'
import type { PatientPanel } from '@/types/opd'

interface WithPanels {
  panelId?: string | null
  panelCardNo?: string | null
  panelPolicyNo?: string | null
  panelCardName?: string | null
  panelCardExpiry?: string | null
  otherPanels?: PatientPanel[]
}

/** Multiple panels (17-Dec): every panel of a patient, the default first, with its card. */
export function patientPanels(p: WithPanels | null | undefined): (PatientPanel & { isDefault: boolean })[] {
  if (!p?.panelId) return []
  return [
    { panelId: p.panelId, cardNo: p.panelCardNo ?? '', policyNo: p.panelPolicyNo ?? undefined, cardName: p.panelCardName ?? undefined, cardExpiry: p.panelCardExpiry ?? null, isDefault: true },
    ...(p.otherPanels ?? []).map((x) => ({ ...x, isDefault: false })),
  ]
}

/** The card the patient holds with this panel, if it is one of theirs. */
export const patientPanelCard = (p: WithPanels | null | undefined, panelId: string | null | undefined) => (panelId ? (patientPanels(p).find((x) => x.panelId === panelId) ?? null) : null)

/** Shown under a payer picker: is this one of the patient's panels? */
export function patientPanelNote(p: WithPanels | null | undefined, panelId: string | null | undefined): string | undefined {
  const c = patientPanelCard(p, panelId)
  if (!c) return undefined
  const expired = c.cardExpiry && c.cardExpiry < todayIST()
  return `${c.isDefault ? 'The patient’s default panel' : 'One of the patient’s panels'}${c.cardNo ? ` · card ${c.cardNo}` : ''}${expired ? ' · card expired' : ''}`
}

/** A payer picker: the patient's own panels first (with their card), then cash and every other active panel. */
export function payerOptions(panels: readonly { id: string; name: string; active?: boolean }[] | undefined, p: WithPanels | null | undefined, selected?: string | null) {
  const mine = patientPanels(p)
  const byId = new Map((panels ?? []).map((x) => [x.id, x]))
  const own = mine
    .filter((x) => byId.has(x.panelId))
    .map((x) => ({ value: x.panelId, label: `${byId.get(x.panelId)!.name}${x.cardNo ? ` · card ${x.cardNo}` : ''}${x.isDefault ? ' (default)' : ''}` }))
  const rest = (panels ?? []).filter((x) => (x.active !== false || x.id === selected) && !mine.some((m) => m.panelId === x.id)).map((x) => ({ value: x.id, label: x.name }))
  const cash = { value: 'cash', label: 'Cash (self-pay)' }
  return own.length
    ? [
        { group: 'Patient’s panels', items: own },
        { group: 'Other', items: [cash, ...rest] },
      ]
    : [cash, ...rest]
}

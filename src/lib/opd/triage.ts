import type { VisitSearch } from '@/api/visits'
import { todayIST } from '@/lib/dates'
import type { TriageCode, VitalsExtra } from '@/types/opd'

/** Client change (28-Nov): triage codes on the vitals screen. */
export const TRIAGE_LABEL: Record<TriageCode, string> = { red: 'Red: emergency', yellow: 'Yellow: priority', green: 'Green: non-urgent' }
export const TRIAGE_COLOR: Record<TriageCode, string> = { red: 'red', yellow: 'yellow', green: 'green' }

/** The suggested code: any danger sign → red, any high-risk sign → yellow, else green. */
export function suggestTriage(x: Pick<VitalsExtra, 'dangerSigns' | 'highRiskSigns'> | null | undefined): { code: TriageCode; why: string } {
  if (x?.dangerSigns?.length) return { code: 'red', why: 'a danger sign is ticked' }
  if (x?.highRiskSigns?.length) return { code: 'yellow', why: 'a high-risk sign is ticked' }
  return { code: 'green', why: 'no danger or high-risk sign' }
}

/** Filters for today only, plus any defaults a screen wants. */
export const todayFilters = (extra: Partial<VisitSearch> = {}): VisitSearch => ({ from: todayIST(), to: todayIST(), ...extra })

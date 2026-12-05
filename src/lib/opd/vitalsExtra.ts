/** Labels for the vitals that are not plain numbers (Doctor Module doc, Physical Examination). */
import { formatDmy } from '@/lib/forms/render'
import type { VitalsExtra } from '@/types/opd'
import { TRIAGE_LABEL } from './triage'

export const MUAC_LABELS: Record<NonNullable<VitalsExtra['muac']>, string> = {
  red: 'Red: under 11.5 cm (severe)',
  yellow: 'Yellow: 11.5–12.5 cm (moderate)',
  green: 'Green: over 12.5 cm (normal)',
}

export const DANGER_SIGN_LABELS: Record<NonNullable<VitalsExtra['dangerSigns']>[number], string> = {
  unableToDrink: 'Unable to drink or breastfeed',
  vomitsEverything: 'Vomits everything',
  hadConvulsions: 'Had convulsions in this illness',
  lethargicOrUnconscious: 'Lethargic or unconscious',
  convulsingNow: 'Convulsing now',
}

export const HIGH_RISK_SIGN_LABELS: Record<NonNullable<VitalsExtra['highRiskSigns']>[number], string> = {
  abnormalAvpu: 'Abnormal AVPU',
  stridorOrUnableToSwallow: 'Stridor (voice change) or unable to swallow',
  heartRateAbnormal: 'Heart rate under 55 or over 130 (adult)',
  temperatureAbnormal: 'Temperature over 39 °C or under 36 °C',
  respiratoryDistress: 'Respiratory distress (grunting, retractions, cyanosis in a child)',
  vomitsCannotDrink: 'Vomits everything, cannot drink or feed',
}

const yesNo = (b: boolean) => (b ? 'Yes' : 'No')

/**
 * The extra readings as [label, value] pairs, in the doc's order, leaving out anything not
 * recorded. Used on the workbench, the vitals summary and the prescription print.
 */
export function vitalsExtraItems(x: VitalsExtra | null | undefined): [string, string][] {
  if (!x) return []
  const out: [string, string][] = []
  if (x.triage) out.push(['Triage', TRIAGE_LABEL[x.triage]])
  if (x.gcs != null) out.push(['GCS', `${x.gcs}/15`])
  if (x.muac) out.push(['MUAC', MUAC_LABELS[x.muac]])
  if (x.bloodGroup) out.push(['Blood group', x.bloodGroup])
  if (x.dangerSigns?.length) out.push(['Danger signs', x.dangerSigns.map((d) => DANGER_SIGN_LABELS[d]).join(', ')])
  if (x.highRiskSigns?.length) out.push(['High-risk signs', x.highRiskSigns.map((d) => HIGH_RISK_SIGN_LABELS[d]).join(', ')])
  if (x.alcohol != null) out.push(['Alcohol', yesNo(x.alcohol)])
  if (x.smoking != null) out.push(['Smoking', yesNo(x.smoking)])
  if (x.lmpUnknown) out.push(['LMP', 'Unknown'])
  else if (x.lmp) out.push(['LMP', formatDmy(x.lmp)])
  if (x.pregnant) out.push(['Pregnant', `${x.pregnant === 'yes' ? 'Yes' : 'No'}${x.pregnancyBasis ? ` (${x.pregnancyBasis})` : ''}`])
  if (x.vaccination) out.push(['Vaccination up to date', `${x.vaccination === 'unknown' ? 'Unknown' : yesNo(x.vaccination === 'yes')}${x.vaccinationNote ? ` · ${x.vaccinationNote}` : ''}`])
  return out
}

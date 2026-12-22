/**
 * OT (22-Dec): the questions on the OT's paper forms, as in the OT manual. Answers are kept by
 * key on the booking (the server stores whatever keys come, so a form can grow without a
 * migration).
 */
export type FieldType = 'text' | 'textarea' | 'yesno' | 'choice' | 'check' | 'time'
export interface FieldSpec {
  key: string
  label: string
  type: FieldType
  options?: { value: string; label: string }[]
  /** Shown only when another answer has this value. */
  showIf?: { key: string; value: string | boolean }
  span?: number
}
export interface SectionSpec {
  title: string
  fields: FieldSpec[]
}

const yn = (key: string, label: string): FieldSpec => ({ key, label, type: 'yesno' })
const t = (key: string, label: string, span?: number): FieldSpec => ({ key, label, type: 'text', ...(span ? { span } : {}) })
const ta = (key: string, label: string): FieldSpec => ({ key, label, type: 'textarea', span: 3 })
const ck = (key: string, label: string): FieldSpec => ({ key, label, type: 'check' })
const tm = (key: string, label: string): FieldSpec => ({ key, label, type: 'time' })
const ch = (key: string, label: string, opts: string[] | { value: string; label: string }[]): FieldSpec => ({
  key,
  label,
  type: 'choice',
  options: opts.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)),
})
const YNNA = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'na', label: 'Not applicable' },
]

/** Pre-operative checklist: each line has a value, then the ward's and the OT's yes/no and comment. */
export const PRE_OP_CHECKLIST: { title: string; items: { key: string; label: string; valueField?: boolean }[] }[] = [
  {
    title: 'A. General',
    items: [
      { key: 'npoSince', label: 'NPO since', valueField: true },
      { key: 'idBand', label: 'Identification band' },
      { key: 'theatreGown', label: 'Theatre gown' },
      { key: 'allergies', label: 'Known allergies (if yes, indicate in comment)' },
      { key: 'personalEffects', label: 'Personal effects removed' },
      { key: 'dentures', label: 'Dentures removed' },
    ],
  },
  {
    title: 'B. Specific',
    items: [
      { key: 'ivDrip', label: 'Intravenous drip' },
      { key: 'skinPrep', label: 'Skin preparation' },
      { key: 'ngTube', label: 'Nasogastric tube (if ordered)' },
      { key: 'bowelPrep', label: 'Bowel prep (if ordered)' },
      { key: 'urinaryCatheter', label: 'Urinary catheter (if ordered)' },
      { key: 'bladderEmptied', label: 'Bladder emptied (if no catheter in situ)' },
      { key: 'premedication', label: 'Premedication ordered', valueField: true },
      { key: 'patientRecord', label: 'Patient record' },
      { key: 'consentForm', label: 'Consent form' },
      { key: 'chartsAvailable', label: 'Charts available' },
      { key: 'patientAdmitted', label: 'Patient admitted' },
      { key: 'latestVitals', label: 'Latest vital signs' },
      { key: 'bp', label: 'BP', valueField: true },
      { key: 'pr', label: 'PR', valueField: true },
      { key: 'temp', label: 'Temp.', valueField: true },
      { key: 'sat', label: 'SpO₂', valueField: true },
      { key: 'resp', label: 'Resp.', valueField: true },
      { key: 'weight', label: 'Weight in kg', valueField: true },
      { key: 'lmp', label: 'L.M.P. for a female patient', valueField: true },
    ],
  },
  {
    title: 'C. Labs',
    items: [
      { key: 'lastHb', label: 'Last Hb', valueField: true },
      { key: 'bloodOrdered', label: 'Blood ordered', valueField: true },
      { key: 'otherLab', label: 'Other lab test', valueField: true },
      { key: 'na', label: 'Na+', valueField: true },
      { key: 'k', label: 'K+', valueField: true },
      { key: 'creatinine', label: 'Creatinine', valueField: true },
    ],
  },
  {
    title: 'D. Non-specific',
    items: [
      { key: 'alcohol', label: 'Chronic alcohol intake' },
      { key: 'smoker', label: 'Chronic smoker' },
      { key: 'medication', label: 'Medication (if yes, indicate in comment)' },
      { key: 'antibiotics', label: 'Antibiotics' },
      { key: 'antihypertensive', label: 'Anti-hypertensive therapy' },
      { key: 'anticoagulant', label: 'Anticoagulant therapy' },
      { key: 'insulin', label: 'Insulin / oral hypoglycaemic' },
    ],
  },
]

/** WHO surgical safety checklist: sign in, time out, sign out. */
export const SAFETY_CHECKLIST: SectionSpec[] = [
  {
    title: 'Sign in — A. In the pre-op area, before shifting the patient to the OR (review with the patient and the case file)',
    fields: [
      ck('a1', 'Patient identification (name, age, IPD, ID band)'),
      ck('a2', 'Surgical procedure to be performed'),
      ck('a3', 'Site / side of the surgical procedure, with marking'),
      ck('a4', 'Consent forms (surgery, anaesthesia) complete and signed'),
      ck('a5', 'Known allergies'),
      ck('a6', 'Airway assessed for difficulty'),
      t('aSign', 'Anaesthetist / surgeon (in case of LA) sign', 2),
    ],
  },
  {
    title: 'Sign in — B. In the pre-op area / in the OR, before induction (anaesthesia review)',
    fields: [
      yn('b1', 'Is patient identification reconfirmed?'),
      yn('b2', 'Any anaesthesia equipment issues or concerns?'),
      yn('b3', 'Anaesthesia safety check completed'),
      ch('b4', 'Risk of blood loss > 500 ml (7 ml/kg in children)', [
        { value: 'no', label: 'No' },
        { value: 'yes', label: 'Yes' },
      ]),
      ch('b5', 'Two IVs / central access and fluids planned', [
        { value: 'na', label: 'NA' },
        { value: 'yes', label: 'Yes' },
      ]),
      ch('b6', 'Blood products arranged', [
        { value: 'na', label: 'NA' },
        { value: 'yes', label: 'Yes' },
      ]),
      ch('b7', 'In case of a difficult airway, equipment / assistance available', YNNA),
      tm('wheeledIn', 'Time patient wheeled in OR'),
      t('anaesthetist', 'Anaesthetist'),
    ],
  },
  {
    title: 'Time out (operating room) — C. Before skin incision (safety pause)',
    fields: [
      yn('c1', 'Does everyone know each other? (if no, introduce name, role)'),
      yn('c2', "Surgeon reviews with the team: what is the patient's name?"),
      t('c3', 'Name of the procedure planned', 2),
      yn('c4', 'Is the correct site prepared and draped?'),
      t('c5', 'Expected duration of surgery'),
      ch('c6', 'Anything unique or non-routine about this surgery?', [
        { value: 'routine', label: 'Routine' },
        { value: 'nonRoutine', label: 'Non-routine / any issues' },
      ]),
      ch('c7', 'Implants or special equipment required', [
        { value: 'na', label: 'NA' },
        { value: 'yes', label: 'Yes' },
      ]),
      ch('c8', 'Is essential imaging displayed?', [
        { value: 'yes', label: 'Yes' },
        { value: 'na', label: 'Not applicable' },
      ]),
      ch('c9', 'Antibiotic prophylaxis given within the last 15–60 minutes (90–120 for vancomycin)?', YNNA),
      t('c9drug', 'Drug name'),
      tm('c9time', 'Time of administration'),
      ch('c10', 'Anything unique or non-routine about anaesthesia administration?', [
        { value: 'no', label: 'No' },
        { value: 'yes', label: 'Yes' },
      ]),
      { key: 'c10note', label: 'If yes', type: 'text', showIf: { key: 'c10', value: 'yes' } },
      yn('c11', 'Nursing team: has sterility been confirmed?'),
      tm('incisionTime', 'Incision time'),
      t('circulatingNurse', 'Circulating nurse'),
    ],
  },
  {
    title: 'Sign out (operating room) — D. Before the patient leaves the operating room',
    fields: [
      ch('d1', 'Nurse reviews with the team: instrument, sponge, swab and needle counts are correct', YNNA),
      t('d2', 'Name of the actual procedure performed', 2),
      ck('d3', 'Specimen labelling read back (patient name and UHID / IPD)'),
      t('d4', 'Estimated blood loss (ml)'),
      yn('d5', 'Complication'),
      { key: 'd5note', label: 'Complication details', type: 'text', showIf: { key: 'd5', value: 'yes' } },
      ch('d6', 'Any special precaution in post-operative patient management?', [
        { value: 'no', label: 'No' },
        { value: 'yes', label: 'Yes' },
      ]),
      { key: 'd6note', label: 'If yes', type: 'text', showIf: { key: 'd6', value: 'yes' } },
      tm('wheeledOut', 'Time patient wheeled out'),
      t('circulatingNurseOut', 'Circulating nurse'),
      t('surgeon', 'Surgeon'),
      t('anaesthetistInCharge', 'Anaesthetist in-charge'),
    ],
  },
]

export const PRE_OP_ASSESSMENT: SectionSpec[] = [
  {
    title: 'History',
    fields: [ta('previousAnaesthetics', 'Previous anaesthetics'), ta('comorbidity', 'Co-morbidity'), ta('drugHx', 'Drug history'), yn('alcohol', 'Alcohol'), yn('smoking', 'Smoking')],
  },
  {
    title: 'Examination',
    fields: [
      yn('pallor', 'Pallor'),
      yn('jaundice', 'Jaundice'),
      t('temp', 'Temp'),
      t('oedema', 'Oedema'),
      t('hydration', 'Hydration'),
      t('generalOthers', 'Others'),
      t('pulse', 'CVS: pulse'),
      t('bp', 'CVS: BP'),
      t('hs', 'CVS: heart sounds'),
      t('rr', 'Respiratory: RR'),
      t('spo2', 'SpO₂ on room air'),
      t('auscultation', 'Auscultation'),
      t('cns', 'CNS'),
      t('abdomen', 'Abdomen'),
      t('otherSystems', 'Other systems'),
      t('neckMobility', 'Neck mobility'),
      t('mouthOpening', 'Mouth opening'),
      t('thyromental', 'Thyromental distance'),
      ch('mallampati', 'Mallampati', ['1', '2', '3', '4']),
      ch('asa', 'ASA status', ['1', '2', '3', '4', '5', 'E']),
    ],
  },
  {
    title: 'Pre-op investigations',
    fields: [
      t('hb', 'Hb'),
      t('sickling', 'Sickling'),
      t('platelets', 'Platelets'),
      t('wbc', 'WBC'),
      t('esr', 'ESR'),
      t('aptt', 'APTT'),
      t('inr', 'INR'),
      t('na', 'Na'),
      t('k', 'K+'),
      t('ca', 'Ca+'),
      t('urea', 'Urea'),
      t('creatinine', 'Creatinine'),
      t('lft', 'LFT'),
      t('fbs', 'FBS'),
      t('hormonal', 'Hormonal assays'),
      t('hepatitis', 'Hepatitis'),
      t('hiv', 'HIV'),
      t('urineCs', 'Urine C/S'),
      t('mps', 'MPS'),
      t('ecg', 'ECG'),
      t('cxr', 'CXR'),
      t('urinalysis', 'Urinalysis'),
      t('investigationOthers', 'Others'),
    ],
  },
  { title: 'Notes', fields: [ta('notes', 'Notes')] },
]

export const ANAESTHESIA_TECHNIQUE: SectionSpec[] = [
  {
    title: 'Anaesthetic technique',
    fields: [
      ck('sedation', 'Sedation'),
      ck('ga', 'GA'),
      ck('tiva', 'TIVA'),
      ck('spinal', 'Spinal'),
      ck('epidural', 'Epidural'),
      ck('caudal', 'Caudal'),
      ck('la', 'LA'),
      t('position', 'Position for operation', 2),
    ],
  },
  {
    title: 'Intubation and ventilation',
    fields: [
      ck('etTube', 'ET tube'),
      t('etSize', 'Size'),
      ck('cuff', 'Cuff'),
      ck('oral', 'Oral'),
      ck('nasal', 'Nasal'),
      ck('throatPack', 'Throat pack'),
      ck('easy', 'Easy'),
      ck('difficult', 'Difficult'),
      ch('grade', 'Grade', ['1', '2', '3', '4']),
      t('lma', 'LMA'),
      t('lmaSize', 'LMA size'),
      ck('sv', 'SV'),
      ck('ippv', 'IPPV'),
      t('vt', 'VT'),
      t('ventRr', 'RR'),
      t('circuit', 'Circuit'),
    ],
  },
  {
    title: 'Regional',
    fields: [
      t('spinalPosition', 'Spinal: position'),
      t('spinalInterspace', 'Spinal: interspace'),
      t('spinalNeedle', 'Spinal: needle gauge'),
      t('spinalType', 'Spinal: type'),
      t('spinalLevel', 'Spinal: level of sensory block'),
      t('epiduralPosition', 'Epidural: position'),
      t('epiduralInterspace', 'Epidural: interspace'),
      t('epiduralNeedle', 'Epidural: needle gauge'),
      t('lor', 'Epidural: LOR'),
      t('catheterLength', 'Length of catheter in epidural space'),
      t('epiduralLevel', 'Epidural: level of sensory block'),
      ck('plexusBlock', 'Plexus block'),
      t('plexusType', 'Plexus block type'),
      ck('nerveBlock', 'Nerve block'),
      t('nervesBlocked', 'Nerves blocked'),
      ck('ivra', 'IVRA'),
    ],
  },
  {
    title: 'Lines and protection',
    fields: [ck('ivLine', 'IV line'), t('ivSite', 'IV site'), ck('cvp', 'CVP'), ck('eyesProtected', 'Eyes protected'), ck('artLine', 'Arterial line'), t('artPosition', 'Arterial line position')],
  },
  {
    title: 'Conditions on leaving the OT',
    fields: [
      ch('colour', 'Colour', ['Pale', 'Pink', 'Cyanotic']),
      t('leaveBp', 'BP'),
      t('leavePulse', 'Pulse'),
      ch('breathing', 'Breathing', ['SR / good', 'SR / shallow', 'Assisted / IPPV']),
      ch('consciousness', 'State of consciousness', ['Awake', 'Drowsy', 'Unconscious']),
      t('anaesthesiaCommenced', 'Anaesthesia commenced'),
      t('anaesthesiaEnded', 'Anaesthesia ended'),
      t('bloodLoss', 'Estimated blood loss'),
      t('urineOutput', 'Urine output'),
      ck('extubation', 'Extubation'),
    ],
  },
]

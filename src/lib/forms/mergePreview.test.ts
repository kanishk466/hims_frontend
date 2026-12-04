import { describe, expect, it } from 'vitest'
import { sickLeaveSeed } from '@/test/fixtures/formSeeds'
import { FIXED_MERGE_FIELDS, patientPronouns } from './mergeFields'
import { previewMergeValues, type PreviewContext } from './mergePreview'
import { formatDmy, mergeBody, unknownMergeFields } from './render'

const ctx = (gender: string): PreviewContext => ({
  clinic: { name: 'Sunrise Clinic' },
  doctor: { name: 'Dr. Asha Rao', qualification: 'MBBS, MD', registrationNo: 'FRM-001', council: 'MMC', department: 'General Medicine' },
  patient: { name: 'Asha Rao', ageYears: 36, gender, uhid: 'FRM-000123', address: 'Pune' },
  docNumber: 'SL/2026-27/000001',
  docDate: '2026-12-02',
})

const leave = { diagnosis: 'Viral fever', leaveFrom: '2026-12-01', leaveTo: '2026-12-03', days: 3, resumeOn: '2026-12-04', advice: 'Complete rest' }

describe('preview merge values', () => {
  it('gives every fixed merge name a value, so the preview covers the same names as the server', () => {
    const keys = Object.keys(previewMergeValues(sickLeaveSeed.schema, leave, ctx('F')))
      .filter((k) => !k.startsWith('f.'))
      .sort()
    expect(keys).toEqual([...FIXED_MERGE_FIELDS].sort())
  })

  it('uses the spec pronouns for M, F, and other or unknown gender', () => {
    expect(patientPronouns('M')).toEqual({ heShe: 'He', hisHer: 'his', himHer: 'him' })
    expect(patientPronouns('F')).toEqual({ heShe: 'She', hisHer: 'her', himHer: 'her' })
    expect(patientPronouns('O')).toEqual({ heShe: 'He/She', hisHer: 'his/her', himHer: 'him/her' })
    expect(patientPronouns('')).toEqual({ heShe: 'He/She', hisHer: 'his/her', himHer: 'him/her' })
  })

  it('formats the document date as dd-MMM-yyyy', () => {
    expect(formatDmy('2026-12-02')).toBe('02-Dec-2026')
  })
})

describe('sick-leave preview', () => {
  it('shows "She" for a female patient, with no raw merge tokens left', () => {
    expect(unknownMergeFields(sickLeaveSeed.body, sickLeaveSeed.schema)).toEqual([])
    const out = mergeBody(sickLeaveSeed.body, previewMergeValues(sickLeaveSeed.schema, leave, ctx('F')))
    expect(out).toContain('She is fit to resume duty from 04-Dec-2026')
    expect(out).toContain('Asha Rao, aged 36')
    expect(out).not.toMatch(/\{\{|\}\}/)
  })

  it('shows "He" for a male patient', () => {
    const out = mergeBody(sickLeaveSeed.body, previewMergeValues(sickLeaveSeed.schema, leave, ctx('M')))
    expect(out).toContain('He is fit to resume duty from 04-Dec-2026')
  })
})

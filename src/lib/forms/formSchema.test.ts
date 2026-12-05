import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { obstetricSchema, personalHistorySchema } from '@/test/fixtures/forms'
import {
  ageAt,
  addDays,
  bmi,
  buildDataValidator,
  computeFields,
  daysBetweenInclusive,
  formSchemaZ,
  resolveVisibility,
  stripHiddenFields,
  type FormSchema,
} from './formSchema'

/**
 * Parity with hims-server's src/opd/forms/form-schema.ts (spec §4, "computed fields").
 * This file is a verbatim copy. The hash below must match the backend file's SHA-256. If the
 * backend copy changes, copy it again and update the hash in both repos in the same commit.
 */
const BACKEND_SHA256 = '478d96fd279c7a3439ab0607190d28eb2eda7b0bb54cd05f789e00a4185c8bce'

describe('form DSL parity with the backend copy', () => {
  it('is byte-identical to the backend module', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/lib/forms/formSchema.ts'))
    expect(createHash('sha256').update(source).digest('hex')).toBe(BACKEND_SHA256)
  })
})

describe('pure helpers (values checked by hand)', () => {
  it('counts days inclusively', () => {
    expect(daysBetweenInclusive('2026-12-05', '2026-12-07')).toBe(3)
    expect(daysBetweenInclusive('2026-12-05', '2026-12-05')).toBe(1)
  })

  it('adds 280 days (EDD from LMP)', () => {
    // 1 Jan 2026 is day 1; day 281 is 8 Oct 2026 (2026 is not a leap year).
    expect(addDays('2026-01-01', 280)).toBe('2026-10-08')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('computes BMI to one decimal', () => {
    expect(bmi(70, 175)).toBe(22.9)
  })

  it('computes completed years of age', () => {
    expect(ageAt('1990-06-15', '2026-06-14')).toBe(35)
    expect(ageAt('1990-06-15', '2026-06-15')).toBe(36)
  })

  it('rejects impossible dates', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError)
  })
})

describe('chained showIf', () => {
  it('hides a section and its fields when its condition is not met', () => {
    const v = resolveVisibility(obstetricSchema, { pregnant: 'no', lmp: '2026-01-01' })
    expect(v.sections.has('pregnancy_details')).toBe(false)
    expect(v.fields.has('lmp')).toBe(false)
    expect(v.fields.has('edd')).toBe(false)
  })

  it('hides a field whose condition reads a hidden field, even when its own section is visible', () => {
    // pregnant = no hides lmp. edd and the note read lmp, so they hide too, although their section is visible.
    const v = resolveVisibility(obstetricSchema, { pregnant: 'no', lmp: '2026-01-01' })
    expect(v.sections.has('obstetric_extra')).toBe(true)
    expect(v.fields.has('edd')).toBe(false)
    expect(v.fields.has('pregnancy_note')).toBe(false)
  })

  it('shows the EDD once pregnant = yes and an LMP is entered', () => {
    const v = resolveVisibility(obstetricSchema, { pregnant: 'yes', lmp: '2026-01-01' })
    expect(v.fields.has('edd')).toBe(true)
  })

  it('strips hidden values before they are saved', () => {
    const stripped = stripHiddenFields(obstetricSchema, { pregnant: 'no', lmp: '2026-01-01', edd: '2026-10-08' })
    expect(stripped).toEqual({ pregnant: 'no' })
  })
})

describe('calculated values', () => {
  it('fills EDD, gestation and BMI from the entered values', () => {
    const out = computeFields(obstetricSchema, { pregnant: 'yes', lmp: '2026-01-01', visit_date: '2026-01-10', weight: 70, height: 175 })
    expect(out.edd).toBe('2026-10-08')
    expect(out.gest_days).toBe(10)
    expect(out.bmi).toBe(22.9)
  })

  it('leaves a calculated value empty when an input is missing', () => {
    const out = computeFields(obstetricSchema, { pregnant: 'yes', visit_date: '2026-01-10' })
    expect(out.gest_days).toBeNull()
  })
})

describe('validation modes', () => {
  const today = '2026-12-02'

  it('draft checks types only, so a missing required field passes', () => {
    const r = buildDataValidator(obstetricSchema, 'draft', { today }).safeParse({ pregnant: 'yes' })
    expect(r.success).toBe(true)
  })

  it('final requires visible required fields', () => {
    const r = buildDataValidator(obstetricSchema, 'final', { today }).safeParse({ pregnant: 'yes' })
    expect(r.success).toBe(false)
  })

  it('rejects a value outside the radio options', () => {
    const r = buildDataValidator(personalHistorySchema, 'draft', { today }).safeParse({ habits: { smoking: { status: 'Maybe' } } })
    expect(r.success).toBe(false)
  })
})

describe('schema validation', () => {
  it('accepts the sample schemas', () => {
    for (const s of [personalHistorySchema, obstetricSchema]) {
      expect(formSchemaZ.safeParse(s).success).toBe(true)
    }
  })

  it('rejects a showIf cycle and names the cycle', () => {
    const cyclic: FormSchema = {
      sections: [
        { key: 'a', title: 'A', showIf: { field: 'y', truthy: true }, fields: [{ key: 'x', label: 'X', type: 'text' }] },
        { key: 'b', title: 'B', fields: [{ key: 'y', label: 'Y', type: 'text', showIf: { field: 'x', truthy: true } }] },
      ],
    }
    const r = formSchemaZ.safeParse(cyclic)
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.message).join(' ')).toMatch(/showIf cycle/)
  })
})

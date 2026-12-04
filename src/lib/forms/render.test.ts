import { describe, expect, it } from 'vitest'
import { fieldMergeValues, mergeBody, sanitizeBody, unknownMergeFields } from './render'
import { obstetricSchema } from '@/test/fixtures/forms'

describe('mergeBody', () => {
  it('escapes a patient name that contains a script tag', () => {
    const out = mergeBody('<p>Re: {{patient.name}}</p>', { 'patient.name': '<script>alert(1)</script>' })
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(out).not.toMatch(/<script/i)
  })

  it('escapes quotes and ampersands in merged values', () => {
    const out = mergeBody('<p>{{f.reason}}</p>', { 'f.reason': `"A & B" 'x'` })
    expect(out).toBe('<p>&quot;A &amp; B&quot; &#39;x&#39;</p>')
  })

  it('leaves a missing value empty', () => {
    expect(mergeBody('<p>[{{doc.number}}]</p>', {})).toBe('<p>[]</p>')
  })
})

describe('sanitizeBody', () => {
  it('removes script and style blocks with their contents', () => {
    expect(sanitizeBody('<p>ok</p><script>bad()</script><style>p{}</style>')).toBe('<p>ok</p>')
  })

  it('drops tags outside the allowlist but keeps their text', () => {
    expect(sanitizeBody('<div><img src=x onerror=y>text</div>')).toBe('text')
  })

  it('keeps text-align on span and drops other attributes', () => {
    expect(sanitizeBody('<span style="color:red;text-align:center" onclick="x">c</span>')).toBe('<span style="text-align:center">c</span>')
  })
})

describe('fieldMergeValues', () => {
  it('turns form values into f.<key> merge values in text form', () => {
    const out = fieldMergeValues(obstetricSchema, { lmp: '2026-01-01', pregnant: 'yes' })
    expect(out['f.lmp']).toBe('01-Jan-2026')
    expect(out['f.pregnant']).toBe('yes')
    expect(out['f.weight']).toBe('')
  })
})

describe('conditional blocks (BUG-013)', () => {
  it('prints a block only when its value is non-empty', () => {
    const body = 'aged {{patient.age}}, {{#patient.address}}residing at {{patient.address}}, {{/patient.address}}ill.<p>{{#f.advice}}Advice: {{f.advice}}{{/f.advice}}</p>'
    expect(mergeBody(body, { 'patient.age': '30', 'patient.address': '', 'f.advice': '' })).toBe('aged 30, ill.<p></p>')
    expect(mergeBody(body, { 'patient.age': '30', 'patient.address': 'Pune', 'f.advice': 'Rest' })).toBe('aged 30, residing at Pune, ill.<p>Advice: Rest</p>')
  })

  it('reports a block tag without its partner', () => {
    expect(unknownMergeFields('{{#f.advice}}Advice', obstetricSchema)).toContain('f.advice')
  })
})

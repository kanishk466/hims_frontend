import { describe, expect, it } from 'vitest'
import { patientPanelCard, patientPanelNote, patientPanels, payerOptions } from './patientPanels'

const p = {
  panelId: 'a',
  panelCardNo: 'A-1',
  otherPanels: [{ panelId: 'b', cardNo: 'B-1', cardExpiry: '2000-01-01' }],
}
const panels = [
  { id: 'a', name: 'Star TPA' },
  { id: 'b', name: 'Infosys' },
  { id: 'c', name: 'CGHS' },
]

describe('patient panels (17-Dec)', () => {
  it('lists the default first, then the others', () => {
    expect(patientPanels(p).map((x) => [x.panelId, x.isDefault])).toEqual([
      ['a', true],
      ['b', false],
    ])
    expect(patientPanels({ otherPanels: [] })).toEqual([])
    expect(patientPanelCard(p, 'b')?.cardNo).toBe('B-1')
    expect(patientPanelCard(p, 'c')).toBeNull()
  })

  it('notes the patient’s panel and an expired card', () => {
    expect(patientPanelNote(p, 'a')).toBe('The patient’s default panel · card A-1')
    expect(patientPanelNote(p, 'b')).toBe('One of the patient’s panels · card B-1 · card expired')
    expect(patientPanelNote(p, 'cash')).toBeUndefined()
  })

  it('puts the patient’s panels first in a payer picker', () => {
    expect(payerOptions(panels, p)).toEqual([
      {
        group: 'Patient’s panels',
        items: [
          { value: 'a', label: 'Star TPA · card A-1 (default)' },
          { value: 'b', label: 'Infosys · card B-1' },
        ],
      },
      {
        group: 'Other',
        items: [
          { value: 'cash', label: 'Cash (self-pay)' },
          { value: 'c', label: 'CGHS' },
        ],
      },
    ])
    expect(payerOptions(panels, null)).toHaveLength(4)
  })
})

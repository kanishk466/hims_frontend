import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import { sickLeaveSeed } from '@/test/fixtures/formSeeds'
import { DocumentPreview } from './DocumentPreview'

const ctx = {
  clinic: { name: 'Sunrise Hospital' },
  doctor: { name: 'Dr. Asha Rao', registrationNo: 'MMC-1' },
  patient: { name: 'Sunita Patil', ageYears: 34, gender: 'F', uhid: 'SUN-000123' },
  docNumber: 'SC-0001',
  docDate: '2026-12-02',
}

/** Only the preview text, not Mantine's injected style sheet. */
function previewText(container: HTMLElement) {
  return container.querySelector('.doc-preview')?.textContent ?? ''
}

describe('DocumentPreview', () => {
  it('fills the patient name and pronoun for a female patient, with no raw tokens left', () => {
    const { container } = renderWithProviders(
      <DocumentPreview body={'Patient {{patient.name}}. {{patient.heShe}} needs rest. {{unknown.field}}'} schema={sickLeaveSeed.schema} data={{}} context={ctx} />,
    )
    expect(screen.getByText(/Sunita Patil/)).toBeInTheDocument()
    expect(previewText(container)).toContain('She needs rest')
    expect(previewText(container)).not.toMatch(/\{\{|\}\}/)
  })

  it('uses the shared builder for the real sick-leave seed, with no raw tokens', () => {
    const data = { leaveFrom: '2026-12-01', leaveTo: '2026-12-03', diagnosis: 'Viral fever' }
    const { container } = renderWithProviders(<DocumentPreview body={sickLeaveSeed.body} schema={sickLeaveSeed.schema} data={data} context={ctx} />)
    expect(previewText(container)).not.toMatch(/\{\{|\}\}/)
    expect(previewText(container)).toContain('Sunita Patil')
    expect(previewText(container)).toMatch(/\(\s*3 days\)/)
    expect(previewText(container)).toContain('fit to resume duty from 04-Dec-2026')
  })

  it('escapes typed values, so markup in a name is shown as text', () => {
    const { container } = renderWithProviders(
      <DocumentPreview body={'Name: {{patient.name}}'} schema={sickLeaveSeed.schema} data={{}} context={{ ...ctx, patient: { name: '<img src=x onerror=alert(1)>' } }} />,
    )
    expect(container.querySelector('.doc-preview img')).toBeNull()
    expect(previewText(container)).toContain('<img src=x onerror=alert(1)>')
  })
})

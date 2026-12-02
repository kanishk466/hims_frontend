import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/utils'
import type { PrintView } from '@/types/forms'
import { FormPrint } from './FormPrint'

const base: PrintView = {
  watermark: null,
  templateName: 'Referral letter',
  letterhead: {
    clinic: { name: 'Sunrise Hospital', legalName: 'Sunrise Hospital Pvt Ltd', addressLine: 'MG Road', city: 'Pune', pinCode: '411001', phone: '020-1234567', registrationNo: 'MH/1234' },
    doctor: { name: 'Dr. Asha Rao', qualification: 'MBBS, MD', registrationNo: 'MMC-1', council: 'MMC', departmentName: 'Medicine' },
  },
  patient: { name: 'Sunita Patil', uhid: 'SUN-000123', ageYears: 34, gender: 'F' },
  visit: { visitNo: 'V-0001', date: '2026-12-02' },
  document: null,
  sections: [{ title: 'Pregnancy', lines: [{ label: 'Pregnant?', value: 'yes' }] }],
  printedAt: '2026-12-02T10:00:00.000Z',
}

describe('FormPrint', () => {
  it('prints the letterhead and structured lines', () => {
    renderWithProviders(<FormPrint view={base} />)
    expect(screen.getByText('Sunrise Hospital')).toBeInTheDocument()
    expect(screen.getByText('Pregnant?')).toBeInTheDocument()
    expect(screen.getByText('yes')).toBeInTheDocument()
  })

  it('shows the VOID watermark on a voided form', () => {
    renderWithProviders(<FormPrint view={{ ...base, watermark: 'VOID' }} />)
    expect(screen.getByLabelText('Watermark: VOID')).toBeInTheDocument()
  })

  it('does not insert script from a stored document body', () => {
    const html = '<p>Re: Sunita</p><script>window.__pwned = true</script>'
    const { container } = renderWithProviders(<FormPrint view={{ ...base, document: { number: 'REF/2026-27/000001', date: '2026-12-02', html } }} />)
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByText('Re: Sunita')).toBeInTheDocument()
  })
})

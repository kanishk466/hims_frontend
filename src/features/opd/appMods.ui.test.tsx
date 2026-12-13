import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getPatient, searchPatients } from '@/api/patients'
import { todayIST } from '@/lib/dates'
import { mswServer as server } from '@/test/msw/server'
import { url } from '@/test/msw/handlers/common'
import { loginAs, renderRoute } from '@/test/utils'
import type { CasualtyRow } from '@/types/opd'
import { ageParts, dobFromParts, formatAgeParts, formatTat, genderForTitle } from './format'

/** App modifications (11-Dec). */
describe('age and title helpers', () => {
  it('Mr is male, Mrs / Ms female, anything else is left to the user', () => {
    expect(genderForTitle('Mr')).toBe('M')
    expect(genderForTitle('Mrs')).toBe('F')
    expect(genderForTitle('Ms.')).toBe('F')
    expect(genderForTitle('Dr')).toBeNull()
    expect(genderForTitle('Master')).toBeNull()
  })

  it('years, months and days round-trip through the date of birth, and the age moves on daily', () => {
    const dob = dobFromParts(35, 2, 4, '2026-12-11')
    expect(dob).toBe('1991-10-07')
    expect(ageParts(dob, '2026-12-11')).toEqual({ years: 35, months: 2, days: 4 })
    expect(ageParts(dob, '2026-12-12')).toEqual({ years: 35, months: 2, days: 5 })
    expect(formatAgeParts(ageParts('2026-12-01', '2026-12-11'))).toBe('10 d')
  })

  it('TAT reads in minutes, hours and days', () => {
    expect(formatTat(45)).toBe('45 m')
    expect(formatTat(125)).toBe('2 h 05 m')
    expect(formatTat(60 * 27)).toBe('1 d 3 h')
  })
})

describe('Patient registration (full screen)', () => {
  it('choosing Mrs selects Female; age in years/months/days fills the date of birth', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/registration')
    await screen.findByRole('heading', { name: 'Register new patient' })
    await userEvent.click(screen.getByRole('combobox', { name: 'Title' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Mrs' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Female' })).toBeChecked())
    await userEvent.type(screen.getByLabelText(/^Age: years/), '30')
    await userEvent.type(screen.getByLabelText('Months'), '6')
    expect(await screen.findByTestId('age-today')).toHaveTextContent('30 y 6 m')
  })

  it('an international patient needs passport and country', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/registration')
    await screen.findByRole('heading', { name: 'Register new patient' })
    expect(screen.queryByLabelText(/Passport number/)).toBeNull()
    await userEvent.click(screen.getByRole('switch', { name: 'Is international patient' }))
    expect(screen.getByLabelText(/Passport number/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/^Full name/), 'John Smith')
    await userEvent.click(screen.getByRole('radio', { name: 'Male' }))
    await userEvent.type(screen.getByLabelText(/^Age: years/), '40')
    await userEvent.type(screen.getByLabelText(/^Mobile number/), '9811122233')
    await userEvent.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('Enter the passport number')).toBeInTheDocument()
  })

  it('shows photo, biometric (simulated), documents, emergency contact and panel sections', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/registration')
    await screen.findByRole('heading', { name: 'Register new patient' })
    expect(screen.getByText('Patient photo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Capture fingerprint/ })).toBeInTheDocument()
    expect(screen.getByText('Documents')).toBeInTheDocument()
    expect(screen.getByText('Emergency contact')).toBeInTheDocument()
    expect(screen.getByText('Panel')).toBeInTheDocument()
  })

  it('App modifications (13-Dec): title and guardian are mandatory; panel type asks for the card; new details', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/registration')
    await screen.findByRole('heading', { name: 'Register new patient' })
    // No helper texts under ID / ABHA; Guardian contact, birth place, religion, language, identity marks, remarks, country.
    expect(screen.queryByText(/last 4 digits of Aadhaar/)).toBeNull()
    expect(screen.queryByText(/comes with ABDM/)).toBeNull()
    for (const label of [/^Guardian contact/, /^Birth place/, /^Identity mark 1/, /^Identity mark 2/, /^Remarks/]) expect(screen.getByLabelText(label)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Religion' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveValue('India')
    // Cash: no card fields. Another type: the panel list and the card fields.
    expect(screen.queryByLabelText(/^Card no/)).toBeNull()
    await userEvent.click(screen.getByRole('combobox', { name: 'Panel type' }))
    await userEvent.click(await screen.findByRole('option', { name: 'TPA' }))
    for (const label of [/^Card no/, /^Policy no/, /^Name on card/, /^Card expiry/]) expect(screen.getByLabelText(label)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/^Full name/), 'Asha Pawar')
    await userEvent.click(screen.getByRole('radio', { name: 'Female' }))
    await userEvent.type(screen.getByLabelText(/^Age: years/), '33')
    await userEvent.type(screen.getByLabelText(/^Mobile number/), '9811122244')
    await userEvent.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('Choose the title')).toBeInTheDocument()
    expect(screen.getByText('Enter the guardian / next of kin')).toBeInTheDocument()
    expect(screen.getAllByText('Choose the panel').length).toBeGreaterThan(0)
  })

  it('a duplicate is blocked; the front office needs a supervisor to allow it', async () => {
    await loginAs('frontOffice')
    const [omkar] = await searchPatients('Omkar')
    const full = await getPatient(omkar!.id)
    renderRoute('/opd/registration')
    await screen.findByRole('heading', { name: 'Register new patient' })
    await userEvent.click(screen.getByRole('combobox', { name: 'Title' }))
    await userEvent.click(await screen.findByRole('option', { name: full.gender === 'F' ? 'Mrs' : 'Mr' }))
    await userEvent.type(screen.getByLabelText(/^Full name/), full.name)
    await userEvent.click(screen.getByRole('radio', { name: full.gender === 'F' ? 'Female' : 'Male' }))
    await userEvent.type(screen.getByLabelText(/^Guardian \/ next of kin/), 'Relative')
    await userEvent.type(screen.getByLabelText(/^Age: years/), String(ageParts(full.dob, todayIST()).years))
    await userEvent.type(screen.getByLabelText(/^Mobile number/), full.mobile)
    await userEvent.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('This patient is already registered')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /register anyway/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /ask a supervisor/ }))
    expect(screen.getByLabelText('Supervisor username')).toBeInTheDocument()
  })

  it('the Registered patients tab filters by name', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/registration?tab=registered')
    await userEvent.type(await screen.findByLabelText('Name'), 'Omkar')
    expect(await screen.findByText('Omkar Thorat')).toBeInTheDocument()
  })
})

describe('Patient History', () => {
  it('has visit-date filters next to a smaller search', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/patients')
    expect(await screen.findByLabelText('Visit date from')).toBeInTheDocument()
    expect(screen.getByLabelText('Visit date to')).toBeInTheDocument()
  })
})

describe('Casualty patient list', () => {
  const row: CasualtyRow = {
    id: 'adm-1',
    emgNo: 'EMG/2026-27/000007',
    visitId: 'v-1',
    patientId: 'p-1',
    uhid: 'SUN-2026-000099',
    patientName: 'Ravi Kale',
    mobile: '9822001122',
    temporary: false,
    admittedAt: new Date(Date.now() - 125 * 60000).toISOString(),
    doctorId: 'd-1',
    doctorName: 'Dr. Casualty',
    admittedByName: 'Desk Clerk',
    payerId: 'cash',
    payerName: 'Cash',
    bedId: null,
    bedLabel: 'Casualty / Emergency Room ER-1 / Bed 2',
    broughtBy: 'Police',
    broughtFrom: 'Swargate, Pune',
    complaint: null,
    mlc: true,
    outcome: null,
    outcomeLabel: null,
    outcomeNote: null,
    closedAt: null,
    closedByName: null,
    tatMinutes: 125,
  }

  it('is in the menu below Emergency and lists EMG no., admitted by and TAT, today by default', async () => {
    let asked = ''
    server.use(
      http.get(url('/opd/emergency/admissions'), ({ request }) => {
        asked = request.url
        return HttpResponse.json([row])
      }),
    )
    await loginAs('frontOffice')
    renderRoute('/opd/casualty')
    const nav = await screen.findByRole('navigation', { name: 'Main menu' })
    const items = within(nav)
      .getAllByRole('link')
      .map((a) => a.textContent)
    expect(items.indexOf('Casualty patient list')).toBe(items.indexOf('Emergency') + 1)
    expect(await screen.findByText('EMG/2026-27/000007')).toBeInTheDocument()
    expect(screen.getByText('Desk Clerk')).toBeInTheDocument()
    expect(screen.getByTestId('tat')).toHaveTextContent(/2 h 0\d m/)
    const today = todayIST()
    expect(asked).toContain(`from=${today}`)
    expect(asked).toContain(`to=${today}`)
  })
})

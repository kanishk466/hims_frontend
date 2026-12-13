import { expect, test, type Page } from '@playwright/test'

/**
 * App modifications (11-Dec) against the real backend. Needs a casualty department with an
 * on-duty doctor (the seed has none; add one first) and the seeded Room master beds.
 *   - front office (priya.patil): full-screen registration with photo, documents, simulated
 *     biometric, international + emergency contact + panel; duplicate block; family member;
 *     registered-patient search; emergency quick registration with bed + brought-from;
 *     known-patient EMG admission; casualty list; Patient History date filters.
 *   - MD (arvind.deshmukh): Room master.
 */
const PASSWORD = 'demo@123'
const SHOTS = process.env.SMOKE_SHOTS ?? 'test-results/app-modifications'
const LEAKS = /\b(null|undefined|NaN)\b|\[object Object\]|Invalid Date/
// A tiny valid PNG for the photo upload.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a8f30000000049454e44ae426082', 'hex')
const stamp = Date.now().toString().slice(-6)
const mobile = `98${stamp}11`.slice(0, 10)

async function login(page: Page, username: string) {
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
}
async function noLeaks(page: Page, where: string) {
  const text = await page.locator('main').innerText()
  expect(text.match(LEAKS), `${where} shows a raw value`).toBeNull()
}
async function pick(page: Page, label: string | RegExp, option: string | RegExp) {
  await page.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option }).first().click()
}

test.describe('app modifications', () => {
  test.describe.configure({ mode: 'serial' })
  const errors: string[] = []

  test.beforeEach(({ page }) => {
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`)
    })
  })

  test('registration: full screen, every section, uploads, duplicate block, family', async ({ page }) => {
    await login(page, 'priya.patil')
    await page.goto('/opd/registration')
    await expect(page.getByRole('heading', { name: 'Register new patient' })).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/1-registration-empty.png`, fullPage: true })

    await pick(page, 'Title', 'Mrs')
    await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked()
    await page.getByLabel(/^Full name/).fill(`Leela Smoke${stamp}`)
    await page.getByLabel(/^Age: years/).fill('42')
    await page.getByLabel('Months').fill('3')
    await expect(page.getByTestId('age-today')).toHaveText(/42 y 3 m/)
    await page.getByLabel(/^Mobile number/).fill(mobile)
    await page.locator('input[name=addressLine]').fill('12 MG Road')
    await page.locator('input[name=city]').fill('Pune')
    await page.getByRole('switch', { name: 'Is international patient' }).check({ force: true })
    await page.getByLabel(/Passport number/).fill(`N${stamp}`)
    await page.getByRole('combobox', { name: 'Country' }).last().fill('Nepal')
    await page.keyboard.press('Escape')
    await page.getByLabel(/Permanent address/).fill('Thamel, Kathmandu')
    await page.locator('input[name=emergencyName]').fill('Ravi Smoke')
    await page.locator('input[name=emergencyMobile]').fill('9822012345')
    await page.getByLabel(/^Guardian \/ next of kin/).fill('Ravi Smoke')
    await page.getByLabel(/^Guardian contact/).fill('9822012345')
    await pick(page, 'Panel type', 'TPA')
    await pick(page, /^Panel$/, /Medi Assist/)
    await page.getByLabel(/^Card no/).fill('MA-555')
    await page.getByLabel(/^Policy no/).fill('POL-1')

    // Photo (file), a document and the simulated biometric.
    await page.locator('input[type=file]:not([multiple])').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.getByText('Saved with the patient')).toBeVisible()
    await page.locator('input[type=file][multiple]').setInputFiles({ name: 'passport.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') })
    await expect(page.getByText(/passport\.pdf/)).toBeVisible()
    await page.getByRole('button', { name: 'Capture fingerprint' }).click()
    await expect(page.getByText(/Captured; saved with the patient/)).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/2-registration-filled.png`, fullPage: true })

    await page.getByRole('button', { name: 'Register', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Patient registered' })).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/3-registered.png` })

    // Family member from the success dialog: mobile and address carried over.
    await page.getByRole('button', { name: /Register a family member/ }).click()
    await expect(page.getByRole('heading', { name: /Register family member of Leela/ })).toBeVisible()
    await expect(page.getByLabel(/^Mobile number/)).toHaveValue(mobile)
    await pick(page, 'Title', /^Mr$/)
    await expect(page.getByRole('radio', { name: 'Male', exact: true })).toBeChecked()
    await page.getByLabel(/^Full name/).fill(`Arjun Smoke${stamp}`)
    await page.getByLabel(/^Age: years/).fill('12')
    await page.getByLabel(/^Guardian \/ next of kin/).fill(`Leela Smoke${stamp}`)
    await page.screenshot({ path: `${SHOTS}/4-family-member.png`, fullPage: true })
    await page.getByRole('button', { name: 'Register', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Patient registered' })).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()

    // Same person again: blocked; front office has to ask a supervisor.
    await page.goto('/opd/registration')
    await pick(page, 'Title', 'Mrs')
    await page.getByLabel(/^Full name/).fill(`Leela Smoke${stamp}`)
    await page.getByLabel(/^Age: years/).fill('42')
    await page.getByLabel(/^Mobile number/).fill(mobile)
    await page.getByLabel(/^Guardian \/ next of kin/).fill('Ravi Smoke')
    await page.getByRole('button', { name: 'Register', exact: true }).click()
    await expect(page.getByText('This patient is already registered')).toBeVisible()
    await page.getByRole('button', { name: /ask a supervisor/ }).click()
    await expect(page.getByLabel('Supervisor username')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/5-duplicate-blocked.png`, fullPage: true })

    // Registered patients tab.
    await page.goto('/opd/registration?tab=registered')
    await page.getByLabel('Contact').fill(mobile)
    await expect(page.getByRole('cell', { name: `Leela Smoke${stamp}`, exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: `Arjun Smoke${stamp}`, exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Medi Assist TPA' }).first()).toBeVisible()
    await noLeaks(page, 'registered patients')
    await page.screenshot({ path: `${SHOTS}/6-registered-patients.png`, fullPage: true })

    // Patient page: photo, panel, emergency contact, family.
    await page.getByRole('cell', { name: `Leela Smoke${stamp}`, exact: true }).click()
    await expect(page.getByAltText('Patient photo')).toBeVisible()
    await expect(page.getByTestId('patient-family')).toContainText(`Arjun Smoke${stamp}`)
    await expect(page.getByTestId('patient-basic-info')).toContainText('Medi Assist TPA (MA-555)')
    await expect(page.getByTestId('patient-basic-info')).toContainText('passport.pdf')
    await noLeaks(page, 'patient page')
    await page.screenshot({ path: `${SHOTS}/7-patient-page.png`, fullPage: true })
  })

  test('emergency: quick registration with bed, known-patient admission, casualty list', async ({ page }) => {
    await login(page, 'priya.patil')
    await page.goto('/opd/emergency')
    await page.locator('label', { hasText: /^Male$/ }).click()
    await page.getByLabel(/Approximate age/).fill('30')
    await page.getByLabel('Brought by').fill('108 ambulance')
    await page.getByLabel(/Brought from/).fill('Near Swargate bus stand, Pune 411042')
    await pick(page, 'Ward', /Casualty/)
    await pick(page, 'Room', /ER-1/)
    await pick(page, 'Bed', 'Bed 1')
    await page.screenshot({ path: `${SHOTS}/8-emergency-quick.png`, fullPage: true })
    await page.getByRole('button', { name: /Register and send to casualty/ }).click()
    await expect(page.getByTestId('emg-no')).toHaveText(/EMG\/\d{4}-\d{2}\/\d{6} · Casualty \/ Emergency Room ER-1 \/ Bed 1/)
    await page.getByRole('button', { name: 'Next patient' }).click()

    // Known patient.
    await page.locator('label', { hasText: /^Registered patient$/ }).click()
    await page.getByLabel('Search patients').fill(`Leela Smoke${stamp}`)
    await page.getByRole('option', { name: new RegExp(`Leela Smoke${stamp}`) }).click()
    await expect(page.getByTestId('known-patient-details')).toContainText('Medi Assist TPA')
    await expect(page.getByRole('combobox', { name: /^Panel$/ })).toHaveValue('Medi Assist TPA')
    await pick(page, 'Ward', /Casualty/)
    await pick(page, 'Room', /ER-1/)
    await page.getByRole('combobox', { name: 'Bed' }).click()
    await expect(page.getByRole('option', { name: /Bed 1 \(EMG/ })).toHaveAttribute('data-combobox-disabled', 'true')
    await page.getByRole('option', { name: 'Bed 2' }).click()
    await page.getByLabel(/Brought from/).fill('Home, Kothrud')
    await page.getByRole('switch', { name: /Medico-legal/ }).check({ force: true })
    await page.getByLabel(/Police station/).fill('Kothrud PS')
    await page.getByLabel(/MLC number/).fill(`MLC-${stamp}`)
    await page.screenshot({ path: `${SHOTS}/9-emergency-known.png`, fullPage: true })
    await page.getByRole('button', { name: 'Admit to casualty' }).click()
    await expect(page.getByTestId('emg-no')).toContainText('Bed 2')
    await page.getByRole('button', { name: 'Next patient' }).click()
    await expect(page.getByText(`Leela Smoke${stamp}`).first()).toBeVisible()
    await noLeaks(page, 'emergency')
    await page.screenshot({ path: `${SHOTS}/10-casualty-today.png`, fullPage: true })

    // Casualty list: today by default, both admissions, then discharge one.
    // Picking a menu hides the sidebar (App modifications, 13-Dec): ☰ brings it back.
    if (await page.getByRole('button', { name: 'Show menu' }).isVisible()) await page.getByRole('button', { name: 'Show menu' }).click()
    await page.getByRole('navigation', { name: 'Main menu' }).getByText('Casualty patient list').click()
    await expect(page.getByRole('heading', { name: 'Casualty patient list' })).toBeVisible()
    const leelaRow = page.getByRole('row', { name: new RegExp(`Leela Smoke${stamp}`) })
    await expect(leelaRow).toContainText('Priya Patil')
    await expect(leelaRow.getByTestId('tat')).toHaveText(/\d+ m/)
    await noLeaks(page, 'casualty list')
    await page.screenshot({ path: `${SHOTS}/11-casualty-list.png`, fullPage: true })
    await leelaRow.getByRole('button', { name: /Actions for/ }).click()
    await page.getByRole('menuitem', { name: 'Discharge / shift' }).click()
    await pick(page, 'Outcome', /Shifted/)
    await page.getByLabel('Note').fill('To ICU')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(leelaRow).toContainText('Shifted')
    await page.getByLabel('Name', { exact: true }).fill('Leela')
    await expect(page.getByRole('row')).toHaveCount(2)
    await page.screenshot({ path: `${SHOTS}/12-casualty-discharged.png`, fullPage: true })

    // Patient History: date filters.
    await page.goto('/opd/patients')
    await expect(page.getByLabel('Visit date from')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/13-patient-history.png`, fullPage: true })
  })

  test('Room master: add a ward, room and beds', async ({ page }) => {
    await login(page, 'arvind.deshmukh')
    await page.goto('/masters/beds')
    await expect(page.getByRole('heading', { name: 'Room master' })).toBeVisible()
    await page.getByRole('button', { name: 'Add ward' }).click()
    await page.getByLabel('Ward name').fill(`ICU ${stamp}`)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.getByText(`ICU ${stamp}`).locator('xpath=ancestor::div[contains(@class,"mantine-Card-root")]').getByRole('button', { name: 'Add room' }).click()
    await page.getByLabel('Room number').fill('201')
    await page.getByLabel('Room name').fill('ICU Bay')
    await page.getByLabel(/Bed numbers/).fill('1-4')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('ICU Bay')).toBeVisible()
    await noLeaks(page, 'room master')
    await page.screenshot({ path: `${SHOTS}/14-room-master.png`, fullPage: true })
  })

  test('no page errors or 5xx', () => {
    expect(errors).toEqual([])
  })
})

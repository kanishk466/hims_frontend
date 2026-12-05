import { expect, test, type Page } from '@playwright/test'

/**
 * One patient's whole OPD day against the real backend, as four different staff, plus every
 * menu page each of them can open. See playwright.config.ts for how to run.
 */

const PASSWORD = 'demo@123' // the seed's demo password (hims-server src/seed/seed.ts)
const USERS = {
  frontOffice: 'priya.patil',
  cashier: 'amit.joshi',
  nurse: 'sneha.gaikwad',
  doctor: 'vikram.rao',
} as const
const DOCTOR = 'Dr. Vikram Rao'
const PATIENT = `Smoke Test ${Date.now().toString().slice(-6)}`

/** Words that mean raw data leaked onto the screen. */
const LEAKS = /\b(null|undefined|NaN)\b|\[object Object\]|Invalid Date/

/** Fails the test on uncaught errors, 5xx responses and leaked raw values. */
function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('response', (r) => {
    if (r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`)
  })
  return {
    problems,
    async noLeaks(where: string) {
      const text = await page.locator('body').innerText()
      const m = text.match(LEAKS)
      if (m) problems.push(`${where}: "${m[0]}" shown near "${text.slice(Math.max(0, m.index! - 60), m.index! + 20).replace(/\s+/g, ' ')}"`)
    },
  }
}

async function login(page: Page, username: string) {
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
}

async function pickOption(page: Page, input: ReturnType<Page['getByLabel']>, text: string, typed = text) {
  await input.click()
  await input.fill(typed)
  await page
    .getByRole('option', { name: new RegExp(text) })
    .first()
    .click()
}

test.describe('one patient through the OPD', () => {
  test.describe.configure({ mode: 'serial' })

  test('front office registers and checks in a new patient', async ({ page }) => {
    const w = watch(page)
    await login(page, USERS.frontOffice)
    await page.goto('/opd/patients/new')
    await page.getByLabel('Full name').fill(PATIENT)
    await page.getByText('Female', { exact: true }).click()
    await page.getByLabel('Age (years)').fill('34')
    await page.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
    await page.getByRole('button', { name: 'Register', exact: true }).click()
    const registered = page.getByRole('dialog', { name: 'Patient registered' })
    await expect(registered).toBeVisible()
    await registered.getByRole('button', { name: 'Check in now' }).click()

    await expect(page).toHaveURL(/\/opd\/checkin\?patient=/)
    await pickOption(page, page.getByPlaceholder('Type to search'), DOCTOR, 'Vikram')
    await expect(page.getByLabel('Consultation fee')).toBeVisible()
    await w.noLeaks('check-in')
    await page.getByRole('button', { name: 'Check in and give token' }).click()
    await expect(page.getByRole('dialog', { name: 'Checked in' })).toBeVisible()
    expect(w.problems).toEqual([])
  })

  test('cashier bills and takes the consultation fee in cash', async ({ page }) => {
    const w = watch(page)
    await login(page, USERS.cashier)
    await page.goto('/opd/billing')
    await page
      .getByRole('button', { name: new RegExp(PATIENT) })
      .first()
      .click()
    await expect(page.getByText('New bill')).toBeVisible()
    await w.noLeaks('new bill')
    await page.getByRole('button', { name: 'Save bill' }).click()
    const pay = page.getByRole('dialog', { name: /Take payment/ })
    await expect(pay).toBeVisible()
    await pay.getByText('All Cash').click()
    await pay.getByRole('button', { name: /Confirm .* received/ }).click()
    const received = page.getByRole('dialog', { name: 'Payment received' })
    await expect(received).toBeVisible()
    await received.getByRole('button', { name: 'Done' }).click()
    await w.noLeaks('paid bill')
    expect(w.problems).toEqual([])
  })

  test('nurse records vitals', async ({ page }) => {
    const w = watch(page)
    await login(page, USERS.nurse)
    await page.goto('/opd/vitals')
    await page
      .getByRole('button', { name: new RegExp(PATIENT) })
      .first()
      .click()
    await page.getByLabel('BP systolic', { exact: true }).fill('124')
    await page.getByLabel('BP diastolic', { exact: true }).fill('82')
    await page.getByLabel('Pulse', { exact: true }).fill('90')
    await page.getByLabel('Temperature', { exact: true }).fill('100.2')
    await page.getByLabel('GCS', { exact: true }).fill('15')
    await page.getByLabel('Vomits everything', { exact: true }).check()
    await page.getByRole('button', { name: 'Save vitals' }).click()
    await expect(page.getByText('DONE').first()).toBeVisible()
    expect(w.problems).toEqual([])
  })

  test('doctor consults, prescribes and prints a clean prescription', async ({ page }) => {
    const w = watch(page)
    await login(page, USERS.doctor)
    await page.goto('/opd/workbench')
    // A rerun finds the patient already in the room; a first run calls them in.
    const next = page.getByRole('button', { name: /Call next patient|Open consultation/ })
    await expect(next).toBeVisible()
    await next.click()
    await expect(page).toHaveURL(/\/opd\/workbench\/.+/)
    await expect(page.getByText(PATIENT).first()).toBeVisible()
    // Readings that were not taken (respiratory rate, sugar, pain) must not show as "null".
    await w.noLeaks('consultation with partial vitals')

    await page.getByRole('checkbox', { name: 'Fever' }).locator('xpath=following-sibling::label').click()
    await pickOption(page, page.getByPlaceholder(/Search ICD-10/), 'J06.9', 'J06')
    await pickOption(page, page.getByPlaceholder(/Add a drug/), 'Crocin', 'Crocin')
    await page.getByRole('button', { name: '1 week' }).click()
    await page.getByRole('button', { name: 'Complete & print' }).click()

    await expect(page).toHaveURL(/\/print\/rx\//)
    await expect(page.getByText('J06.9', { exact: false })).toBeVisible()
    await expect(page.getByText(/Crocin/)).toBeVisible()
    // The doc's extra vitals reach the paper too.
    await expect(page.getByText(/GCS 15\/15/)).toBeVisible()
    await expect(page.getByText(/Danger signs Vomits everything/)).toBeVisible()
    await w.noLeaks('prescription print')
    expect(w.problems).toEqual([])
  })
})

for (const [role, username] of Object.entries(USERS)) {
  test(`every menu page opens cleanly for ${role}`, async ({ page }) => {
    const w = watch(page)
    await login(page, username)
    const links = await page
      .getByRole('navigation', { name: 'Main menu' })
      .getByRole('link')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href')).filter((h): h is string => !!h && h.startsWith('/') && h !== '/tv'))
    expect(links.length).toBeGreaterThan(0)
    for (const href of links) {
      await page.goto(href)
      await page.waitForLoadState('networkidle')
      await expect(page.getByText(/You don.t have access|Page not found|Something went wrong/)).toHaveCount(0)
      await w.noLeaks(href)
    }
    expect(w.problems).toEqual([])
  })
}

import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * DPDP (24-Dec), against the real backend on a seeded database: Front Office records a
 * patient's consent (treatment yes, marketing no) and a privacy request; the consent form
 * prints with the choices ticked.
 */
test.use({ actionTimeout: 15_000 })
const API = process.env.SMOKE_API_URL ?? 'http://localhost:3000/api/v1'
const tag = Date.now().toString().slice(-5)

async function login(browser: Browser, username: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill(username)
  await page.getByLabel('Password', { exact: true }).fill('demo@123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  await page
    .getByRole('button', { name: 'Skip tour' })
    .click({ timeout: 3000 })
    .catch(() => undefined)
  return page
}

test('privacy: Front Office records consent and a request; the form prints', async ({ browser, request }) => {
  test.setTimeout(180_000)
  const token = ((await (await request.post(`${API}/auth/login-password`, { data: { identifier: 'priya.patil', password: 'demo@123' } })).json()).token as string) ?? ''
  const name = `Consent Patient ${tag}`
  const pat = await request.post(`${API}/opd/patients`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name, gender: 'F', dob: '1985-03-01', dobApprox: false, mobile: `98226${tag}`, category: 'general', allergies: [], chronicConditions: [] },
  })
  expect(pat.status(), await pat.text()).toBe(201)

  const page = await login(browser, 'priya.patil')
  await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Privacy & consent' }).click()
  await expect(page.getByRole('heading', { name: 'Privacy & consent' })).toBeVisible()
  // Front Office does not see the breach register.
  await expect(page.getByRole('tab', { name: 'Breaches' })).toHaveCount(0)

  await page.getByPlaceholder('UHID, mobile, name or ABHA').fill(name)
  await page.getByText(name).first().click()
  await expect(page.getByText('Not asked').first()).toBeVisible()
  await page.getByLabel('Agrees: Treatment and care').check({ force: true })
  await page.getByLabel('Agrees: Messages and reminders').check({ force: true })
  await expect(page.getByText('2 changes to save')).toBeVisible()
  await page.getByRole('button', { name: 'Save consent' }).click()
  await expect(page.getByText('Consent saved (2 changes)')).toBeVisible()
  await expect(page.getByText('Given · v1')).toHaveCount(2 + 2) // on record + history
  await page.getByLabel('Agrees: Messages and reminders').uncheck({ force: true })
  await page.getByRole('button', { name: 'Save consent' }).click()
  await expect(page.getByText('Consent saved (1 change)')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Messages and reminders' }).getByText('Withdrawn').first()).toBeVisible()

  await page.getByRole('link', { name: 'Print consent form' }).click()
  await expect(page.getByText('CONSENT FOR USE OF PERSONAL DATA')).toBeVisible()
  await expect(page.getByText(name, { exact: true })).toBeVisible()
  await page.goBack()

  await page.getByRole('tab', { name: 'Requests' }).click()
  await page.getByRole('button', { name: 'New request' }).click()
  const dlg = page.getByRole('dialog', { name: 'New privacy request' })
  await dlg.getByLabel('Asked by').fill(name)
  await dlg.getByLabel('Reply to').fill(`98226${tag}`)
  await dlg.getByLabel('What do they ask for?').fill('Copy of my reports')
  await dlg.getByRole('button', { name: 'Record request' }).click()
  await expect(page.getByText(/PR-\d{4} recorded: reply by/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: name }).getByText('90 days left')).toBeVisible()
  // Front Office takes requests; Admin closes them.
  await expect(page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Update' })).toHaveCount(0)
})

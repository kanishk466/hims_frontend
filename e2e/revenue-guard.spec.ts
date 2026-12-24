import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Revenue guard (23-Dec), against the real backend on a seeded database: a 20% discount
 * approved by Accounts shows up to review after a check, is
 * marked OK with a reason and moves to "Marked OK"; the rules dialog opens.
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

test('revenue guard: a big discount is flagged, marked OK and stays quiet', async ({ browser, request }) => {
  test.setTimeout(180_000)
  const tokenOf = async (identifier: string) => (await (await request.post(`${API}/auth/login-password`, { data: { identifier, password: 'demo@123' } })).json()).token as string
  const cashier = { Authorization: `Bearer ${await tokenOf('amit.joshi')}` }
  const accounts = { Authorization: `Bearer ${await tokenOf('kavita.shah')}` }
  const services = (await (await request.get(`${API}/masters/services`, { headers: cashier })).json()) as { id: string; group: string; openPrice: boolean; active: boolean; defaultRatePaise: number }[]
  const svc = services.find((s) => s.active && !s.openPrice && s.group !== 'consultation' && s.defaultRatePaise >= 10000)!
  const name = `Guard Patient ${tag}`
  const pat = await request.post(`${API}/opd/patients`, {
    headers: cashier,
    data: { name, gender: 'M', dob: '1980-01-01', dobApprox: false, mobile: `98224${tag}`, category: 'general', allergies: [], chronicConditions: [] },
  })
  expect(pat.status(), await pat.text()).toBe(201)
  // A 20% discount the cashier asks for and Accounts approves (the guard flags 20% and over).
  const bill = await request.post(`${API}/opd/billing/direct`, {
    headers: cashier,
    data: { patientId: (await pat.json()).id, payerId: 'cash', lines: [{ serviceId: svc.id, qty: 1 }], discountPercent: 20, discountReason: 'Staff relative' },
  })
  expect(bill.status(), await bill.text()).toBe(201)
  const b = (await bill.json()) as { id: string; billNo: string }
  const approved = await request.post(`${API}/opd/billing/${b.id}/discount`, { headers: accounts, data: { approve: true } })
  expect(approved.status(), await approved.text()).toBe(201)

  const page = await login(browser, 'kavita.shah')
  await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Revenue guard' }).click()
  await expect(page.getByRole('heading', { name: 'Revenue guard' })).toBeVisible()
  // A first visit runs the check by itself; check again to pick up the bill made just now.
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByText(/Last checked/)).toBeVisible()
  const row = page.getByRole('row').filter({ hasText: name }).filter({ hasText: `20% discount` })
  await expect(row).toBeVisible()
  await expect(row.getByText('Large or self-approved discount')).toBeVisible()
  await row.getByRole('button', { name: 'OK' }).click()
  await page.getByLabel('Why is this OK?').fill('Staff relative, MD said yes')
  await page.getByRole('button', { name: 'Mark OK' }).click()
  await expect(row).toHaveCount(0)

  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByText(/^Checked:/)).toBeVisible()
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: name })
      .filter({ hasText: `Bill ${b.billNo}` }),
  ).toHaveCount(0)
  await page.locator('.mantine-SegmentedControl-root').getByText('Marked OK', { exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: name }).getByText('OK by Kavita Shah: Staff relative, MD said yes')).toBeVisible()

  await page.getByRole('button', { name: 'Rules' }).click()
  await expect(page.getByRole('dialog', { name: 'Revenue guard rules' }).getByText('IPD doctor visits not charged')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
})

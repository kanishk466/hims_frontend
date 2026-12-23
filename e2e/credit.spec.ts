import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Credit control (23-Dec), against the real backend on a seeded database: two panel bills
 * (made through the API) are invoiced under a docket, printed, settled bill-wise with TDS,
 * a cheque advance is cleared and settles the rest; receivables update.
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

test('credit control: invoice with docket → print → bill-wise settlement with TDS → cheque advance cleared → settled', async ({ browser, request }) => {
  test.setTimeout(240_000)
  // Two panel bills for one Medi Assist patient, through the API (the counter flow is covered elsewhere).
  const auth = await request.post(`${API}/auth/login-password`, { data: { identifier: 'amit.joshi', password: 'demo@123' } })
  const token = (await auth.json()).token as string
  const h = { Authorization: `Bearer ${token}` }
  const panels = (await (await request.get(`${API}/masters/panels`, { headers: h })).json()) as { id: string; code: string }[]
  const panelId = panels.find((p) => p.code === 'MEDIASSIST')!.id
  const services = (await (await request.get(`${API}/masters/services`, { headers: h })).json()) as { id: string; group: string; openPrice: boolean; active: boolean; defaultRatePaise: number }[]
  const svc = services.find((s) => s.active && !s.openPrice && s.group !== 'consultation' && s.defaultRatePaise >= 10000)!
  const name = `Panel Patient ${tag}`
  const pat = await request.post(`${API}/opd/patients`, {
    headers: h,
    data: {
      name,
      gender: 'M',
      dob: '1975-03-03',
      dobApprox: false,
      mobile: `98${Date.now().toString().slice(-8)}`,
      category: 'general',
      allergies: [],
      chronicConditions: [],
      panelId,
      panelCardNo: `MA-${tag}`,
    },
  })
  expect(pat.ok(), await pat.text()).toBe(true)
  const patientId = (await pat.json()).id as string
  for (const qty of [1, 2]) {
    const b = await request.post(`${API}/opd/billing/direct`, { headers: h, data: { patientId, payerId: panelId, panelApprovalNo: `PA-${tag}-${qty}`, lines: [{ serviceId: svc.id, qty }] } })
    expect(b.ok(), await b.text()).toBe(true)
  }

  const cc = await login(browser, 'kavita.deshpande')
  // 1. Generate the invoice under a docket.
  await cc.goto('/credit/generate')
  await cc.getByRole('textbox', { name: 'Search' }).fill(name)
  const rows = cc.getByRole('row', { name: new RegExp(name) })
  await expect(rows).toHaveCount(2)
  await rows.nth(0).getByRole('checkbox').check()
  await rows.nth(1).getByRole('checkbox').check()
  await cc.getByLabel('Docket No.').fill(`DKT-${tag}`)
  await cc.getByRole('button', { name: 'Generate invoice' }).click()
  await expect(cc.getByRole('heading', { name: /PI\d{8}: Medi Assist TPA/ })).toBeVisible()
  const invoiceUrl = cc.url()

  // 2. Print (detailed) opens the claim.
  const popup = cc.waitForEvent('popup')
  await cc.getByRole('button', { name: 'Print detailed' }).click()
  const print = await popup
  await expect(print.getByText(`DKT-${tag}`)).toBeVisible()
  await expect(print.getByText(new RegExp(name)).first()).toBeVisible()
  await print.close()

  // 3. First bill: settle with TDS by bank transfer (the balance of row 1 split received + TDS).
  const billRows = cc.locator('tbody tr').filter({ has: cc.getByLabel(/^Received /) })
  const first = billRows.nth(0)
  const balance = (await first.locator('td').nth(4).innerText()).replace(/[₹,]/g, '')
  const tds = (Number(balance) * 0.1).toFixed(2)
  const received = (Number(balance) - Number(tds)).toFixed(2)
  await first.getByLabel(/^Received /).fill(received)
  await first.getByLabel(/^TDS /).fill(tds)
  await cc.getByLabel(/Reference \/ UTR/).fill(`UTR${tag}`)
  await cc.getByRole('button', { name: 'Save settlement' }).click()
  await expect(cc.getByText('Partly settled').first()).toBeVisible()

  // 4. Cheque advance from the panel, cleared, then it settles the second bill.
  await cc.goto('/credit/advance')
  await cc.getByRole('combobox', { name: 'Panel' }).click()
  await cc.getByRole('option', { name: 'Medi Assist TPA' }).click()
  await cc.getByLabel('Amount (₹)').fill('100000')
  await cc.getByRole('combobox', { name: 'Payment mode' }).click()
  await cc.getByRole('option', { name: 'Cheque' }).click()
  await cc.getByLabel(/Reference \/ cheque No\./).fill(`CHQ${tag}`)
  await cc.getByRole('button', { name: 'Save' }).click()
  const adv = cc.getByRole('row', { name: new RegExp(`CHQ${tag}`) })
  await expect(adv.getByText('Cheque pending')).toBeVisible()
  await adv.getByRole('button', { name: 'Clear' }).click()
  await expect(adv.getByText('Cleared')).toBeVisible()

  await cc.goto(invoiceUrl)
  const second = cc
    .locator('tbody tr')
    .filter({ has: cc.getByLabel(/^Received /) })
    .first()
  const bal2 = (await second.locator('td').nth(4).innerText()).replace(/[₹,]/g, '')
  await second.getByLabel(/^Received /).fill(bal2)
  await cc.getByRole('combobox', { name: 'Payment mode' }).click()
  await cc.getByRole('option', { name: /Panel advance/ }).click()
  await cc.getByRole('button', { name: 'Save settlement' }).click()
  await expect(cc.getByText('Settled', { exact: true }).first()).toBeVisible()
  await expect(cc.getByText(/PAR\d{8}/)).toBeVisible()

  // 5. Settled detail lists both settlements.
  await cc.goto('/credit/settlements')
  await expect(cc.getByRole('row', { name: new RegExp(`UTR${tag}`) })).toBeVisible()
})

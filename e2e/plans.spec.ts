import { createHmac } from 'node:crypto'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Subscription plans, phase 1 (18-Dec), against the real backend on a freshly seeded database.
 * The platform admin puts Sunrise Hospital on Starter; the lab technician then sees the lab and
 * pharmacy menus locked, lands on the Upgrade page, and the lab API itself answers 403
 * not_in_plan. A Laboratory add-on unlocks the lab again; Platform → Plans edits a price.
 * Everything is put back (Business, no add-ons, old price) at the end.
 */
const shots = process.env.SMOKE_SHOTS ?? 'test-results/plans'
const CLINIC = 'Sunrise Hospital'

/** RFC 6238 code for a base32 key (what an authenticator app shows). */
function totp(base32: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const ch of base32.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)))
  const h = createHmac('sha1', key).update(counter).digest()
  const o = h[h.length - 1]! & 0xf
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

async function skipTour(page: Page) {
  await page
    .getByRole('button', { name: 'Skip tour' })
    .click({ timeout: 4000 })
    .catch(() => undefined)
}

/** Platform super admin; sets up two-step login on the way (fresh seed). */
async function loginPlatform(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill('rohan.mehta')
  await page.getByLabel('Password', { exact: true }).fill('demo@123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const key = page.getByText(/^[A-Z2-7]{16,}$/)
  await expect(key).toBeVisible()
  const code = totp((await key.innerText()).trim())
  const pins = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]')
  for (let i = 0; i < 6; i++) await pins.nth(i).fill(code[i]!)
  await page.getByRole('button', { name: 'Confirm and turn on' }).click()
  await page
    .getByRole('button', { name: /saved|Continue|Done/i })
    .click({ timeout: 8000 })
    .catch(() => undefined)
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  await skipTour(page)
}

async function loginStaff(browser: Browser, username: string) {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage()
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill(username)
  await page.getByLabel('Password', { exact: true }).fill('demo@123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  await skipTour(page)
  return page
}

/** Platform → Clinics → Sunrise → Edit plan or status; `change` fills the form, then Save. */
async function editClinic(page: Page, change: (page: Page) => Promise<void>, shot?: string) {
  await page.goto('/platform/clinics')
  await page.getByRole('button', { name: `Actions for ${CLINIC}` }).click()
  await page.getByRole('menuitem', { name: 'Edit plan or status' }).click()
  await expect(page.getByRole('heading', { name: `Edit ${CLINIC}` })).toBeVisible()
  await change(page)
  if (shot) await page.screenshot({ path: `${shots}/${shot}` })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(`${CLINIC} updated.`)).toBeVisible()
}

async function pickPlan(page: Page, name: RegExp) {
  await page.getByRole('combobox', { name: 'Plan' }).click()
  await page.getByRole('option', { name }).click()
}

test('plans lock menus and APIs, add-ons unlock them, prices are editable; end dates, grace, read-only and renewals', async ({ page, browser }) => {
  test.setTimeout(300_000)
  let platformToken = ''
  page.on('request', (r) => {
    const h = r.headers()['authorization']
    if (h) platformToken = h
  })
  // 1. Platform admin: catalogue, then Sunrise → Starter.
  await loginPlatform(page)
  await page.getByRole('navigation', { name: 'Main menu' }).getByText('Plans', { exact: true }).click()
  const plans = page.getByRole('table')
  for (const name of [/^Trial/, /^Starter$/, /^Standard$/, /^Premium$/, /^Business$/]) await expect(plans.getByText(name)).toBeVisible()
  await expect(plans.getByText('₹1,999.00')).toBeVisible()
  await page.screenshot({ path: `${shots}/1-plans.png` })

  await editClinic(page, (p) => pickPlan(p, /^Starter/), '2-edit-starter.png')
  const row = page.getByRole('row').filter({ hasText: CLINIC })
  await expect(row.getByText('Starter')).toBeVisible()

  // 2. Lab technician on Starter: lab + pharmacy locked, Upgrade page, API refuses.
  const lab = await loginStaff(browser, 'nitin.kale')
  let labToken = ''
  lab.on('request', (r) => {
    const h = r.headers()['authorization']
    if (h) labToken = h
  })
  await lab.reload()
  const labNav = lab.getByRole('navigation', { name: 'Main menu' })
  const collection = labNav.getByRole('link', { name: /Sample collection/ })
  await expect(collection.getByLabel('Not in your plan')).toBeVisible()
  await expect(labNav.getByRole('link', { name: /Requisitions/ }).getByLabel('Not in your plan')).toBeVisible()
  await expect(labNav.getByRole('link', { name: /Patient History/ }).getByLabel('Not in your plan')).toHaveCount(0)
  await lab.screenshot({ path: `${shots}/3-locked-menu.png` })

  await collection.click()
  await expect(lab).toHaveURL(/\/upgrade\?screen=labCollection/)
  await expect(lab.getByRole('heading', { name: 'Sample collection is not in your plan' })).toBeVisible()
  await expect(lab.getByText('Your clinic is on the Starter plan.', { exact: false })).toBeVisible()
  await lab.screenshot({ path: `${shots}/4-upgrade.png` })

  // Typing the address leads to the same Upgrade page...
  await lab.goto('/lab/collection')
  await expect(lab).toHaveURL(/\/upgrade\?screen=labCollection/)
  // ...and the server itself refuses the data, whatever the browser does.
  const api = process.env.SMOKE_API_URL ?? 'http://localhost:3000/api/v1'
  const auth = { authorization: labToken }
  const refused = await lab.request.get(`${api}/lab/lists`, { headers: auth })
  expect(refused.status()).toBe(403)
  expect(await refused.text()).toContain('not_in_plan')
  expect((await lab.request.get(`${api}/auth/session`, { headers: auth })).status()).toBe(200)

  // 3. Laboratory add-on on top of Starter.
  await editClinic(
    page,
    async (p) => {
      await p.getByRole('combobox', { name: 'Add-ons' }).click()
      await p.getByRole('option', { name: /^Laboratory/ }).click()
      await p.keyboard.press('Escape')
    },
    '6-addon.png',
  )
  await expect(row.getByText(/Starter/)).toBeVisible()

  await lab.goto('/')
  await expect(labNav).toBeVisible()
  await expect(collection.getByLabel('Not in your plan')).toHaveCount(0)
  await expect(labNav.getByRole('link', { name: /Requisitions/ }).getByLabel('Not in your plan')).toBeVisible()
  await collection.click()
  await expect(lab).toHaveURL(/\/lab\/collection/)
  await expect(lab.getByRole('heading', { name: /Sample collection/ })).toBeVisible()
  expect((await lab.request.get(`${api}/lab/lists`, { headers: { authorization: labToken } })).status()).toBe(200)
  await lab.screenshot({ path: `${shots}/7-lab-unlocked.png` })

  // 4. Price change in Platform → Plans shows on the Upgrade page.
  await page.goto('/platform/plans')
  await page.getByRole('row').filter({ hasText: 'Starter' }).getByRole('button', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Price per month').fill('2499')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(plans.getByText('₹2,499.00')).toBeVisible()
  await lab.goto('/upgrade')
  await expect(lab.getByText(/₹2,499/)).toBeVisible()
  await expect(lab.getByText('add-on', { exact: true })).toBeVisible()
  // Only the screen being shown is marked; the other locked items are not.
  await expect(labNav.locator('[data-active]')).toHaveCount(0)
  await lab.screenshot({ path: `${shots}/8-new-price.png` })

  // 5. Put everything back.
  await page.getByRole('row').filter({ hasText: 'Starter' }).getByRole('button', { name: 'Edit' }).click()
  await dialog.getByLabel('Price per month').fill('1999')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(plans.getByText('₹1,999.00')).toBeVisible()
  await editClinic(page, async (p) => {
    // Backspace in an empty Add-ons box removes the last add-on (Laboratory).
    await p.getByRole('combobox', { name: 'Add-ons' }).focus()
    await p.keyboard.press('Backspace')
    await p.keyboard.press('Escape')
    await pickPlan(p, /^Business/)
  })
  await expect(row.getByText('Business')).toBeVisible()
  await expect(row.getByText(/add-on/i)).toHaveCount(0)
  await lab.goto('/')
  await expect(labNav).toBeVisible()
  await expect(labNav.getByLabel('Not in your plan')).toHaveCount(0)

  // ---- Phase 2 (19-Dec): renewals, end date, grace, read-only ----
  const openRenew = async () => {
    await page.goto('/platform/clinics')
    await page.getByRole('button', { name: `Actions for ${CLINIC}` }).click()
    await page.getByRole('menuitem', { name: 'Renew plan / record payment' }).click()
    const modal = page.getByRole('dialog', { name: `Renew ${CLINIC}` })
    await expect(modal).toBeVisible()
    return modal
  }

  // 6. Record a yearly payment: the plan runs a year from today, and the payment is listed.
  let modal = await openRenew()
  await expect(modal.getByText('No end date')).toBeVisible()
  await modal.getByLabel('Amount received (₹)').fill('71988')
  await modal.getByLabel('Reference').fill('UTR-E2E-1')
  await expect(modal.getByText(/The plan will run until/)).toBeVisible()
  await page.screenshot({ path: `${shots}/9-renew.png` })
  await modal.getByRole('button', { name: 'Record payment and renew' }).click()
  await expect(page.getByText(new RegExp(`${CLINIC} renewed until`))).toBeVisible()
  await expect(row.getByText(/Ends .* · 36[456] days left/)).toBeVisible()
  modal = await openRenew()
  const payments = modal.getByRole('table', { name: 'Payments recorded' })
  await expect(payments.getByText('₹71,988.00')).toBeVisible()
  await expect(payments.getByText('UTR-E2E-1')).toBeVisible()
  await page.keyboard.press('Escape')

  // 7. End date set back past the grace days → read-only for the whole clinic.
  await editClinic(
    page,
    async (p) => {
      // Cleared first, the calendar opens on this month; then a date in last month.
      await p.getByRole('button', { name: 'Clear plan end date' }).click()
      await p.getByRole('button', { name: 'Plan ends on' }).click()
      await p.locator('[data-direction="previous"]').first().click()
      await p.locator('table button:not([data-outside])').filter({ hasText: /^1$/ }).first().click()
    },
    '10-end-date.png',
  )
  await expect(row.getByText('Read-only')).toBeVisible()

  const desk = await loginStaff(browser, 'priya.patil')
  const banner = desk.getByRole('alert', { name: 'Plan status' })
  await expect(banner).toContainText('Read-only')
  await expect(banner).toContainText('You can view and print')
  // Reading still works; saving does not, and says why.
  await desk.goto('/opd/registration')
  await desk.getByRole('combobox', { name: 'Title' }).click()
  await desk.getByRole('option', { name: 'Mrs', exact: true }).click()
  await desk.getByLabel('Full name').fill('Read Only Test')
  await desk.getByText('Female', { exact: true }).click()
  await desk.getByRole('textbox', { name: /^Age/ }).fill('30')
  await desk.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
  await desk.getByRole('textbox', { name: 'Guardian / next of kin' }).fill('Test Guardian')
  await desk.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(desk.getByText(/The app is read-only/).first()).toBeVisible()
  await desk.screenshot({ path: `${shots}/11-read-only.png` })

  // 8. Ended yesterday → grace: everything works, the banner says until when.
  const clinics = (await (await page.request.get(`${api}/platform/clinics`, { headers: { authorization: platformToken } })).json()) as {
    id: string
    name: string
    plan: string
    status: string
    beds: number
  }[]
  const sunrise = clinics.find((c) => c.name === CLINIC)!
  const yesterday = new Date(Date.now() + 5.5 * 3_600_000 - 86_400_000).toISOString().slice(0, 10)
  const patched = await page.request.patch(`${api}/platform/clinics/${sunrise.id}`, {
    headers: { authorization: platformToken },
    data: { name: sunrise.name, plan: sunrise.plan, status: sunrise.status, beds: sunrise.beds, planExpiresOn: yesterday },
  })
  expect(patched.status()).toBe(200)
  await desk.goto('/')
  const grace = desk.getByRole('status', { name: 'Plan status' })
  await expect(grace).toContainText('Everything works until')
  await desk.screenshot({ path: `${shots}/12-grace.png` })

  // 9. Renewal unlocks at once; clear the end date to leave the demo as it was.
  modal = await openRenew()
  await modal.getByLabel('Months paid for').fill('1')
  await modal.getByRole('button', { name: 'Record payment and renew' }).click()
  await expect(page.getByText(new RegExp(`${CLINIC} renewed until`))).toBeVisible()
  await desk.goto('/')
  await expect(desk.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  await expect(desk.getByLabel('Plan status')).toHaveCount(0)
  await editClinic(page, async (p) => {
    await p.getByRole('button', { name: 'Clear plan end date' }).click()
  })
  await expect(row.getByText('No end date')).toBeVisible()
})

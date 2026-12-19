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

test('plans lock menus and APIs, add-ons unlock them, prices are editable', async ({ page, browser }) => {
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
})

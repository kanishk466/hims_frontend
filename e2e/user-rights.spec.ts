import { createHmac } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

/**
 * User rights (13-Dec) against the real backend, on a freshly seeded database:
 * header without the date, Role & Menu Configuration (menus only), User Registration and Right
 * (details / roles / rights tabs), and Copy rights. Signs in as the seed's Clinic Admin, who sets
 * up two-step login on the way (the code is worked out from the key the page shows).
 */
const shots = process.env.SMOKE_SHOTS ?? 'test-results/user-rights'
const stamp = Date.now().toString().slice(-6)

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

async function loginAdmin(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill('sanjay.kulkarni')
  await page.getByLabel('Password', { exact: true }).fill('demo@123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const key = page.getByText(/^[A-Z2-7]{16,}$/)
  await expect(key).toBeVisible()
  const code = totp((await key.innerText()).trim())
  const pins = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]')
  for (let i = 0; i < 6; i++) await pins.nth(i).fill(code[i]!)
  await page.getByRole('button', { name: 'Confirm and turn on' }).click()
  // Recovery codes may be shown once.
  const done = page.getByRole('button', { name: /saved|Continue|Done/i })
  await done.click({ timeout: 8000 }).catch(() => undefined)
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  await page
    .getByRole('button', { name: 'Skip tour' })
    .click({ timeout: 5000 })
    .catch(() => undefined)
}

test('roles give menus, users get rights, and rights can be copied', async ({ page }) => {
  await loginAdmin(page)
  const nav = page.getByRole('navigation', { name: 'Main menu' })
  const header = page.getByRole('banner')
  // Header: no date, and just the role under the name.
  await expect(header.getByText(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/)).toHaveCount(0)
  await expect(header.getByText('Clinic Admin', { exact: true })).toBeVisible()
  await page.screenshot({ path: `${shots}/1-header.png` })

  // Role & Menu Configuration: View column only, no discount limit.
  await nav.getByText('Role & Menu Configuration', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Role & Menu Configuration' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Roles' }).getByText('Pharmacist', { exact: true }).click()
  const menuGrid = page.getByRole('table', { name: 'Menu grid' })
  await expect(menuGrid).toBeVisible()
  await expect(menuGrid.getByRole('columnheader', { name: 'Create' })).toHaveCount(0)
  await expect(page.getByLabel('Discount limit')).toHaveCount(0)
  await expect(menuGrid.getByRole('checkbox', { name: 'Pharmacy › Patient issue (sales) › View' })).toBeChecked()
  await page.screenshot({ path: `${shots}/2-role-menus.png`, fullPage: true })

  // An existing user keeps the rights they had through their role (moved by the migration).
  // Picking a menu hid the sidebar: ☰ brings it back.
  await page.getByRole('button', { name: 'Show menu' }).click()
  await nav.getByText('User Registration and Right', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'User Registration and Right' })).toBeVisible()
  await page.getByRole('button', { name: 'Actions for Amit Joshi' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('tab', { name: /3\. Rights/ }).click()
  const amitRights = page.getByRole('table', { name: 'User rights' })
  await expect(amitRights.getByRole('checkbox', { name: 'OPD › Billing counter › Create (Cashier)' })).toBeChecked()
  await page.screenshot({ path: `${shots}/3-amit-rights.png`, fullPage: true })
  await page.getByRole('button', { name: 'Cancel' }).click()

  // A new user over the three tabs.
  await page.getByRole('button', { name: 'Add user' }).click()
  await page.getByRole('combobox', { name: 'Title' }).click()
  await page.getByRole('option', { name: 'Mr', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Gender' })).toHaveValue('Male')
  await page.getByRole('textbox', { name: 'Full name' }).fill(`Rights Tester ${stamp}`)
  await page.getByRole('textbox', { name: 'Job title' }).fill('Pharmacy Assistant')
  await page.getByRole('combobox', { name: 'Department' }).click()
  await page.getByRole('option', { name: 'Pharmacy' }).click()
  await page.getByRole('textbox', { name: 'Mobile number' }).fill(`97${stamp}12`.slice(0, 10))
  await page.getByRole('textbox', { name: 'Full address' }).fill('5 Station Road')
  await page.getByRole('combobox', { name: 'State' }).click()
  await page.getByRole('option', { name: 'Maharashtra' }).click()
  await page.getByRole('textbox', { name: 'City' }).fill('Pune')
  await page.getByRole('textbox', { name: 'Pin code' }).fill('411001')
  await page.screenshot({ path: `${shots}/4-details.png`, fullPage: true })
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('combobox', { name: 'Roles' }).click()
  await page.getByRole('option', { name: 'Pharmacist' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Next' }).click()
  const grid = page.getByRole('table', { name: 'User rights' })
  const create = grid.getByRole('checkbox', { name: 'Pharmacy › Patient issue (sales) › Create (Pharmacist)' })
  await expect(create).not.toBeChecked()
  await create.check()
  await page.screenshot({ path: `${shots}/5-rights.png`, fullPage: true })
  await page.getByRole('button', { name: 'Save and send invite' }).click()
  await expect(page.getByText('Invite created')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()

  // Copy Amit's rights to the new user.
  await page.getByRole('button', { name: 'Actions for Amit Joshi' }).click()
  await page.getByRole('menuitem', { name: 'Copy rights to other users' }).click()
  const dialog = page.getByRole('dialog', { name: 'Copy rights of Amit Joshi' })
  await dialog.getByRole('combobox', { name: 'Copy to' }).click()
  await page.getByRole('option', { name: new RegExp(`Rights Tester ${stamp}`) }).click()
  await page.keyboard.press('Escape')
  await page.screenshot({ path: `${shots}/6-copy.png` })
  await dialog.getByRole('button', { name: 'Copy rights' }).click()
  await expect(dialog).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: `Rights Tester ${stamp}` })
  await expect(row.getByText('Cashier', { exact: true })).toBeVisible()
  await expect(row.getByText('Pharmacist', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: `${shots}/7-after-copy.png` })
})

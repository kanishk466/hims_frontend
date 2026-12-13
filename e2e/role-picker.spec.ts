import { expect, test } from '@playwright/test'

/** Role picker (12-Dec) against the real backend. Needs priya.patil to hold a second role (Pharmacist; menus only, 13-Dec). */
test('role picker shows one role’s modules at a time', async ({ page }) => {
  const shots = process.env.SMOKE_SHOTS ?? 'test-results/role-picker'
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill('priya.patil')
  await page.getByLabel('Password', { exact: true }).fill('demo@123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const nav = page.getByRole('navigation', { name: 'Main menu' })
  await expect(nav).toBeVisible()
  await expect(nav.getByText('Appointments & Check-in', { exact: true })).toBeVisible()
  await expect(nav.getByText('View sales', { exact: true })).toBeVisible()
  await page.screenshot({ path: `${shots}/1-all-roles.png` })

  await page.getByRole('button', { name: 'Working as' }).click()
  await page.screenshot({ path: `${shots}/1b-popup.png` })
  await page.getByRole('dialog').getByRole('textbox', { name: 'Search roles' }).fill('pharm')
  await page.getByRole('dialog').getByRole('button', { name: 'Pharmacist' }).click()
  await expect(nav.getByText('Appointments & Check-in', { exact: true })).toHaveCount(0)
  await expect(nav.getByText('View sales', { exact: true })).toBeVisible()
  await page.screenshot({ path: `${shots}/2-pharmacist.png` })

  await page.getByRole('button', { name: 'Working as' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Front Office' }).click()
  await expect(nav.getByText('View sales', { exact: true })).toHaveCount(0)
  await expect(nav.getByText('Appointments & Check-in', { exact: true })).toBeVisible()
  // Remembered after a reload.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Working as' })).toHaveText('Front Office')
  await expect(page.getByRole('banner').getByText('Front Office', { exact: true }).last()).toBeVisible()
  await expect(nav.getByText('View sales', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: `${shots}/3-front-office.png` })
})

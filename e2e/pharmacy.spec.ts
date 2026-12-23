import { expect, test, type Page } from '@playwright/test'

/**
 * Pharmacy (10-Dec) against the real backend, as the seeded pharmacist (rahul.pawar):
 * stock in, sell to a walk-in, take the payment, return an item, check stock and a report.
 */
const PASSWORD = 'demo@123'
const SHOTS = process.env.SMOKE_SHOTS ?? 'test-results/pharmacy'
const LEAKS = /\b(null|undefined|NaN)\b|\[object Object\]|Invalid Date/

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill('rahul.pawar')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
}
async function noLeaks(page: Page, where: string) {
  const text = await page.locator('main').innerText()
  expect(text.match(LEAKS), `${where} shows a raw value`).toBeNull()
}

test.describe('pharmacy', () => {
  test.describe.configure({ mode: 'serial' })
  const errors: string[] = []

  test('the pharmacist runs the counter end to end', async ({ page }) => {
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`)
    })
    await login(page)

    // Stock entry: a purchase with one batch.
    await page.goto('/pharmacy/stock-entry')
    await page.getByRole('combobox', { name: 'Supplier' }).click()
    await page.getByRole('option', { name: /Shree Medical/ }).click()
    const invoice = `INV-${Date.now().toString().slice(-6)}`
    await page.getByLabel('Invoice no.').fill(invoice)
    await page.getByRole('combobox', { name: 'Add item' }).fill('Pan')
    await page.getByRole('option', { name: /Pan 40 mg/ }).first().click()
    await page.getByLabel('Batch of Pan 40 mg').fill('PN9001')
    await page.getByLabel('Expiry of Pan 40 mg').click()
    // Expiry is a month picker: next year, June (saved as 30 June).
    await page.locator('[data-direction="next"]').first().click()
    await page.getByRole('button', { name: /^Jun$/ }).first().click()
    await page.getByLabel('Quantity of Pan 40 mg', { exact: true }).fill('100')
    await page.getByLabel('Cost of Pan 40 mg', { exact: true }).fill('6.5')
    await page.getByLabel('MRP of Pan 40 mg', { exact: true }).fill('11.5')
    await page.screenshot({ path: `${SHOTS}/1-stock-entry.png`, fullPage: true })
    await page.getByRole('button', { name: 'Save & post' }).click()
    await expect(page.getByText(/added to stock/)).toBeVisible()

    // Patient issue: walk-in, two items.
    await page.goto('/pharmacy/issue')
    await page.locator('label', { hasText: /^Walk-in$/ }).click()
    await page.getByLabel('Customer name').fill('Smoke Walkin')
    await page.getByLabel('Mobile').fill('9876500011')
    const search = page.getByRole('combobox', { name: 'Search item to sell' })
    await search.fill('Crocin')
    await page.getByRole('option', { name: /Crocin 500 mg/ }).first().click()
    await page.getByLabel('Quantity of Crocin 500 mg', { exact: true }).fill('10')
    await search.fill('Pan')
    await page.getByRole('option', { name: /Pan 40 mg/ }).first().click()
    await page.getByLabel('Quantity of Pan 40 mg', { exact: true }).fill('5')
    await expect(page.getByLabel('Bill total')).not.toHaveText('₹0.00')
    await expect(page.getByText(/Batches used:/)).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/2-patient-issue.png`, fullPage: true })
    await noLeaks(page, 'Patient issue')
    await page.getByRole('button', { name: /Save bill/ }).click()
    const pay = page.getByRole('dialog', { name: /Take payment/ })
    await expect(pay).toBeVisible()
    const billNo = (await pay.innerText()).match(/PHB\/[\w-]+\/\d+/)![0]
    await page.screenshot({ path: `${SHOTS}/3-payment.png` })
    await pay.getByRole('button', { name: /received/ }).click()
    await expect(page.getByRole('dialog', { name: 'Payment received' })).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()

    // View sales shows it paid.
    await page.goto('/pharmacy/sales')
    const row = page.getByRole('row', { name: new RegExp(billNo.replace(/\//g, '\\/')) })
    await expect(row).toContainText('Paid')
    await expect(row).toContainText('Walk-in')
    await page.screenshot({ path: `${SHOTS}/4-sales.png`, fullPage: true })

    // The invoice prints with batch and GST.
    await row.getByRole('button', { name: /Actions for/ }).click()
    const href = await page.getByRole('menuitem', { name: 'Print invoice' }).getAttribute('href')
    await page.keyboard.press('Escape')
    const print = await page.context().newPage()
    await print.goto(href!)
    await expect(print.getByText('PHARMACY TAX INVOICE', { exact: false })).toBeVisible()
    await expect(print.getByText('Taxable')).toBeVisible()
    await print.screenshot({ path: `${SHOTS}/4b-invoice.png`, fullPage: true })
    await print.close()

    // Return 2 Crocin: cash refund, stock back.
    await page.goto('/pharmacy/returns')
    await page.getByLabel('Bill or receipt number').fill(billNo)
    await page.getByRole('button', { name: 'Find' }).click()
    await page.getByLabel(/Return quantity of Crocin 500 mg/).first().fill('2')
    await page.getByLabel('Reason').fill('Course changed')
    await page.screenshot({ path: `${SHOTS}/5-return.png`, fullPage: true })
    await page.getByRole('button', { name: 'Save return' }).click()
    await expect(page.getByText(/Refund ₹3\.80 in cash/)).toBeVisible()

    // Stock & tools and a report render real data.
    await page.goto('/pharmacy/stock')
    await expect(page.getByText('Pan 40 mg')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/6-stock.png`, fullPage: true })
    await noLeaks(page, 'Stock')
    await page.goto('/pharmacy/reports?report=salesRegister')
    await expect(page.getByText(billNo)).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/7-report.png`, fullPage: true })
    await noLeaks(page, 'Report')

    expect(errors).toEqual([])
  })
})

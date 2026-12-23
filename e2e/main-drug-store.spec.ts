import { expect, test, type Page } from '@playwright/test'

/**
 * Main Drug Store (13-Dec) against the real backend on a fresh seed: purchase request → HOD and
 * final approval → purchase order (approved, printed) → GRN by PO saved as a draft and posted →
 * stock take counted by the pharmacist and approved by the MD.
 */
const PASSWORD = 'demo@123'
const SHOTS = process.env.SMOKE_SHOTS ?? 'test-results/main-drug-store'

function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('response', (r) => {
    if (r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`)
  })
  return problems
}
async function login(page: Page, username: string) {
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  await page
    .getByRole('button', { name: 'Skip tour' })
    .click({ timeout: 3000 })
    .catch(() => undefined)
}
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' })

test.describe('main drug store', () => {
  test.describe.configure({ mode: 'serial' })
  let prNo = ''
  let poNo = ''

  test('pharmacist raises a purchase request', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await expect(menu(page).getByRole('link', { name: 'Purchase request' })).toBeVisible()
    await expect(menu(page).getByRole('link', { name: 'Purchase order' })).toBeVisible()
    await expect(menu(page).getByRole('link', { name: 'Stock take' })).toBeVisible()
    await page.goto('/pharmacy/purchase-requests')
    await expect(page.getByRole('combobox', { name: 'Store' })).toHaveValue('Pharmacist')
    await page.getByRole('combobox', { name: 'Add item' }).fill('croc')
    await page
      .getByRole('option', { name: /Crocin/ })
      .first()
      .click()
    await page.getByLabel('Quantity of Crocin 500 mg', { exact: true }).fill('100')
    await page.getByLabel('Estimated rate of Crocin 500 mg').fill('1.50')
    await page.screenshot({ path: `${SHOTS}/1-pr-create.png`, fullPage: true })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    const ok = page.getByText(/PR\/.* sent to the HOD/)
    await expect(ok).toBeVisible()
    prNo = (await ok.innerText()).match(/PR\/[^ ]+/)![0]
    expect(problems).toEqual([])
  })

  test('MD approves it at both levels', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'arvind.deshmukh')
    await page.goto('/pharmacy/purchase-requests')
    await page.getByRole('tab', { name: 'PR approval' }).click()
    const hod = page.getByRole('table', { name: 'Waiting for HOD approval' })
    await hod.getByRole('checkbox', { name: `Select ${prNo}` }).check()
    await page.screenshot({ path: `${SHOTS}/2-pr-approval.png`, fullPage: true })
    await page
      .getByRole('button', { name: /^Approve \(1\)/ })
      .first()
      .click()
    const fin = page.getByRole('table', { name: 'Waiting for final approval (Admin / Purchase)' })
    await fin.getByText(prNo).click()
    await page.getByLabel('Approve quantity of Crocin 500 mg').fill('80')
    await page.getByRole('button', { name: `Approve ${prNo} with these quantities` }).click()
    await expect(fin.getByText(prNo)).toHaveCount(0)
    await page.getByRole('tab', { name: 'View purchase requests' }).click()
    const row = page.getByRole('row').filter({ hasText: prNo })
    await expect(row.getByText('Approved', { exact: true })).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/3-pr-list.png`, fullPage: true })
    expect(problems).toEqual([])
  })

  test('pharmacist orders it; MD approves the order', async ({ page, browser }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/pharmacy/purchase-orders')
    await page.getByRole('combobox', { name: 'Supplier' }).click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Add from approved purchase requests' }).click()
    const d = page.getByRole('dialog', { name: 'Approved purchase requests' })
    await d.getByRole('checkbox', { name: `Pick Crocin 500 mg from ${prNo}` }).check()
    await d.getByRole('button', { name: 'Add 1 line' }).click()
    await expect(page.getByLabel('Quantity of Crocin 500 mg', { exact: true })).toHaveValue('80')
    await page.getByLabel('Rate of Crocin 500 mg').fill('1.40')
    await page.screenshot({ path: `${SHOTS}/4-po-create.png`, fullPage: true })
    await page.getByRole('button', { name: 'Save purchase order' }).click()
    const ok = page.getByText(/PO\/.* saved for/)
    await expect(ok).toBeVisible()
    poNo = (await ok.innerText()).match(/PO\/[^ ]+/)![0]

    const md = await browser.newPage()
    await login(md, 'arvind.deshmukh')
    await md.goto('/pharmacy/purchase-orders')
    const row = md.getByRole('row').filter({ hasText: poNo })
    await row.getByRole('button', { name: 'Approve' }).click()
    await expect(row.getByText('Approved', { exact: true })).toBeVisible()
    await md.close()
    await page.getByRole('tab', { name: 'View purchase orders' }).click()
    const mine = page.getByRole('row').filter({ hasText: poNo })
    await expect(mine.getByText('Approved', { exact: true })).toBeVisible()
    const [print] = await Promise.all([page.waitForEvent('popup'), mine.getByRole('link', { name: `Print ${poNo}` }).click()])
    await expect(print.getByText('PURCHASE ORDER', { exact: true })).toBeVisible()
    await print.screenshot({ path: `${SHOTS}/4b-po-print.png`, fullPage: true })
    expect(problems).toEqual([])
  })

  test('GRN by purchase order: draft, then post', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/pharmacy/stock-entry')
    await page.getByText('GRN by purchase order').click()
    await page.getByRole('combobox', { name: 'Purchase order' }).click()
    await page.getByRole('option', { name: new RegExp(poNo.replace(/\//g, '\\/')) }).click()
    await expect(page.getByLabel('Quantity of Crocin 500 mg', { exact: true })).toHaveValue('80')
    await page.getByLabel('Batch of Crocin 500 mg').fill('CR-PO1')
    await page.getByLabel('Expiry of Crocin 500 mg').click()
    // Expiry is a month picker: next year, June (saved as 30 June).
    await page.locator('[data-direction="next"]').first().click()
    await page.getByRole('button', { name: /^Jun$/ }).first().click()
    await page.getByLabel('MRP of Crocin 500 mg').fill('2.50')
    await page.getByLabel('Invoice no.').fill(`INV-${Date.now().toString().slice(-6)}`)
    await page.screenshot({ path: `${SHOTS}/5-grn-by-po.png`, fullPage: true })
    await page.getByRole('button', { name: 'Save draft' }).click()
    await expect(page.getByText(/saved as a draft/)).toBeVisible()
    await page.getByRole('tab', { name: 'View PO / direct GRN' }).click()
    await page.getByText('Drafts', { exact: true }).click()
    const row = page.getByRole('row').filter({ hasText: poNo })
    await expect(row.getByText('Draft', { exact: true })).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/6-grn-drafts.png`, fullPage: true })
    await row.getByRole('button', { name: 'Post' }).click()
    await expect(page.getByText(/posted into stock/)).toBeVisible()
    expect(problems).toEqual([])
  })

  test('stock take: pharmacist counts, MD approves', async ({ page, browser }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/pharmacy/stock-take')
    await page.getByRole('combobox', { name: 'Store or role counted' }).click()
    await page.getByRole('option', { name: 'Pharmacist' }).click()
    await page.getByRole('combobox', { name: "Add an item's batches" }).fill('croc')
    await page
      .getByRole('option', { name: /Crocin/ })
      .first()
      .click()
    const counted = page.getByLabel(/Counted quantity of Crocin 500 mg batch/).first()
    await expect(counted).toBeVisible()
    await counted.fill('1')
    await page.screenshot({ path: `${SHOTS}/7-stock-take.png`, fullPage: true })
    await page.getByRole('button', { name: 'Save for approval' }).click()
    const ok = page.getByText(/STT\/.* saved with/)
    await expect(ok).toBeVisible()
    const takeNo = (await ok.innerText()).match(/STT\/[^ ]+/)![0]

    const md = await browser.newPage()
    await login(md, 'arvind.deshmukh')
    await md.goto('/pharmacy/stock-take')
    const row = md.getByRole('row').filter({ hasText: takeNo })
    await row.getByRole('button', { name: 'Approve' }).click()
    await expect(md.getByText(/approved: stock corrected/)).toBeVisible()
    await md.screenshot({ path: `${SHOTS}/8-stock-take-approved.png`, fullPage: true })
    await md.close()
    expect(problems).toEqual([])
  })
})

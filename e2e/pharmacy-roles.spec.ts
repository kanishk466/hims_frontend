import { expect, test, type Page } from '@playwright/test'

/**
 * Pharmacy (10-Dec), every role that touches it, against the real backend on a fresh seed
 * (with the seed patient's prescription re-signed today). Run after e2e/pharmacy.spec.ts or alone.
 */
const PASSWORD = 'demo@123'
const SHOTS = process.env.SMOKE_SHOTS ?? 'test-results/pharmacy'
const LEAKS = /\b(null|undefined|NaN)\b|\[object Object\]|Invalid Date/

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
}
async function noLeaks(page: Page, where: string, problems: string[]) {
  await page.waitForLoadState('networkidle')
  const text = await page.locator('main').innerText()
  const m = text.match(LEAKS)
  if (m) problems.push(`${where}: "${m[0]}" near "${text.slice(Math.max(0, m.index! - 50), m.index! + 20).replace(/\s+/g, ' ')}"`)
}
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' })

test.describe('pharmacy by role', () => {
  test.describe.configure({ mode: 'serial' })

  test('nurse: sees only her pharmacy screens and raises a requisition', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'sneha.gaikwad')
    await expect(menu(page).getByRole('link', { name: 'Requisitions' })).toBeVisible()
    await expect(menu(page).getByRole('link', { name: 'Consume items' })).toBeVisible()
    await expect(menu(page).getByRole('link', { name: 'Patient issue' })).toHaveCount(0)
    await expect(menu(page).getByRole('link', { name: 'Stock entry' })).toHaveCount(0)
    await page.goto('/pharmacy/issue')
    await expect(page.getByText(/permission|not allowed|don.t have access/i).first()).toBeVisible()

    await page.goto('/pharmacy/requisitions')
    await page.getByRole('tab', { name: 'New requisition' }).click()
    // Role-wise (12-Dec): the nurse's only role is filled in as the requesting role.
    await expect(page.getByRole('combobox', { name: 'Requesting role' })).toHaveValue('Nurse')
    await page.locator('label', { hasText: /^Urgent$/ }).click()
    await page.getByRole('combobox', { name: 'Add item' }).fill('glov')
    await page.getByRole('option', { name: /Surgical gloves/ }).click()
    await page.getByLabel('Quantity of Surgical gloves').fill('40')
    await page.getByRole('combobox', { name: 'Add item' }).fill('croc')
    await page.getByRole('option', { name: /Crocin/ }).first().click()
    await page.getByLabel('Quantity of Crocin 500 mg').fill('20')
    await page.screenshot({ path: `${SHOTS}/r1-nurse-requisition.png`, fullPage: true })
    await page.getByRole('button', { name: 'Raise requisition' }).click()
    await expect(page.getByText(/now waits for approval/)).toBeVisible()
    await page.getByRole('tab', { name: 'Requisitions' }).click()
    await expect(page.getByText('Waiting for approval').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Approve / reject' })).toHaveCount(0)
    await noLeaks(page, 'nurse requisitions', problems)
    expect(problems).toEqual([])
  })

  test('MD: approves with a cut quantity', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'arvind.deshmukh')
    await page.goto('/pharmacy/requisitions')
    await page.getByRole('button', { name: 'Approve / reject' }).first().click()
    const d = page.getByRole('dialog')
    await d.getByLabel('Approved quantity of Surgical gloves').fill('30')
    await page.screenshot({ path: `${SHOTS}/r2-md-approve.png` })
    await d.getByRole('button', { name: 'Approve', exact: true }).click()
    await expect(page.getByText('Approved').first()).toBeVisible()
    expect(problems).toEqual([])
  })

  test('pharmacist: issues part, then the rest', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/pharmacy/dept-issue')
    await page.getByRole('button', { name: 'Issue' }).first().click()
    let d = page.getByRole('dialog')
    await expect(d.getByLabel('Issue quantity of Surgical gloves')).toHaveValue('30')
    await d.getByLabel('Issue quantity of Surgical gloves').fill('10')
    await d.getByLabel('Issue quantity of Crocin 500 mg').fill('0')
    await page.screenshot({ path: `${SHOTS}/r3-issue.png` })
    await d.getByRole('button', { name: 'Issue', exact: true }).click()
    await expect(page.getByText(/issued in part/)).toBeVisible()
    await page.getByRole('button', { name: 'Issue' }).first().click()
    d = page.getByRole('dialog')
    await expect(d.getByLabel('Issue quantity of Surgical gloves')).toHaveValue('20')
    await d.getByRole('button', { name: 'Issue', exact: true }).click()
    await expect(page.getByText(/issued in full/)).toBeVisible()
    await noLeaks(page, 'dept issue', problems)
    expect(problems).toEqual([])
  })

  test('nurse: consumes and returns the rest', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'sneha.gaikwad')
    await page.goto('/pharmacy/consume')
    await page.getByRole('combobox', { name: 'Role' }).click()
    await page.getByRole('option', { name: 'Nurse', exact: true }).click()
    await page.getByRole('combobox', { name: 'Add item' }).click()
    await page.getByRole('option', { name: /Surgical gloves · 30/ }).click()
    await page.getByLabel('Used quantity of Surgical gloves').fill('12')
    await page.getByRole('button', { name: 'Save consumption' }).click()
    await expect(page.getByText(/saved\./).first()).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/r4-consume.png`, fullPage: true })

    await page.goto('/pharmacy/requisitions')
    await page.getByRole('tab', { name: 'Return to pharmacy' }).click()
    await page.getByRole('combobox', { name: 'Returning role' }).click()
    await page.getByRole('option', { name: 'Nurse', exact: true }).click()
    await page.getByRole('combobox', { name: 'Item held by the role' }).click()
    await page.getByRole('option', { name: /Crocin 500 mg · 20/ }).click()
    await page.getByRole('button', { name: 'Add' }).first().click()
    await page.getByLabel('Reason').fill('Not needed')
    await page.getByRole('button', { name: 'Return to pharmacy' }).click()
    await expect(page.getByText(/back in the pharmacy/)).toBeVisible()
    expect(problems).toEqual([])
  })

  test('pharmacist: prescription sale for a registered patient, with allergy warning', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/pharmacy/issue')
    await page.getByLabel(/Search registered patients|Search patient/).first().fill('Meera')
    await page.getByRole('option', { name: /Meera Kulkarni/ }).first().click()
    await page.getByRole('button', { name: 'Prescriptions' }).click()
    const d = page.getByRole('dialog', { name: /Prescriptions/ })
    await expect(d.getByText('Dr. Vikram Rao')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/r5-prescriptions.png` })
    await d.getByRole('button', { name: 'Add items in stock' }).first().click()
    await expect(page.getByText('Against a prescription')).toBeVisible()
    // "1 tablet BD × 3 days" → 6 tablets.
    await expect(page.getByLabel('Quantity of Crocin 500 mg', { exact: true })).toHaveValue('6')
    await expect(page.getByLabel('Prescribed by')).toHaveValue('Dr. Vikram Rao')
    await expect(page.getByText(/Batches used:/)).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/r6-rx-sale.png`, fullPage: true })
    await page.getByRole('button', { name: /Save bill/ }).click()
    await expect(page.getByRole('dialog', { name: /Take payment/ })).toBeVisible()
    await page.keyboard.press('Escape')
    // The prescription now shows as dispensed.
    await page.getByLabel(/Search registered patients|Search patient/).first().fill('Meera')
    await page.getByRole('option', { name: /Meera Kulkarni/ }).first().click()
    await page.getByRole('button', { name: 'Prescriptions' }).click()
    await expect(page.getByText(/^Dispensed /)).toBeVisible()
    expect(problems).toEqual([])
  })

  test('pharmacist: stock tools — levels, count, expiry, reorder', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/pharmacy/stock')
    await page.getByRole('checkbox', { name: 'Select Pan 40 mg' }).check()
    await page.getByRole('button', { name: /Set levels/ }).click()
    let d = page.getByRole('dialog')
    await d.getByLabel('Minimum').fill('40')
    await d.getByLabel('Reorder at').fill('60')
    await d.getByLabel('Maximum').fill('300')
    await d.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/Levels set for 1 item/)).toBeVisible()
    await page.getByText('Pan 40 mg').first().click()
    await page.getByRole('button', { name: /Correct count of/ }).first().click()
    d = page.getByRole('dialog', { name: /Correct the count/ })
    await d.getByLabel('Counted on the shelf').fill('20')
    await d.getByLabel('Reason').fill('Physical count')
    await d.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/STK\/.* saved/)).toBeVisible()
    await page.getByRole('button', { name: /Change expiry of/ }).first().click()
    d = page.getByRole('dialog', { name: /Change expiry/ })
    await d.getByLabel('Reason').fill('Supplier corrected label')
    await d.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/now expires/)).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Reorder list' }).click()
    await expect(page.getByRole('dialog', { name: 'Reorder list' }).getByText('Pan 40 mg')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/r7-reorder.png` })
    await page.keyboard.press('Escape')
    await noLeaks(page, 'stock', problems)
    expect(problems).toEqual([])
  })

  test('pharmacist: masters — new supplier and a consumable item', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    await page.goto('/masters/suppliers')
    await page.getByRole('button', { name: 'Add supplier' }).click()
    let d = page.getByRole('dialog')
    await d.getByLabel('Name').fill('Pune Pharma Agencies')
    await d.getByLabel('GSTIN').fill('27ABCDE1234F1Z')
    await expect(d.getByText('Not a valid GSTIN')).toBeVisible()
    await d.getByLabel('GSTIN').fill('27ABCDE1234F1Z5')
    await d.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('cell', { name: 'Pune Pharma Agencies', exact: true })).toBeVisible()
    await page.goto('/masters/drugs')
    await page.getByRole('button', { name: 'Add item' }).click()
    d = page.getByRole('dialog', { name: 'Add item' })
    await d.locator('label', { hasText: /^Consumable$/ }).click()
    await d.getByLabel('Item name').fill('Cotton roll 500 g')
    await d.getByLabel('Strength').fill('')
    await d.getByLabel('Item code').fill('COT500')
    await page.screenshot({ path: `${SHOTS}/r8-item.png` })
    await d.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('cell', { name: /Cotton roll 500 g/ }).first()).toBeVisible()
    expect(problems).toEqual([])
  })

  test('every pharmacy page and every report renders clean data', async ({ page }) => {
    const problems = watch(page)
    await login(page, 'rahul.pawar')
    for (const path of ['/pharmacy/issue', '/pharmacy/sales', '/pharmacy/returns', '/pharmacy/stock-entry', '/pharmacy/stock', '/pharmacy/requisitions', '/pharmacy/dept-issue', '/masters/suppliers', '/masters/generics', '/masters/drugs', '/pharmacy/purchase-requests', '/pharmacy/purchase-orders', '/pharmacy/stock-take', '/masters/manufacturers']) {
      await page.goto(path)
      await expect(page.locator('main h1, main h2').first()).toBeVisible()
      await noLeaks(page, path, problems)
    }
    await page.goto('/pharmacy/reports')
    await expect(page.getByText('Fast, slow and non-moving items')).toBeVisible()
    await expect(page.locator('main .mantine-Card-root')).toHaveCount(18)
    await page.screenshot({ path: `${SHOTS}/rep-list.png`, fullPage: true })
    const keys = ['currentStock', 'stockStatus', 'expiry', 'salesRegister', 'issueDetails', 'due', 'receiptCollection', 'purchaseRegister', 'binCard', 'itemMovement', 'rxWaitingTime', 'adjustments', 'consumption', 'requisitionStatus', 'grnDetails', 'stockLedger', 'stockTake', 'prPoGrn']
    for (const key of keys) {
      await page.goto(`/pharmacy/reports?report=${key}`)
      if (key === 'binCard') {
        await expect(page.getByRole('textbox', { name: 'Store' }).or(page.getByRole('combobox', { name: 'Store' }))).toHaveValue('Pharmacist')
        await page.getByRole('combobox', { name: /Item/ }).fill('croc')
        await page.getByRole('option', { name: /Crocin/ }).first().click()
      }
      await expect(page.locator('main table').first()).toBeVisible()
      await noLeaks(page, `report ${key}`, problems)
      if (['salesRegister', 'binCard', 'requisitionStatus', 'consumption'].includes(key)) await page.screenshot({ path: `${SHOTS}/rep-${key}.png`, fullPage: true })
    }
    // A report prints.
    await page.goto('/pharmacy/reports?report=currentStock')
    const href = await page.getByRole('main').getByRole('link', { name: 'Print', exact: true }).getAttribute('href')
    await page.goto(href!)
    await expect(page.getByText('Current stock').first()).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/rep-print.png`, fullPage: true })
    expect(problems).toEqual([])
  })
})

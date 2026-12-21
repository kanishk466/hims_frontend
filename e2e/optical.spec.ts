import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Optical store (21-Dec), against the real backend on a freshly seeded database: the eye doctor
 * writes a glass prescription; the optical assistant changes it (a new version), books a frame
 * and lenses with a deposit; the cashier takes the deposit (the order is confirmed); the order
 * moves through the lab to "Ready", gets a free case, waits for the balance, and is delivered.
 */
const shots = process.env.SMOKE_SHOTS ?? 'test-results/optical'
test.use({ actionTimeout: 15_000 })
const PATIENT = `Meena Gokhale ${Date.now().toString().slice(-4)}`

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

/** The cashier opens today's bills and takes payment on the patient's optical bill. */
async function cashierPays(cash: Page, buttonName: RegExp) {
  await cash.goto('/opd/billing')
  await cash.getByRole('tab', { name: /^Bills/ }).click()
  await cash
    .getByRole('button', { name: new RegExp(PATIENT) })
    .first()
    .click()
  await cash.getByRole('button', { name: 'Take payment' }).last().click()
  const pay = cash.getByRole('dialog', { name: /Take payment/ })
  await expect(pay).toBeVisible()
  return { pay, confirm: () => pay.getByRole('button', { name: buttonName }).click() }
}

test('optical: glass Rx → changed version → booking with deposit → cashier → tracking → free item → delivery', async ({ browser }) => {
  test.setTimeout(240_000)

  // 1. Front office checks the patient in to the eye doctor; the cashier takes the fee.
  const desk = await login(browser, 'priya.patil')
  await desk.goto('/opd/registration')
  await desk.getByRole('combobox', { name: 'Title' }).click()
  await desk.getByRole('option', { name: 'Mrs', exact: true }).click()
  await desk.getByLabel('Full name').fill(PATIENT)
  await desk.getByText('Female', { exact: true }).click()
  await desk.getByRole('textbox', { name: /^Age/ }).fill('52')
  await desk.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
  await desk.getByRole('textbox', { name: 'Guardian / next of kin' }).fill('Anil Gokhale')
  await desk.getByRole('button', { name: 'Register', exact: true }).click()
  await desk.getByRole('dialog', { name: 'Patient registered' }).getByRole('button', { name: 'Check in now' }).click()
  const doctor = desk.getByPlaceholder('Type to search')
  await doctor.click()
  await doctor.fill('Ashwini')
  await desk
    .getByRole('option', { name: /Ashwini/ })
    .first()
    .click()
  await expect(desk.getByLabel('Consultation fee')).toBeVisible()
  await desk.getByRole('button', { name: 'Check in and give token' }).click()
  await expect(desk.getByRole('dialog', { name: 'Checked in' })).toBeVisible()

  const cash = await login(browser, 'amit.joshi')
  await cash.goto('/opd/billing')
  await cash
    .getByRole('button', { name: new RegExp(PATIENT) })
    .first()
    .click()
  await cash.getByRole('button', { name: 'Save bill' }).click()
  const fee = cash.getByRole('dialog', { name: /Take payment/ })
  await fee.getByText('All Cash').click()
  await fee.getByRole('button', { name: /Confirm .* received/ }).click()
  await expect(cash.getByRole('dialog', { name: 'Payment received' })).toBeVisible()

  // 2. The eye doctor writes the spectacle prescription.
  const dr = await login(browser, 'ashwini.deshpande')
  await dr.goto('/eye/worksheet')
  await dr.getByRole('row').filter({ hasText: PATIENT }).getByRole('button', { name: 'Consult' }).click()
  const eye = dr.getByLabel('Eye examination')
  await expect(eye).toBeVisible()
  await eye.getByRole('checkbox', { name: /Spectacle prescription/ }).check()
  const rx = (name: string) => eye.getByRole('textbox', { name: `Spectacle Rx distance Distance ${name}`, exact: true })
  await rx('OD Sph').fill('-1.25')
  await rx('OD Cyl').fill('-0.50')
  await rx('OD Axis').fill('180')
  await rx('OD VA').fill('6/6')
  await rx('OS Sph').fill('-1.50')
  await rx('OS VA').fill('6/6')
  await eye.getByLabel('Lens type').fill('Single vision')
  await eye.getByLabel('Lens type').press('Escape')
  await eye.getByRole('button', { name: 'Save eye exam' }).click()
  await expect(dr.getByText('Eye examination saved.')).toBeVisible()

  // 3. Optical assistant: the patient, the prescription (changed to a new version), frame and lens, deposit.
  const opt = await login(browser, 'pooja.jadhav')
  await opt.goto('/optical/booking')
  await expect(opt.getByRole('heading', { name: 'Optical booking' })).toBeVisible()
  await opt.getByPlaceholder('UHID, mobile or name').fill(PATIENT)
  await opt
    .getByRole('option', { name: new RegExp(PATIENT) })
    .first()
    .click()
  const rxCard = opt.locator('.mantine-Card-root').filter({ hasText: 'Glass prescription' })
  await expect(rxCard.getByText('OD -1.25/-0.50×180 · OS -1.50')).toBeVisible()
  await expect(rxCard.getByRole('radio', { name: /Dr\. Ashwini/ })).toBeChecked()
  await rxCard.getByRole('button', { name: /^Change prescription of/ }).click()
  const change = opt.getByRole('dialog', { name: /Change prescription/ })
  await change.getByRole('textbox', { name: 'Prescription distance Distance OS Sph', exact: true }).fill('-1.75')
  await change.getByLabel('What changed and why').fill('Patient prefers -1.75 OS on the trial frame')
  await change.getByRole('button', { name: 'Save new version' }).click()
  await expect(rxCard.getByText(/Version 2 by Pooja Jadhav/)).toBeVisible()
  await expect(rxCard.getByText('OD -1.25/-0.50×180 · OS -1.75')).toBeVisible()

  await opt.getByRole('button', { name: 'Add Titan Eyeplus full rim frame' }).click()
  await opt.getByRole('button', { name: 'Add Single vision blue-cut lens 1.56 (pair)' }).click()
  await expect(opt.getByLabel('Order total')).toHaveText('₹3,400.00')
  await opt.getByRole('button', { name: '50%' }).click()
  await opt.getByLabel('Remarks').fill('Black frame, anti-glare')
  await opt.screenshot({ path: `${shots}/1-booking.png`, fullPage: true })
  await opt.getByRole('button', { name: /^Book order/ }).click()
  const booked = opt.getByRole('alert', { name: /Order OP\d+ booked/ })
  await expect(booked).toBeVisible()
  await expect(booked).toContainText('deposit of ₹1,700.00')
  const orderNo = (await booked.textContent())!.match(/OP\d+/)![0]
  await opt.screenshot({ path: `${shots}/2-booked.png` })

  // 4. Cashier: the deposit (pre-filled), no outstanding reason asked.
  const d = await cashierPays(cash, /Collect deposit ₹1,700.00/)
  await expect(d.pay.getByText(`Optical order ${orderNo}: ₹1,700.00 is paid at delivery.`)).toBeVisible()
  await cash.screenshot({ path: `${shots}/3-cashier-deposit.png` })
  await d.confirm()
  await expect(cash.getByRole('dialog', { name: 'Payment received' })).toBeVisible()

  // 5. Order tracking: confirmed; through the lab to ready; a free case; balance first, then delivery.
  await opt.goto('/optical/orders')
  const row = opt.getByRole('row').filter({ hasText: orderNo })
  await expect(row.getByText('Order confirmed')).toBeVisible()
  await opt.screenshot({ path: `${shots}/4-tracking.png` })
  await row.click()
  const drawer = opt.getByRole('dialog', { name: `Optical order ${orderNo}` })
  for (const stage of ['Sent to store', 'Sent to lab', 'Sent to quality', 'Sent to fitting', 'Ready for delivery']) {
    await drawer.getByRole('button', { name: `Mark “${stage}”` }).click()
    await expect(drawer.getByText(stage, { exact: true }).first()).toBeVisible()
  }
  await drawer.getByRole('button', { name: 'Add free items (₹0)' }).click()
  const free = opt.getByRole('dialog', { name: /Free items/ })
  await free.getByRole('textbox', { name: 'Free Spectacle hard case' }).fill('1')
  await free.getByRole('button', { name: 'Add free items' }).click()
  await expect(drawer.getByText('Free ₹0.00')).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Mark delivered' })).toBeDisabled()
  await expect(drawer.getByText(/₹1,700.00 is still due/)).toBeVisible()
  await opt.screenshot({ path: `${shots}/5-ready.png` })

  const b = await cashierPays(cash, /Confirm ₹1,700.00 received/)
  await b.confirm()
  await expect(cash.getByRole('dialog', { name: 'Payment received' })).toBeVisible()

  await opt.reload()
  await expect(drawer.getByRole('button', { name: 'Mark delivered' })).toBeEnabled()
  await drawer.getByRole('button', { name: 'Mark delivered' }).click()
  await expect(drawer.getByText('Delivered', { exact: true }).first()).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Return items' })).toBeVisible()
  await opt.screenshot({ path: `${shots}/6-delivered.png` })

  // 6. Prints: the order slip and the changed glass prescription.
  const slipPopup = opt.context().waitForEvent('page')
  await drawer.getByRole('link', { name: 'Print order slip' }).click()
  const slip = await slipPopup
  await expect(slip.getByText('OPTICAL ORDER', { exact: true })).toBeVisible()
  await expect(slip.getByRole('table', { name: 'Order items' })).toContainText('Spectacle hard case')
  await expect(slip.getByText('Balance at delivery')).toBeVisible()
  await slip.screenshot({ path: `${shots}/7-order-slip.png` })
  const rxPopup = opt.context().waitForEvent('page')
  await drawer.getByRole('link', { name: 'Glass Rx' }).click()
  const rxPrint = await rxPopup
  await expect(rxPrint.getByText('SPECTACLE PRESCRIPTION')).toBeVisible()
  await expect(rxPrint.getByRole('table', { name: 'Spectacle prescription' })).toContainText('-1.75')
  await expect(rxPrint.getByText(/Version 2: changed at the optical store by Pooja Jadhav/)).toBeVisible()
  await rxPrint.screenshot({ path: `${shots}/8-glass-rx-v2.png` })

  // 7. Reports: CBM shows the order with its margin.
  await opt.goto('/optical/reports?report=cbm')
  await expect(opt.getByRole('heading', { name: 'CBM (cost, benefit, margin)' })).toBeVisible()
  await expect(opt.getByRole('row').filter({ hasText: orderNo })).toContainText('₹3,400.00')
  await opt.screenshot({ path: `${shots}/9-cbm.png`, fullPage: true })
})

test('optical internal requisition: the optical store asks the main store for frames', async ({ browser }) => {
  const opt = await login(browser, 'pooja.jadhav')
  await expect(opt.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Internal requisition' })).toBeVisible()
  await opt.goto('/optical/requisitions')
  await expect(opt.getByRole('heading', { name: 'Optical internal requisition' })).toBeVisible()
  await opt.getByRole('tab', { name: 'Create requisition' }).click()
  await expect(opt.getByRole('combobox', { name: 'Requesting store' })).toHaveValue('Optical Store')
  await expect(opt.getByRole('combobox', { name: 'From store' })).not.toHaveValue('Optical Store')
  await opt.getByRole('combobox', { name: 'Add item' }).fill('Vincent')
  await opt.getByRole('option', { name: /Vincent Chase/ }).click()
  await opt.getByLabel('Quantity of Vincent Chase half rim frame').fill('4')
  await opt.getByRole('button', { name: 'Raise requisition' }).click()
  await expect(opt.getByText(/now waits for approval/)).toBeVisible()
  await opt.screenshot({ path: `${shots}/10-requisition.png`, fullPage: true })
  await opt.getByRole('tab', { name: 'Requisition status' }).click()
  await expect(opt.getByText('Waiting for approval').first()).toBeVisible()
  // No approve right: the optical assistant only raises and follows the status.
  await expect(opt.getByRole('button', { name: 'Approve / reject' })).toHaveCount(0)
})

import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Billing manual (22-Dec), against the real backend on a freshly seeded database: front office
 * books a room in advance and admits the patient from the booking; the nurse issues a visit pass,
 * asks for an ambulance and raises a ticket; the transport desk sends the ambulance and records
 * the trip, the cashier charges it to the IPD bill; the mortuary registers an outside body,
 * adds a service and settles it.
 */
test.use({ actionTimeout: 15_000 })
const tag = Date.now().toString().slice(-4)
const PATIENT = `Sunil Bhosale ${tag}`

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

async function pickPatient(page: Page) {
  await page.getByPlaceholder(/Search the patient/).fill(PATIENT)
  await page
    .getByRole('listbox', { name: 'Matching patients' })
    .getByRole('option', { name: new RegExp(PATIENT) })
    .first()
    .click()
}

test('billing manual: room booking → admit; visit pass; ambulance billed to IPD; ticket; mortuary', async ({ browser }) => {
  test.setTimeout(300_000)

  // 1. Front office registers the patient and books a room for tomorrow.
  const front = await login(browser, 'priya.patil')
  await front.goto('/opd/registration')
  await front.getByRole('combobox', { name: 'Title' }).click()
  await front.getByRole('option', { name: 'Mr', exact: true }).click()
  await front.getByLabel('Full name').fill(PATIENT)
  await front.getByText('Male', { exact: true }).click()
  await front.getByRole('textbox', { name: /^Age/ }).fill('58')
  await front.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
  await front.getByRole('textbox', { name: 'Guardian / next of kin' }).fill('Asha Bhosale')
  await front.getByRole('button', { name: 'Register', exact: true }).click()
  await front.getByRole('dialog', { name: 'Patient registered' }).getByRole('button', { name: 'Done' }).click()
  await front.goto('/ipd/room-booking')
  await front.getByRole('button', { name: 'Book a room' }).click()
  const dlg = front.getByRole('dialog', { name: 'Advance room booking' })
  await pickPatient(front)
  await dlg.getByRole('combobox', { name: 'Ward' }).click()
  await front.getByRole('option', { name: 'Private Rooms' }).click()
  await dlg.getByRole('combobox', { name: 'Bed (optional)' }).click()
  await front.getByRole('option', { name: /Private 202 · Bed A/ }).click()
  await dlg.getByRole('combobox', { name: 'Doctor' }).click()
  await front.getByRole('option', { name: /Dr\. Vikram Rao/ }).click()
  await dlg.getByLabel('Reason for admission').fill('Planned cholecystectomy')
  await dlg.getByRole('button', { name: 'Book' }).click()
  const row = front.getByRole('row', { name: new RegExp(PATIENT) })
  await expect(row.getByText('Confirmed')).toBeVisible()

  // 2. The patient comes: admitted from the booking (form filled from it).
  await row.getByRole('button', { name: 'Admit' }).click()
  await expect(front.getByText(/Admitting from booking ARB\d{8}/)).toBeVisible()
  await expect(front.getByText(PATIENT).first()).toBeVisible()
  await expect(front.getByLabel('Reason for admission')).toHaveValue('Planned cholecystectomy')
  await front.getByRole('button', { name: 'Admit' }).click()
  await expect(front.getByRole('heading', { name: PATIENT })).toBeVisible()
  const admissionUrl = front.url()
  await front.goto('/ipd/room-booking')
  await front.locator('label', { hasText: /^Admitted$/ }).click()
  await expect(front.getByRole('row', { name: new RegExp(PATIENT) }).getByText('Admission done')).toBeVisible()

  // 3. The nurse issues a visit pass and asks for an ambulance.
  const nurse = await login(browser, 'sneha.gaikwad')
  await nurse.goto(admissionUrl)
  await nurse.getByRole('tab', { name: 'Visit pass' }).click()
  await nurse.getByLabel('Visitor name').fill('Asha Bhosale')
  await nurse.getByLabel('Relation').fill('Wife')
  const popup = nurse.waitForEvent('popup')
  await nurse.getByRole('button', { name: 'Issue pass' }).click()
  await (await popup).close()
  await expect(nurse.getByText(/^VP\d{8}$/)).toBeVisible()
  await expect(nurse.getByText('1 of 2 passes out')).toBeVisible()
  await nurse.goto('/transport/requests')
  await nurse.getByRole('button', { name: 'Patient request' }).click()
  await pickPatient(nurse)
  await nurse.getByLabel('Purpose').fill('CT scan outside')
  await nurse.getByRole('button', { name: 'Send request' }).click()
  await expect(nurse.getByRole('row', { name: new RegExp(PATIENT) }).getByText('Pending')).toBeVisible()

  // 4. Transport desk: ambulance out and back (12 km).
  const transport = await login(browser, 'vijay.gaikwad')
  await transport.goto('/transport/desk')
  const trip = transport.getByRole('row', { name: new RegExp(PATIENT) })
  await trip.getByRole('button', { name: 'Send vehicle' }).click()
  await transport.getByRole('combobox', { name: 'Vehicle' }).click()
  await transport.getByRole('option', { name: /Ambulance 1/ }).click()
  await transport.getByLabel('Opening KM reading').fill('1000')
  await transport.getByRole('button', { name: 'Send out' }).click()
  await expect(trip.getByText('Vehicle out')).toBeVisible()
  await trip.getByRole('button', { name: 'Back / complete' }).click()
  await transport.getByLabel('Closing KM reading').fill('1012')
  await transport.getByRole('button', { name: 'Save' }).click()

  // 5. Cashier bills the trip: ₹500 + 12 km × ₹25 = ₹800, on the running IPD bill.
  const cashier = await login(browser, 'amit.joshi')
  await cashier.goto('/transport/payment')
  await cashier
    .getByRole('row', { name: new RegExp(PATIENT) })
    .getByRole('button', { name: 'Bill trip' })
    .click()
  await expect(cashier.getByText('Amount: ₹800.00')).toBeVisible()
  await cashier.getByRole('button', { name: 'Charge to IPD' }).click()
  await expect(cashier.getByText(/Charged ₹800.00 to the IPD bill/)).toBeVisible()

  // 6. The nurse raises a ticket to the admin desk.
  await nurse.goto('/tickets')
  await nurse.getByRole('button', { name: 'New ticket' }).click()
  await nurse.getByRole('combobox', { name: 'Department to' }).click()
  await nurse.getByRole('option', { name: 'Clinic Admin' }).click()
  await nurse.getByLabel('Issue type').fill('Bed remote')
  await nurse.getByLabel('Description').fill('Private 202 bed remote not working')
  await nurse.getByRole('button', { name: 'Raise ticket' }).click()
  await expect(nurse.getByRole('row', { name: /Bed remote/ }).getByText('Pending')).toBeVisible()

  // 7. Mortuary: an outside body, a service, then the bill.
  const mortuary = await login(browser, 'ramesh.kamble')
  await mortuary.goto('/mortuary')
  await mortuary.getByRole('button', { name: 'Outside body deposit' }).click()
  const out = mortuary.getByRole('dialog', { name: 'Outside body deposit' })
  await out.getByLabel('Name').fill(`Unknown male ${tag}`)
  await out.getByLabel('Brought by').fill('Police')
  await out.getByRole('combobox', { name: 'Freezer' }).click()
  await mortuary.getByRole('option', { name: /Freezer A/ }).click()
  await out.getByRole('button', { name: 'Register' }).click()
  await expect(mortuary.getByRole('heading', { name: new RegExp(`CN\\d{8}: Unknown male ${tag}`) })).toBeVisible()
  await mortuary.getByRole('combobox', { name: 'Service' }).click()
  await mortuary.getByRole('option', { name: /Embalming/ }).click()
  await mortuary.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(mortuary.getByRole('cell', { name: 'Embalming × 1' })).toBeVisible()
  await mortuary.getByRole('button', { name: /Settle: make the bill/ }).click()
  await expect(mortuary.getByText(/due at the billing counter/)).toBeVisible()
  await mortuary.getByLabel('Collected by (name, relation)').fill('Brother')
  await mortuary.getByRole('button', { name: 'Release the body' }).click()
  await expect(mortuary.getByText(/still due/)).toBeVisible()
})

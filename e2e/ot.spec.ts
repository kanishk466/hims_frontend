import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Operation theatre (22-Dec), against the real backend on a freshly seeded database: front office
 * admits a patient and books OT from the IPD patient's OT tab (slot picked on the grid); the OT
 * in-charge approves, receives the patient (IPD mapped) and starts the OT TAT; the anaesthetist
 * records intra-op vitals; the surgeon writes the operation notes (surgery done and charged);
 * the OT sends a circular that the nurse sees under the bell.
 */
test.use({ actionTimeout: 15_000 })
const tag = Date.now().toString().slice(-4)
const PATIENT = `Ravi Kadam ${tag}`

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

test('ot: book from the ward → approve → receive → TAT → intra-op vitals → operation notes (done, charged); circular', async ({ browser }) => {
  test.setTimeout(300_000)

  // 1. Front office registers and admits the patient, then books OT from the patient's OT tab.
  const front = await login(browser, 'priya.patil')
  await front.goto('/opd/registration')
  await front.getByRole('combobox', { name: 'Title' }).click()
  await front.getByRole('option', { name: 'Mr', exact: true }).click()
  await front.getByLabel('Full name').fill(PATIENT)
  await front.getByText('Male', { exact: true }).click()
  await front.getByRole('textbox', { name: /^Age/ }).fill('48')
  await front.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
  await front.getByRole('textbox', { name: 'Guardian / next of kin' }).fill('Meena Kadam')
  await front.getByRole('button', { name: 'Register', exact: true }).click()
  await front.getByRole('dialog', { name: 'Patient registered' }).getByRole('button', { name: 'Done' }).click()
  await front.goto('/ipd/admission')
  const box = front.getByPlaceholder(/Search the patient/)
  await box.fill(PATIENT)
  await front
    .getByRole('listbox', { name: 'Matching patients' })
    .getByRole('option', { name: new RegExp(PATIENT) })
    .first()
    .click()
  await front.getByRole('combobox', { name: 'Attending doctor' }).click()
  await front.getByRole('option', { name: /Dr\. Vikram Rao/ }).click()
  await front.getByRole('combobox', { name: /Ward \/ room \/ bed/ }).click()
  await front.getByRole('option', { name: /Private Rooms · Private 201 · Bed A/ }).click()
  await front.getByLabel('Reason for admission').fill('Inguinal hernia for repair')
  await front.getByRole('button', { name: 'Admit' }).click()
  await expect(front.getByRole('heading', { name: PATIENT })).toBeVisible()
  await front.getByRole('tab', { name: 'Surgery (OT)' }).click()
  await front.getByRole('button', { name: 'Book OT' }).click()
  await expect(front.getByText(new RegExp(`${PATIENT} · .* · IPD IPD\\d{8}`))).toBeVisible()
  await front.getByRole('combobox', { name: 'Surgery (charge)' }).click()
  await front.getByRole('option', { name: 'Minor surgery (OT charges included)' }).click()
  await front.getByLabel('Surgery / procedure').fill('Open inguinal hernia repair (mesh)')
  await front.getByRole('button', { name: 'Get available OT slots' }).click()
  const slots = front.getByRole('dialog', { name: 'Available OT slots' })
  await slots.getByRole('button', { name: 'OT 1 10:00 Available' }).click()
  await slots.getByRole('button', { name: 'OT 1 10:30 Available' }).click()
  await slots.getByRole('button', { name: 'Select', exact: true }).click()
  await expect(front.getByText(/OT 1: 10:00–11:00 on/)).toBeVisible()
  await front.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(front.getByText(/requested\. The OT manager approves it\./)).toBeVisible()

  // 2. The OT in-charge approves, then receives the patient and opens the OT file.
  const ot = await login(browser, 'manisha.pawar')
  await ot.goto('/ot/booking')
  const row = ot.getByRole('row', { name: new RegExp(PATIENT) })
  await expect(row.getByText('Requested')).toBeVisible()
  await row.getByRole('button', { name: 'Approve' }).click()
  await expect(row.getByText('Confirmed')).toBeVisible()
  await ot.goto('/ot/patients')
  const tomorrow = new Date(Date.now() + 5.5 * 3600_000 + 86_400_000).toISOString().slice(0, 10)
  await ot.getByLabel('From date').fill(tomorrow)
  await ot.getByLabel('To date').fill(tomorrow)
  await ot
    .getByRole('row', { name: new RegExp(PATIENT) })
    .getByRole('button', { name: 'Select' })
    .click()
  const confirm = ot.getByRole('dialog', { name: 'Booking confirmation details' })
  await confirm.getByRole('button', { name: 'Save' }).click()
  await confirm.getByRole('button', { name: 'Yes' }).click()
  await expect(ot.getByRole('heading', { name: PATIENT })).toBeVisible()
  await expect(ot.getByText('Received', { exact: true })).toBeVisible()
  await ot.getByRole('button', { name: 'Create OT TAT' }).click()
  await ot.getByRole('button', { name: 'Now' }).first().click()
  await ot.getByRole('button', { name: 'Now' }).first().click()
  await ot.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(ot.getByText('OT TAT saved.')).toBeVisible()
  const caseUrl = ot.url()

  // 3. The anaesthetist records intra-op vitals.
  const anaes = await login(browser, 'rajesh.nair')
  await anaes.goto(caseUrl)
  await anaes.getByRole('button', { name: 'Intra-op vitals' }).click()
  await anaes.getByLabel('BP systolic').fill('124')
  await anaes.getByLabel('BP diastolic').fill('80')
  await anaes.getByLabel('Pulse').fill('78')
  await anaes.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(anaes.getByText('Intra-op vitals saved.')).toBeVisible()
  await expect(anaes.getByRole('cell', { name: '124/80' })).toBeVisible()

  // 4. The surgeon writes the operation notes: the surgery is done and charged.
  const doc = await login(browser, 'vikram.rao')
  await doc.goto(caseUrl)
  await doc.getByRole('button', { name: 'OT notes' }).click()
  await doc.getByLabel('Procedure done').fill('Lichtenstein mesh repair of right inguinal hernia.')
  await doc.getByLabel('Findings').fill('Indirect sac, no bowel in the sac')
  await doc.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(doc.getByText('Operation notes saved; the surgery is done and charged.')).toBeVisible()
  await expect(doc.getByText('Done', { exact: true }).first()).toBeVisible()

  // The charge is on the running bill.
  await front.goto('/ipd/patients')
  await front.getByRole('row', { name: new RegExp(PATIENT) }).click()
  await front.getByRole('tab', { name: 'Billing' }).click()
  await expect(front.getByText('Minor surgery (OT charges included): Open inguinal hernia repair (mesh)')).toBeVisible()

  // 5. A circular from the OT reaches the nurse's bell.
  const admin = ot
  await admin.goto('/messages')
  await admin.getByRole('button', { name: 'New message' }).click()
  const compose = admin.getByRole('dialog', { name: 'Send circular' })
  await compose.getByLabel('Departments (roles)').click()
  await admin.getByRole('option', { name: 'Nurse', exact: true }).click()
  await compose.getByLabel('Subject').fill(`OT list for tomorrow ${tag}`)
  await compose.getByLabel('Message').fill('Please prepare the patients on the list by 7 am.')
  await compose.getByRole('button', { name: 'Send' }).click()
  await expect(admin.getByText('Circular sent.')).toBeVisible()
  const nurse = await login(browser, 'sneha.gaikwad')
  await nurse.getByRole('button', { name: 'Circulars' }).click()
  await nurse.getByRole('row', { name: new RegExp(`OT list for tomorrow ${tag}`) }).click()
  await expect(nurse.getByText('Please prepare the patients on the list by 7 am.')).toBeVisible()
})

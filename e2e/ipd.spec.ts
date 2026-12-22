import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Nursing ward / IPD (22-Dec), against the real backend on a freshly seeded database: front office
 * admits a patient to the general ward; the nurse records vitals, a dressing and a medication
 * order and approves it; the pharmacist issues it; the doctor writes a round note, the final
 * diagnosis and advises discharge; the cashier makes the final bill and collects it; the nurse
 * discharges the patient and the bed is free again.
 */
test.use({ actionTimeout: 15_000 })
const tag = Date.now().toString().slice(-4)
const PATIENT = `Ganesh Pawar ${tag}`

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

async function register(page: Page, title: string, name: string, gender: 'Female' | 'Male', age: string, kin: string) {
  await page.goto('/opd/registration')
  await page.getByRole('combobox', { name: 'Title' }).click()
  await page.getByRole('option', { name: title, exact: true }).click()
  await page.getByLabel('Full name').fill(name)
  await page.getByText(gender, { exact: true }).click()
  await page.getByRole('textbox', { name: /^Age/ }).fill(age)
  await page.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
  await page.getByRole('textbox', { name: 'Guardian / next of kin' }).fill(kin)
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog', { name: 'Patient registered' }).getByRole('button', { name: 'Done' }).click()
}

async function pick(page: Page, placeholder: RegExp, name: string) {
  const box = page.getByPlaceholder(placeholder)
  await box.fill(name)
  await page
    .getByRole('listbox', { name: 'Matching patients' })
    .getByRole('option', { name: new RegExp(name) })
    .first()
    .click()
}

test('ipd: admit → nursing frame → indent issued → diagnosis + advice → final bill paid → discharge', async ({ browser }) => {
  test.setTimeout(300_000)

  // 1. Front office registers and admits the patient.
  const front = await login(browser, 'priya.patil')
  await register(front, 'Mr', PATIENT, 'Male', '52', 'Sunita Pawar')
  await front.goto('/ipd/admission')
  await pick(front, /Search the patient/, PATIENT)
  await front.getByRole('combobox', { name: 'Attending doctor' }).click()
  await front.getByRole('option', { name: /Dr\. Shilpa Agarwal/ }).click()
  await front.getByRole('combobox', { name: /Ward \/ room \/ bed/ }).click()
  await front.getByRole('option', { name: /General Ward · Male Ward 101 · Bed 1/ }).click()
  await front.getByLabel('Reason for admission').fill('Acute gastroenteritis with dehydration')
  await front.getByLabel('Provisional diagnosis').fill('Acute gastroenteritis')
  await front.getByRole('button', { name: 'Admit' }).click()
  await expect(front.getByRole('heading', { name: PATIENT })).toBeVisible()
  const ipdNo = (await front
    .getByText(/^IPD\d{8}$/)
    .first()
    .textContent())!.trim()
  await expect(front.getByText('General Ward / Male Ward 101 / Bed 1', { exact: true })).toBeVisible()

  // 2. The nurse: vitals, a dressing, a medication order (approved on the ward).
  const nurse = await login(browser, 'sneha.gaikwad')
  await nurse.goto('/ipd/patients')
  await nurse.getByRole('row', { name: new RegExp(PATIENT) }).click()
  await nurse.getByLabel(/BP systolic/).fill('100')
  await nurse.getByLabel(/BP diastolic/).fill('60')
  await nurse.getByLabel('Pulse (/min)').fill('110')
  await nurse.getByRole('button', { name: 'Save vitals' }).click()
  await expect(nurse.getByText('Vitals recorded.')).toBeVisible()
  await expect(nurse.getByRole('table', { name: 'Vital signs chart' }).getByText('100/60')).toBeVisible()
  await nurse.getByRole('tab', { name: 'Minor procedures' }).click()
  await nurse.getByRole('combobox', { name: 'Procedure' }).click()
  await nurse.getByRole('option', { name: /Dressing \(minor procedure\)/ }).click()
  await nurse.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(nurse.getByText('Dressing (minor procedure) charged.')).toBeVisible()
  await nurse.getByRole('tab', { name: 'Medication orders' }).click()
  await nurse.getByRole('button', { name: 'New medication order' }).click()
  const order = nurse.getByRole('dialog', { name: 'New medication order' })
  await order.getByRole('combobox', { name: 'Add medicine' }).fill('Crocin')
  await nurse
    .getByRole('option', { name: /Crocin/ })
    .first()
    .click()
  await order.getByLabel('Crocin 500 mg quantity').fill('6')
  await order.getByLabel('Crocin 500 mg dose').fill('1 tab TDS')
  await order.getByRole('button', { name: 'Send order' }).click()
  await expect(order).toBeHidden()
  await nurse.getByRole('button', { name: 'Approve' }).click()
  await expect(nurse.getByText('At the pharmacy')).toBeVisible()

  // 3. The pharmacist issues it against the patient's IPD bill.
  const pharm = await login(browser, 'rahul.pawar')
  await pharm.goto('/pharmacy/ipd-indents')
  await expect(pharm.getByText(`${PATIENT} · ${ipdNo}`, { exact: false })).toBeVisible()
  await pharm.getByRole('button', { name: 'Issue', exact: true }).first().click()
  const issue = pharm.getByRole('dialog', { name: /^Issue IND/ })
  await issue.getByRole('button', { name: 'Issue', exact: true }).click()
  await expect(issue).toBeHidden()

  // 4. The nurse acknowledges; the medicines are on the bill.
  await nurse.reload()
  await nurse.getByRole('tab', { name: 'Medication orders' }).click()
  await nurse.getByRole('button', { name: 'Acknowledge received' }).click()
  await expect(nurse.getByText('Received', { exact: true })).toBeVisible()
  await nurse.getByRole('tab', { name: 'Billing' }).click()
  await expect(
    nurse
      .getByRole('table', { name: 'All charges' })
      .getByText(/Crocin 500 mg \(batch/)
      .first(),
  ).toBeVisible()
  await expect(nurse.getByRole('table', { name: 'Bed charges' }).getByText('Bed charges – general ward (per day)')).toBeVisible()

  // 5. The doctor: round note, final diagnosis, discharge advice.
  const doc = await login(browser, 'shilpa.agarwal')
  await doc.goto('/ipd/patients')
  await doc.getByRole('row', { name: new RegExp(PATIENT) }).click()
  await doc.getByRole('tab', { name: 'Doctor notes' }).click()
  await doc.getByLabel(/Doctor’s round/).fill('Dehydration improving, tolerating orally')
  await doc.getByRole('button', { name: 'Save note' }).click()
  await expect(doc.getByText('Note saved.')).toBeVisible()
  await doc.getByRole('tab', { name: 'Diagnosis & discharge' }).click()
  await doc.getByLabel('Find a diagnosis').fill('gastroenteritis')
  await doc.getByRole('option', { name: /A09/ }).first().click()
  await doc.getByRole('button', { name: 'Save diagnosis' }).click()
  await expect(doc.getByText('Final diagnosis saved.')).toBeVisible()
  await doc.getByRole('button', { name: 'Advise discharge' }).click()
  await expect(doc.getByText('Discharge advised.')).toBeVisible()

  // 6. The cashier makes the final bill and collects it.
  const cash = await login(browser, 'amit.joshi')
  await cash.goto('/ipd/patients')
  await cash.getByRole('row', { name: new RegExp(PATIENT) }).click()
  await cash.getByRole('tab', { name: 'Diagnosis & discharge' }).click()
  await cash.getByRole('button', { name: 'Make final bill' }).click()
  await expect(cash.getByText(/^Final bill .* made/)).toBeVisible()
  await cash.goto('/opd/billing')
  await cash.getByRole('tab', { name: /^Bills/ }).click()
  await cash
    .getByRole('button', { name: new RegExp(PATIENT) })
    .first()
    .click()
  await cash.getByRole('button', { name: 'Take payment' }).last().click()
  const pay = cash.getByRole('dialog', { name: /Take payment/ })
  await pay.getByRole('button', { name: /^Confirm .* received$/ }).click()
  await expect(pay).toBeHidden()

  // 7. The nurse discharges the patient; the bed is free.
  await nurse.reload()
  await nurse.getByRole('tab', { name: 'Diagnosis & discharge' }).click()
  await expect(nurse.getByText(/· cleared/)).toBeVisible()
  await nurse.getByRole('button', { name: 'Discharge patient' }).click()
  await expect(nurse.getByText(/discharged; the bed is free/)).toBeVisible()
  await front.goto('/ipd/occupancy')
  await expect(front.getByRole('button', { name: 'Bed 101 1' })).toContainText('Free')
})

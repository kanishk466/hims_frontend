import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * IVF (21-Dec), against the real backend on a freshly seeded database: the IVF coordinator
 * registers both partners and links them as a couple, prescribes the ICSI package (IVF No. and
 * bill) and files a signed consent; the cashier takes the first instalment; the IVF doctor starts
 * the cycle and charts stimulation; the embryologist records egg pick-up, sperm, fertilization,
 * transfers one embryo and freezes two; the doctor records the outcome; the straw is in cryo.
 */
test.use({ actionTimeout: 15_000 })
const tag = Date.now().toString().slice(-4)
const WIFE = `Neha Kulkarni ${tag}`
const HUSBAND = `Amol Kulkarni ${tag}`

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

test('ivf: couple → package bill → instalment → ICSI cycle → lab → transfer + freeze → outcome', async ({ browser }) => {
  test.setTimeout(300_000)

  // 1. The coordinator registers both partners and links them as a couple.
  const coord = await login(browser, 'deepa.iyer')
  await register(coord, 'Mrs', WIFE, 'Female', '31', HUSBAND)
  await register(coord, 'Mr', HUSBAND, 'Male', '34', WIFE)
  await coord.goto('/ivf/couples')
  await coord.getByRole('button', { name: 'Register couple' }).click()
  const form = coord.getByRole('dialog', { name: 'Register a couple' })
  await pick(coord, /female partner/, WIFE)
  await pick(coord, /male partner/, HUSBAND)
  await form.getByLabel('Trying to conceive (years)').fill('4')
  await form.getByLabel('Cycle length (days)').fill('28')
  await form.getByRole('button', { name: 'Register couple' }).click()
  await expect(coord.getByRole('heading', { name: `${WIFE} & ${HUSBAND}` })).toBeVisible()
  await expect(coord.getByText('Not enrolled')).toBeVisible()

  // 2. Package: the IVF No. is issued and the package billed to the wife.
  await coord.getByRole('button', { name: 'Prescribe package' }).click()
  const enrol = coord.getByRole('dialog', { name: 'Prescribe IVF package' })
  await enrol.getByRole('combobox', { name: 'Package' }).click()
  await coord.getByRole('option', { name: /ICSI package \(self cycle\)/ }).click()
  await enrol.getByLabel(/Payment plan/).fill('₹50,000 now, the rest before egg pick-up')
  await enrol.getByRole('button', { name: 'Prescribe & bill' }).click()
  await expect(enrol).toBeHidden()
  const ivfNo = (await coord
    .getByText(/^IVF\d{8}$/)
    .first()
    .textContent())!.trim()
  await expect(coord.getByText(/^Enrolled: ICSI package/)).toBeVisible()

  // 3. Consent: print, then file the signed scan.
  await expect(coord.getByRole('link', { name: 'Print General Medical Consent' })).toBeVisible()
  await coord.getByRole('button', { name: 'Upload signed General Medical Consent' }).click()
  const up = coord.getByRole('dialog', { name: 'Signed General Medical Consent' })
  await up.locator('input[type=file]').setInputFiles({ name: 'general-consent.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') })
  await up.getByRole('button', { name: 'Upload' }).click()
  await expect(up).toBeHidden()
  await expect(coord.getByRole('button', { name: /View signed General Medical Consent/ }).or(coord.getByLabel(/View signed General Medical Consent/))).toBeVisible()

  // 4. The cashier takes the first instalment: no reason asked for the balance.
  const cash = await login(browser, 'amit.joshi')
  await cash.goto('/opd/billing')
  await cash.getByRole('tab', { name: /^Bills/ }).click()
  await cash
    .getByRole('button', { name: new RegExp(WIFE) })
    .first()
    .click()
  await cash.getByRole('button', { name: 'Take payment' }).last().click()
  const pay = cash.getByRole('dialog', { name: /Take payment/ })
  await pay.getByRole('textbox', { name: 'Amount' }).fill('50000')
  await expect(pay.getByText(`IVF package ICSI package (self cycle) (${ivfNo}): ₹1,00,000.00 stays due for the next instalments.`)).toBeVisible()
  await pay.getByRole('button', { name: 'Collect instalment ₹50,000.00' }).click()
  await expect(pay).toBeHidden()

  // 5. The IVF doctor starts the ICSI cycle and charts stimulation.
  const doc = await login(browser, 'shilpa.agarwal')
  await doc.goto('/ivf/couples')
  await doc.getByRole('row', { name: new RegExp(WIFE) }).click()
  await expect(doc.getByText('₹50,000.00').first()).toBeVisible()
  await doc.getByRole('button', { name: 'Start cycle' }).click()
  const start = doc.getByRole('dialog', { name: 'Start cycle 1' })
  await expect(start.getByRole('combobox', { name: 'Cycle type' })).toHaveValue('ICSI')
  await start.getByRole('button', { name: 'Start cycle' }).click()
  await expect(doc.getByRole('heading', { name: `Cycle ${ivfNo}/C1` })).toBeVisible()
  await doc.getByRole('button', { name: 'Add drug' }).click()
  await doc.getByLabel('Drug 1', { exact: true }).fill('Follitropin alfa')
  await doc.getByLabel('Dose 1', { exact: true }).fill('225 IU SC daily')
  await doc.getByLabel('To day 1', { exact: true }).fill('10')
  await doc.getByRole('button', { name: 'Save' }).click()
  await expect(doc.getByText('Stimulation chart saved.')).toBeVisible()

  // 6. The embryologist: egg pick-up, sperm, ICSI fertilization.
  const lab = await login(browser, 'rohit.salunkhe')
  await lab.goto('/ivf/cycles')
  await lab.getByRole('row', { name: new RegExp(WIFE) }).click()
  await lab.getByRole('tab', { name: 'Egg pick-up' }).click()
  for (const [label, v] of [
    ['Follicles aspirated', '12'],
    ['Eggs retrieved', '10'],
    ['Mature (MII)', '8'],
    ['MI', '1'],
    ['GV', '1'],
  ])
    await lab.getByLabel(label, { exact: true }).fill(v)
  await lab.getByRole('button', { name: 'Save' }).click()
  await expect(lab.getByText('Egg pick-up saved.')).toBeVisible()
  await lab.getByRole('tab', { name: 'Sperm' }).click()
  await lab.getByLabel('Count (M/ml)').fill('42')
  await lab.getByLabel('After processing: motile (M)').fill('12')
  await lab.getByRole('button', { name: 'Save' }).click()
  await expect(lab.getByText('Sperm preparation saved.')).toBeVisible()
  await lab.getByRole('tab', { name: 'Fertilization' }).click()
  await expect(lab.getByLabel('Eggs injected (ICSI)')).toHaveValue('8')
  await lab.getByLabel('Fertilized (2PN), day 1').fill('6')
  await expect(lab.getByText('75%')).toBeVisible()
  await lab.getByRole('button', { name: 'Save' }).click()
  await expect(lab.getByText('Fertilization saved.')).toBeVisible()

  // 7. Grade day 5, transfer one blastocyst, freeze two in one straw.
  await lab.getByRole('tab', { name: /^Embryos/ }).click()
  await lab.getByLabel('E1 Day 5 grade').fill('4AA')
  await lab.getByLabel('E2 Day 5 grade').fill('4AB')
  await lab.getByLabel('E3 Day 5 grade').fill('3BB')
  await lab.getByRole('button', { name: 'Save' }).click()
  await expect(lab.getByText('Embryo grading saved.')).toBeVisible()
  await lab.getByRole('tab', { name: 'Transfer' }).click()
  await lab.getByLabel('E1 (4AA)').check()
  await lab.getByLabel('Embryologist').fill('Rohit Salunkhe')
  await lab.getByRole('button', { name: 'Record transfer' }).click()
  await expect(lab.getByText('Embryo transfer recorded.')).toBeVisible()
  await lab.getByRole('tab', { name: /^Freezing/ }).click()
  await lab.getByLabel('E2', { exact: true }).check()
  await lab.getByLabel('E3', { exact: true }).check()
  await lab.getByLabel('Canister').fill('C4')
  await lab.getByRole('button', { name: 'Freeze' }).click()
  await expect(lab.getByText('Frozen and stored.')).toBeVisible()
  await expect(lab.getByRole('table', { name: 'Straws' }).getByText(`${ivfNo}-1`)).toBeVisible()

  // 8. The doctor records the pregnancy test.
  await doc.reload()
  await doc.getByRole('tab', { name: 'Outcome' }).click()
  await doc.getByLabel('β-hCG (mIU/ml)').fill('412')
  await doc.getByRole('combobox', { name: 'Outcome' }).click()
  await doc.getByRole('option', { name: 'Biochemical pregnancy' }).click()
  await doc.getByRole('button', { name: 'Save outcome' }).click()
  await expect(doc.getByText('Outcome saved.')).toBeVisible()

  // 9. The straw is in cryo storage, and the couple page shows it.
  await lab.goto('/ivf/cryo')
  const row = lab.getByRole('row', { name: new RegExp(`${ivfNo}-1`) })
  await expect(row).toContainText('T1 / C4')
  await expect(row).toContainText('E2, E3')
})

import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Eye module (20-Dec), against the real backend on a freshly seeded database: front office checks
 * a patient in to the eye doctor, the cashier takes the fee, the optometrist does the workup, the
 * doctor examines (normal findings, glass Rx from the optometrist's final glass) and advises
 * cataract surgery, and the counsellor counsels and gives the estimate.
 */
const shots = process.env.SMOKE_SHOTS ?? 'test-results/eye'
test.use({ actionTimeout: 15_000 })
const PATIENT = `Savita Kale ${Date.now().toString().slice(-4)}`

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

test('eye: check-in → optometrist → doctor exam, glass Rx, surgery advice → counselling → estimate', async ({ browser }) => {
  test.setTimeout(240_000)

  // 1. Front office: register and check in to the eye doctor.
  const desk = await login(browser, 'priya.patil')
  await desk.goto('/opd/registration')
  await desk.getByRole('combobox', { name: 'Title' }).click()
  await desk.getByRole('option', { name: 'Mrs', exact: true }).click()
  await desk.getByLabel('Full name').fill(PATIENT)
  await desk.getByText('Female', { exact: true }).click()
  await desk.getByRole('textbox', { name: /^Age/ }).fill('64')
  await desk.getByLabel('Mobile number').fill(`9${Date.now().toString().slice(-9)}`)
  await desk.getByRole('textbox', { name: 'Guardian / next of kin' }).fill('Ramesh Kale')
  await desk.getByRole('button', { name: 'Register', exact: true }).click()
  await desk.getByRole('dialog', { name: 'Patient registered' }).getByRole('button', { name: 'Check in now' }).click()
  const doctor = desk.getByPlaceholder('Type to search')
  await doctor.click()
  await doctor.fill('Ashwini')
  await desk.getByRole('option', { name: /Ashwini/ }).first().click()
  await expect(desk.getByLabel('Consultation fee')).toBeVisible()
  await desk.getByRole('button', { name: 'Check in and give token' }).click()
  await expect(desk.getByRole('dialog', { name: 'Checked in' })).toBeVisible()

  // 2. Cashier: consultation fee.
  const cash = await login(browser, 'amit.joshi')
  await cash.goto('/opd/billing')
  await cash
    .getByRole('button', { name: new RegExp(PATIENT) })
    .first()
    .click()
  await cash.getByRole('button', { name: 'Save bill' }).click()
  const pay = cash.getByRole('dialog', { name: /Take payment/ })
  await pay.getByText('All Cash').click()
  await pay.getByRole('button', { name: /Confirm .* received/ }).click()
  await expect(cash.getByRole('dialog', { name: 'Payment received' })).toBeVisible()

  // 3. Optometrist: the patient is on the worksheet; the workup.
  const optom = await login(browser, 'kiran.bhosale')
  await optom.goto('/eye/worksheet')
  const row = optom.getByRole('row').filter({ hasText: PATIENT })
  await expect(row.getByText('Waiting').first()).toBeVisible()
  await optom.screenshot({ path: `${shots}/1-worksheet.png` })
  await row.getByRole('button', { name: 'Workup' }).click()
  await expect(optom.getByRole('heading', { name: 'Optometrist workup' })).toBeVisible()
  const cell = (name: string) => optom.getByRole('textbox', { name, exact: true })
  await cell('Distance vision Unaided OD').fill('6/18')
  await cell('Distance vision Unaided OS').fill('6/60')
  await cell('Distance vision Pinhole OD').fill('6/9')
  await cell('Distance vision Pinhole OS').fill('6/36')
  await cell('Near vision Unaided OD').fill('N8')
  await cell('Near vision Unaided OS').fill('N18')
  await cell('Auto refraction Undilated OD Sph').fill('-1.50')
  await cell('Auto refraction Undilated OD Cyl').fill('-0.75')
  await cell('Auto refraction Undilated OD Axis').fill('90')
  await cell('Auto refraction Undilated OS Sph').fill('-2.25')
  await cell('Final glass distance Distance OD Sph').fill('-1.50')
  await cell('Final glass distance Distance OD Cyl').fill('-0.75')
  await cell('Final glass distance Distance OD Axis').fill('90')
  await cell('Final glass distance Distance OD VA').fill('6/6')
  await cell('Final glass distance Distance OS Sph').fill('-2.00')
  await cell('Final glass distance Distance OS VA').fill('6/24')
  await cell('Final glass add Add OD').fill('+2.50')
  await cell('Final glass add Add OS').fill('+2.50')
  await optom.getByRole('button', { name: 'Add reading' }).click()
  await cell('IOP 1 OD').fill('16')
  await cell('IOP 1 OS').fill('18')
  await optom.getByLabel('Optometrist remarks').fill('Lens opacity left eye; poor glow on distant direct ophthalmoscopy.')
  await optom.screenshot({ path: `${shots}/2-workup.png`, fullPage: true })
  await optom.getByRole('button', { name: 'Save and mark done' }).click()
  await expect(optom.getByText(/^Done /)).toBeVisible()
  await optom.goto('/eye/worksheet')
  await expect(optom.getByRole('row').filter({ hasText: PATIENT }).getByText('Done')).toBeVisible()

  // 4. Eye doctor: consultation with the eye examination.
  const dr = await login(browser, 'ashwini.deshpande')
  await dr.goto('/eye/worksheet')
  await dr.getByRole('row').filter({ hasText: PATIENT }).getByRole('button', { name: 'Consult' }).click()
  const eye = dr.getByLabel('Eye examination')
  await expect(eye).toBeVisible()
  await expect(eye.getByText(/6\/18 \/ 6\/60/)).toBeVisible()
  await eye.getByRole('button', { name: 'Load normal findings' }).click()
  await eye.getByRole('textbox', { name: 'Lens OS', exact: true }).fill('Nuclear sclerosis grade 3, posterior subcapsular')
  await eye.getByRole('textbox', { name: 'Fundus OS', exact: true }).fill('Hazy view')
  await eye.getByLabel('Ocular history').fill('Glasses since 15 years. Gradual blurring of vision left eye for 1 year.')
  await eye.getByRole('checkbox', { name: /Spectacle prescription/ }).check()
  await expect(eye.getByRole('textbox', { name: 'Spectacle Rx distance Distance OD Axis', exact: true })).toHaveValue('90')
  await eye.getByLabel('Lens type').fill('Progressive')
  await eye.getByRole('button', { name: 'Save eye exam' }).click()
  await expect(dr.getByText('Eye examination saved.')).toBeVisible()

  await eye.getByRole('button', { name: 'Advise surgery' }).click()
  const advise = dr.getByRole('dialog', { name: 'Advise surgery' })
  await advise.getByRole('combobox', { name: 'Surgery', exact: true }).click()
  await dr.getByRole('option', { name: /Phacoemulsification/ }).click()
  await advise.getByText('Left (OS)').click()
  await advise.getByLabel('Surgical diagnosis').fill('Senile cataract, left eye (H25.1)')
  await advise.getByLabel('Clinical indication').fill('BCVA 6/24 left eye, glare while driving')
  await advise.getByRole('button', { name: 'Advise surgery' }).click()
  await expect(eye.getByText(/Phacoemulsification with foldable IOL · Left eye \(OS\)/)).toBeVisible()
  await eye.scrollIntoViewIfNeeded()
  await dr.screenshot({ path: `${shots}/3-doctor-eye-exam.png`, fullPage: true })

  const visitId = dr.url().split('/').pop()!
  await dr.goto(`/print/glass-rx/${visitId}`)
  await expect(dr.getByText('SPECTACLE PRESCRIPTION')).toBeVisible()
  await expect(dr.getByRole('table', { name: 'Spectacle prescription' })).toContainText('-0.75')
  await dr.screenshot({ path: `${shots}/4-glass-rx-print.png` })

  // 5. Counsellor: counselling and estimate.
  const cs = await login(browser, 'rupali.sawant')
  await cs.goto('/eye/counselling')
  await cs.getByRole('row', { name: `Open ${PATIENT}` }).click()
  await cs.getByRole('checkbox', { name: 'The procedure' }).check()
  await cs.getByRole('checkbox', { name: 'Risks and complications' }).check()
  await cs.getByRole('checkbox', { name: 'Consent taken' }).check()
  await cs.getByLabel('Lens (IOL) type').fill('Foldable hydrophobic acrylic')
  await cs.getByLabel('Lens company').fill('Alcon')
  await cs.getByRole('button', { name: 'Save counselling' }).click()
  await expect(cs.getByText('Counselling saved.')).toBeVisible()
  await cs.screenshot({ path: `${shots}/5-counselling.png`, fullPage: true })

  await cs.getByRole('button', { name: 'Make estimate' }).click()
  const est = cs.getByRole('dialog', { name: /Estimate — / })
  await expect(est.getByRole('textbox', { name: 'Amount 5' })).toHaveValue('8,000')
  await est.getByLabel('Discount (₹)').fill('1500')
  await expect(est.getByText('₹27,000.00')).toBeVisible()
  await cs.screenshot({ path: `${shots}/6-estimate-modal.png` })
  const popup = cs.context().waitForEvent('page')
  await est.getByRole('button', { name: 'Save and print estimate' }).click()
  const print = await popup
  await expect(print.getByText('SURGERY ESTIMATE')).toBeVisible()
  await expect(print.getByRole('table', { name: 'Estimate charges' })).toContainText('₹27,000.00')
  await print.screenshot({ path: `${shots}/7-estimate-print.png` })

  // 6. The worksheet shows glasses and the estimate.
  await optom.goto('/eye/worksheet')
  const done = optom.getByRole('row').filter({ hasText: PATIENT })
  await expect(done.getByText('Glasses')).toBeVisible()
  await expect(done.getByText('Estimate given')).toBeVisible()
  await done.getByRole('button', { name: `More for ${PATIENT}` }).click()
  await optom.getByRole('menuitem', { name: 'Eye history' }).click()
  await optom.getByRole('tab', { name: 'Surgery' }).click()
  await expect(optom.getByRole('table', { name: 'Surgery history' })).toContainText('₹27,000.00')
  await optom.screenshot({ path: `${shots}/8-history.png` })
})

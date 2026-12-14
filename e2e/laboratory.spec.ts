import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Laboratory (14-Dec) against the real server: a paid test goes through sample collection,
 * receiving, result entry, approval, the printed report and dispatch; the doctor sees it.
 * Needs the seeded demo users (nitin.kale lab technician, meera.joshi pathologist).
 */
const API = process.env.SMOKE_API_URL ?? 'http://localhost:3000/api/v1'
const PASSWORD = 'demo@123'
const SHOTS = 'test-results/laboratory'

async function login(browser: Browser, username: string): Promise<Page> {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.getByLabel('Username or mobile number').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
  return page
}

test('lab: paid test → sample → receive → result → approve → report → dispatch', async ({ browser, request }) => {
  const token = (await (await request.post(`${API}/auth/login-password`, { data: { identifier: 'amit.joshi', password: PASSWORD } })).json()).token as string
  const h = { Authorization: `Bearer ${token}` }
  const stamp = Date.now().toString().slice(-6)
  const name = `Lab Smoke${stamp}`
  const patient = await (
    await request.post(`${API}/opd/patients`, {
      headers: h,
      data: {
        name,
        salutation: 'Mr',
        gender: 'M',
        dob: '1985-04-01',
        dobApprox: false,
        mobile: `97${stamp}11`.slice(0, 10),
        category: 'general',
        allergies: [],
        chronicConditions: [],
        guardianName: 'Kin',
        confirmNotDuplicate: true,
      },
    })
  ).json()
  const services = (await (await request.get(`${API}/masters/services`, { headers: h })).json()) as { id: string; code: string }[]
  const sid = (c: string) => services.find((s) => s.code === c)!.id
  const bill = await (
    await request.post(`${API}/opd/billing/direct`, {
      headers: h,
      data: {
        patientId: patient.id,
        lines: [
          { serviceId: sid('CBC'), qty: 1 },
          { serviceId: sid('LIPID'), qty: 1 },
        ],
        discountPercent: 0,
      },
    })
  ).json()
  expect(bill.id, JSON.stringify(bill)).toBeTruthy()
  const paid = await request.post(`${API}/opd/billing/${bill.id}/payment`, { headers: h, data: { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] } })
  expect(paid.status()).toBe(201)

  // --- Lab technician: collect, label, receive, enter results.
  const tech = await login(browser, 'nitin.kale')
  await tech.getByRole('navigation', { name: 'Main menu' }).getByText('Sample collection').click()
  await tech.getByRole('row', { name: `Open ${name}` }).click()
  await expect(tech.getByText('Lavender top (EDTA)')).toBeVisible()
  await tech.screenshot({ path: `${SHOTS}/1-collection.png` })
  await tech.getByRole('button', { name: /^Collect \(2\)/ }).click()
  const modal = tech.getByRole('dialog', { name: 'Samples collected' })
  await expect(modal.getByRole('row')).toHaveCount(3)
  const sampleNos = await modal
    .locator('td')
    .filter({ hasText: /^L\d{8}$/ })
    .allInnerTexts()
  expect(sampleNos).toHaveLength(2)
  await tech.screenshot({ path: `${SHOTS}/2-collected.png` })
  await modal.getByRole('link', { name: 'Print labels' }).click()
  await expect(tech.getByLabel(`Barcode ${sampleNos[0]}`)).toBeVisible()
  await tech.screenshot({ path: `${SHOTS}/3-labels.png` })

  await tech.goto('/lab/receiving')
  for (const no of sampleNos) {
    await tech.getByLabel('Scan barcode').fill(no)
    await tech.getByLabel('Scan barcode').press('Enter')
  }
  await expect(tech.getByRole('button', { name: 'Receive (2)' })).toBeEnabled()
  await tech.screenshot({ path: `${SHOTS}/4-receiving.png` })
  await tech.getByRole('button', { name: 'Receive (2)' }).click()
  await expect(tech.getByText('Received 2 samples.')).toBeVisible()

  await tech.goto('/lab/results')
  await tech.getByRole('row', { name: `Open ${name}` }).click()
  const cbc = tech.getByTestId(/^lab-test-Complete blood count/i)
  await cbc.getByRole('textbox', { name: 'Haemoglobin', exact: true }).fill('9.5')
  await cbc.getByRole('textbox', { name: 'Total leucocyte count (TLC)' }).fill('7600')
  await cbc.getByRole('textbox', { name: 'Packed cell volume (PCV)' }).fill('30')
  await cbc.getByRole('textbox', { name: 'RBC count' }).fill('3.6')
  await cbc.getByRole('textbox', { name: 'Platelet count' }).fill('250000')
  await expect(cbc.getByRole('textbox', { name: 'MCHC' })).toHaveValue('31.7')
  await expect(cbc.getByText('Low').first()).toBeVisible()
  await cbc.getByRole('button', { name: 'Save' }).click()
  await expect(tech.getByText(/^Complete blood count.*: results saved\./i)).toBeVisible()
  const lipid = tech.getByTestId('lab-test-Lipid profile')
  await lipid.getByRole('textbox', { name: 'Total cholesterol', exact: true }).fill('230')
  await lipid.getByRole('textbox', { name: 'Triglycerides' }).fill('180')
  await lipid.getByRole('textbox', { name: 'HDL cholesterol', exact: true }).fill('38')
  await expect(lipid.getByRole('textbox', { name: 'LDL cholesterol', exact: true })).toHaveValue('156')
  await lipid.getByRole('button', { name: 'Save' }).click()
  await expect(tech.getByText('Lipid profile: results saved.')).toBeVisible()
  await tech.screenshot({ path: `${SHOTS}/5-result-entry.png`, fullPage: true })
  // A technician cannot approve.
  await expect(tech.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)

  // --- Pathologist: approve all, print.
  const path = await login(browser, 'meera.joshi')
  await path.goto('/lab/results')
  await path
    .locator('label')
    .filter({ hasText: /^To approve$/ })
    .click()
  await path.getByRole('row', { name: `Open ${name}` }).click()
  await path.getByRole('button', { name: 'Approve all (2)' }).click()
  await expect(path.getByText('Approved 2 tests.')).toBeVisible()
  await path.getByRole('link', { name: 'Print report' }).click()
  await expect(path.getByText('LABORATORY REPORT')).toBeVisible()
  await expect(path.getByText('Dr. Meera Joshi')).toBeVisible()
  await path.screenshot({ path: `${SHOTS}/6-report.png`, fullPage: true })

  // --- Dispatch.
  await tech.goto('/lab/dispatch')
  await tech.getByRole('checkbox', { name: `Dispatch ${name}` }).check()
  await tech.getByRole('button', { name: 'Dispatch (1)' }).click()
  await tech.getByRole('dialog').getByRole('button', { name: 'Dispatch' }).click()
  await expect(tech.getByText('Dispatched 2 reports.')).toBeVisible()

  // --- The doctor sees the report on the patient's page.
  const doc = await login(browser, 'vikram.rao')
  await doc.goto(`/opd/patients/${patient.id}`)
  await expect(doc.getByText('Lab reports')).toBeVisible()
  await expect(doc.getByText(/Lipid profile/)).toBeVisible()

  // --- Masters render.
  await path.goto('/masters/lab-tests')
  await expect(path.getByRole('row', { name: /^Edit Complete blood count/i })).toBeVisible()
  await path.getByRole('row', { name: 'Edit Lipid profile' }).click()
  await expect(path.getByText('= {CHOL} - {HDL} - {TG} / 5')).toBeVisible()
  await path.screenshot({ path: `${SHOTS}/7-test-master.png` })
  await path.keyboard.press('Escape')
  await path.goto('/masters/lab-parameters')
  await path.getByRole('row', { name: 'Edit Haemoglobin' }).click()
  await path.screenshot({ path: `${SHOTS}/8-parameter.png` })
  await path.goto('/lab/reports?report=tat')
  await expect(path.getByText('Average TAT')).toBeVisible()
})

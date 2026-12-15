import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Radiology (15-Dec) against the real server: paid X-ray and USG go through acceptance (call, in,
 * out), the radiologist writes from a template and approves with a signature, the report prints
 * and is dispatched; the doctor sees it. Needs the seeded demo users (sunil.more radiographer,
 * anjali.kulkarni radiologist).
 */
const API = process.env.SMOKE_API_URL ?? 'http://localhost:3000/api/v1'
const PASSWORD = 'demo@123'
const SHOTS = 'test-results/radiology'
/** A small signature-like PNG (1×1). */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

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

test('radiology: paid study → call → in → out → report from template → approve → print → dispatch', async ({ browser, request }) => {
  const token = (await (await request.post(`${API}/auth/login-password`, { data: { identifier: 'amit.joshi', password: PASSWORD } })).json()).token as string
  const h = { Authorization: `Bearer ${token}` }
  const stamp = Date.now().toString().slice(-6)
  const name = `Rad Smoke${stamp}`
  const patient = await (
    await request.post(`${API}/opd/patients`, {
      headers: h,
      data: {
        name,
        salutation: 'Mrs',
        gender: 'F',
        dob: '1980-02-01',
        dobApprox: false,
        mobile: `96${stamp}22`.slice(0, 10),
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
          { serviceId: sid('XR-CHEST'), qty: 1 },
          { serviceId: sid('USG-ABD'), qty: 1 },
        ],
        discountPercent: 0,
      },
    })
  ).json()
  expect(bill.id, JSON.stringify(bill)).toBeTruthy()
  const paid = await request.post(`${API}/opd/billing/${bill.id}/payment`, { headers: h, data: { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] } })
  expect(paid.status()).toBe(201)

  // --- Radiographer: call the patient in, do the X-ray, mark out; take the USG patient in.
  const tech = await login(browser, 'sunil.more')
  await tech.getByRole('navigation', { name: 'Main menu' }).getByText('Radiology acceptance').click()
  await tech.getByRole('textbox', { name: 'Search' }).fill(name)
  const xrRow = tech.getByRole('row').filter({ hasText: name }).filter({ hasText: 'X-ray chest PA' })
  const usgRow = tech.getByRole('row').filter({ hasText: name }).filter({ hasText: 'USG abdomen & pelvis' })
  await expect(xrRow).toBeVisible()
  await expect(usgRow).toBeVisible()
  await tech.screenshot({ path: `${SHOTS}/1-acceptance.png` })
  await xrRow.getByRole('button', { name: 'Call' }).click()
  await expect(xrRow.getByText('Called')).toBeVisible()
  await xrRow.getByRole('button', { name: 'In', exact: true }).click()
  const inModal = tech.getByRole('dialog')
  await expect(inModal.getByLabel('Technician')).toHaveValue('Sunil More')
  await inModal.getByRole('button', { name: 'Patient in' }).click()
  await expect(tech.getByText(/Patient in\. Accession no\. R\d{8}\./)).toBeVisible()
  await usgRow.getByRole('button', { name: 'In', exact: true }).click()
  await tech.getByRole('dialog').getByRole('button', { name: 'Patient in' }).click()
  await tech
    .locator('label')
    .filter({ hasText: /^Accepted$/ })
    .click()
  await tech.getByRole('row').filter({ hasText: name }).filter({ hasText: 'X-ray chest PA' }).getByRole('button', { name: 'Out' }).click()
  await expect(tech.getByText('X-ray chest PA done.')).toBeVisible()
  await tech.screenshot({ path: `${SHOTS}/2-accepted.png` })
  // A radiographer cannot write the report.
  await tech.goto('/radiology/results')
  await tech.getByRole('row', { name: `Open ${name} X-ray chest PA` }).click()
  await expect(tech.getByRole('button', { name: 'Approve' })).toHaveCount(0)
  await expect(tech.getByRole('button', { name: 'Save' })).toHaveCount(0)

  // --- Radiologist: signature, X-ray from the normal template, USG written by hand.
  const rad = await login(browser, 'anjali.kulkarni')
  await rad.goto('/radiology/results')
  await rad.getByRole('textbox', { name: 'Search' }).fill(name)
  await rad.getByRole('row', { name: `Open ${name} X-ray chest PA` }).click()
  await expect(rad.getByText('Both lung fields are clear')).toBeVisible()
  await expect(rad.getByLabel('Finding (impression)')).toHaveValue('No significant abnormality detected in the chest.')
  const sigInput = rad.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]')
  await sigInput.setInputFiles({ name: 'sign.png', mimeType: 'image/png', buffer: PNG })
  await expect(rad.getByText('Signature saved.')).toBeVisible()
  await rad.screenshot({ path: `${SHOTS}/3-report-entry.png`, fullPage: true })
  await rad.getByRole('button', { name: 'Approve' }).click()
  await expect(rad.getByText('X-ray chest PA approved.')).toBeVisible()
  await expect(rad.getByRole('button', { name: 'Unapprove' })).toBeVisible()
  const [print] = await Promise.all([rad.context().waitForEvent('page'), rad.getByRole('link', { name: 'Print' }).click()])
  await expect(print.getByText('X-RAY REPORT')).toBeVisible()
  await expect(print.getByText('Dr. Anjali Kulkarni')).toBeVisible()
  await expect(print.getByText('IMPRESSION:')).toBeVisible()
  await expect(print.getByRole('img', { name: 'Signature' })).toBeVisible()
  await print.screenshot({ path: `${SHOTS}/4-print.png`, fullPage: true })
  await print.close()

  // USG: its template has blanks (__ cm) — approval waits until they are filled; here the text is replaced.
  await rad.goto('/radiology/results')
  await rad.getByRole('textbox', { name: 'Search' }).fill(name)
  await rad.getByRole('row', { name: `Open ${name} USG abdomen & pelvis` }).click()
  await expect(rad.getByText('The template still has blanks')).toBeVisible()
  await expect(rad.getByRole('button', { name: 'Approve' })).toBeDisabled()
  await rad.getByRole('button', { name: 'Clear text' }).click()
  const editor = rad.locator('.ProseMirror')
  await editor.click()
  await rad.keyboard.type('Liver is enlarged (16.5 cm) with increased echogenicity. Rest of the abdomen is normal.')
  await rad.getByRole('button', { name: 'Bold' }).click()
  await rad.getByLabel('Finding (impression)').fill('Hepatomegaly with grade I fatty liver.')
  await rad.getByRole('button', { name: 'Save' }).click()
  await expect(rad.getByText('Report saved.')).toBeVisible()
  await rad.getByRole('button', { name: 'Approve' }).click()
  await expect(rad.getByText('USG abdomen & pelvis approved.')).toBeVisible()

  // --- Dispatch.
  await tech.goto('/radiology/dispatch')
  await tech.getByRole('textbox', { name: 'Search' }).fill(name)
  await tech.getByRole('checkbox', { name: `Dispatch ${name} X-ray chest PA` }).check()
  await tech.getByRole('checkbox', { name: `Dispatch ${name} USG abdomen & pelvis` }).check()
  await tech.getByRole('button', { name: 'Dispatch (2)' }).click()
  await tech.getByRole('dialog').getByRole('button', { name: 'Dispatch' }).click()
  await expect(tech.getByText('Dispatched 2 reports.')).toBeVisible()

  // --- The doctor sees the reports on the patient's page.
  const doc = await login(browser, 'vikram.rao')
  await doc.goto(`/opd/patients/${patient.id}`)
  await expect(doc.getByText('Radiology reports')).toBeVisible()
  await expect(doc.getByText(/Hepatomegaly with grade I fatty liver/)).toBeVisible()
  await doc.screenshot({ path: `${SHOTS}/5-patient.png`, fullPage: true })

  // --- Masters and MIS reports render.
  await rad.goto('/masters/rad-tests')
  await expect(rad.getByRole('row', { name: 'Edit MRI brain (plain)' })).toBeVisible()
  await rad.screenshot({ path: `${SHOTS}/6-tests.png` })
  await rad.goto('/masters/rad-templates')
  await rad.getByRole('row', { name: 'Edit Normal CT brain' }).click()
  await expect(rad.getByRole('dialog').getByText('No intracranial haemorrhage')).toBeVisible()
  await rad.screenshot({ path: `${SHOTS}/7-template.png` })
  await rad.keyboard.press('Escape')
  await rad.goto('/radiology/reports?report=testCount')
  await expect(rad.getByRole('cell', { name: 'X-ray chest PA' })).toBeVisible()
  await rad.screenshot({ path: `${SHOTS}/8-test-count.png` })
})

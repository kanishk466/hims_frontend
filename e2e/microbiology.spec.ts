import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Laboratory (14-Dec) against the real server: a paid test goes through sample collection,
 * receiving, result entry, approval, the printed report and dispatch; the doctor sees it.
 * Needs the seeded demo users (nitin.kale lab technician, meera.joshi pathologist).
 */
const API = process.env.SMOKE_API_URL ?? 'http://localhost:3000/api/v1'
const PASSWORD = 'demo@123'
const SHOTS = 'test-results/microbiology'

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

test('microbiology: culture → bench (microscopy, plating, incubation) → preliminary → organisms and sensitivity → approve → report', async ({ browser, request }) => {
  const login1 = async (u: string) => (await (await request.post(`${API}/auth/login-password`, { data: { identifier: u, password: PASSWORD } })).json()).token as string
  const h = { Authorization: `Bearer ${await login1('amit.joshi')}` }
  const t = { Authorization: `Bearer ${await login1('nitin.kale')}` }
  const stamp = Date.now().toString().slice(-6)
  const name = `Micro Smoke${stamp}`
  const patient = await (
    await request.post(`${API}/opd/patients`, {
      headers: h,
      data: {
        name,
        salutation: 'Mrs',
        gender: 'F',
        dob: '1982-04-01',
        dobApprox: false,
        mobile: `95${stamp}33`.slice(0, 10),
        category: 'general',
        allergies: [],
        chronicConditions: [],
        guardianName: 'Kin',
        confirmNotDuplicate: true,
      },
    })
  ).json()
  const services = (await (await request.get(`${API}/masters/services`, { headers: h })).json()) as { id: string; code: string }[]
  const bill = await (
    await request.post(`${API}/opd/billing/direct`, {
      headers: h,
      data: { patientId: patient.id, lines: [{ serviceId: services.find((s) => s.code === 'URINE-CS')!.id, qty: 1 }], discountPercent: 0 },
    })
  ).json()
  expect((await request.post(`${API}/opd/billing/${bill.id}/payment`, { headers: h, data: { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] } })).status()).toBe(201)
  // Sample collected and received (the lab screens for these are tested in laboratory.spec).
  const coll = (await (await request.get(`${API}/lab/collection`, { headers: t })).json()) as { patient: { id: string }; requests: { id: string }[] }[]
  const reqId = coll.find((r) => r.patient.id === patient.id)!.requests[0]!.id
  const samples = (await (await request.post(`${API}/lab/collection`, { headers: t, data: { requestIds: [reqId] } })).json()) as { id: string }[]
  expect((await request.post(`${API}/lab/samples/receive`, { headers: t, data: { sampleIds: [samples[0]!.id] } })).status()).toBe(201)

  // --- Technician: the culture bench.
  const tech = await login(browser, 'nitin.kale')
  await tech.getByRole('navigation', { name: 'Main menu' }).getByText('Culture bench').click()
  await tech.getByRole('textbox', { name: 'Search' }).fill(name)
  await tech.getByRole('row', { name: `Open ${name} Urine culture & sensitivity` }).click()
  await tech.getByRole('combobox', { name: 'Gram stain' }).fill('Gram-negative bacilli seen')
  await tech.getByRole('combobox', { name: 'Pus cells' }).fill('10-15 /hpf')
  await tech.getByRole('button', { name: 'Save microscopy' }).click()
  await expect(tech.getByText('Microscopy saved.')).toBeVisible()
  await tech.getByRole('combobox', { name: 'No. of plates' }).click()
  await tech.getByRole('option', { name: '2' }).click()
  await tech.getByRole('button', { name: 'Save plating' }).click()
  await expect(tech.getByText('Plating saved.')).toBeVisible()
  await tech.getByRole('button', { name: '48 h' }).click()
  await tech.getByRole('button', { name: 'Start incubation' }).click()
  await expect(tech.getByText('Incubation started.')).toBeVisible()
  await tech.screenshot({ path: `${SHOTS}/1-bench.png`, fullPage: true })

  // --- Pathologist: preliminary report.
  const path = await login(browser, 'meera.joshi')
  await path.goto(`/lab/results/${bill.visitId}`)
  await path.getByRole('button', { name: 'Preliminary report' }).click()
  await path.getByRole('dialog').getByRole('button', { name: 'Issue preliminary report' }).click()
  await expect(path.getByText('Preliminary report issued.')).toBeVisible()

  // --- Technician: E. coli with sensitivity.
  await tech.getByRole('button', { name: 'Enter result' }).click()
  await expect(tech.getByText(/Preliminary report ·/)).toBeVisible()
  await tech.getByRole('button', { name: 'Add organism' }).click()
  await tech.getByRole('combobox', { name: 'Organism 1' }).click()
  await tech.getByRole('option', { name: 'Escherichia coli' }).click()
  await tech.getByRole('combobox', { name: 'Colony count' }).fill('> 10^5 CFU/mL')
  const sens = tech.getByRole('table', { name: 'Sensitivity of Escherichia coli' })
  await expect(sens.getByRole('row', { name: /Meropenem/ })).toBeVisible()
  const pick = async (ab: string, v: string) =>
    sens
      .getByRole('row', { name: new RegExp(ab) })
      .getByText(v, { exact: true })
      .click()
  await pick('Ampicillin', 'R')
  await pick('Amoxicillin-clavulanate', 'R')
  await pick('Nitrofurantoin', 'S')
  await pick('Meropenem', 'S')
  await pick('Ciprofloxacin', 'I')
  await tech.getByRole('textbox', { name: 'Nitrofurantoin (urine) MIC' }).fill('16')
  await tech.screenshot({ path: `${SHOTS}/2-result.png`, fullPage: true })
  await tech.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(tech.getByText('Urine culture & sensitivity: culture result saved.')).toBeVisible()

  // --- Pathologist approves; the report prints the organism and its sensitivity.
  await path.reload()
  await path.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(path.getByText('Urine culture & sensitivity approved.')).toBeVisible()
  await path.goto(`/print/lab-report/${bill.visitId}`)
  await expect(path.getByText('Escherichia coli')).toBeVisible()
  await expect(path.getByText('Resistant (R)').first()).toBeVisible()
  await expect(path.getByText(/Gram stain: Gram-negative bacilli seen/)).toBeVisible()
  await path.screenshot({ path: `${SHOTS}/3-report.png`, fullPage: true })

  // --- Micro master and mapping.
  await path.goto('/masters/micro')
  await expect(path.getByRole('cell', { name: 'Klebsiella pneumoniae' })).toBeVisible()
  await path
    .getByRole('row', { name: /Staphylococcus aureus/ })
    .getByRole('button', { name: 'Map antibiotics' })
    .click()
  await expect(path.getByRole('dialog').getByRole('checkbox', { name: 'Vancomycin' })).toBeChecked()
  await path.screenshot({ path: `${SHOTS}/4-mapping.png` })
})

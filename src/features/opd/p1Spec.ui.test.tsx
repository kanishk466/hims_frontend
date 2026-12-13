import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { acceptInvite, login } from '@/api/auth'
import { createBill, createCreditNote, getApprovalsInbox, getBill, getBillingContext, takePayment } from '@/api/billing'
import { getAdvanceBalance, getPatientAccount } from '@/api/ledger'
import { SEED_IDS } from '@/mock/seed'
import { createPatient } from '@/api/patients'
import { createRole } from '@/api/roles'
import { listServices } from '@/api/services'
import { createUser, setOverridePin } from '@/api/users'
import { checkIn, getVisit } from '@/api/visits'
import { useSessionStore } from '@/auth/sessionStore'
import { loginAs, renderRoute } from '@/test/utils'
import type { PatientInput } from '@/types/opd'
import { hasSessionToken } from '@/types/auth'

/** Switches the active session to a seeded persona without resetting the mock database
 *  (unlike `loginAs`) — used when a test's precondition-setup persona (who must hold
 *  `opd.registration.create`/`opd.checkin.create` to build a patient/visit/bill) differs
 *  from the persona the actual UI action under test needs (e.g. T8's cancel needs
 *  `opd.billing.cancel`, which Accounts holds but cannot register or check in a patient). */
async function switchTo(persona: keyof typeof SEED_IDS.users) {
  const result = await login(SEED_IDS.users[persona])
  if (!hasSessionToken(result)) throw new Error('Test login unexpectedly required an MFA step')
  useSessionStore.getState().setToken(result.token)
}

const newPatient = (o: Partial<PatientInput> = {}): PatientInput => ({
  name: 'Test Patient',
  gender: 'M',
  dob: '1985-01-01',
  dobApprox: false,
  mobile: '9800000000',
  email: '',
  category: 'general',
  allergies: [],
  chronicConditions: [],
  ...o,
})

/** Creates a fresh clinic user limited to exactly the given permissions, accepts their
 *  invite and switches the active session to them — used to prove the Approvals inbox
 *  shows only the section a viewer's own permission unlocks (P1 frontend review fix #2).
 *  13-Dec: the role gives the menus, the user holds the rights on them. */
async function loginAsCustom(name: string, permissions: string[]) {
  await loginAs('admin')
  const role = await createRole({ name, permissions })
  const created = await createUser({
    name,
    mobile: '9800011122',
    email: '',
    designation: 'Test persona',
    roleIds: [role.id],
    active: true,
    permissions,
  })
  const result = await acceptInvite(created.inviteToken, { password: 'welcome123', confirm: 'welcome123' })
  if (!hasSessionToken(result)) throw new Error('accept-invite unexpectedly required an MFA step')
  useSessionStore.getState().setToken(result.token)
}

describe('P1 frontend review: UI tests with MSW (spec exact numbers)', () => {
  it('T1 steps 1-2: deposits ₹2,000 advance, then a ₹500 bill is paid entirely from it', async () => {
    await loginAs('cashier')
    const p = await createPatient(newPatient({ name: 'Ashok Deshpande', mobile: '9800011111' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const ctx = await getBillingContext(v.id)
    const bill = await createBill(v.id, { lines: ctx.suggested, discountPercent: 0 })
    expect(bill.patientNetPaise).toBe(50000) // doc-harish's consultation fee is exactly ₹500.

    renderRoute(`/opd/patients/${p.id}/account`)
    await userEvent.click(await screen.findByRole('button', { name: 'Deposit advance' }))
    await userEvent.type(await screen.findByLabelText('Amount'), '2000')
    await userEvent.click(screen.getByRole('button', { name: /^Deposit ₹2,000/ }))
    await waitFor(async () => expect((await getAdvanceBalance(p.id)).advancePaise).toBe(200000))

    renderRoute(`/opd/billing?visit=${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Take payment' }))
    // The ₹500 due is fully covered by advance the moment the modal loads the balance (P1
    // §5.4's auto-fill), so the confirm button reads the whole due amount straight away.
    const confirm = await screen.findByRole('button', { name: 'Confirm ₹500.00 received' })
    await userEvent.click(confirm)
    expect(await screen.findByText('Paid entirely from advance')).toBeInTheDocument()

    expect((await getBill(bill.id)).status).toBe('paid')
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(150000)
  })

  it('T3: a partial payment above the (zero) limit is rejected without a PIN, accepted with one', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: holds opd.billing.approve
    await loginAs('cashier')
    const p = await createPatient(newPatient({ name: 'Manohar Kulkarni', mobile: '9800022222' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    expect(bill.patientNetPaise).toBe(50000)

    renderRoute(`/opd/billing?visit=${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Take payment' }))
    const amount = await screen.findByLabelText('Amount')
    await userEvent.clear(amount)
    await userEvent.type(amount, '300')
    await userEvent.type(await screen.findByLabelText(/Reason for leaving/), 'Will pay the rest tomorrow')

    const collect = screen.getByRole('button', { name: 'Collect ₹300.00, keep ₹200.00 outstanding' })
    await userEvent.click(collect)
    // Cashier's own outstanding limit is ₹0, so it comes straight back asking for a PIN.
    expect(await screen.findByText(/above your/)).toBeInTheDocument()

    await userEvent.type(await screen.findByLabelText("Supervisor's username"), 'kavita.shah')
    const pinGroup = screen.getByRole('group', { name: "Supervisor's PIN" })
    const pinInputs = within(pinGroup).getAllByRole('textbox')
    for (const [i, digit] of ['4', '3', '2', '1'].entries()) await userEvent.type(pinInputs[i]!, digit)
    await userEvent.click(screen.getByRole('button', { name: 'Collect ₹300.00, keep ₹200.00 outstanding' }))
    expect(await screen.findByText('Payment received')).toBeInTheDocument()

    const after = await getBill(bill.id)
    expect(after.status).toBe('partlyPaid')
    expect(after.creditApproval).toMatchObject({ kind: 'outstanding', amountPaise: 20000, approvedByName: 'Kavita Shah', reason: 'Will pay the rest tomorrow' })
  })

  it('T4: pay-later needs a supervisor PIN and clears the pay-before-consultation bill', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' })
    await loginAs('cashier')
    const p = await createPatient(newPatient({ name: 'Suresh Pansare', mobile: '9800033333' }))
    // doc-vikram's clinic collects before consultation.
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-vikram', visitType: 'new', payerId: 'cash', category: 'general' })
    await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    expect((await getVisit(v.id)).consultPaid).toBe(false)

    renderRoute(`/opd/billing?visit=${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Pay later' }))
    await userEvent.type(await screen.findByLabelText(/^Reason/), 'Pay after the visit')
    await userEvent.click(screen.getByRole('button', { name: /^Defer/ }))
    expect(await screen.findByText(/above your/)).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText("Supervisor's username"), 'kavita.shah')
    const pinGroup = screen.getByRole('group', { name: "Supervisor's PIN" })
    const pinInputs = within(pinGroup).getAllByRole('textbox')
    for (const [i, digit] of ['4', '3', '2', '1'].entries()) await userEvent.type(pinInputs[i]!, digit)
    await userEvent.click(screen.getByRole('button', { name: /^Defer/ }))

    await waitFor(async () => expect((await getVisit(v.id)).consultPaid).toBe(true))
  })

  it('T2: settles two bills (₹300 + ₹450 balance) with ₹1,000 cash, ₹250 to advance', async () => {
    await loginAs('cashier')
    const services = await listServices()
    const dressS = services.find((s) => s.code === 'DRESS-S')!
    const p = await createPatient(newPatient({ name: 'Shalini Oak', mobile: '9800044444' }))
    const v1 = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill1 = await createBill(v1.id, { lines: [{ serviceId: dressS.id, qty: 1, ratePaise: 30000 }], discountPercent: 0 })
    const v2 = await checkIn({ patientId: p.id, doctorId: 'doc-meera', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill2 = await createBill(v2.id, { lines: [{ serviceId: dressS.id, qty: 1, ratePaise: 45000 }], discountPercent: 0 })
    expect(bill1.patientNetPaise).toBe(30000)
    expect(bill2.patientNetPaise).toBe(45000)

    renderRoute(`/opd/patients/${p.id}/account`)
    await userEvent.click(await screen.findByRole('button', { name: 'Settle' }))
    await userEvent.click(await screen.findByRole('checkbox', { name: `Settle ${bill1.billNo}` }))
    await userEvent.click(screen.getByRole('checkbox', { name: `Settle ${bill2.billNo}` }))
    expect(screen.getByText('Settling ₹750.00')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Fill payment to match' }))
    const cashAmount = screen.getByLabelText('Amount')
    await userEvent.clear(cashAmount)
    await userEvent.type(cashAmount, '1000')
    await userEvent.type(screen.getByLabelText('Keep extra as advance (optional)'), '250')

    await userEvent.click(screen.getByRole('button', { name: 'Settle ₹750.00' }))
    expect(await screen.findByText('Settlement complete')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '₹1,000.00' })).toBeInTheDocument()

    expect((await getBill(bill1.id)).status).toBe('paid')
    expect((await getBill(bill2.id)).status).toBe('paid')
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(25000)
    expect((await getPatientAccount(p.id)).outstandingPaise).toBe(0)
  })

  it('T1 step 5: a ₹300 credit note on an already-paid bill is parked in the patient’s advance', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: holds opd.creditNotes.approve
    await loginAs('cashier')
    const p = await createPatient(newPatient({ name: 'Leela Nerurkar', mobile: '9800055555' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    await takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] })
    expect((await getBill(bill.id)).status).toBe('paid')
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(0)

    renderRoute(`/opd/billing?visit=${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: `Actions for bill ${bill.billNo}` }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Credit note' }))
    const dialog = await screen.findByRole('dialog', { name: /Credit note/ })
    await userEvent.click(within(dialog).getByRole('radio', { name: 'A flat amount' }))
    await userEvent.type(within(dialog).getByLabelText(/Discount amount/), '300')
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Reason' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Billing error' }))

    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve now' }))
    await userEvent.type(within(dialog).getByLabelText("Supervisor's username"), 'kavita.shah')
    const pinGroup = within(dialog).getByRole('group', { name: "Supervisor's PIN" })
    const pinInputs = within(pinGroup).getAllByRole('textbox')
    for (const [i, digit] of ['4', '3', '2', '1'].entries()) await userEvent.type(pinInputs[i]!, digit)

    await userEvent.click(within(dialog).getByRole('button', { name: 'Raise credit note' }))
    expect(await screen.findByText('Credit note raised')).toBeInTheDocument()

    const after = await getBill(bill.id)
    expect(after.status).toBe('paid')
    expect(after.adjustmentPaise).toBe(-30000)
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(30000)
  })

  it('T8: a paid bill cancelled to the patient’s advance moves no cash', async () => {
    await loginAs('cashier')
    const p = await createPatient(newPatient({ name: 'Govind Apte', mobile: '9800066666' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    await takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] })
    expect(bill.patientNetPaise).toBe(50000)

    await switchTo('accounts') // holds opd.billing.cancel (the cashier does not)
    renderRoute(`/opd/billing?visit=${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: `Actions for bill ${bill.billNo}` }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Cancel bill and refund' }))
    const dialog = await screen.findByRole('dialog', { name: /Cancel bill/ })
    await userEvent.click(within(dialog).getByRole('radio', { name: "Patient's advance (no cash moves)" }))
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Reason' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Wrong service billed' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel bill' }))

    await waitFor(async () => expect((await getBill(bill.id)).status).toBe('cancelled'))
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(50000)
    const receipts = (await getPatientAccount(p.id)).recent.filter((l) => l.kind === 'refund')
    expect(receipts).toHaveLength(0) // no cash refund receipt — it all went to advance instead
  })

  describe('approvals inbox shows only the section each permission unlocks', () => {
    it('a billing.approve-only viewer sees Discounts but not Credit notes', async () => {
      await loginAs('cashier')
      const p = await createPatient(newPatient({ name: 'Vinayak Soman', mobile: '9800077777' }))
      const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
      const ctx = await getBillingContext(v.id)
      // A discount above the cashier's own (0%) limit, left pending.
      await createBill(v.id, { lines: ctx.suggested, discountPercent: 10, discountReason: 'COURTESY' })
      const v2 = await checkIn({ patientId: p.id, doctorId: 'doc-meera', visitType: 'new', payerId: 'cash', category: 'general' })
      const bill2 = await createBill(v2.id, { lines: (await getBillingContext(v2.id)).suggested, discountPercent: 0 })
      await createCreditNote(bill2.id, { discountPaise: 10000, reason: 'Goodwill gesture' })
      await switchTo('admin')
      const inbox = await getApprovalsInbox()
      expect(inbox.discounts.length).toBeGreaterThan(0)
      expect(inbox.creditNotes.length).toBeGreaterThan(0)

      await loginAsCustom('Billing Approver', ['home.dashboard.view', 'opd.billing.view', 'opd.billing.approve'])
      renderRoute('/opd/approvals')
      expect(await screen.findByText('Discounts')).toBeInTheDocument()
      expect(screen.queryByText('Credit notes')).not.toBeInTheDocument()
    })

    it('a creditNotes.approve-only viewer sees Credit notes but not Discounts', async () => {
      await loginAs('cashier')
      const p = await createPatient(newPatient({ name: 'Rakesh Jadhav', mobile: '9800088888' }))
      const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
      const ctx = await getBillingContext(v.id)
      await createBill(v.id, { lines: ctx.suggested, discountPercent: 10, discountReason: 'COURTESY' })
      const v2 = await checkIn({ patientId: p.id, doctorId: 'doc-meera', visitType: 'new', payerId: 'cash', category: 'general' })
      const bill2 = await createBill(v2.id, { lines: (await getBillingContext(v2.id)).suggested, discountPercent: 0 })
      await createCreditNote(bill2.id, { discountPaise: 10000, reason: 'Goodwill gesture' })

      await loginAsCustom('Credit Notes Approver', ['home.dashboard.view', 'opd.creditNotes.view', 'opd.creditNotes.approve'])
      renderRoute('/opd/approvals')
      expect(await screen.findByText('Credit notes')).toBeInTheDocument()
      expect(screen.queryByText('Discounts')).not.toBeInTheDocument()
    })
  })
})

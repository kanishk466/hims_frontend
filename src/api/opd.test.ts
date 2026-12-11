import { describe, expect, it } from 'vitest'
import { addDays, todayIST } from '@/lib/dates'
import { loginAs } from '@/test/utils'
import type { BillView, PatientInput, PaymentResult, Receipt } from '@/types/opd'
import { bookAppointment, cancelAppointment, getDaySlots } from './appointments'
import { cancelBill, createBill, createCreditNote, createDebitNote, decideDiscount, decideNote, getApprovalsInbox, getBill, getBillingContext, getNotePrintView, listBills, payLater, takePayment } from './billing'
import { ApiError } from './client'
import { depositAdvance, getAdvanceBalance, getPatientAccount, getStatementView, refundAdvance, settle } from './ledger'
import { completeConsultation, getConsultation, orderServices, saveNote } from './emr'
import { updateIntegrationSettings } from './integrations'
import { getMessageTemplates, sendMessage, updateMessageTemplates } from './messages'
import { createPatient, searchPatients, updatePatient, verifyAbha } from './patients'
import { getReceiptPrintView, searchReceipts } from './receipts'
import { updateOpdRules } from './setup'
import { setOverridePin } from './users'
import { saveVitals } from './vitals'
import { callNext, callVisit, checkIn, getVisit, listVisits, previewCheckIn, referVisit, tvBoard } from './visits'

/** `takePayment` returns a Receipt unless the whole amount came from advance (P1 §5.4,
 *  step 3) — none of these tests use `useAdvancePaise`, so every result here is a Receipt. */
function asReceipt(r: PaymentResult): Receipt {
  if (!('receiptNo' in r)) throw new Error('Expected a Receipt, got a BillView (nothing physically moved).')
  return r
}

/** The other half of the same duality — returned when the whole amount came from advance. */
function asBillView(r: PaymentResult): BillView {
  if ('receiptNo' in r) throw new Error('Expected a BillView, got a Receipt (something physically moved).')
  return r
}

const today = todayIST()
const newPatient = (o: Partial<PatientInput> = {}): PatientInput => ({
  name: 'Kishor Patankar',
  gender: 'M',
  dob: '1980-05-10',
  dobApprox: false,
  mobile: '9811122233',
  email: '',
  category: 'general',
  allergies: [],
  chronicConditions: [],
  ...o,
})

describe('demo day', () => {
  it('has patients, today’s queue in every state, a discount awaiting approval and pending orders', async () => {
    await loginAs('admin')
    expect((await searchPatients('', 100)).length).toBeGreaterThanOrEqual(45)
    const visits = await listVisits()
    const states = new Set(visits.map((v) => v.status))
    for (const s of ['completed', 'inConsultation', 'vitalsDone', 'billed', 'checkedIn']) expect(states).toContain(s)
    expect((await listBills()).pendingApprovals).toBe(1)
    expect(visits.some((v) => v.pendingCharges === 2)).toBe(true)
  })

  it('finds patients by UHID, mobile or name', async () => {
    await loginAs('frontOffice')
    const [ramesh] = await searchPatients('Ramesh Kul')
    expect(ramesh!.uhid).toMatch(/^SUN-\d{4}-\d{6}$/)
    expect((await searchPatients(ramesh!.uhid))[0]!.id).toBe(ramesh!.id)
    expect((await searchPatients(ramesh!.mobile.slice(-6)))[0]!.id).toBe(ramesh!.id)
  })
})

describe('registration (OPD-01)', () => {
  it('generates a UHID and warns about possible duplicates', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient())
    expect(p.uhid).toMatch(/^SUN-\d{4}-\d{6}$/)
    const err = await createPatient(newPatient({ name: 'Kishor P Patankar' })).catch((e: ApiError) => e)
    expect(err).toMatchObject({ code: 'possible_duplicate' })
    expect((err as ApiError).details).toHaveLength(1)
    // A family member on the same mobile is fine.
    await createPatient(newPatient({ name: 'Rutuja Patankar', gender: 'F', dob: '2012-01-01' }))
    // App modifications (11-Dec): duplicates are blocked; the front office cannot confirm alone.
    const refused = await createPatient(newPatient({ name: 'Kishor P Patankar', confirmNotDuplicate: true })).catch((e: ApiError) => e)
    expect(refused).toMatchObject({ code: 'possible_duplicate' })
  })
})

describe('check-in fee rules (OPD-05)', () => {
  it('detects the free follow-up (4 days) and the paid follow-up (15 days)', async () => {
    await loginAs('frontOffice')
    const [ramesh] = await searchPatients('Ramesh Kulkarni')
    const [sunita] = await searchPatients('Sunita Deshpande')
    const free = await previewCheckIn({ patientId: ramesh!.id, doctorId: 'doc-vikram', payerId: 'cash', category: 'general' })
    expect(free).toMatchObject({ visitType: 'freeFollowUp', feePaise: 0 })
    const fu = await previewCheckIn({ patientId: sunita!.id, doctorId: 'doc-vikram', payerId: 'cash', category: 'general' })
    expect(fu).toMatchObject({ visitType: 'followUp', feePaise: 30000 })
  })

  it('asks for panel documents and prior approval', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ mobile: '9822200011' }))
    await expect(checkIn({ patientId: p.id, doctorId: 'doc-vikram', visitType: 'new', payerId: 'panel-mediassist', category: 'general' })).rejects.toMatchObject({ code: 'documents' })
    await expect(
      checkIn({ patientId: p.id, doctorId: 'doc-vikram', visitType: 'new', payerId: 'panel-mediassist', category: 'general', panelDocuments: ['Insurance / TPA card', 'Aadhaar'] }),
    ).rejects.toMatchObject({ code: 'approval' })
  })
})

describe('a full visit', () => {
  it('register → check in → bill → pay → vitals → consult → order → bill tests', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ mobile: '9833300011' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-vikram', visitType: 'new', payerId: 'cash', category: 'general' })
    expect(v.tokenNo).toBeGreaterThan(1)

    // Pay before consultation: the doctor cannot call an unpaid token.
    await loginAs('doctor')
    await expect(callVisit(v.id)).rejects.toMatchObject({ code: 'busy' }) // someone is already in consultation

    await loginAs('cashier')
    const ctx = await getBillingContext(v.id)
    expect(ctx.suggested).toHaveLength(1)
    const bill = await createBill(v.id, { lines: ctx.suggested, discountPercent: 0 })
    expect(bill.patientNetPaise).toBe(50000)
    await expect(takePayment(bill.id, { lines: [{ mode: 'upi', amountPaise: 50000 }] })).rejects.toMatchObject({ code: 'reference' })
    await expect(takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: 40000 }] })).rejects.toMatchObject({ code: 'amount' })
    const receipt = asReceipt(await takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: 20000 }, { mode: 'upi', amountPaise: 30000, reference: 'UTR123456' }] }))
    expect(receipt.receiptNo).toMatch(/^RCP\/\d{4}-\d{2}\/\d{6}$/)

    await loginAs('nurse')
    await saveVitals(v.id, { bpSys: 150, bpDia: 95, pulse: 88, tempF: 98.6, weightKg: 72, heightCm: 168 })

    await loginAs('doctor')
    // Finish the patient already inside, then call this one.
    const inside = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    const c0 = await getConsultation(inside.id)
    await completeConsultation(inside.id, { ...c0.note, diagnoses: [{ code: 'R51', name: 'Headache', type: 'final' }] })
    await callVisit(v.id)
    const c = await getConsultation(v.id)
    expect(c.vitals?.bmi).toBe(25.5)
    await saveNote(v.id, { ...c.note, complaints: ['Fever'] })
    await orderServices(v.id, ['svc-clinic-sunrise-cbc', 'svc-clinic-sunrise-lipid'])
    await expect(completeConsultation(v.id, c.note)).rejects.toMatchObject({ code: 'diagnosis' })
    await completeConsultation(v.id, { ...c.note, complaints: ['Fever'], diagnoses: [{ code: 'I10', name: 'Essential (primary) hypertension', type: 'final' }] })
    await expect(saveNote(v.id, c.note)).rejects.toMatchObject({ code: 'locked' })

    await loginAs('cashier')
    const after = await getBillingContext(v.id)
    expect(after.suggested.map((l) => l.orderId).filter(Boolean)).toHaveLength(2)
    const tests = await createBill(v.id, { lines: after.suggested, discountPercent: 0 })
    expect(tests.patientNetPaise).toBe(35000 + 65000)
  })
})

describe('discounts and cancellation', () => {
  it('a discount above the cashier’s 0% limit waits for an approver', async () => {
    await loginAs('cashier')
    const pending = (await listBills()).rows.find((r) => r.discountPending)!
    await expect(takePayment(pending.id, { lines: [{ mode: 'cash', amountPaise: 1 }] })).rejects.toMatchObject({ code: 'pending_discount' })
    await expect(decideDiscount(pending.id, true)).rejects.toMatchObject({ status: 403 })
    // BUG-032: the Clinic Admin's limit is now 100%, so 30% goes through without a second approver.
    await loginAs('admin')
    expect((await decideDiscount(pending.id, true)).discount?.status).toBe('approved')
  })

  it('senior citizens get the category discount without approval; cancelling refunds', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' })
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Vasant Gore', mobile: '9844400011', dob: '1950-01-01', category: 'senior' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'senior' })
    await loginAs('cashier')
    const ctx = await getBillingContext(v.id)
    expect(ctx.categoryDiscountPercent).toBe(10)
    const b = await createBill(v.id, { lines: ctx.suggested, discountPercent: 10, discountReason: 'SENIOR' })
    expect(b.discount?.status).toBe('auto')
    expect(b.patientNetPaise).toBe(45000)
    await takePayment(b.id, { lines: [{ mode: 'cash', amountPaise: 45000 }] })
    await expect(cancelBill(b.id, { reason: 'Wrong service', refundTo: 'cash' })).rejects.toMatchObject({ status: 403 }) // cashier has no cancel
    await loginAs('admin')
    // BUG-034: a cash refund above the clinic's threshold (default ₹0 = always) needs a
    // second person — the Admin's own permission is not enough.
    await expect(cancelBill(b.id, { reason: 'Wrong service billed', refundTo: 'cash' })).rejects.toMatchObject({ code: 'self' })
    const cancelled = await cancelBill(b.id, { reason: 'Wrong service billed', refundTo: 'cash', supervisorOverride: { username: 'kavita.shah', pin: '4321' } })
    expect(cancelled.receipts.map((r) => r.totalPaise)).toEqual([45000, -45000])
    expect((await getBillingContext(v.id)).suggested).toHaveLength(1)
  })

  it('panel patients: the panel pays its share', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Sachin Tata', mobile: '9855500011' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'panel-tata', category: 'general', panelDocuments: ['Employee ID card'] })
    await loginAs('cashier')
    const b = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    // Tata Motors: ₹450 panel consultation rate (doctor-specific cash rate ₹500 wins by specificity), 10% co-pay.
    expect(b.grossPaise).toBe(50000)
    expect(b.patientNetPaise).toBe(5000)
    expect(b.panelPaise).toBe(45000)
  })
})

describe('supervisor PIN override for discounts', () => {
  it('lets a supervisor approve a discount on the spot with their PIN, skipping the pending queue', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: 20% limit
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Ajay More', mobile: '9844400022' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    await loginAs('cashier')
    const ctx = await getBillingContext(v.id)
    const b = await createBill(v.id, { lines: ctx.suggested, discountPercent: 15, discountReason: 'COURTESY', supervisorOverride: { username: 'kavita.shah', pin: '4321' } })
    expect(b.discount?.status).toBe('approved')
    expect(b.discount?.decidedByName).toBe('Kavita Shah')
    expect(b.patientNetPaise).toBeLessThan(b.patientGrossPaise)
  })

  it('rejects a wrong PIN, a user with no PIN set, or a limit that is still too low', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: 20% limit
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Rakesh Jadhav', mobile: '9844400033' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    await loginAs('cashier')
    const ctx = await getBillingContext(v.id)
    const draft = { lines: ctx.suggested, discountPercent: 15, discountReason: 'COURTESY' }
    await expect(createBill(v.id, { ...draft, supervisorOverride: { username: 'kavita.shah', pin: '0000' } })).rejects.toMatchObject({ code: 'invalid' })
    await expect(createBill(v.id, { ...draft, supervisorOverride: { username: 'amit.joshi', pin: '4321' } })).rejects.toMatchObject({ code: 'invalid' })
    await expect(createBill(v.id, { ...draft, discountPercent: 60, supervisorOverride: { username: 'kavita.shah', pin: '4321' } })).rejects.toMatchObject({ code: 'limit' })
  })
})

describe('part payment, outstanding and pay later (P1 §5.1/§5.2)', () => {
  it('a partial payment needs a reason, and — since every role’s outstanding limit is 0 — a supervisor PIN', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: holds opd.billing.approve
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Nitin Salunkhe', mobile: '9844400044' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    await loginAs('cashier')
    const ctx = await getBillingContext(v.id)
    const b = await createBill(v.id, { lines: ctx.suggested, discountPercent: 0 })
    expect(b.patientNetPaise).toBe(50000)

    // Leaving a remainder with no reason at all: rejected.
    await expect(takePayment(b.id, { lines: [{ mode: 'cash', amountPaise: 30000 }] })).rejects.toMatchObject({ code: 'amount' })
    // A reason alone isn't enough — the cashier's own limit is ₹0.
    await expect(
      takePayment(b.id, { lines: [{ mode: 'cash', amountPaise: 30000 }], keepOutstanding: { reason: 'Will pay the rest tomorrow' } }),
    ).rejects.toMatchObject({ code: 'limit' })
    // A valid supervisor PIN clears it.
    const receipt = asReceipt(
      await takePayment(b.id, {
        lines: [{ mode: 'cash', amountPaise: 30000 }],
        keepOutstanding: { reason: 'Will pay the rest tomorrow' },
        supervisorOverride: { username: 'kavita.shah', pin: '4321' },
      }),
    )
    expect(receipt.totalPaise).toBe(30000)
    const partly = await getBill(b.id)
    expect(partly.status).toBe('partlyPaid')
    expect(partly.clearance).toBe('creditApproved')
    expect(partly.creditApproval).toMatchObject({ kind: 'outstanding', amountPaise: 20000, approvedByName: 'Kavita Shah', reason: 'Will pay the rest tomorrow' })

    // Collecting the rest (no reason/PIN needed — nothing is left outstanding) settles the bill.
    const receipt2 = asReceipt(await takePayment(partly.id, { lines: [{ mode: 'cash', amountPaise: 20000 }] }))
    expect(receipt2.totalPaise).toBe(20000)
    const done = await getBill(b.id)
    expect(done.status).toBe('paid')
    expect(done.clearance).toBe('paid')
  })

  it('pay-later defers the whole balance, needs a supervisor PIN, and leaves the bill unpaid but cleared', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' })
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Baban Shelke', mobile: '9844400066' }))
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    await loginAs('cashier')
    const b = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })

    await expect(payLater(b.id, { reason: 'Insurance will settle it' })).rejects.toMatchObject({ code: 'limit' })
    const deferred = await payLater(b.id, { reason: 'Insurance will settle it', supervisorOverride: { username: 'kavita.shah', pin: '4321' } })
    expect(deferred.status).toBe('unpaid') // nothing was collected
    expect(deferred.clearance).toBe('creditApproved')
    expect(deferred.creditApproval).toMatchObject({ kind: 'payLater', amountPaise: 50000, approvedByName: 'Kavita Shah', reason: 'Insurance will settle it' })

    // Nothing is outstanding once the whole balance has actually been collected.
    await takePayment(b.id, { lines: [{ mode: 'cash', amountPaise: 50000 }] })
    await expect(
      payLater(b.id, { reason: 'Again', supervisorOverride: { username: 'kavita.shah', pin: '4321' } }),
    ).rejects.toMatchObject({ code: 'state' })
  })

  it('pay-later clears a pay-before-consultation bill, so the doctor can call the patient (P1 §5.2, mirrors backend T4)', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' })
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Smita Kadam', mobile: '9844400077' }))
    // doc-vikram's clinic collects before consultation (see "a full visit" above).
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-vikram', visitType: 'new', payerId: 'cash', category: 'general' })
    await loginAs('cashier')
    const b = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    expect((await getVisit(v.id)).consultPaid).toBe(false)

    await payLater(b.id, { reason: 'Pay after the visit', supervisorOverride: { username: 'kavita.shah', pin: '4321' } })
    const visit = await getVisit(v.id)
    expect(visit.consultPaid).toBe(true)
    expect(visit.status).toBe('billed')
  })
})

describe('patient advance (P1 §5.4)', () => {
  it('deposits, pays a bill entirely from advance (no Receipt), then partly from advance + cash', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Ramesh Powar', mobile: '9844400088' }))
    await loginAs('cashier')
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(0)

    // T1 step 1 (adapted): deposit ₹700 cash.
    const deposit = await depositAdvance(p.id, { lines: [{ mode: 'cash', amountPaise: 70000 }] })
    expect(deposit.kind).toBe('advance')
    expect(deposit.advancePaise).toBe(70000)
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(70000)

    // T1 step 2 (adapted): a ₹500 consultation bill, paid entirely from advance — no lines at
    // all, so nothing physically moved and takePayment returns the BillView, not a Receipt.
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    expect(bill.patientNetPaise).toBe(50000)
    const paidFromAdvance = asBillView(await takePayment(bill.id, { lines: [], useAdvancePaise: 50000 }))
    expect(paidFromAdvance.status).toBe('paid')
    expect(paidFromAdvance.clearance).toBe('paid')
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(20000)

    // A second bill (a different doctor — the first visit is still open today): only ₹200 is
    // left in advance, so the rest (₹300) needs a cash line alongside it.
    const v2 = await checkIn({ patientId: p.id, doctorId: 'doc-meera', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill2 = await createBill(v2.id, { lines: (await getBillingContext(v2.id)).suggested, discountPercent: 0 })
    const due2 = bill2.patientNetPaise
    const receipt2 = asReceipt(await takePayment(bill2.id, { lines: [{ mode: 'cash', amountPaise: due2 - 20000 }], useAdvancePaise: 20000 }))
    expect(receipt2.totalPaise).toBe(due2 - 20000)
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(0)

    // Using more than the (now zero) advance balance is rejected.
    const v3 = await checkIn({ patientId: p.id, doctorId: 'doc-vikram', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill3 = await createBill(v3.id, { lines: (await getBillingContext(v3.id)).suggested, discountPercent: 0 })
    await expect(takePayment(bill3.id, { lines: [], useAdvancePaise: 100 })).rejects.toMatchObject({ code: 'advance' })

    // The account summary agrees: bill3 is still outstanding, nothing left in advance.
    const account = await getPatientAccount(p.id)
    expect(account.outstandingPaise).toBe(bill3.patientNetPaise)
    expect(account.advancePaise).toBe(0)
  })

  it('an advance refund always needs approval — a cashier alone cannot, a supervisor PIN can, and it is capped at the balance', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: holds opd.advance.approve
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Vaishali Pardeshi', mobile: '9844400099' }))
    await loginAs('cashier')
    await depositAdvance(p.id, { lines: [{ mode: 'cash', amountPaise: 100000 }] })

    // A cashier alone — no supervisor PIN — cannot refund at all, whatever the amount.
    await expect(refundAdvance(p.id, { amountPaise: 40000, mode: 'cash', reason: 'Patient asked' })).rejects.toMatchObject({ code: 'forbidden' })
    // A supervisor's PIN clears it.
    const refund = await refundAdvance(p.id, { amountPaise: 40000, mode: 'cash', reason: 'Patient asked', supervisorOverride: { username: 'kavita.shah', pin: '4321' } })
    expect(refund.kind).toBe('advanceRefund')
    expect(refund.totalPaise).toBe(-40000)
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(60000)
    // Now over the (lower) remaining balance: still rejected, even with a good PIN.
    await expect(
      refundAdvance(p.id, { amountPaise: 90000, mode: 'cash', reason: 'Too much', supervisorOverride: { username: 'kavita.shah', pin: '4321' } }),
    ).rejects.toMatchObject({ code: 'amount' })
  })

  it('BUG-034: an advance refund above the threshold needs a second person even for an approver', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Rohit Salvi', mobile: '9844400123' }))
    await loginAs('cashier')
    await depositAdvance(p.id, { lines: [{ mode: 'cash', amountPaise: 50000 }] })
    // The Admin holds opd.advance.approve, but with the default threshold (₹0 = always) that
    // is not enough on its own.
    await loginAs('admin')
    await expect(refundAdvance(p.id, { amountPaise: 10000, mode: 'cash', reason: 'Patient asked' })).rejects.toMatchObject({ code: 'forbidden' })
    // Single-user mode: a typed reason stands in for the second person.
    await updateOpdRules({ singleUserMode: true, refundApprovalAbovePaise: 0 })
    const refund = await refundAdvance(p.id, { amountPaise: 10000, mode: 'cash', reason: 'Patient asked', selfApprovalReason: 'Only approver today' })
    expect(refund.totalPaise).toBe(-10000)
    await updateOpdRules({ singleUserMode: false, refundApprovalAbovePaise: 0 })
  })
})

describe('settlement (P1 §5.3)', () => {
  it('T2: settles two bills with one payment, rest to advance — one receipt, both bills paid', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Shalini Oak', mobile: '9844400077' }))
    await loginAs('cashier')
    const v1 = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill1 = await createBill(v1.id, { lines: (await getBillingContext(v1.id)).suggested, discountPercent: 0 })
    const v2 = await checkIn({ patientId: p.id, doctorId: 'doc-meera', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill2 = await createBill(v2.id, { lines: (await getBillingContext(v2.id)).suggested, discountPercent: 0 })
    const b1 = bill1.patientNetPaise
    const b2 = bill2.patientNetPaise
    const toAdvancePaise = 25000 // ₹250 rest-to-advance, per T2's shape.
    const total = b1 + b2 + toAdvancePaise

    const receipt = await settle(p.id, {
      allocations: [
        { billId: bill1.id, amountPaise: b1 },
        { billId: bill2.id, amountPaise: b2 },
      ],
      lines: [{ mode: 'cash', amountPaise: total }],
      toAdvancePaise,
    })
    expect(receipt.kind).toBe('payment')
    expect(receipt.totalPaise).toBe(total)
    expect(receipt.advancePaise).toBe(toAdvancePaise)

    expect((await getBill(bill1.id)).status).toBe('paid')
    expect((await getBill(bill2.id)).status).toBe('paid')
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(toAdvancePaise)

    const account = await getPatientAccount(p.id)
    expect(account.outstandingPaise).toBe(0)
    expect(account.advancePaise).toBe(toAdvancePaise)
    expect(account.bills.find((b) => b.billId === bill1.id || b.billId === bill2.id)).toBeUndefined()
  })

  it('rejects allocating more than a bill’s own balance', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Nitin Bhave', mobile: '9844400011' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    const tooMuch = bill.patientNetPaise + 10000
    await expect(
      settle(p.id, { allocations: [{ billId: bill.id, amountPaise: tooMuch }], lines: [{ mode: 'cash', amountPaise: tooMuch }] }),
    ).rejects.toMatchObject({ code: 'amount' })
  })

  it('rejects a duplicate bill in the allocation list (schema validation)', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Sarika Jog', mobile: '9844400022' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    const half = Math.floor(bill.patientNetPaise / 2)
    await expect(
      settle(p.id, {
        allocations: [
          { billId: bill.id, amountPaise: half },
          { billId: bill.id, amountPaise: bill.patientNetPaise - half },
        ],
        lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }],
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })

  it('rejects a payment total that doesn’t equal allocations + toAdvance (schema validation)', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Prakash Dandekar', mobile: '9844400033' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    await expect(
      settle(p.id, { allocations: [{ billId: bill.id, amountPaise: bill.patientNetPaise }], lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise - 100 }] }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })

  it('the statement view is the whole record — uncapped, cancelled bills included', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Uday Ketkar', mobile: '9844400001' }))
    await loginAs('cashier')
    const v1 = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill1 = await createBill(v1.id, { lines: (await getBillingContext(v1.id)).suggested, discountPercent: 0 })
    await takePayment(bill1.id, { lines: [{ mode: 'cash', amountPaise: bill1.patientNetPaise }] })
    const v2 = await checkIn({ patientId: p.id, doctorId: 'doc-meera', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill2 = await createBill(v2.id, { lines: (await getBillingContext(v2.id)).suggested, discountPercent: 0 })
    await loginAs('admin')
    await cancelBill(bill2.id, { reason: 'Patient left without being seen', refundTo: 'cash' })

    const statement = await getStatementView(p.id)
    expect(statement.bills.map((b) => b.billId)).toEqual(expect.arrayContaining([bill1.id, bill2.id]))
    expect(statement.bills.find((b) => b.billId === bill2.id)?.status).toBe('cancelled')
    expect(statement.receipts.length).toBeGreaterThanOrEqual(1)
    expect(statement.patient.id).toBe(p.id)
  })
})

describe('credit and debit notes (P1 §5.5/§5.6)', () => {
  it('a credit note is pending unless a supervisor PIN decides it on the spot, surfaces in the approvals inbox, and can never be self-approved', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' }) // Accounts: holds opd.creditNotes.approve
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Vinayak Soman', mobile: '9844400111' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    const line = bill.lines[0]!

    // No override: pending, nothing on the bill changes yet.
    const pending = await createCreditNote(bill.id, { lines: [{ billLineId: line.id, qty: 1 }], reason: 'Charged by mistake' })
    expect(pending.status).toBe('pending')
    expect((await getBill(bill.id)).adjustmentPaise ?? 0).toBe(0)

    // It shows up in the approvals inbox for someone who can decide it.
    await loginAs('accounts')
    const inbox = await getApprovalsInbox()
    expect(inbox.creditNotes.some((n) => n.id === pending.id)).toBe(true)

    // The requester (cashier) cannot approve it — they hold no opd.creditNotes.approve at all.
    await loginAs('cashier')
    await expect(decideNote(pending.id, true)).rejects.toMatchObject({ code: 'forbidden' })

    // Accounts raises their own note, and cannot approve that one themselves either.
    await loginAs('accounts')
    const ownNote = await createCreditNote(bill.id, { discountPaise: 10000, reason: 'Goodwill gesture' })
    expect(ownNote.status).toBe('pending')
    await expect(decideNote(ownNote.id, true)).rejects.toMatchObject({ code: 'self' })

    // BUG-032: single-user mode lets the requester decide their own note, but only with a
    // typed reason — the reason is stored for the report.
    await loginAs('admin')
    await updateOpdRules({ singleUserMode: true, refundApprovalAbovePaise: 0 })
    await loginAs('accounts')
    await expect(decideNote(ownNote.id, true, undefined, '  ')).rejects.toMatchObject({ code: 'self' })
    const selfDecided = await decideNote(ownNote.id, true, undefined, 'Only approver in the clinic today')
    expect(selfDecided.status).toBe('approved')
    expect(selfDecided.selfApprovedReason).toBe('Only approver in the clinic today')
    await loginAs('admin')
    await updateOpdRules({ singleUserMode: false, refundApprovalAbovePaise: 0 })

    // But Accounts can approve the cashier's note — it takes effect on the bill at once.
    const decided = await decideNote(pending.id, true)
    expect(decided.status).toBe('approved')
    const afterApproval = await getBill(bill.id)
    // Both `ownNote` (self-approved above) and `pending` now affect the bill.
    expect(afterApproval.adjustmentPaise).toBe(-(ownNote.patientPaise + decided.patientPaise))

    // The printable note view carries the bill and patient through.
    const printView = await getNotePrintView(decided.id)
    expect(printView.bill.id).toBe(bill.id)
    expect(printView.patient.id).toBe(p.id)
  })

  it('a supervisor PIN at creation approves a credit note immediately; excess on an already-paid bill is parked in advance', async () => {
    await loginAs('admin')
    await setOverridePin('user-accounts', { pin: '4321' })
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Leela Nerurkar', mobile: '9844400122' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    await takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] })
    expect((await getBill(bill.id)).status).toBe('paid')

    // A flat ₹50 credit, approved on the spot with a supervisor PIN — the bill was already
    // paid in full, so the credited amount becomes excess, parked back in the patient's advance.
    const note = await createCreditNote(bill.id, {
      discountPaise: 5000,
      reason: 'Loyalty discount applied late',
      supervisorOverride: { username: 'kavita.shah', pin: '4321' },
    })
    expect(note.status).toBe('approved')
    const after = await getBill(bill.id)
    expect(after.status).toBe('paid')
    expect(after.adjustmentPaise).toBe(-5000)
    expect((await getAdvanceBalance(p.id)).advancePaise).toBe(5000)
  })

  it('a debit note takes effect immediately — no pending state — and can push a paid bill back to partly paid', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Govind Apte', mobile: '9844400133' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    await takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] })

    // Creating a debit note needs opd.creditNotes.approve — Accounts holds it, Cashier doesn't.
    await loginAs('accounts')
    const note = await createDebitNote(bill.id, { lines: [{ serviceId: 'svc-clinic-sunrise-cbc', qty: 1 }], reason: 'Dressing material used, not billed' })
    expect(note.status).toBe('approved')
    expect(note.decidedBy).toBe(note.requestedBy)
    const after = await getBill(bill.id)
    expect(after.adjustmentPaise).toBe(note.patientPaise)
    expect(after.status).toBe('partlyPaid')

    // A cashier (no opd.creditNotes.approve) cannot raise a debit note at all.
    await loginAs('cashier')
    await expect(createDebitNote(bill.id, { lines: [{ serviceId: 'svc-clinic-sunrise-cbc', qty: 1 }], reason: 'Another item' })).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('receipt reprint search (P1 §6 screen 8)', () => {
  it('finds a payment by bill no., UHID, receipt no. and date, and reprints it as a duplicate', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Madhavi Sane', mobile: '9844400144' }))
    await loginAs('cashier')
    const v = await checkIn({ patientId: p.id, doctorId: 'doc-harish', visitType: 'new', payerId: 'cash', category: 'general' })
    const bill = await createBill(v.id, { lines: (await getBillingContext(v.id)).suggested, discountPercent: 0 })
    const receipt = asReceipt(await takePayment(bill.id, { lines: [{ mode: 'cash', amountPaise: bill.patientNetPaise }] }))

    const byBillNo = await searchReceipts({ billNo: bill.billNo })
    expect(byBillNo.map((r) => r.id)).toContain(receipt.id)
    const byUhid = await searchReceipts({ uhid: p.uhid })
    expect(byUhid.some((r) => r.id === receipt.id)).toBe(true)
    const byReceiptNo = await searchReceipts({ receiptNo: receipt.receiptNo })
    expect(byReceiptNo.map((r) => r.id)).toEqual([receipt.id])
    const byDate = await searchReceipts({ date: todayIST() })
    expect(byDate.some((r) => r.id === receipt.id)).toBe(true)

    // No filter at all is rejected outright.
    await expect(searchReceipts({})).rejects.toMatchObject({ code: 'filter' })
    // A bill/receipt/UHID that doesn't exist comes back empty, not an error.
    expect(await searchReceipts({ billNo: 'NO-SUCH-BILL' })).toEqual([])

    const view = await getReceiptPrintView(receipt.id, true)
    expect(view.duplicate).toBe(true)
    expect(view.patient.id).toBe(p.id)
    expect(view.bill?.billNo).toBe(bill.billNo)
    expect(view.receipt.id).toBe(receipt.id)

    // The default (first print, right after taking the money) carries no duplicate mark.
    expect((await getReceiptPrintView(receipt.id)).duplicate).toBe(false)
  })

  it('also finds an advance deposit, which belongs to no bill at all', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Keshav Oak', mobile: '9844400155' }))
    await loginAs('cashier')
    const deposit = await depositAdvance(p.id, { lines: [{ mode: 'cash', amountPaise: 50000 }] })

    const rows = await searchReceipts({ uhid: p.uhid })
    const row = rows.find((r) => r.id === deposit.id)!
    expect(row.kind).toBe('advance')
    expect(row.billId).toBeNull()
    expect(row.billNo).toBeNull()

    const view = await getReceiptPrintView(deposit.id, true)
    expect(view.bill).toBeNull()
    expect(view.patient.id).toBe(p.id)
  })
})

describe('queue and appointments', () => {
  it('call next takes the next paid token; TV shows tokens without names', async () => {
    await loginAs('doctor')
    const inside = (await listVisits({ doctorId: 'doc-meera' })).find((x) => x.status === 'inConsultation')!
    const c0 = await getConsultation(inside.id)
    await completeConsultation(inside.id, { ...c0.note, diagnoses: [{ code: 'J06.9', name: 'URTI', type: 'final' }] })
    const next = await callNext('doc-meera')
    expect(next?.consultPaid).toBe(true)
    const board = await tvBoard().catch(() => null)
    expect(board).toBeNull() // doctors have no TV permission
    await loginAs('frontOffice')
    const tv = await tvBoard()
    const meera = tv.doctors.find((d) => d.doctorId === 'doc-meera')!
    expect(meera.nowServing).toBe(next!.token)
    expect(JSON.stringify(tv)).not.toContain('Kadam')
  })

  it('books a slot, rejects a double booking, frees it on cancel', async () => {
    await loginAs('frontOffice')
    const date = addDays(today, 1)
    const day = await getDaySlots('doc-vikram', date)
    const free = day.sessions.flatMap((s) => s.slots).find((s) => !s.appointment)!
    const [p] = await searchPatients('Omkar')
    const a = await bookAppointment({ patientId: p!.id, doctorId: 'doc-vikram', date, slot: free.time })
    const [q] = await searchPatients('Tanvi')
    await expect(bookAppointment({ patientId: q!.id, doctorId: 'doc-vikram', date, slot: free.time })).rejects.toMatchObject({ code: 'taken' })
    await cancelAppointment(a.id, 'Patient called to cancel')
    await bookAppointment({ patientId: q!.id, doctorId: 'doc-vikram', date, slot: free.time })
  })
})

describe('simulated ABHA verification', () => {
  it('needs ABDM turned on and an ABHA number, then marks it verified; a changed number needs re-verifying', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Abha Test Patient', mobile: '9844400044', abhaNumber: '91-1234-5678-9012' }))
    await expect(verifyAbha(p.id)).rejects.toMatchObject({ code: 'disabled' })

    await loginAs('admin')
    await updateIntegrationSettings({ abdmEnabled: true, smsEnabled: false, whatsappEnabled: false, upiEnabled: true })

    await loginAs('frontOffice')
    const noNumber = await createPatient(newPatient({ name: 'No Abha Patient', mobile: '9844400055' }))
    await expect(verifyAbha(noNumber.id)).rejects.toMatchObject({ code: 'invalid' })

    const verified = await verifyAbha(p.id)
    expect(verified.abhaVerifiedAt).toBeDefined()

    const changed = await updatePatient(p.id, { ...newPatient({ name: 'Abha Test Patient', mobile: '9844400044' }), abhaNumber: '91-1234-5678-9013' })
    expect(changed.abhaVerifiedAt).toBeUndefined()
  })
})

describe('simulated SMS/WhatsApp', () => {
  it('needs the channel turned on, renders the template, and never actually sends anything', async () => {
    await loginAs('frontOffice')
    const p = await createPatient(newPatient({ name: 'Message Test Patient', mobile: '9844400066' }))
    await expect(sendMessage({ channel: 'sms', event: 'billReceipt', patientId: p.id, vars: { billNo: 'B-1', amount: '500' } })).rejects.toMatchObject({ code: 'disabled' })

    await loginAs('admin')
    await updateIntegrationSettings({ abdmEnabled: false, smsEnabled: true, whatsappEnabled: true, upiEnabled: true })
    const t = await getMessageTemplates()
    expect(t.billReceipt).toContain('{patientName}')
    await updateMessageTemplates({ ...t, billReceipt: 'Hi {patientName}, your bill {billNo} for Rs.{amount} is settled.' })

    await loginAs('frontOffice')
    const r = await sendMessage({ channel: 'whatsapp', event: 'billReceipt', patientId: p.id, vars: { billNo: 'B-1', amount: '500' } })
    expect(r.to).toBe(p.mobile)
    expect(r.body).toBe('Hi Message Test Patient, your bill B-1 for Rs.500 is settled.')
  })
})

describe('referral to another doctor (OPD workbench)', () => {
  it('creates a free, linked visit for the other doctor and leaves the original visit intact', async () => {
    await loginAs('doctor')
    const inside = (await listVisits({ doctorId: 'doc-meera' })).find((x) => x.status === 'inConsultation')!
    const referred = await referVisit(inside.id, { toDoctorId: 'doc-vikram', note: 'Needs ortho opinion' })
    expect(referred.doctorId).toBe('doc-vikram')
    expect(referred.waiveConsultation).toBe(true)
    expect(referred.referredFromVisitId).toBe(inside.id)
    expect(referred.visitType).toBe('referral')
    expect(referred.status).toBe('checkedIn')
    const originalAfter = await getVisit(inside.id)
    expect(originalAfter.status).toBe('inConsultation')
    expect(originalAfter.history.some((h) => h.action.includes('Referred to'))).toBe(true)
  })

  it('rejects referring to the same doctor', async () => {
    await loginAs('doctor')
    const inside = (await listVisits({ doctorId: 'doc-meera' })).find((x) => x.status === 'inConsultation')!
    await expect(referVisit(inside.id, { toDoctorId: 'doc-meera' })).rejects.toMatchObject({ code: 'invalid' })
  })

  it('rejects a second referral to a doctor who already has an open visit today', async () => {
    await loginAs('doctor')
    const inside = (await listVisits({ doctorId: 'doc-meera' })).find((x) => x.status === 'inConsultation')!
    await referVisit(inside.id, { toDoctorId: 'doc-vikram' })
    await expect(referVisit(inside.id, { toDoctorId: 'doc-vikram' })).rejects.toMatchObject({ code: 'already_checked_in' })
  })
})

# Fix prompts — retest of 04-Dec-2026

Context: retest on the deployed app (clinic "test 3") after prompts D–I. Bug sheet: HMS Bug Tracker.
Order: J → K → L. Each prompt is self-contained. After each backend deploy that adds a migration, run
`npm run migration:run` against the Render DATABASE_URL.

---

## Prompt J — Panel dues access, register totals, partly-paid status (BUG-055, 056, 048, 052)

Repos: hims-server + hims.

1. **BUG-055 (High) — built-in roles miss new permissions.** Clinic Admin has 131 of 133 permissions; the
   two added by recent migrations (panel dues report and one more — find them) were never granted to
   existing built-in roles, so `/reports/panelDues` shows "You don't have access".
   - Add a migration that grants every permission in the catalogue to each clinic's built-in Clinic Admin
     role (idempotent, `ON CONFLICT DO NOTHING`), and the right subset to other built-in roles.
   - Make this automatic for the future: either a startup/seed sync for built-in roles, or a helper that
     every permission-adding migration must call. Add an e2e test: built-in Clinic Admin has every
     permission in the catalogue.
   - Add "Panel dues" to the Reports list page (hims), gated by its permission.
2. **BUG-056 — OPD bill register totals include cancelled bills.** Total Net ₹3,200 includes cancelled
   OPB-4 (₹550). Exclude cancelled bills from all totals (or show a separate "Cancelled" total line).
   The cancelled row should still show its original split (it shows Panel share ₹0 against Gross 850).
3. **BUG-048 — partly paid bill shows UNPAID.** OPB/2026-27/000005: net 450, paid 200, status still
   UNPAID. Add status `partly_paid` (derived from allocations: 0 < paid < patient share). Show
   "PARTLY PAID · ₹250 due" on the billing card, bill register and patient account.
4. **BUG-052 — Collection by mode report misses settlement receipts.** Last 7 days shows 3 receipts
   ₹1,550; RCP/2026-27/000006 (₹200 cash settlement of OPB-5) is missing, though Day-end and
   Receipt-wise show it. Count every receipt by received date, including settlements and advance
   receipts (join bill_allocations for doctor/department filters; else group as "Unassigned").
   Also: the report ignores `from`/`to` URL params and only reads `?range=` — accept both so a link
   with dates works. e2e: settlement receipt appears in Collection by mode with the right mode.

Done when: Clinic Admin opens Panel dues from Reports; register totals exclude cancelled; OPB-5 shows
PARTLY PAID ₹250 due; RCP-6 appears in Collection by mode.

---

## Prompt K — Free follow-up must not need a bill (BUG-047 remainder)

Repos: hims-server + hims.

Now: free follow-up prices at ₹0 at check-in and on the bill (good). But call-in returns 409
`not_billed` ("Token 1 has not paid the consultation fee yet") and the queue shows NOT PAID until a ₹0
bill is saved. The check-in dialog still shows a "Paid · fee due" step.

- A visit whose consultation fee resolves to ₹0 (free follow-up, or any ₹0 fee) counts as paid: no bill
  required for call-in. Either set the visit's billing state to `not_required`/`free` at check-in, or
  make the call-in check treat a ₹0 fee as satisfied. Keep the block for fees > 0.
- Queue badge: show "FREE" (not NOT PAID) for such visits.
- Check-in dialog: hide the "Paid · fee due" step when the fee is ₹0.
- If later services are added to the visit, they are billed normally.
- e2e: second visit within the free window → fee 0 at check-in → call-in succeeds with no bill.

---

## Prompt L — Form print empty slots and negatives (BUG-013, BUG-058)

Repo: hims-server (templates + print), plus frontend preview parity.

1. **BUG-013** — still printing empty slots:
   - Sick leave SL/2026-27/000002: "residing at ," and an empty "Advice:".
   - Medical certificate preview: "residing at ,", "Findings:", "He is declared: .", "Remarks:", "Purpose:".
   Make optional phrases conditional: drop "residing at {address}" when address is empty; drop a labelled
   line ("Advice:", "Findings:", "Remarks:", "Purpose:") when its value is empty; for "declared" give a
   sensible default or require the field before finalize. Apply the same rule in the frontend preview so
   preview and print match. Add print tests for a patient with no address and an empty optional field.
2. **BUG-058** — Personal history print shows "Smoking: Heavy" but leaves out "Alcohol: No". Print every
   answered yesNo row, including No; skip only unanswered rows. Test it.

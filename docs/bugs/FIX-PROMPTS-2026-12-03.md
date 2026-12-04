# Fix prompts — browser test bugs (as of 03-Dec-2026)

Source: HMS Bug Tracker sheet. Each prompt is self-contained. Run one at a time in the repo(s) named, with a review stop after each, then commit, deploy, and **run `npm run migration:run` on production if the backend change adds a migration.**
Verified already (no action): 001, 002, 004, 005, 006, 007, 019, 025, 042. To verify in browser: 008, 009.

---

## Prompt D — Panel dues (BUG-039, 043) + panel masters (041, 044, 045, 046)  · both repos

```
Fix panel billing gaps found in browser testing (test 3 clinic, panel 'Star Health Test Insurance').

BUG-039 (High): a panel bill shows only the patient's part. OPB/2026-27/000004: Gross 850, panel 300, patient 550; after the patient paid 550 the bill register shows Net 550, Paid 550, Balance 0, status 'paid'. The Rs 300 the insurer owes appears nowhere.
Backend: expose panel share and patient share per bill (already computed per line at billing). Bill register: add Panel share, Patient share, Patient balance and Panel due columns; Net = patient + panel; 'paid' means the patient part is paid, and 'panel due' is shown separately. New report 'Panel dues': per panel, bills with a panel share (date, bill, patient, approval no., panel share, age in days) and a total per panel. A cancelled bill drops out of panel dues. No invoice/settlement yet (full P2 later per docs/specs/P2-panel-management.md). Clinic isolation tests for the new report.
Frontend: show the new columns and the Panel dues report (list, Excel, print like the other reports). Bill print and receipt: 'Billed to <panel>: Rs X' and 'Patient pays: Rs Y'. Patient account: panel share lines as 'Billed to panel', not patient balance.

BUG-043: panel credit limit (Rs 500) not enforced; one bill gave the panel Rs 600 with no warning. Once panel dues exist: warn at check-in and at billing when open panel dues + this bill exceed the limit; block saving unless a supervisor PIN is given.

BUG-044: panel check-in button is disabled with no reason when the approval number / required document is missing. Show what is missing next to the button. Wording: the panel text says 'needed before billing' and the master says 'billing is blocked', but it is check-in that is blocked: make all three say the same thing.

BUG-045: panel 'Not covered' only takes service categories. Allow individual services too (multi-select of services and categories); the bill split must treat both.

BUG-046: Panels > Actions > 'Panel rates' opens all tariffs. Open the Tariffs tab filtered to this payer and prefill Payer in Add rate.

BUG-041: remove the internal text '(build step 5)' from the panel Requirements help text.

Run full suites in both repos; list changed files and any migration.
```

## Prompt E — Pricing and check-in (BUG-047, 024)  · both repos

```
BUG-047 (High): a visit typed 'Free follow-up' is charged the full fee. Sunita Sharma, Dr. Meera Iyer, second visit the next day: check-in shows 'Free follow-up · Last paid visit 1 day ago: within the 7-day free follow-up' and also 'Rs 500.00 patient pays'; the bill line says 'Consultation – Dr. Meera Iyer (Free follow-up) · No matching tariff: the service's default rate · Rs 500'. Doctor fees only create tariffs for New visit and Follow-up (paid).
Fix in the pricing engine: visitType free_followup → consultation rate 0 unless an explicit tariff overrides it. Check-in preview, bill line and payable show Rs 0; a zero consultation needs no payment before call-in (no not_billed block). e2e: second visit within the window → fee 0 at check-in, bill line 0, call-in allowed.

BUG-024: after a visit is Done, the same patient cannot be checked in again with the same doctor the same day ('already checked in'), and the panel still says 'New visit · first visit with this doctor'. Rule: allow a new same-day visit once the earlier one is Done or Cancelled (block only while one is open), and count completed visits when working out visit type (it should be a follow-up, free or paid by the window). Make the message say 'already seen today at <time>' when a block applies. e2e for both.

Run full suites; list changed files.
```

## Prompt F — Forms print and documents (BUG-011, 012, 013, 016, 018, 020, 021, 022, 026, 027, 028, 029, 037)  · both repos

```
Forms fixes from browser testing (spec docs/specs/F1-clinical-forms.md).

Backend (hims-server):
- BUG-011: sick-leave backdate rule (checkSickLeave) runs on every draft autosave, so the draft is not saved (400) until a backdate reason is typed. Run it on finalize only.
- BUG-012: merge-field dates print as ISO (2026-11-25). Format every date merge value dd-MMM-yyyy in buildMergeValues (spec 4.2). Same for computed dates.
- BUG-013: documents print empty slots: 'residing at ,', 'Advice:', 'Urgency: .', 'Condition at referral: .', and empty Clinical summary / Diagnosis / Treatment / Investigations headings. Add conditional blocks to the body templates (e.g. {{#if f.advice}}…{{/if}}) or drop a line whose merge values are all empty; give referral urgency a default of Routine. Update the seed templates via a migration that publishes new template versions (do not edit old versions).
- BUG-018 and BUG-022: 'Systems examined' and form titles print twice. In structured print, skip a section title that equals the form name or the only field's label; fix the exam_systemic seed.
- BUG-020: structured print shows raw values ('cvs', 'alcohol: status: yes; smoking: status: quit'). Map option values to labels; print yesNoRows as 'Alcohol: Yes; Smoking: Quit (details)'; skip No rows. Add print tests.
- BUG-026: consent prints 'Signed by: Patient ()'. When signer is Patient, merge the patient's name; add a Witness line (name + signature blank) to every consent body.
- BUG-027: Hindi consent merges the English consent-type label ('General treatment के लिए सहमति'). Give option labels per template language or a Hindi title that does not need the type.
- BUG-037: prefill examinedOn = clinic today (IST) when a cert_medical draft is created.

Frontend (hims):
- BUG-012/016: the live preview and FormRenderer computed fields (EDD) must show dd-MMM-yyyy, matching the server (parity test on the merge builder).
- BUG-021: when forms are appended to the Rx print, render them as sections under the single Rx letterhead (one header, one footer, one 'Printed' line), not one full letterhead per form.
- BUG-028: after 'No change' on a history tab, keep the previous read-only view with a loading state until finalize returns (no flash of an editable draft).
- BUG-029: the previous-history line should read 'Last recorded <date> · <doctor>'.

Run full suites in both repos; list changed files and the template-version migration.
```

## Prompt G — Billing correctness (BUG-030, 031, 033, 035, 036, 040, 048, 049, 050, 051, 010)  · both repos

```
Billing fixes from browser testing (P1 ledger).

- BUG-030: Billing counter header 'Collected today' (Rs 1,000) does not match Day-end system cash (Rs 1,500, correct); it leaves out consultation payments. Use the same query as Day-end My counter (net of refunds), per mode.
- BUG-031: after Save bill, the page still shows 'Consultation due' with a fresh New bill form and stale counts until reload (double-billing risk). Invalidate visit, bills, to-bill and account queries after every bill/payment/cancel/note mutation; hide New bill when the visit's consultation is already on an active bill. Server: refuse a second active consultation bill for the same visit (409 with a clear message). Same stale-row issue after cancel: the row kept 'PAID' until reload.
- BUG-033: with a pending discount the big amount stays Rs 500; show 'Rs 350 after approval (Rs 500 until approved)'.
- BUG-035: patient account 'Recent activity' shows only advance deposit/refund. Show one ledger with running balance: bills, advance allocations, receipts, credit/debit notes, cancellations. Label 'Advance refund' (not 'ADVANCEREFUND').
- BUG-036: credit and debit notes use the discount reasons. Add value lists 'Credit note reasons' (Billing error, Service not given, Duplicate charge, Goodwill) and 'Debit note reasons' (Service added later, Rate correction, Missed charge), seeded for new and existing clinics.
- BUG-040: UPI payment shows 'UPI ID test3@icici' for a clinic that never configured UPI. Show QR/ID only when the clinic has a UPI ID; otherwise only the UTR field. Never generate a placeholder ID.
- BUG-048: a partly paid bill shows UNPAID. Add PARTLY PAID status; billing card shows paid and balance.
- BUG-049: cancelling an earlier day's bill is reported on the bill's date (changes a past Day-end) and not today. Report cancellations, refunds and notes on the day they happen; a closed day's figures must never change. Cancelling a bill from an earlier day needs approval (supervisor PIN).
- BUG-050: cancelling a UPI-paid bill offers only cash refund or advance. Add refund by the original mode (UPI with reference) and default to it.
- BUG-051: debit note dialog shows the service without rate/amount; show rate, panel/patient split and total before saving.
- BUG-010: My Counter openReceiptsOf has no bound; limit to the open shift (since last handover) with an index.

Run full suites in both repos; list changed files and migrations.
```

## Prompt H — Approvals in a small clinic (BUG-032, 034)  · both repos

```
BUG-032: a new clinic with one Clinic Admin cannot complete any second-person step: discounts above 20% (admin limit is 20% and self-approval is blocked), credit notes, and Day-end ('You cannot accept your own cash handover', so the day cannot be closed). Approve/Accept buttons are still shown for one's own items.
- Default the built-in Clinic Admin discount limit to 100% (migration for existing clinics only where the role is unchanged from the default).
- Hide Approve/Accept for one's own request, with a short reason ('Needs another approver or a supervisor PIN').
- Add a clinic setting 'Single-user mode (allow self-approval with a reason)', off by default, shown in Setup > Users and roles when the clinic has only one active user with approve rights. When on, self-approval is allowed but requires a typed reason and is flagged in the audit log and in the Discounts / Credit-debit note reports.
BUG-034: advance refunds are self-approved and pay out cash at once, while discounts and credit notes need a second person. Add a clinic setting 'Refunds above Rs X need a second person or supervisor PIN' (default Rs 0 = always). Apply the same rule to bill cancel refunds.
Tests for each rule. Run full suites; list changed files and migrations.
```

## Prompt I — Small UX fixes (BUG-003, 014, 015, 017, 023, 038)  · frontend (+ server for 003)

```
- BUG-003: /auth/demo-users returns 404 on the deployed server and the demo picker says 'Could not load demo users'. Hide 'Pick a demo user' when the endpoint is disabled (ask the server once), and fix the stale auth.e2e demo-users test.
- BUG-014: success toasts cover the Continue / Save buttons at the bottom right on narrow screens. Move notifications to top-right.
- BUG-015: Setup > Departments: ticking two departments quickly saved only one. Make ticks save in order (queue) or save the set on Continue; test rapid double tick.
- BUG-017: call-in for an unpaid visit shows the toast title 'Could not save'. Use action-specific titles ('Cannot call in yet').
- BUG-023: Complete & print with no diagnosis does nothing and says nothing. If a diagnosis is required, show a message and focus Diagnosis.
- BUG-038: Register patient: a name typed right after the page opens is cleared (form reset after defaults load). Do not reset touched fields; test typing before defaults arrive.
Run typecheck, lint, test, build; list changed files.
```

Order: D and E first (money), then G, H, F, I.

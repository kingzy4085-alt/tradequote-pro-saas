# End-to-end unison test — signed-in production proof

One script, run on **https://scopeiron.ca** signed in as the owner, after every
maximum-depth merge and once when all modules are maximum-built. It proves the
modules work *together*, not one at a time: a number entered early must still be
the same number at job costing.

Rules: use a clearly named test company/client (prefix `E2E `), never a real
customer. Record PASS/FAIL per step with the actual figure seen. A step that
cannot be done is FAIL with the reason — never skip silently. Do not send
prospect email, do not enable `OUTREACH_ENABLED` or `sending_enabled`, and do
not charge a real card (trial account only) during this script.

## 0. Landing / signup (signed out, desktop + phone width)

1. Open `/` signed out. PASS: four trade chips (Electrical, Plumbing, HVAC,
   General Carpenter · 10 calculators), Saskatchewan & Alberta line,
   `$299 CAD a month`, `7 days free, no credit card`, written support at
   support@scopeiron.ca, no phone/video call offer, no founder face/photo.
2. `/pricing`: same $299 / 7-day / no-card wording, four trades named, no
   "plus tax" anywhere. `/legal/terms`: $299 CAD, 7-day trial, no card, no
   GST/PST currently added, contact support@scopeiron.ca (never a personal
   address). `/legal/privacy`: subprocessors named — Cloudflare, Vercel, Supabase, Stripe,
   Brevo, Google Gemini, Groq, Sentry, n8n — and no "preliminary" notice.
3. Phone width (390px): sticky bottom bar (Start free trial / Price a job
   free) does not cover page content; header menu opens; every tap target is
   glove-sized. Keyboard only: skip link appears on first Tab, focus ring is
   visible on every link/button.
4. Sign up a fresh `E2E` company (or sign in to the standing test company).
   PASS: lands in the app on a 7-day trial, no card asked.

## 1. Calculator → estimate → proposal

5. Open a calculator for each trade once (40 total exist, 10 per trade):
   electrical, plumbing, HVAC, general carpenter. Set province SK, then AB.
   PASS: priced lines with source/date labelling, tax follows province.
6. From one calculator (e.g. residential wiring takeoff), send lines to a new
   estimate for client `E2E Client`. Set labour rate + markup. Record the
   estimate total: `T1 = ____`. Reload. PASS: lines and `T1` persist exactly.
7. Create proposal from the estimate, copy the private link, open it signed
   out (private window). PASS: client sees scope + `T1`, no account needed,
   no internal cost/margin columns. Sign with a typed name + drawn signature.
8. Back signed in: proposal shows signed, price locked, date/time recorded.
   PASS: estimate/proposal status agree everywhere they are listed.

## 2. Project / client → change order

9. Convert/open the linked project for `E2E Client`; confirm client, project
   and proposal are the same record chain (no re-typed totals). Record
   contract value: `C1 = ____` (must equal `T1` before extras).
10. Create a change order with priced lines, total `CO1 = ____`. Mark sent,
    sign/approve it. PASS: contract value becomes `C1 + CO1` on the project,
    in change orders, and in job costing (step 14) — same figure, all three.

## 3. Progress draw → invoice / receivable

11. Progress billing: create a draw at a stated % complete with the contract
    holdback %. PASS: billed-to-date, holdback kept, tax and amount due are
    shown and arithmetically consistent (draw − holdback + tax = due).
12. Turn the draw into an invoice; record invoice total `I1 = ____` and due
    date. PASS: invoice appears in Invoices and Receivables with `I1`, and
    the project billed-to-date matches.
13. Record a partial payment. PASS: receivable balance drops by exactly the
    payment; overdue flag appears only after the due date passes.

## 4. Job costing (the unison check)

14. Open Job Costing for the project. PASS all of: budget = `C1 + CO1`
    (approved change order row present with `CO1`, not $0), billed = draws to
    date, actual labour cost includes only approved timecards (step 15),
    margin = budget − actuals, and every figure matches its source module.

## 5. Crew / timecards / safety / calendar

15. Add employee `E2E Crew`, schedule them on Crew Schedule / Calendar
    (month, week, day, agenda views; phone width too). Enter a timecard for
    the project, submit, approve as foreman/owner. PASS: approved hours and
    cost appear in job costing; unapproved hours do not. Crew login (if
    tested) cannot open estimates, invoices or job costing.
16. Daily log with photo, tailgate meeting sign-off, safety inspection, and a
    LOTO permit signed in order (lock-on → zero-energy check → lock-off).
    PASS: each saves, reloads, and shows who signed and when; out-of-order
    LOTO sign-off is refused.
17. Calendar: the scheduled job, timecard day and safety items appear on the
    right dates in every view; quick-add works on phone width.

## 6. Controls / resources

18. Project controls: RFI, submittal, drawing/document upload, punch item,
    task — create one of each on the project, change status, reload.
    PASS: project hub tabs list them; status guards refuse invalid jumps.
19. Resources: tool crib checkout/return, equipment, vendor, sub-compliance
    (WCB/insurance expiry), employee record. PASS: each saves/reloads;
    expiring compliance raises an alert; checked-out tool names its holder.

## 7. AI assistant

20. Ask: "What size copper for a 60 A subpanel 40 m away?" PASS: headline
    size, detail and takeoff agree (no contradiction), answer is usable.
21. Ask a records question ("Which of our estimates are still in draft?"),
    a pricing question, and a calculator question. PASS: answers come from
    the company's own data / dated cost book, role-gated (crew cannot pull
    money records), and still answer if a provider is busy.
22. Ask an open code question. PASS: answer carries the not-engineering-advice
    framing; privacy line naming Google Gemini / Groq is visible on the page.
    Press Stop mid-answer: generation stops, no duplicate second answer.

## 8. Outreach readiness (read-only — sends nothing)

23. Confirm, without changing anything: `OUTREACH_ENABLED` is not enabled by
    this test, `sending_enabled` stays off, no prospect email is sent. A seed
    dry run (own inboxes only, `support@scopeiron.ca` / `hello@scopeiron.ca`)
    reports `blockers`, `templateReady` and `unsubscribeConfigured` honestly.
    A real seed runs only on Kyle's explicit approval of that exact step.

## Sign-off record

| Run date | Commit / deploy | Tester | Steps passed | Failures (step + figure seen) |
| --- | --- | --- | --- | --- |
|  |  |  | /23 |  |

Screenshot desktop + phone for: landing, signed proposal, job costing with
the approved change-order row, calendar agenda. File failures as blockers
before calling the build selling-ready.

## Automated coverage under this script

This script is the signed-in production proof. The same chains are pinned
offline, deterministically, so a break is caught before production:

- `tests/unison-money-crew.test.ts` — calculator takeoff -> priced estimate
  lines -> proposal/contract figures -> approved change order -> progress
  draw (percent line, holdback, tax) -> invoice/receivable -> partial
  payment/aging -> job-costing reconciliation; and crew schedule ->
  timecard totals/pay-hiding -> LOTO + tailgate sign-off order -> calendar
  day/views/role visibility. Pure lib functions, fixed dates, no database,
  no network, no sends.
- `scripts/e2e-local.mjs` (`npm run e2e:local`) — the money loop against a
  local Supabase + local app over real HTTP/PostgREST/storage. It refuses
  any non-local address. It does not cover calculator->estimate handoff,
  crew scheduling/calendar views, or tailgate/inspection sign-off; those
  are covered above at unit level and by steps 5, 15-17 here in production.
- Database-level sums: `tests/billing.test.ts`, `tests/jobcost.test.ts`.

Final full-suite + merge/deploy/proof order:
`docs/end-to-end-final-run-checklist.md`.

# Scope Iron Pro — downstream demo-seed extension spec (spec only, no seed code)

**Purpose.** Specify the seeding lane that creates the downstream demo
records in `docs/demo-story.md` (Lane BD, PR #142) so screenshots and
signed-in proof never depend on hand-created records. This file is a
specification only: it creates no data, runs no seed, writes no database
row, and authorizes no email, post, or account. The implementer builds to
this spec in a later lane; nothing here is implemented yet. Guarded by
`tests/demo-seed-spec.test.ts`.

## Fixed facts (never improvise)

- **Offer:** Scope Iron Pro — **$299 CAD/month for the whole crew**,
  **7-day trial, no credit card**. Never add a tax qualifier to the subscription
  price. The GST/PST lines below are the fictional contractor's own quote
  taxes charged to their client; they are not Scope Iron Pro subscription
  taxes and must never be described that way.
- **Who:** electrical, plumbing, HVAC, and general carpenter contractors.
  Four trades only. **Saskatchewan/Alberta first** (SK/AB), then Canada-wide.
  This seed is the Saskatchewan electrical story only; other trades get
  their own spec revision, not a parameter tweak captioned with these
  numbers.
- **Model:** faceless, asynchronous, self-serve. No face on camera, no
  phone/video selling or support, no call/demo CTA — the trial is the demo.
- **Contact:** support@scopeiron.ca and https://scopeiron.ca only. Never a
  personal email or personal phone number, in a seeded record or in copy.
- **Prices in frame:** material prices are dated reference prices (checked
  2026-11), never live supplier prices.

## Starting point in code (base `release/v1` acb856d — cite, do not invent)

- Starter sample: `lib/starter-estimate.ts` — electrical sample is
  `panel-change`, title prefixed `Sample: ` (`SAMPLE_PREFIX` in
  `lib/first-win.ts`), `client_name: 'Sample Client'`, status `Draft`,
  `labour_rate` / `markup_percentage` / `tax_percentage` from the quote
  engine, lines saved to `estimate_items`. PR #98 makes that starter sample
  idempotent and labelled: a retried submit returns the existing labelled
  sample instead of stacking copies. The downstream seed extends that
  behaviour; it must not fork a second sample definition.
- Record shapes: `lib/modules.ts` is the registry (table, fields, statuses,
  role ranks per module). Tables and fields named below are taken from it,
  plus `lib/records.ts` (safety records), `lib/timecards.ts`,
  `lib/billing-math.ts` (`invoiceTotals`, `changeOrderTotals`),
  `lib/job-cost.ts` (`job_cost_rollup`, `job_cost_entries`), and
  `lib/roles.ts` (`owner` rank 5, `admin` rank 4).
- Known gap this spec closes: in base `release/v1` the sample is a starter
  estimate only — no seeded sample company, project, change order, invoice,
  or job-costing record. Until the implementer lands, downstream demo
  records are hand-created and labelled Sample, exactly as
  `docs/demo-story.md` says.

## The seed graph, in dependency order

One run seeds exactly one fictional thread into one requesting company.
Every title carries the `Sample: ` prefix (or `Sample Client` / `Demo Tech`
where a person/client name is required), and every figure matches
`docs/demo-story.md` to the cent. The implementer reuses the starter-sample
path for step 3 rather than re-pricing the estimate.

| # | Record (table) | Key fields (from `lib/modules.ts` unless noted) | Pinned values |
|---|---|---|---|
| 1 | Client (`crm`) | `title`, `status`; `contact_person`, `email`, `phone`, `project_site` left empty | `title` = Sample Client, `status` = Active Client, no email, no phone, no address |
| 2 | Employee (`employees`) | `title`, `status`, `trade`, `hourly_cost`; `phone`, `email` left empty | `title` = Demo Tech, `status` = Active, `hourly_cost` = $44.03 |
| 3 | Estimate (`estimates` + `estimate_items`) | `title`, `client_id`, `client_name`, `labour_rate`, `markup_percentage`, `tax_percentage`, `scope`; `total_amount` computed | Sample: Panel change, SK, 24 circuits, 20% markup, labour $109.00/h, tax 11%, material $1,068.73, 8.58 h, before tax $2,404.74, total $2,669.26 |
| 4 | Proposal (`proposals` + `proposal_shares`) | `title`, `client_id`, `client_name`, `estimate_id`, `total_amount`, `scope_of_work`, `status` | Sample: Panel change proposal, `estimate_id` = step 3, total $2,669.26, ends `Accepted` via the legitimate signing flow (see Signed records) |
| 5 | Project (`projects`) | `title`, `client_id`, `client_name`, `estimate_id`, `proposal_id`, `contract_value`, `status`; `approved_changes` / `revised_contract` computed | Sample: Panel change, `status` = Active, revised contract $3,199.40 after step 6 |
| 6 | Change order (`change_orders`) | `title`, `project_id`, `material_cost`, `labour_hours`, `labour_rate`, `markup_pct`, `tax_pct`, `scope`; `price` / `tax` / `total` / `approved_by` / `approved_at` computed or system-set | Sample: add two circuits, material $180.00, 2.00 h × $109.00/h, 20% markup, 11% tax, before tax $477.60, total $530.14, ends `Approved` via the legitimate approval flow |
| 7 | Progress draw (`progress_billing`) | `title`, `project_id`, `amount_billed`, `holdback_percent`, `invoice_id` (computed link), `status` system-set | Sample: Draw 1, `amount_billed` $1,441.17, `holdback_percent` 10, ends `Invoiced` |
| 8 | Invoice (`invoices`) | `title`, `project_id`, `client_id`, `client_name`, `tax_pct`, `holdback_pct`, `lines`; `amount` / `gst` / `holdback_amount` / `total` computed | Sample: Draw 1 invoice, subtotal $1,441.17, tax $158.53, holdback withheld $144.12, total due $1,455.58, `status` = Sent |
| 9 | Receivable (`receivables`) | `title`, `project_id`, `client_name`, `amount`, `invoice_id` | Sample: Draw 1 receivable, amount $1,455.58, linked to step 8; $144.12 holdback receivable tracked separately |
| 10 | Timecards (`timecards`) ×2 | `title`, `project_id`, `employee_name`, `employee_id`, `work_date`, `regular_hours`, `overtime_hours`, `status`; `hourly_cost` / `labour_cost` / `approved_by` / `approved_at` set by the approval trigger | Sample: Panel change, Demo Tech, day 1 = 5.50 h, day 2 = 4.00 h, 9.50 h total, both `Approved` through the decide flow |
| 11 | Safety form (`tailgate_logs`) | `title`, `project_id`, `topic`, `meeting_date`, `hazards`, `controls`, `signatures`; `status` derived from signatures (`lib/records.ts`) | Sample: Panel change tailgate, attendee + supervisor slots signed by Demo Tech, ends `Completed` |
| 12 | Material actual (`job_cost_entries`) | `project_id`, `category`, `description`, `amount`, `entry_date` (`lib/job-cost.ts`) | category Material, description Sample: Panel change material actuals, amount $1,150.00 |
| 13 | Job costing (`job_costing`, derived) | `project_id`, `budget`, `actual_cost`, `actual_labour`, `actual_material`, `margin`, `margin_pct` — all computed by `recalc_job_cost`; signed-in users have no insert/update on this table | Actual cost $1,568.29, margin before tax $1,314.05, 45.59% |

Figure chain the implementer must reproduce, not re-derive differently:
material $1,068.73; 8.58 h; before tax $2,404.74; proposal $2,669.26;
change order $530.14; revised contract $3,199.40 (before tax $2,882.34);
draw subtotal $1,441.17; holdback $144.12; invoice due $1,455.58; actual
labour 9.50 h × $44.03/h = $418.29; actual cost $1,568.29; margin
$1,314.05 (45.59%) before tax. Margin is contract-before-tax minus recorded
material and burdened labour only; captions must not call it profit.

Two semantics the implementer must verify from the migrations before
writing code, and pin in the implementation PR with the screen figure as
the invariant: (a) whether `projects.contract_value` and the approved
change order's contribution to `approved_changes` / `revised_contract` are
before-tax or tax-inclusive amounts — set inputs so the project screen
shows revised contract $3,199.40 and job costing shows contract before tax
$2,882.34; (b) the exact `margin` / `margin_pct` formula in
`recalc_job_cost` (`supabase/migrations/20261104000200_job_costing.sql`,
named in `lib/job-cost.ts`) — if the rollup cannot show $1,314.05 /
45.59% from the seeded actuals, stop and revise this spec; never adjust a
seeded input off-story to force the number.

## Idempotency keys and partial-failure resume

- Deterministic lookup, no random titles: each step is found by
  `(company_id, table, exact Sample title)` plus its parent link where one
  exists (`estimate_id`, `proposal_id`, `project_id`, `invoice_id`). The
  client is found by `(company_id, title = Sample Client)`; the employee by
  `(company_id, title = Demo Tech)`; timecards by
  `(company_id, project_id, employee_id, work_date, regular_hours)` with
  work dates derived from a single stored seed date so a re-run on a later
  day still matches the same two cards.
- Re-run creates zero duplicates: a second run over a complete thread
  reports every step `existing` and inserts nothing. This extends the
  PR #98 starter-sample rule (retried submit returns the existing labelled
  sample) to the whole graph.
- Partial-failure resume: steps commit one at a time in dependency order;
  a failure at step N leaves steps before N in place, reports the failed
  step and the plain-language error, and a re-run resumes at the first
  missing step instead of restarting or duplicating. No step deletes or
  rewrites a record it found already present, even if that record's figures
  differ — a mismatch is reported for a human to reset (see Reset/reseed),
  never silently corrected, because signed records cannot be edited back.
- Concurrency: two simultaneous runs for one company must not double-seed.
  The implementer takes a per-company lock (or unique constraint on the
  lookup keys) and the losing run reports `already seeding` / `existing`.
- The run result is a per-step report: `created` / `existing` / `failed`
  with counts, returned to the caller and written to the audit entry.

## Labelling (every record visibly Sample/Demo)

- Every seeded title starts with `Sample: `; the client is Sample Client;
  the only person named is Demo Tech; notes/scope fields on seeded records
  state the record is fictional demo data with dated reference prices
  (2026-11) where prices appear.
- No real client name, address, email, or phone number is ever seeded; the
  client and employee contact fields stay empty. No seeded record may be
  presented as a customer, a result, or proof of anything.
- The fictional company name Prairie Current Electric belongs to the demo
  company itself (see Tenant isolation); the seed never renames an existing
  company.

## Tenant isolation and role gate

- Seed only into the requesting company: every lookup and insert is scoped
  by the signed-in user's `company_id`, through the same row-security path
  as ordinary records. No service-role cross-tenant write, no company id
  taken from the request body.
- Role gate: owner/admin only (rank 4 or above in `lib/roles.ts`), checked
  server-side. Project manager, foreman, and crew are refused with a
  plain-language message and nothing is created.
- Never Kyle's production company by default: seeding is an explicit,
  deliberate action in the target company, confirmed by typing/echoing the
  exact company name back before the run starts. A mismatch cancels with
  zero writes. There is no background, cron, signup-hook, or
  onboarding-automatic downstream seed; the starter estimate from PR #98
  remains the only automatic sample.
- Kyle approval gate: before the seed is run in any real account
  (including a dedicated demo company on production), Kyle approves that
  run, that company, and that timing. Merging the implementer PR does not
  by itself authorize a production seed run.

## Signed/locked records: legitimate flow, never direct status

- Proposal `Accepted`, change order `Approved`, timecards `Approved`, and
  the tailgate `Completed` state are reached through the same flows a
  person uses — proposal share/sign (`proposal_shares` decision), change
  order approval with name and signature, timecard decide/approve, safety
  record sign slots — not by writing `status` directly. Reasons: the
  registry marks these statuses system-set (`systemStatuses` in
  `lib/modules.ts`), the database derives safety status from `signatures`
  and freezes timecard pay on approval, and a directly-written status would
  produce screens that claim a signature exists when none does.
- The signer is always Sample Client (proposal, change order) or Demo Tech
  (timecards approval is by the seeding owner/admin; tailgate slots by
  Demo Tech). The signature image is a plainly synthetic mark generated for
  the seed, never a real person's signature, and share-link tokens created
  along the way are never shown in a capture or a report.
- No email is sent at any step: proposal/invoice sending states are reached
  without notifying anyone (Sample Client has no email address by design).
  If a flow cannot complete without sending, the implementer stops and
  revises this spec instead of sending.
- Wipe implications: signed/locked seeded records cannot be deleted through
  the ordinary UI (`deleteBlock` in `lib/records.ts`: a record that was
  ever signed stays on file). Reset therefore needs the scoped cleanup path
  below, and the standing proof-data rule still applies: all proof/test
  data is wiped after final signed-in proof and before any outreach seed —
  demo seed data is not proof data and must never be mixed into a company
  holding proof/test or real records.

## Reset / reseed semantics (delete-only-sample)

- Reset deletes only the seeded thread, found by the same deterministic
  lookup keys, in reverse dependency order, and reports counts deleted per
  table. It never touches a record whose title lacks the `Sample: ` prefix
  (or the Sample Client / Demo Tech names), never touches another company,
  and never runs without the same owner/admin gate and company-name echo
  as seeding.
- Signed/locked steps (proposal, change order, approved timecards, signed
  tailgate, sent invoice) are removed only through a scoped cleanup path
  built for sample data: it verifies each row is part of the seeded thread
  (lookup key + parent links + company), records what it removed in the
  audit entry, and refuses — listing the blockers — if any row in the
  thread has been edited into real work (title changed, real client linked,
  payment recorded). It is not a general delete bypass and must not weaken
  the signed-record protections for non-sample records.
- Reseed = reset, then seed. After a reset, counts for every seeded table
  return to their pre-seed values; after a reseed, figures match this spec
  to the cent again. A reset that cannot complete leaves the thread
  labelled and reports exactly what remains; it never half-deletes
  silently.

## Empty company vs existing data

- Empty company (only the PR #98 starter sample, or nothing): the seed
  builds the full thread, reusing the existing starter estimate when it
  matches the lookup key.
- Existing real data: the seed still runs, adding the labelled thread
  alongside real records without modifying, renumbering, or re-totaling any
  of them; list screens will show Sample rows next to real rows, which is
  why captures use a dedicated demo company. If a real record already uses
  an exact seeded title, the run stops and reports the collision instead of
  adopting or overwriting that record.
- A company where the thread already exists: re-run is a no-op report
  (see Idempotency), not an error and not a second thread.

## Audit log entry

- Every seed, reset, and reseed attempt writes one audit entry: timestamp,
  company, acting user and role, action, per-step created/existing/deleted/
  failed counts, and the failure reason when one occurs. No audit table
  name is asserted here — none was found in `lib/` at base acb856d — so the
  implementer either uses the audit mechanism present at implementation
  time or adds an append-only table in the same PR, named in that PR.
- The audit entry contains no personal email, phone, share-link token, or
  signature image.

## Failure modes (all fail closed, plain language)

- Wrong role, company-name echo mismatch, or title collision: zero writes,
  message says why.
- Mid-graph failure: earlier steps stay, report names the failed step,
  re-run resumes; no compensating deletes of signed steps.
- Figure mismatch on an existing thread: reported, never auto-corrected;
  a human resets and reseeds.
- Catalog, labour, region, or tax data changed under the story: the guard
  tests fail first; update `docs/demo-story.md`, this spec, and both guard
  tests in one PR before seeding or capturing again.
- Any step that would send an email, create an account, or write outside
  the requesting company: refused by design, not by configuration.

## Acceptance tests for the implementer

Unit/integration (affected tests only, against the real database rules
like `tests/starter-estimate.test.ts`):

1. Seed into an empty company creates exactly the 13-step thread with the
   pinned figures; re-run creates zero duplicates and reports all
   `existing`.
2. Kill the run after each step in turn; re-run resumes and completes with
   no duplicates and no orphan rows.
3. Owner and admin can seed/reset; project_manager, foreman, and crew are
   refused with zero writes; company-name echo mismatch writes nothing.
4. Tenant isolation: seeding company A creates nothing in company B, and a
   forged company id in the request is ignored/refused.
5. Labelling: every seeded title carries `Sample: ` (or Sample Client /
   Demo Tech), contact fields are empty, and no email is sent during seed,
   reset, or reseed.
6. Signed states carry real signature/decision rows from the legitimate
   flows; direct status writes are refused by the same guards as today.
7. Reset deletes only the thread (counts per table match the seed report),
   leaves a same-company real record and a renamed sample record untouched
   and reported, and reseed reproduces the pinned figures.
8. Existing-data company: real records unchanged (totals, numbers,
   statuses) after seed and after reset; exact-title collision stops the
   run with zero writes.
9. Audit entry exists for seed, reset, reseed, refusal, and mid-graph
   failure, with counts and no token/personal contact.

Signed-in proof (production, dedicated demo company, after merge/deploy):
capture S01–S10 from `docs/demo-story.md` off the seeded thread with no
hand-created record — S01 estimate lines, material $1,068.73, total
$2,669.26; S02 proposal $2,669.26 to Sample Client; S03 signed proposal
$2,669.26; S04 change order before tax $477.60, total $530.14; S05 draw
subtotal $1,441.17, holdback $144.12, due $1,455.58; S06 timecards 5.50 h
and 4.00 h (9.50 h total); S07 completed safety form on the sample job, no
real person named; S08 job costing contract $2,882.34 before tax, actual
$1,568.29, margin $1,314.05 (45.59%); S09 takeoff 24 circuits, SK, dated
reference prices; S10 pricing $299 CAD/month whole crew, 7-day trial, no
credit card. Every frame shows Sample/demo labelling; any figure off by a
cent stops the batch.

## Rollout gate

1. Implementer PR to `release/v1` with the acceptance tests above green
   (affected tests only, no build shortcut claimed as proof).
2. Merge, then production deploy on scopeiron.ca; preview success is only
   a pre-merge check, never final proof.
3. Kyle approves the first production seed run (company and timing) before
   it happens; the run happens in a dedicated demo company holding no real
   or proof/test records.
4. Signed-in S01–S10 proof off the seeded thread, figures to the cent,
   screenshots reported. Only then may captures rely on seeded records.
5. Proof-data wipe rule unchanged: proof/test data wiped after final
   signed-in proof, before any outreach seed; demo thread reset/reseed
   never substitutes for that wipe.

<!-- guard:do-not-claim:start -->
## Do not claim (banned copy — guard test scans everything outside this block)

- No invented proof: no testimonials, "trusted by", "contractors love",
  star ratings, customer/user/company counts, logos, or case studies. The
  fictional demo company and seeded thread are never presented as a
  customer or a result.
- No superlatives or guarantees: no "#1", "best", "fastest", "cheapest",
  "guaranteed", "guarantee", "save X hours", "increase profit", ROI or
  payback numbers, or competitor name-and-shame / unverified comparisons.
  The demo margin (45.59%) is never an outcome claim.
- No price qualifiers on the subscription: never "plus tax", "tax
  included", "+ GST", "+ PST", or any subscription price other than
  $299 CAD/month; no discount, founding, locked-in, or limited-time pricing.
- No call funnel: never "book a demo", "book a call", "schedule a call",
  "talk to sales", a phone number, or a personal email address.
- No scope creep: no trades beyond electrical, plumbing, HVAC, and general
  carpenter; no feature, integration, or roadmap date not verified live.
- Demo is labelled demo: fictional names, Sample Client, dated reference
  prices (2026-11), and seeded records are identified as such in every
  caption or voiceover that shows them.
<!-- guard:do-not-claim:end -->

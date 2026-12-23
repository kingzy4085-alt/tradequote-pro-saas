# Semantic status decisions — decision pack for Kyle (Lane CQ)

Status: **decision pack only. Every decision below is OPEN. Nothing
here is decided, implemented, merged, applied, backfilled, deployed,
or proven in production.** This lane adds no runtime code and no
migration. It lays out, for each semantic (not merely casing) status
value the normalization spec left undecided, the evidence for what
the value meant in the workflow that wrote it, the options, and what
each option does to the dashboard, the job-cost overlay, the quote
pipeline, alerts, and workflow transitions — so Kyle can rule on
each one in one pass. **No mapping is assumed**: a recommendation
below is evidence-weighted advice, not a decision, and no
implementer may treat it as Kyle's ruling. Nothing here authorizes
a merge, a production read, a migration apply, a backfill, a
deploy, or a send, and no checklist moves on this doc. Public
contact is support@scopeiron.ca only; no personal email or phone
appears here. Kyle's own complete-build checklist is untouched.

## Ground truth and scope

- Repository `kingzy4085-alt/tradequote-pro-saas`, base
  `release/v1` @ `acb856d`, inspected directly in this lane
  (`lib/modules.ts`, `lib/pipeline.ts`, `lib/dashboard.ts`,
  `lib/job-cost.ts`, `lib/alerts.ts`, `lib/timecards.ts`,
  `lib/status-guards.ts`, `app/(app)/page.tsx`, and
  `supabase/migrations/` plus the quarantined snapshot).
- Production live build `6d8587f` is **parent-supplied, UNVERIFIED
  in this lane** — no Vercel, Supabase, or production read was made
  here. **Whether any value below exists in production is
  unestablished.** Each decision only bites if the inventory-first
  gate (Lane CP spec §2) proves the value present; a value proven
  absent needs no ruling and gets no mapping.
- Predecessor Lane CP (status normalization migration spec) is
  **local only** at `3f57d32`, guard 12/12. It is not in this
  branch and nothing here depends on it being merged; every
  citation below was re-verified against base `acb856d` in this
  lane. An expired approval is dead, approval is non-transferable
  between lanes/actions, and nobody retries a write on an expired
  approval.
- **Merge nothing, apply nothing, backfill nothing** from this
  pack. The sequence stays: inventory read (own approval) → Kyle
  rules on the decisions inventory proves live → writer fixes →
  backfill → constraints, each gate under its own approval.
- Canonical vocabulary is the Title Case module registry,
  `statuses: [...]` for all 45 modules in `lib/modules.ts`:
  estimates `Draft / Submitted / Won / Lost` (`:268`), proposals
  `Draft / Sent / Accepted / Declined` (`:290`), projects
  `Planning / Active / On Hold / Complete` (`:328`), timecards
  `Submitted / Approved / Rejected / Exported` (`:117`).
- Two evidence sources for the stray values, neither of which
  proves production holds them today: the conditional restore
  workflow in `release/v1`
  (`20261124070000_restore_production_uuid_workflow.sql`, runs only
  on the production-shaped database, `if v_estimate_id_type =
  'bigint'` at `:15-27`) and the quarantined remote-schema
  snapshot (`supabase/repair-quarantine/20261123062831_remote_schema.sql`,
  old, not live proof). Where they agree on a workflow, that
  agreement is the strongest available evidence of meaning; it is
  still not a production fact.
- **Header-table fate comes first.** Decisions D1, D2, D3, and D5
  concern `estimate_headers` / `proposal_headers`, which are not
  the canonical `estimates` / `proposals` tables the registry and
  dashboard read. If the schema decision retires the header
  tables, those four decisions collapse into "how are header rows
  folded into canonical rows" and the status mapping is part of
  that fold. If both shapes hold live rows for the same records,
  that is a schema decision before any status rename. This pack
  does not decide the header-table fate; it makes the status
  consequences of each option explicit either way.

## How to use this pack

Each decision has: the value and where it was written, the
workflow evidence, options with consequences, an evidence-weighted
recommendation, and an open checkbox line for Kyle. **All seven
checkboxes start unticked and stay unticked until Kyle rules.**
Until then the normalization migration must exclude every
undecided value (and say so), or stop at its unknown-value
preflight — never rewrite an undecided value to the recommended
option on an implementer's say-so. The anti-pattern stays named:
`20261104000110_billing.sql:63` rewrote every unrecognized
change-order status to `'Sent'`, manufacturing client-facing state
out of unknown data. A semantic guess is the same defect with
better manners.

## D1. `proposal_headers.status = 'pending'` → Draft, Sent, or a new Pending?

**Where written.** The restore workflow inserts the proposal as
`'pending'` (`20261124070000…:106-112`); the snapshot has
`proposal_headers.status` default `'pending'`
(`…remote_schema.sql:2547`) with `sent_at` / `decided_at` columns
beside it.

**Workflow evidence.** In the snapshot workflow, `pending` is
**pre-send**, not awaiting-decision: `set_proposal_status`
(`…remote_schema.sql:4990`) refuses to mark a proposal `'sent'`
unless it is currently `'pending'` (`:5002`), stamps `sent_at`
only on that move (`:5006`), and the client-decide function
refuses any proposal not `'sent'` (`:4006`). So a `pending` row
has, by that workflow's own rules, not gone to the client yet.
The canonical workflow agrees in shape: `create_proposal_from_estimate`
inserts `'Draft'` and "Nothing is sent"
(`20261104000200_job_costing.sql:214-233`).

**Options.**

- **A. Map to `Draft`.** Matches both workflows' meaning.
  Consequences: the row sits in the pipeline Draft column
  (`lib/pipeline.ts:32`, proposals accept `Draft`), is not
  counted by the dashboard **Proposals Out** card, which counts
  only `['Sent']` ("Sent, awaiting decision",
  `app/(app)/page.tsx:35`), and triggers no sent-stage follow-up.
  Nobody is told a client is sitting on a proposal the client
  never received.
- **B. Map to `Sent`.** Reads the English word as "awaiting
  decision", against the workflow evidence. Consequences: every
  never-sent proposal inflates Proposals Out and the pipeline
  Sent column (`lib/pipeline.ts:33`), starts follow-up ageing
  (`app/(app)/page.tsx:103-108` reads sent-stage rows past a
  cutoff), and asserts client-facing state that may never have
  happened — the exact harm of the billing.sql precedent.
- **C. Add `Pending` to the proposals registry** as a fifth
  status. Preserves the distinction, but it is new vocabulary:
  pipeline stage, dashboard card, transitions, and alerts all
  need wiring or the rows land in no pipeline column
  (`stageOf` returns `null`, `lib/pipeline.ts:39-41`) and no
  card counts them. It also splits one real-world state
  (created, not sent) across two names, Draft and Pending,
  forever.

**Recommendation (not a decision): A, `Draft`** — it is the only
option both workflows support. B is the dangerous one.

- [ ] **D1 OPEN — Kyle rules: A Draft / B Sent / C new Pending.**

## D2. `estimate_headers.status = 'sent'` → Submitted, Draft, or a new Sent?

**Where written.** The restore workflow, on creating a proposal
from an estimate, sets the estimate to `'sent'`
(`20261124070000…:122`); the snapshot does the same
(`…remote_schema.sql:4282`). Note the trigger: the estimate is
marked `sent` when the **proposal is created**, and per D1 that
proposal starts `pending` (not yet sent). So `sent` here means
"a proposal exists from this estimate", which is not quite "the
client has it".

**Registry.** Canonical estimates have no `Sent`:
`Draft / Submitted / Won / Lost` (`lib/modules.ts:268`). The
pipeline already treats estimate `Submitted` as the sent stage:
`accepts: { estimates: 'Submitted', proposals: 'Sent' }` with
hint "Waiting on the client" (`lib/pipeline.ts:33`).

**Options.**

- **A. Map to `Submitted`.** Consequences: pipeline Sent column,
  dashboard **Open Estimates** card (`['Draft', 'Submitted']`,
  `app/(app)/page.tsx:34` — counted either way), bid-due alert
  (`lib/alerts.ts:118`, Draft/Submitted — fires either way), and
  sent-stage follow-ups start ageing it. Risk: an estimate whose
  proposal was created but never sent now reads as out the door,
  the estimate-side mirror of D1 option B.
- **B. Map to `Draft`.** Consequences: pipeline Draft column, no
  follow-up ageing, still counted by Open Estimates and the
  bid-due alert. Risk: an estimate that genuinely went out (and
  whose proposal was sent) reads as still being priced, and the
  "only a draft can become a proposal" guard
  (`20261124070000…:93`) would let a second proposal be created
  from it.
- **C. Add `Sent` to the estimates registry.** New vocabulary;
  pipeline `accepts`, dashboard card, alerts, and transitions
  all need a ruling on where Sent sits, or the rows vanish from
  the pipeline (`stageOf` null) while still existing.

**Recommendation (not a decision): A, `Submitted`, but only
together with D1** — if Kyle rules D1 = Draft because pending
means not-sent, consistency asks whether D2's `sent` (written at
the same moment) can honestly mean Submitted. The pair must be
ruled as a pair, and the inventory should cross-check
`sent_at` on the linked proposal before either mapping runs.

- [ ] **D2 OPEN — Kyle rules: A Submitted / B Draft / C new Sent,
  as a pair with D1.**

## D3. `estimate_headers.status = 'converted'` → Won, or something else?

**Where written.** The restore workflow sets the estimate to
`'converted'` when a project is created from an accepted
proposal (`20261124070000…:153`; snapshot `:4246`). The canonical
workflow marks the same event `'Won'`
(`20261104000320_review_fixes.sql:866-868`), with the guard
comment "A job takes one accepted quote. A second one would be
marked Won with no contract behind it."

**Options.**

- **A. Map to `Won`.** Consequences: pipeline Won column
  (`lib/pipeline.ts:34`), counted as decided in the win rate
  (`winRate`, `lib/pipeline.ts:73-77` — no wins and no losses is
  "not known yet", not 0%), out of Open Estimates. This is the
  one semantic mapping where the canonical workflow performs
  the identical transition under the canonical name.
- **B. Map to `Submitted` or `Draft`.** Consequences: a job
  already won and converted reads as still open; win rate
  understates; Open Estimates overstates; a second proposal
  could be created from a converted estimate. No workflow
  evidence supports it.
- **C. Add `Converted` to the estimates registry.** Preserves
  "won and turned into a job" vs "won, job not created yet" —
  a real distinction canonical `Won` collapses — at the cost
  of new vocabulary in pipeline, win rate, dashboard, and
  transitions, none of which know the word today.

**Adjacent values Kyle should know exist in the snapshot
workflow:** on client decision, the estimate is set to
`'approved'` / `'rejected'` (`…remote_schema.sql:4016`,
`:5009-5010`). If inventory proves those present, they need
their own ruling (approved ≈ Won before conversion? rejected ≈
Lost?) — they are **not** covered by D3 and must not be swept
into it.

**Recommendation (not a decision): A, `Won`**, unless Kyle wants
the converted-vs-won distinction kept, which is option C and a
product feature, not a rename.

- [ ] **D3 OPEN — Kyle rules: A Won / B Submitted-or-Draft /
  C new Converted. Adjacent `approved`/`rejected` estimate
  values: ruled separately if inventory proves them.**

## D4. `timecards.status = 'open'` → Submitted, or a new entry status?

**Where written.** Snapshot default `'open'`
(`…remote_schema.sql:3909`), and the snapshot's
`add_manual_timecard` inserts `'open'` directly with hours
already entered (`:3968`, insert at `:3985`).

**Workflow evidence.** Canonical timecards have no draft state:
entry inserts `'Submitted'` (`lib/timecards.ts:230`,
`crewRows`), registry is `Submitted / Approved / Rejected /
Exported` (`lib/modules.ts:117`, `Exported` system-set). In the
snapshot workflow, review requires `'submitted'` —
`review_timecard` refuses anything else ("timecard not awaiting
review", `…remote_schema.sql:4852`) — so an `open` row is
**stuck**: entered, but not reviewable, not approvable, and
invisible to every consumer that keys on `Submitted`.

**Options.**

- **A. Map to `Submitted`.** Consequences: rows enter the
  approval queue — dashboard **Timecards to Approve** card
  (`app/(app)/page.tsx:379-385`), the submitted-ageing alert
  (`lib/alerts.ts:107`, `statuses: ['Submitted']`) — and become
  approvable into payroll and job-cost labour. Risk: if `open`
  meant "worker still filling this in", unfinished hours become
  approvable and payable without the worker ever submitting.
  The snapshot insert carries complete hours, which weakens
  that reading but does not kill it.
- **B. Add `Open` (or `Draft`) as a timecard entry status.**
  Preserves a not-yet-submitted state the registry cannot
  express today. Cost: registry, decide flow
  (`DECIDE_ACTIONS`, `lib/timecards.ts:196`), transitions,
  alerts, dashboard card, and export all need wiring; until
  wired, `Open` rows are as invisible as `open` rows are now.
  This is a product feature (draft timecards), not a rename.
- **C. Map to `Rejected`.** Not viable and listed only to close
  it: it would tell workers their entered hours were refused,
  with no reason recorded, and bury payable labour. Nobody
  should pick C.

**Recommendation (not a decision): A, `Submitted`, if inventory
shows `open` rows carry complete hours and no draft-editing
workflow ever existed; B only if Kyle wants draft timecards as
a feature.** Either way, `open` rows must not stay stuck
unreviewable — that is the current harm.

- [ ] **D4 OPEN — Kyle rules: A Submitted / B new Open entry
  status. (C Rejected: closed as not viable.)**

## D5. `estimate_headers.approval_status` — keep, rename, or retire the gate?

**Where written.** Snapshot column `approval_status text NOT
NULL DEFAULT 'not_required'` (`…remote_schema.sql:2295`), with
`'pending'` on approval request (`:4817`), `'approved'` /
`'rejected'` on review by owner/admin (`:4833-4834`), reset to
`'not_required'` (`:5118`). The restore workflow keeps the gate:
proposal creation is refused when approval is needed and
`approval_status <> 'approved'` and the caller is not
owner/admin (`20261124070000…:97`). Canonical base has **no**
approval gate: no `approval_status` or `estimate_needs_approval`
exists outside the restore workflow and snapshot.

**Options.**

- **A. Keep lowercase as an intentional internal domain** —
  like `companies.subscription_status` and
  `proposal_shares.decision`, which normalization deliberately
  does not Title-Case. Consequences: the gate keeps working
  exactly as the restore workflow expects; the vocabulary
  (`not_required / pending / approved / rejected`) stays
  internal and never reaches the registry, dashboard, or
  pipeline. Only valid if the header tables and the gate
  themselves survive.
- **B. Title-Case it** (`Not Required / Pending / Approved /
  Rejected`) with writer fixes. Consequences: cosmetic
  consistency, real risk — every writer and guard must change
  in the same window or the gate silently refuses (or silently
  passes) proposal creation. Buys nothing a user can see.
- **C. Retire the gate with the header tables.** If estimates
  fold into canonical `estimates`, approval state has nowhere
  canonical to live. Consequences: any estimate mid-approval
  loses that state in the fold unless it is carried somewhere
  deliberate; the owner/admin approval step before a proposal
  can be created disappears as a product behaviour. Kyle must
  rule on whether that step is wanted at all, separate from
  casing.

**Hard rule under any option:** `approval_status = 'approved'`
is an internal sign-off, **not** an estimate status. It must
never be mapped to `Won`, `Submitted`, or any registry status —
conflating the gate with the lifecycle would mark estimates won
because a manager approved pricing them.

**Recommendation (not a decision): A if the gate survives, C
only as part of the header-table decision; B buys risk for
cosmetics.**

- [ ] **D5 OPEN — Kyle rules: A keep lowercase domain /
  B Title-Case with writers / C retire with header tables.
  Plus: is the approval gate itself wanted?**

## D6. `projects.status = 'active'` → Active or Planning?

**Where written.** Restore workflow inserts the new project as
`'active'` (`20261124070000…:139`); snapshot default `'active'`
(`…remote_schema.sql:3864`). Canonical create-from-proposal
inserts `'Planning'` (`20261104000320_review_fixes.sql:840`),
and transitions run `Planning → Active / On Hold`
(`lib/status-guards.ts:41-46`).

**Options.**

- **A. Map to `Active`.** Preserves the restore writer's intent:
  a project created from an accepted proposal is a started job.
  Consequences: counted by dashboard **Active Projects**
  (`['Active']`, `app/(app)/page.tsx:36`), included in
  `summariseJobs` contract / billed / remaining / margin
  (`lib/dashboard.ts:93`, `j.project_status === 'Active'`),
  covered by the project-overrun alert (`lib/alerts.ts:122`).
  The job-cost overlay figures (`lib/job-cost.ts:139,151`)
  then sit beside a job the dashboard actually shows.
- **B. Map to `Planning`.** Matches the canonical create path.
  Consequences: every converted job drops out of Active
  Projects, active contract value, billed/remaining, and
  margin until someone manually moves it — the dashboard
  empties by design instead of by bug, and overlay money
  (billed/paid/approved-CO) attaches to jobs the summary
  excludes. Jobs already under way would read as not started.

**Recommendation (not a decision): A, `Active`** — mapping to
Planning hides started jobs and their money. But it is a
lifecycle ruling, not a casing fix, so it is Kyle's to make.

- [ ] **D6 OPEN — Kyle rules: A Active / B Planning.**

## D7. Blanket default `'Active'` on modules whose registry has no `Active`

**Where written.** Snapshot defaults `'Active'` on, among
others: crm (`…remote_schema.sql:3783`), daily_logs (`:3786`),
drawings (`:3792`), fleet (`:3807`), hiring (`:3810`),
inspections (`:3813`), maintenance (`:3849`), payables
(`:3852`), receivables (`:3879`), rfis (`:3882`), rfp (`:3885`),
rfq (`:3888`), submittals (`:3894`), tasks (`:3897`), vendors
(`:3915`), commissioning (`:3768`). On most
of these, `Active` is not a registry status at all: crm is
`Lead / Active Client / Inactive` (`lib/modules.ts:259`),
daily-logs `Draft / Submitted / Reviewed` (`:91`), tasks
`To Do / In Progress / Done` (`:473`), payables
`To Approve / Approved / Paid` (`:579`), rfis
`Open / Answered / Closed` (`:351`), submittals
`Pending Review / …` (`:391`). On a few (documents, warranty,
employees) `Active` is valid but is not the entry status, so a
default of `Active` skips the workflow's first step.

**This is vocabulary drift, not casing. There is no global
rename.** Each module needs its own ruling, and the entry
status is already defined per module — generic create uses the
first pickable registry status, and `CREATE_START_STATUS`
(`lib/status-guards.ts:10-25`) pins start statuses for
workflow modules (rfis `Open`, submittals `Pending Review`,
tasks `To Do`, inspections `Scheduled`, hiring `Applied`,
maintenance `Scheduled`, daily-logs via transitions
`Draft → Submitted`).

**Options (per module, not globally).**

- **A. Map existing `'Active'` rows to that module's entry
  status** (crm → `Lead`? or `Active Client`? — even the entry
  choice is a ruling, since a defaulted client row was never
  qualified) and fix/drop the default. Consequences: rows
  become visible to module tiles, transitions, and alerts
  (e.g. submittals pending-review ageing, `lib/alerts.ts:89`);
  risk: a row that had genuinely progressed (a task actually
  in progress, a payable actually approved) is rewound to the
  start state, because the default erased where it really was.
- **B. Add `Active` to each affected registry.** Consequences:
  45-module vocabulary bloat; every transition map, alert
  rule, dashboard metric, and list filter must rule on where
  `Active` sits, or rows stay invisible in a now-legal status.
  It legitimizes the drift instead of fixing it.
- **C. Fix defaults only, leave existing rows.** Consequences:
  existing `'Active'` rows stay unknown to the registry —
  uncounted in tiles, no transition offered, alerts never
  fire — and they block the check constraints normalization
  adds afterwards (unknown values stop the migration). C is
  not a resting state; it is a deferral with the harm running.

**Recommendation (not a decision): A, module by module, with
the per-module target written out and approved as a table**
before any backfill — including the judgment calls (crm,
documents, warranty, employees) where `Active` is valid but
may not be truthful. B and C both leave rows invisible, one
legally, one illegally.

- [ ] **D7 OPEN — Kyle rules per module: A entry-status table
  (to be written out) / B add Active to registries / C defaults
  only. No global rename under any option.**

## Cross-cutting consequences, whichever way Kyle rules

- **Dashboard honesty.** Until these values are ruled and
  normalized, dashboard zeros are not evidence: Proposals Out,
  Open Estimates, Active Projects, and Timecards to Approve
  count exact Title Case literals (`app/(app)/page.tsx:34-41`),
  so a `0` means "no rows matched", not "nothing exists".
- **Overlay money.** The job-cost overlay keys on exact
  `Sent / Overdue / Paid` invoices and `Approved` change orders
  (`lib/job-cost.ts:139,151`) and overwrites billed/paid with
  `?? 0` on a successful-but-empty read (`:196`). D6 decides
  whether the jobs that money belongs to appear in the summary
  at all; no D1–D7 option may be implemented by folding case
  in consumers (`lower()` / `ilike`) — that hides drift and
  still misses every semantic value in this pack.
- **Pipeline completeness.** Any option that introduces a new
  registry status (D1C, D2C, D3C, D4B, D7B) must wire pipeline
  `accepts`, dashboard metrics, alerts, and transitions in the
  same lane, or the rows fall out of every board while still
  existing — `stageOf` returning `null` is silent data loss
  from the user's point of view.
- **Writer pairing.** Every mapping must ship with its writer
  fix (restore workflow literals, column defaults) in the same
  window, writers before backfill, constraints after — or the
  drift regrows behind a completed backfill.
- **Unknown stays unknown.** Any value inventory surfaces that
  D1–D7 do not cover — including the adjacent estimate
  `approved` / `rejected` in D3 — stops the migration for its
  own ruling. No `else` branch, no coalesce to plausible.

## What this lane did not do

No runtime code, no migration file, no backfill, no production
read, no merge, no deploy, no send. **All seven decisions —
pending, sent, converted, open, approval, Active (projects),
and blanket Active (per module) — remain open for Kyle.**
Lane CP remains local at `3f57d32` (guard 12/12) and is neither
merged nor depended on here. Production presence of every value
above remains unestablished until the inventory gate runs under
its own approval.

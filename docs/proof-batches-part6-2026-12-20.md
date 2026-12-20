# Proof batches part 6 — Batch N compiled (#137–#145, #147, #148) + Batch O intake

Compiled 2026-12-20 (Lane BN, docs only) from PR bodies + checkpoint
comments. Base `release/v1` @ `acb856d`. Production live is still `6d8587f`
(Vercel Hobby daily deployment limit) — **nothing in this file is
production-proven yet, no migration below is applied, and nothing is merged
by this lane.** This is a runbook, not proof. No row checks anything off:
the verification / maximum-potential checklists move only on signed-in
production proof, and Kyle's own complete-build checklist is not touched.
Parts 1–5 (`docs/proof-batches*.md`, PRs #118/#123/#132/#135/#146) are not
edited here; this file fills the Batch N intake part 5 (#146) left open.

## Fences (apply to every row)

- Do not merge from this lane; do not weaken branch protection; $0 spend.
  Merge/deploy execution itself is governed by Batch N-J (#144) — Kyle
  chooses Option B vs D from the read-backs before the merge window opens.
- **Migrations written ≠ applied.** Merging a migration file applies
  nothing. Each migration below needs its own Kyle approval naming that
  migration, a fresh verified backup, saved pre-apply check output, apply
  in queue order, then post-apply proof (see "Universal migration gate").
  Approval for one migration is not approval for the next.
- Stripe proof is **test mode only**, with Kyle approval. No live charge,
  refund, price/product/subscription change, or live API call in proof.
- Social/listings: **post/submit nothing** without Kyle's exact approval
  naming the post, account/platform, final copy, and timing (N-G).
- No email/send in this batch except the already-gated scheduled/own-inbox
  flows in earlier parts; **outreach sending stays off**
  (`sending_enabled` stays false) through all of Batch N. The own-inbox
  seed runs only after the final wipe + dashboard-zero (see "Final wipe").
- No secrets, no personal email, no personal phone in any evidence —
  public contact is `support@scopeiron.ca` only. Redact tokens, share-link
  URLs, webhook secrets, and recipient addresses in screenshots/responses.
- Proof runs signed-in on production (scopeiron.ca) on the merged, deployed
  tip only; preview is a pre-merge check, never final proof (Stripe
  test-mode rows N-F/N-E are the stated exception: test endpoint/preview
  with test keys, signed off as test-proven, then re-confirmed signed-in on
  production where the row says so). Record the deployed SHA before
  starting; if it is not the merged tip, stop.
- Every row: route/action, expected result, screenshot/evidence,
  wipe/cleanup. A row without filed evidence is not done. Test-company /
  throwaway data only — never Kyle's real company for destructive,
  induced-failure, or closure-adjacent rows.

## Sources compiled

| PR | Lane / branch | Head | What it is | Evidence cited at compile |
| --- | --- | --- | --- | --- |
| #137 | AU `lane/allday-service-role-revokes` | `6c08ec8` | Migration `20261220140000` explicit revokes, 6 service-role-only tables (NOT APPLIED, 3 files) | `tests/service-role-revokes.test.ts` 5/5 PGlite, `db:check` 55 unique, tsc clean |
| #138 | AR `lane/allday-stripe-webhook` | `a6c07b4` | Stripe webhook body cap / mode check / lifecycle guards (5 files) | `stripe-webhook` 61/61, `stripe-billing-lifecycle` 28/28, tsc clean, fixtures only |
| #139 | AX `lane/allday-social-content` | `bacc9a5` | Social/content asset pack, docs only, post nothing (2 files) | `tests/social-copy.test.ts` 18/18 |
| #140 | BB `lane/allday-public-privilege-hardening` | `883afb0` | Migration `20261220170000` PUBLIC/default-privilege hardening (NOT APPLIED, 3 files) | `public-privilege-hardening` 8/8, rls+portal 65/65, `db:check` 55, typecheck pass |
| #141 | BC `lane/allday-cancel-state` | `8d58634` | Migration `20261220180000` cancel-at-period-end columns (NOT APPLIED, 3 files; no webhook/UI code) | `subscription-cancel-state` 6/6 PGlite, `db:check` 55, tsc clean |
| #142 | BD `lane/allday-demo-story` | `373ecd6` | Canonical demo/sample-company story pack S01–S10 (2 files) | `tests/demo-story.test.ts` 14/14 |
| #143 | BE `lane/allday-claim-semantics` | `f564a96` | Trial-email thrown-send = uncertain, keep claim (docs + guard, 2 files; not implemented) | 13 guard assertions standalone (shim); real-vitest run owed in CI |
| #144 | BF `lane/allday-quota-plan` | `4fe4eb2` | Quota-aware merge/deploy plan, Option B vs D (2 files) | `tests/merge-deploy-quota-plan.test.ts` 10/10, tsc on test clean |
| #145 | BA `lane/allday-digest-claim-safety` | `671840f` | Migration `20261220160000` digest/status claim safety (NOT APPLIED, 3 files; no route/lib wiring) | `digest-claim-safety` 8/8 PGlite, scoped tsc clean |
| #147 | AY `lane/allday-storage-orphan-sweep` | `055d52f` | Migration `20261220150000` read-only orphan report + dry-run planner (NOT APPLIED, 4 files) | `storage-orphan-sweep` 4/4 incl. PGlite, scoped tsc clean |
| #148 | AO `lane/allday-testdb-template` | `b523330` | Test-DB template-clone prototype, opt-in, inert (3 files) | `db-template` 4/4, rls 37/37 / safety 84/84 / integration 13/13 import-swapped, targeted tsc clean |

PRs after #147 at compile time: **#148 only** (checked the open-PR list
before writing; highest PR was #148; #146 is part 5 itself). #148 is
compiled below as Batch N-K, not left as intake. Lanes still running with
no PR at compile (BG/BH/BI/BJ/BK/BL/BM and any PR > #148) stay in the
Batch O intake — rows compiled from their PR bodies before they merge.

Migration queue (timestamp order, all written-not-applied):
`20261220120000` outreach (#101) → `130100`–`130500` parked (#115) →
**`140000` #137 → `150000` #147 → `160000` #145 → `170000` #140 →
`180000` #141**. Earlier parts cover #101/#115 proof; this file does not
recompile them, but the universal gate below applies to them too and no
Batch N migration applies ahead of an unapplied earlier one without Kyle
explicitly reordering in his approval.

## Universal migration gate (every migration, every time)

Applies to `140000`, `150000`, `160000`, `170000`, `180000` individually.
A migration is signed off only when all five stages are filed; "merged",
"file exists", and "rehearsed in PGlite" are none of them "applied".

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-MIG1 | Kyle approval record | Kyle approves applying **this named migration** to production (name + timestamp in the approval), after seeing its doc + pre-check plan | Approval on file before any production DB connection; no blanket "apply them all" inferred from merge approval | Approval record (who/when/exact migration) | None |
| N-MIG2 | Backup | Take/verify a fresh production backup immediately before apply; record how restore would run | Backup exists, timestamped, restore path named; apply does not start without it | Backup confirmation (no credentials/URLs with secrets) | Retain per backup policy; do not delete the pre-apply backup during proof |
| N-MIG3 | Pre-apply read-only checks (per-migration doc) | Run the doc's read-only checks against production; save output | Output matches the doc's expected shape, or every divergence is explained and Kyle re-approves with the divergence named; unexplained divergence = stop | Saved check output filed per migration | Read-only; nothing to wipe |
| N-MIG4 | Apply (queue order) | Apply exactly this migration, in queue order, by the doc's apply steps; record operator + timestamp | Applies cleanly or fails loud with no partial state claimed; fail-loud assertion passing is part of the result, not noise to bypass | Apply log/output (secrets redacted) | If it fails: stop the queue, do not apply later migrations over a failed one; rollback only per the doc + Kyle approval |
| N-MIG5 | Post-apply proof | Re-run the pre-checks as post-checks + the sub-batch rows below (signed-in production behaviour, not just SQL state) | Post-checks show the intended end state; signed-in app behaviour unchanged-or-improved per rows; only then may checklists move | Post-check output + signed-in screenshots per sub-batch | Proof/test rows created for post-proof go on the final-wipe inventory |

## Sequencing vs parts 1–5

1. **N-J (#144 quota plan) first**: read-backs + Kyle's B-vs-D choice gate
   the merge window that makes every other batch deployable. No batch
   merges/deploys ad hoc ahead of that decision.
2. Parts 1–5 batches (A–M) run in their stated order on the deployed tip.
   Batch N code rows (#138 webhook guards, #143 merge-time semantics) are
   proven on that same tip; overlaps called out below (N-I × #109/#129,
   N-C × part 4 K-A / part 5 M-C, N-E × #138/#104 follow-ups) re-run the
   earlier rows they touch.
3. Migrations apply in queue order (above), each through N-MIG1–N-MIG5,
   interleaved with — never ahead of — the code that depends on them:
   `180000` (#141) may apply before its webhook/UI follow-ups (backward
   compatible, behaviour unchanged) but its user-visible rows stay open
   until those follow-ups land and deploy; `160000` (#145) likewise
   changes no sending behaviour until the `lib/automation.ts` wiring lands.
4. Destructive/induced rows last within Batch N: orphan removal (N-B,
   exact-path approval only) and induced-uncertain email (N-I, test
   company only) run after all read-only/preview rows, and N-B removal
   after part 5 M-B closure proof so closure leftovers are in the report.
5. Copy-only batches (N-G social, N-H demo) can verify any time after
   deploy; **publishing** is never part of proof sign-off (N-G4 gate).
6. N-K (#148 test-DB) is test-proven only, off-production, any time; it
   never gates or substitutes for signed-in production proof.
7. Batch O intake blocks only its own lane's sign-off. Final wipe +
   dashboard-zero closes parts 1–6 together before any outreach seed;
   sending stays off until that wipe is verified (see "Final wipe").

---

## Batch N-A — Service-role explicit revokes `140000` (#137, head `6c08ec8`)

Tables: `automation_events`, `automation_rules`, `automation_runs`,
`digest_sends`, `stripe_events`, `trial_emails`. Re-assertion against prod
drift (creating migrations already revoked; #131 prod scan found no explicit
revoke standing) — a no-op if production already matches is a pass, stated
as such, not dressed up as a fix.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-A1 | `docs/service-role-revokes.md` pre-apply checks (N-MIG3) | Read-only prod checks: RLS state, anon/authenticated table+column privileges on the six, any `PUBLIC` grants, `service_role` privileges | Saved output; any `PUBLIC` grant flagged for a Kyle decision before apply (this migration deliberately revokes anon/authenticated only); `service_role` confirmed intact | Saved check output | None (read-only) |
| N-A2 | Apply `20261220140000` (N-MIG1/2/4) | Kyle approval naming `140000` + backup + apply after `120000`/`130100`–`130500` | Applies idempotently; fail-loud assertion passes (RLS on, zero anon/authenticated privileges on the six) | Approval + backup + apply log | None; rollback per doc only with Kyle approval |
| N-A3 | Post-checks (N-MIG5) | Re-run N-A1 checks; attempt anon + authenticated select/delete/truncate on the six (test credentials/session only) | All client-role attempts `permission denied`; no client policies exist on the six | Post-check output + denial captures | Test session discarded |
| N-A4 | Signed-in production + service paths | Signed-in tenant module loads normally; cron/automation + Stripe webhook + trial-email paths that write the six as `service_role` still work (observe scheduled runs / test-mode webhook per N-F; never fire a live send to prove it) | No regression: app, digest/status, webhook recording unaffected | Signed-in screenshot + run/webhook evidence (redacted) | Any test rows on final-wipe inventory |

## Batch N-B — Storage orphan sweep `150000` (#147, head `055d52f`)

Design + dry-run only in the PR: read-only report functions
(`storage_referenced_paths` / `storage_orphan_report` /
`storage_dangling_references`, service-role execute only) + pure planner
with **no apply/delete function**. Closes the inventory gap behind part 5
M-B13; removal is a separate, exact-path-approved step, never automatic.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-B1 | Apply `20261220150000` (N-MIG1–N-MIG5) | Kyle approval naming `150000` + backup + pre-checks (buckets/paths inventory shape) + apply after `140000` | Read-only functions exist, execute service-role only; anon/authenticated denied; no writes/deletes/cron created by the migration | Approval + backup + pre/post check output + denial capture | None |
| N-B2 | First dry-run report (service-role, read-only) | Run `storage_orphan_report` + planner against production storage inventory (attachments, job-photos jsonb, company-logos) | Report classifies every path: referenced / protected-referenced (signed/locked, never swept) / orphan-candidate (unreferenced, company exists, >30d grace) / orphan-young / protected-unknown (company gone = possible closure evidence, manual only) / malformed-path / unknown-bucket; unknown age or unverified company fails closed | Full report filed (paths only — no signed URLs/tokens) | None — dry-run deletes nothing; verify object counts unchanged |
| N-B3 | Report review | Cross-check candidates against part 5 M-B closure leftovers + known proof companies; confirm no referenced/protected path is a candidate | Zero protected/referenced paths in candidate list; protected-unknown listed for manual retention decision, not removal | Reviewed report with per-path verdicts | None |
| N-B4 | Removal gate (separate approval) | Kyle approves **that specific report + exact paths**; verified backup; fresh dry-run immediately before removal matches the approved report | Removal set = exactly the approved paths, nothing added by a stale report; any mismatch = stop and re-approve | Approval naming report date + exact path list; fresh-report diff | — |
| N-B5 | Removal (only if N-B4 approved) | Remove exactly the approved paths via Storage API (never SQL delete on storage tables) | Approved orphans gone; referenced/protected objects still open in-app; post-removal dry-run shows candidates cleared and no new dangling references | Before/after report + signed-in screenshot opening a surviving referenced file | Removed paths logged in evidence pack; this row is the wipe for those orphans |
| N-B6 | Follow-ups tracked | Confirm owed items recorded, not signed off: attachments added to company-closure buckets; retention call for protected-unknown closure leftovers | Both tracked with owners; closure still not claimed "complete deletion" until they land | Tracking links | None |

## Batch N-C — Digest/status claim safety `160000` (#145, head `671840f`)

New `operator_alert_claims` (America/Regina local date), `digest_sends`
status/claim columns, `alerts` email-claim columns, service-role-only
claim/complete/release functions (15-min default TTL, 1m–6h enforced).
Applying alone changes no sending behaviour; the `lib/automation.ts`
wiring is follow-up code owed (Batch O until it has a PR), so user-visible
rows below sign off only after that wiring merges + deploys.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-C1 | Pre-apply rehearsal + checks (N-MIG3) | Production-shaped rehearsal incl. confirming prod `automation_runs.run_date` type / `created_at` population; saved pre-checks | Rehearsal passes; existing operator rows would seed as already-sent (duplicates collapsed to earliest per Regina date, source rows untouched) — applying cannot re-send today's alert | Rehearsal + pre-check output | Rehearsal copy discarded; never rehearsed on production |
| N-C2 | Apply `20261220160000` (N-MIG1/2/4) | Kyle approval naming `160000` + backup + apply after `150000` | Guarded/idempotent DDL applies; replay = no-op; no data deletion; legacy `digest_sends` rows read `status='sent'`, `sent_at` untouched | Approval + backup + apply log | Rollback SQL is in the doc only; use needs Kyle approval |
| N-C3 | Post-checks (N-MIG5) | Verify claim functions service-role-only (anon/authenticated denied), TTL bounds enforced, old `release_digest_send` guarded to `status='sent'` rows | All denials/bounds hold; a mixed deploy cannot delete a v2 claim via the old RPC | Post-check output + denial captures | None |
| N-C4 | After wiring lands: operator alert (part 4 K-A / part 5 M-C surfaces) | Observe scheduled daily + status preview (`?dryRun=1`, never manual bare GET) across the 18:00 Regina UTC-rollover window | One operator alert per Regina day (17:00 + 19:00 same evening no longer both send); preview still `sent:0`, claims unburned; at-least-once duplicate-after-crash behaviour stated, not hidden | Preview capture + scheduled-run evidence | Test alert rows on final-wipe inventory |
| N-C5 | After wiring lands: digest + immediate-alert claims | Preview, then scheduled daily; expired-claim retry observed only if it occurs naturally or on a test company | Claimed ≠ sent (`sent_at` only on completion); completed claims never reclaim; expired uncompleted claims retryable; release deletes nothing | Run evidence + claim-row states (no recipient addresses) | Test-company claim rows wiped in final wipe |

## Batch N-D — PUBLIC/default-privilege hardening `170000` (#140, head `883afb0`)

Last-but-one in queue. Fresh state has no `GRANT … TO PUBLIC` / anon grant /
default-privilege change in 54 migrations, so any PUBLIC grant in
production is drift (TRUNCATE/REFERENCES/TRIGGER are not RLS-checked).
Portal RPCs are service-role-only by design; nothing anon to preserve.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-D1 | `docs/public-privilege-hardening.md` checks 1–5 (N-MIG3) | Read-only prod checks incl. check 3 (PUBLIC-only functions) | Saved output; check 3 empty or every PUBLIC-only function explained + Kyle decision recorded — a PUBLIC-only function is left untouched with a NOTICE, never silently broken | Saved check output + decisions | None (read-only) |
| N-D2 | Apply `20261220170000` (N-MIG1/2/4) | Kyle approval naming `170000` + backup + apply after `160000` | PUBLIC revoked on public-schema tables/views/sequences + column grants; PUBLIC EXECUTE revoked only where intended callers are named or trigger/event-trigger; client roles revoked on service-only sequences (incl. `regional_vendor_price_runs_id_seq`); default privileges fail-closed for future objects; assertion passes | Approval + backup + apply log incl. any NOTICE names | Rollback per doc only with Kyle approval |
| N-D3 | Post-checks (N-MIG5) | Re-run checks 1–5; anon/authenticated TRUNCATE/select attempts on service tables (test session) | No PUBLIC ACL / anon privilege remains outside explained exceptions; denials hold; `service_role` untouched | Post-check output + denial captures | Test session discarded |
| N-D4 | Signed-in + signed-out production | Signed-in tenant module; signed-out portal link (visitor flow via service-role RPCs); cron health | All work as before — portal visitors never needed DB anon access; no policy/RLS change side effects | Signed-in screenshot + portal-link screenshot (token redacted) + health capture | Portal test link revoked/expired; on wipe inventory |

## Batch N-E — Cancel-at-period-end state `180000` (#141, head `8d58634`)

Columns only: `companies.cancel_at_period_end` (default false) +
`canceled_at`, select-grant only, no update grant, access-end date stays
`current_period_end`. **No webhook or UI code in #141** — follow-ups owed:
#138 owner webhook mapping, #104 owner billing copy. Until those land
(Batch O), N-E4/N-E5 cannot sign off and the app must not claim it shows
"cancels on <date>".

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-E1 | Apply `20261220180000` (N-MIG1–N-MIG5) | Kyle approval naming `180000` + backup + pre-checks (no wrong-typed pre-existing column) + apply after `170000` | Columns added idempotently, shape assertion passes, existing rows read `false`/`null`, behaviour unchanged (current code ignores the columns) | Approval + backup + pre/post output | Rollback per doc only with Kyle approval |
| N-E2 | Grants/RLS post-check | Owner reads own company's two columns; other company isolated; anon denied; signed-in update attempt denied; `service_role` write succeeds (test company) | Exactly that matrix; no signed-in user can forge cancellation state | Check output + denial captures | Test-company values reset; on wipe inventory |
| N-E3 | Backfill honesty | Confirm docs/evidence state: a pre-existing portal cancellation reads `false` until next `customer.subscription.updated` or a Kyle-approved Stripe reconciliation; SQL cannot backfill from Stripe | No claim that existing cancellations are reflected; reconciliation, if wanted, is its own Kyle-approved step | Note filed | None |
| N-E4 | Stripe **test mode only**, Kyle approval (after webhook follow-up deploys) | Test company: portal cancel at period end → undo → cancel again → test-clock past period end | Flag + `canceled_at` set, full access kept until period end, undo clears, after period end status canceled/locked; trial (7-day, no card) never shortened; portal confirmed configured for cancel-at-period-end | Test-mode screenshots per step (no live ids/secrets) | Test subscription/company discarded; test-clock data never in production |
| N-E5 | Billing UI (after #104 follow-up deploys), signed-in production | View billing page/banner for a cancelling test company | Copy: "Your plan cancels on <America/Regina-local date>. You keep full access until then. You will not be charged again." + undo via `/api/billing/portal`; `support@scopeiron.ca` only, no phone/video CTA; price truth $299 CAD/month, never "plus tax" | Signed-in screenshot | Test company on final-wipe inventory |

---

## Batch N-F — Stripe webhook guards (#138, head `a6c07b4`)

Code guards only in the PR; live proof is **Stripe test mode only with
Kyle approval** (test endpoint / `stripe listen` against a preview with
test keys). Known gaps carried, not papered over: `cancel_at_period_end`
storage is N-E; Stripe-side `trialing` reads as `active`.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-F1 | Test-mode endpoint setup | Kyle approves test-mode proof; confirm test keys/secret in the test environment only, mode matches event `livemode` | No live key/secret anywhere in the proof setup or evidence; blank secret = 500 misconfiguration, never silent accept | Setup note (mode only, no secret values) | Test endpoint/keys removed or left clearly test-only after proof |
| N-F2 | `POST /api/stripe/webhook` (test mode) | Trial → active: complete test checkout/subscription for a test company | Company moves to active, period end stored (item-level fallback if needed), event recorded processed once | Test-mode dashboard + signed-in billing screenshot | Test company/subscription discarded |
| N-F3 | Webhook (test mode) | Failed test card → `past_due`; then pay/recover | `past_due` stays editable (not locked out); recovery returns to active | Screenshots per state | As N-F2 |
| N-F4 | Webhook (test mode) | Cancel test subscription → canceled; replay the same event | Canceled state applied once; replay returns duplicate (`duplicate:true`), no double-apply | Response captures (ids redacted as needed) | As N-F2 |
| N-F5 | Webhook guards (test mode / signed fixtures) | Oversized body (>1 MiB declared and streamed), mode-mismatch event, malformed id/type, subscription with no customer, metadata/customer company conflict | 413 before signature verification; 400 mode mismatch / malformed; 500 (Stripe retries, event unprocessed) for unusable subject; conflict changes nothing | Response captures per case | Fixture events never touch a real company |
| N-F6 | Lifecycle guards | `unpaid`/`paused` current subscription replaced by a paying one; `active`/`trialing`/`past_due` never replaced; >100 subscriptions pagination (fixture/test data) | Replaceable vs never-replaced matrix holds; live subscription past page one is found (no double-subscribe, no cancelling a payer) | Test evidence; rows not stageable in test mode stay **test-proven only** (61/61 + 28/28 suites named) | Test data discarded |
| N-F7 | Logs | Inspect webhook logs from N-F2–N-F5 | Event id/type/status only; no raw errors, customer/company ids, or secret-shaped strings (`safeErrorLabel` redaction) | Log capture (redacted) | None |
| N-F8 | Signed-in production (after deploy) | Billing/settings page for Kyle's company + a test company; price/trial copy check | $299 CAD/month, 7-day trial no card, never "plus tax"; no live subscription changed by proof | Signed-in screenshot | Test company on final-wipe inventory |

## Batch N-G — Social/content asset pack (#139, head `bacc9a5`)

Docs only: 20 hooks (H01–H20), bios, UTM scheme, per-platform copy
(Facebook Page/Groups, Instagram, TikTok, YouTube Shorts, LinkedIn,
Reddit, X, Threads), reply templates, disclosure rules, 14-day calendar,
S01–S10 shot list. **This batch posts nothing.**

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-G1 | `docs/social-content.md` vs live site | Side-by-side truth check of every publishable block | $299 CAD/month whole crew, 7-day trial no credit card, **no tax qualifier**, four trades only (electrical/plumbing/HVAC/general carpenter), SK/AB first, `support@scopeiron.ca` only, no phone, faceless/async/self-serve, no call/demo funnel | Live pricing screenshot + per-platform copy screenshots | None (read-only) |
| N-G2 | Copy sweep | Banned-claims + disclosure check: no invented proof/counts, superlatives, guarantees/outcome claims, founding/discount pricing, engagement bait, extra trades; own-product disclosure, TikTok/YouTube toggles, group/sub rules override, CASL no cold DMs, dated reference prices only, live-proof before feature posts | Zero banned claims in publishable copy; disclosure rule present per platform | Guard output (N-G5) + manual read note | None |
| N-G3 | UTM + calendar + shot list | Verify UTM scheme (`launch-sk-ab`, per-platform source/medium, asset-id content, no shorteners), 14 calendar days, 10-shot list from live product with demo data only | Scheme/calendar/shot list complete and consistent with N-H demo figures | Screenshot of UTM table + calendar | None |
| N-G4 | **Posting gate (standing, per post)** | Before anything is posted: Kyle gives **exact approval naming the post, the account/platform, final copy, and timing**; account creation itself needs separate approval | Nothing posted/account-created without that exact approval; approval + final-copy screenshot filed before posting, post URL/screenshot after; approval for one post never carries to the next | Approval record per post (only if/when Kyle approves) | Any approved account recorded in evidence pack (credentials in Secure Vault only) |
| N-G5 | CI on merged tip | Run `tests/social-copy.test.ts` on the merged tip | 18/18 on the merged tip, not just the PR branch | CI/test output filed | None |

## Batch N-H — Demo/sample-company story S01–S10 (#142, head `373ecd6`)

One fictional story: Prairie Current Electric (fictional demo company,
Moose Jaw), Sample Client, SK electrical panel change. Figures must match
**to the cent** in a clean demo company, signed-in on production after
merge + deploy. Base sample is starter-estimate only — downstream records
are hand-created and labelled Sample until a seeding lane lands; public
`/demo` autoplay (EV charger, AB) must not be mixed into this story.
Never in frame: proof/test records, personal email/phone, real client
names, share-link tokens.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-H1 | Clean demo company setup | Create/label demo company + Sample Client; build the story chain (calculator/template → estimate → proposal → CO → draw → invoice → timecards/safety → job costing) | Every record visibly Sample/demo-labelled; no real client/person named | Setup screenshots | Demo company reset/reseed per #98 behaviour or wiped in final wipe — never left posing as a real customer |
| N-H2 | S01 Estimate | Open `Sample: Panel change` estimate, line items | Material $1,068.73; **total $2,669.26** (24 circuits, SK, 20% markup, dated 2026-11 reference prices × 1.02 SK factor, $109/h SK rate, 11% SK contract tax — contractor quote tax, not a subscription tax qualifier) | S01 screenshot, figures legible | As N-H1 |
| N-H3 | S02 Proposal | Convert estimate to proposal, send-for-signature state | Proposal total **$2,669.26**, client Sample Client | S02 screenshot (share token redacted) | Share link revoked in final wipe |
| N-H4 | S03 Signed proposal | Sign as Sample Client (demo only) | Signed state, total **$2,669.26** | S03 screenshot | Signed demo record is a wipe trap — scoped wipe, not UI delete |
| N-H5 | S04 Change order | `Sample: add two circuits`, priced, sent/approved | Before tax $477.60; **total $530.14**; revised contract **$3,199.40** | S04 screenshot | As N-H4 |
| N-H6 | S05 Progress draw 1 | Open draw 1 (10% holdback) | Subtotal $1,441.17; holdback **$144.12**; **due $1,455.58** | S05 screenshot | As N-H1 |
| N-H7 | S06 Timecards | Open timecard entries on the job | Day entries 5.50 h and 4.00 h (9.50 h total), no real person named | S06 screenshot | As N-H1 |
| N-H8 | S07 Safety form | Open completed safety form on the same job | Sample job name; no real person named | S07 screenshot | Signed safety record — scoped wipe |
| N-H9 | S08 Job costing | Open quoted-vs-actual | Contract $2,882.34 before tax; actual $1,568.29; **margin $1,314.05 (45.59%)**, stated before tax, not profit | S08 screenshot | As N-H1 |
| N-H10 | S09 Calculator/template takeoff | Open takeoff feeding the estimate | 24 circuits, SK, lines matching S01, dated reference prices (no invented live prices) | S09 screenshot | None beyond N-H1 |
| N-H11 | S10 Pricing/trial | Open pricing/trial screen | $299 CAD/month whole crew; 7-day trial, no credit card; never "plus tax" | S10 screenshot | None |
| N-H12 | Figure audit | Recompute every figure above from the doc arithmetic; run `tests/demo-story.test.ts` on merged tip | All figures match to the cent; guard 14/14 on merged tip; any cent-off figure = stop, fix doc or data, re-shoot — never publish a rounded-off screenshot | Arithmetic check note + CI output | None |
| N-H13 | Use gate | Screenshots feed N-G social/listings only under N-G4 exact approval per post | No demo screenshot published without that approval; fictional/demo labelling preserved in any approved post | Approval record if/when used | — |

## Batch N-I — Trial-email claim semantics (#143, head `f564a96`)

Decision pack, **not implemented**: thrown/unknown send = kind `uncertain`,
`uncertain: true`, keep the claim, never auto-resend; release only on
provably pre-accept failures (`config`, `transient`, preparation provably
before any send request). This contradicts the rehearsal fix at `73f5c4c`
(`transient`/`uncertain: false`, rehearsal-only — never merge that typing).

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-I1 | Merge-time implementation (#109 + #129 owners) | Implement the doc spec at real merge: catch typing, release only via `claimReleasable`, preparation separated from sending, `uncertain` summary count + failed verdict, status-only logging (no recipient/token/secret), release-delete failure handling | Merged code matches the 13-row decision matrix; rehearsal `transient` typing gone | Diff/PR reference + review note | None |
| N-I2 | Runtime pin (CI on merged tip) | Run the 13 specified runtime cases: throws pre-accept, throws post-accept (exactly-one-accepted assertion), timeout, 5xx, 429, config, recipient, success, duplicate/concurrent cron, preparation throw, claim insert error, release-delete failure, log hygiene; plus real-vitest run of the guard test | All pass on merged tip; thrown-after-possible-accept keeps claim, zero resend | CI output filed | Fake transport only; no real email |
| N-I3 | Digest-claim interaction | Confirm N-C claim expiry can never expire once-ever trial claims by age; any trial preview is read-only with zero claim writes (per #136 pattern) | Trial claims exempt from age expiry; preview burns nothing | Code/test evidence | None |
| N-I4 | Induced-uncertain, **test company only** (after deploy) | Induce an uncertain outcome against a test company / own-inbox address only — never a real prospect/customer recipient | Claim kept, no auto-resend on next daily run, summary/log surfaces `uncertain` honestly; exactly one (or zero, per induced stage) message received | Run summary + inbox evidence (address redacted if personal; own-inbox only) | Test company/claim rows on final-wipe inventory; induced claim resolved per N-I5, not bulk-deleted |
| N-I5 | Manual release procedure | If a kept claim must be released: Brevo-side proof of non-acceptance first, one row at a time, never bulk/age-based | No release without non-acceptance proof; release recorded with who/when/evidence | Release record | Released row state verified; no duplicate send follows |
| N-I6 | Scheduled daily observation | Observe next scheduled trial-email daily (never fire a manual live run to test) | Honest summary incl. `uncertain` count; no double-send; sending to prospects still off (trial emails to real signups are product behaviour, outreach seed is separate and still gated) | Run evidence | None |

## Batch N-J — Quota-aware merge/deploy plan (#144, head `4fe4eb2`)

Option A (48 sequential) rejected, C (single 325-file integration PR) not
recommended. **B (batched merges, update-branch once per PR immediately
before merge, batch-final deploy proofed) is recommended conditional on
read-backs; D (pause auto-deploy, merge all, one deploy) is the fallback
needing Kyle approval.** Exact quota is UNVERIFIED in the plan by design —
no number is invented here either.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-J1 | Vercel read-backs | Read back: exact daily deployment quota + current usage/reset, auto-cancel of superseded deployments on/off (repo `vercel.json` configures none), whether cancelled builds count | Recorded values with source screen; if a value cannot be read back it stays UNVERIFIED and B's condition is judged on that honesty | Read-back screenshots/notes (no secrets) | None |
| N-J2 | GitHub read-backs | Read back branch protection: required checks, up-to-date-before-merge rule, #126 workflows permission state | Recorded; up-to-date rule's effect on B (update-branch burn) stated plainly | Read-back screenshots | None |
| N-J3 | Kyle decision B vs D | Present N-J1/N-J2 read-backs; Kyle chooses B or D (D approval names the pause, window, and risk window + exact re-enable steps) | Decision logged before first merge; if read-backs kill B, fall back to D — no improvised hybrid mid-window | Decision log entry (who/when/option) | If D: auto-deploy re-enabled and verified after the one deploy, screenshot filed |
| N-J4 | Pre-flight | 48 head SHAs pinned, F1–F5 items, Lane BE (#143) decision applied, `OUTREACH_ENABLED` effective only after deploy understood, `sending_enabled` confirmed false | Pre-flight checklist complete before merge window; sending stays off regardless of deploy state | Pre-flight record | None |
| N-J5 | Batch execution (per plan §5) | Risk-sized batches (docs first, auth/money/portal late, email/cron last), preview-burn discipline, batch-final deploy proofed before next batch | Each batch: merged tip = deployed SHA recorded, smoke/signed-in proof per earlier parts; quota state tracked against read-back | Per-batch deploy + proof evidence | Failed batch stops the line per N-J6 |
| N-J6 | Stop/rollback R0–R6 | On any stop criterion (quota exhaustion mid-queue, red required check that is not quota, proof failure on batch-final deploy): stop, roll back to the named R-point | No half-merged production left unexamined; rollback point + state recorded; resume only on a fresh Kyle-visible decision | Stop/rollback record | — |
| N-J7 | Final sequence | After final deploy only: full proof (parts 1–6) → final wipe + dashboard-zero → own-inbox seed | Order never inverted; seed never runs against un-wiped proof data; outreach sending still off after seed until separately approved | Sequence evidence pack | See "Final wipe" |

## Batch N-K — Test-DB template-clone prototype (#148, head `b523330`)

Prototype only, opt-in, inert if merged (nothing imports it), `bootDb` /
vitest / CI untouched. **Test-proven only — never production proof, never
production data.** Do not merge until adoption steps are scheduled.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| N-K1 | CI/local test run | Run `tests/db-template.test.ts` | 4/4: full-schema clone + wrapper, cross-clone/concurrent isolation, exactly one replay per process, fallback partial schema, snapshot-file boot with zero replays | Test output filed | Snapshot/temp files deleted after run |
| N-K2 | Stale-snapshot refusal | Boot with a stale/missing snapshot (manifest SHA-256 mismatch) | Throws fail-closed instead of testing an old schema | Test output | Stale snapshot discarded |
| N-K3 | Fallback honesty | `baselineSql`/`include` boots (12 of 48) fall back to exact `bootDb` replay | Fallback results identical to replay; no silent partial-schema testing | Test output | None |
| N-K4 | Adoption gate (separate lane) | Adoption steps in order: extract shared `wrapTestDb`, globalSetup snapshot wiring (after #126 lands, touches vitest.config), swap imports file by file, revisit timeout tiers only after CI measurement | No adoption step smuggled into proof; timings (rls 49.5s→24.9s, safety 73.8s→42.5s) cited as measurements, not guarantees | Adoption PR references when they exist (Batch O) | — |

---

## Batch O — Intake template (no PR at compile time)

Fill each row from its PR body + checkpoint comment **before** that lane
merges; unfilled intake blocks that lane's sign-off only. At compile time
the highest PR was #148. Re-check the open-PR list at merge time — any PR
numbered above #148 lands here first and gets rows compiled the same way
#148 was compiled into Batch N-K.

| Intake lane | Cautions that must appear in its compiled rows | Row template (per behaviour) |
| --- | --- | --- |
| BG/BH/BI/BJ/BK/BL/BM (running, no PR at compile) | Whatever their PRs turn out to be: state head SHA, partition, test evidence cited, proof owed, overlaps with Batches A–N; docs/code/migration nature stated honestly | Route/action · expected · screenshot/evidence · wipe |
| #141 follow-ups (webhook mapping, billing UI) | Stripe test-mode only + Kyle approval; N-E4/N-E5 rows are their proof; undo/replacement-reset/CAS cases included | Route/action · expected · screenshot/evidence · wipe |
| #145 follow-up (`lib/automation.ts` wiring) | N-C4/N-C5 rows are its proof; preview-first, never manual bare GET; at-least-once stated | Route/action · expected · screenshot/evidence · wipe |
| #143 merge-time implementation | N-I1/N-I2 rows are its proof; rehearsal `73f5c4c` typing must not merge | Route/action · expected · screenshot/evidence · wipe |
| #148 adoption steps | N-K4 order; test-only, never prod data; timeout tiers only after CI measurement | Route/action · expected · screenshot/evidence · wipe |
| Any new migration | Universal gate N-MIG1–N-MIG5 per migration; written ≠ applied; queue position stated vs `180000` | Route/action · expected · screenshot/evidence · wipe |
| Any social/listing publish step | Kyle exact approval per post/listing/account/timing (N-G4); publish nothing on proof sign-off alone | Route/action · expected · screenshot/evidence · wipe |
| Rehearsal/integration branches | **Rehearsal branch only — never merge the rehearsal branch**; proof is the rehearsal report, not production sign-off | Route/action · expected · screenshot/evidence · wipe |
| Any PR > #148 | Compile rows from its body/checkpoint before merge; flag overlaps with already-compiled batches and re-run touched earlier rows | Route/action · expected · screenshot/evidence · wipe |

## Known gaps carried (not signed off by this file)

- All five Batch N migrations (`140000`–`180000`) written, **none
  applied**; production DB state is whatever it was before this programme
  until each passes N-MIG1–N-MIG5.
- #141 has no webhook/UI code; #145 has no `lib/automation.ts` wiring;
  #143 is a decision, not an implementation; #147 has no removal function
  by design; #148 adoption (globalSetup) not done. Each is Batch O until
  its follow-up PR exists — the parent batch cannot fully sign off first.
- #138: Stripe-side `trialing` reads as `active`; `cancel_at_period_end`
  display depends on N-E follow-ups.
- #137: `PUBLIC` privileges deliberately not revoked there (N-D covers
  PUBLIC; N-A1 flags any found in prod for a decision).
- #142: downstream demo records hand-created/labelled Sample (no seeded
  sample company/project/CO/invoice yet); `/demo` autoplay is a different
  story and must not be mixed in.
- #144: exact Vercel quota, auto-cancel state, and up-to-date rule are
  UNVERIFIED until N-J1/N-J2 read-backs; Option B is conditional on them.
- #147: protected-unknown (company-gone) retention + closure-bucket
  follow-up undecided (N-B6).
- Production is still `6d8587f`; every row above is owed until the merged
  tip is deployed and the deployed SHA recorded.

## Stop criteria

Stop the proof pass and fix/re-plan before continuing if any of these hit:

- Deployed SHA ≠ merged tip, or a surface behaves like the old build.
- A migration is about to apply without Kyle's approval naming it, a fresh
  verified backup, or saved pre-check output — or out of queue order, or
  over a failed earlier migration; a fail-loud assertion is bypassed.
- Pre-checks diverge from the doc unexplained (incl. N-D1 check 3
  PUBLIC-only functions, N-A1 PUBLIC grants, N-C1 `run_date` shape).
- Stripe proof touches live mode, a live subscription, or a real charge/
  refund — or test evidence contains a secret/live id.
- Anything is posted/submitted/account-created without Kyle's exact
  approval naming post + account + final copy + timing (N-G4), or copy
  contains a personal email/phone, tax qualifier, fifth trade, or banned
  claim.
- Demo figures are off by a cent, a real person/client is in frame, or a
  share-link token is visible (N-H).
- Induced-uncertain (N-I4) or orphan removal (N-B5) touches anything but a
  test company / the exact approved path list; a claim is released in bulk
  or by age; a fresh orphan report differs from the approved one.
- Quota read-backs kill Option B and the run improvises instead of falling
  back to Kyle-approved Option D; quota exhausts mid-queue with production
  half-merged and unexamined (N-J6).
- Outreach sending is enabled, or the own-inbox seed runs, before the
  final wipe + dashboard-zero below. **Sending stays off.**
- Evidence would require exposing a secret or personal contact.
- A Batch O lane tries to merge with unfilled intake rows.

## Sign-off table (fill during proof; nothing pre-checked)

| Batch | Source PR(s) | Production-proven rows (signed-in, deployed SHA recorded) | Test-proven-only rows (name the suite) | Blocked / gap rows | Evidence pack location | Signed off by / date |
| --- | --- | --- | --- | --- | --- | --- |
| N-A revokes `140000` | #137 `6c08ec8` | ☐ | ☐ | ☐ | | |
| N-B orphan sweep `150000` | #147 `055d52f` | ☐ | ☐ | ☐ | | |
| N-C digest claims `160000` | #145 `671840f` | ☐ | ☐ | ☐ | | |
| N-D PUBLIC hardening `170000` | #140 `883afb0` | ☐ | ☐ | ☐ | | |
| N-E cancel state `180000` | #141 `8d58634` | ☐ | ☐ | ☐ | | |
| N-F Stripe webhook | #138 `a6c07b4` | ☐ | ☐ | ☐ | | |
| N-G social pack | #139 `bacc9a5` | ☐ | ☐ | ☐ | | |
| N-H demo story S01–S10 | #142 `373ecd6` | ☐ | ☐ | ☐ | | |
| N-I claim semantics | #143 `f564a96` | ☐ | ☐ | ☐ | | |
| N-J quota plan B vs D | #144 `4fe4eb2` | ☐ | ☐ | ☐ | | |
| N-K test-DB template | #148 `b523330` | ☐ (n/a — test only) | ☐ | ☐ | | |
| O intake lanes | — (none at compile) | ☐ | ☐ | ☐ | | |

Production-proven means: run signed-in on scopeiron.ca against the merged,
deployed tip, with screenshot/evidence filed (migration rows additionally
require N-MIG1–N-MIG5 filed per migration). Test-proven means: covered by
the named automated suite / Stripe test mode / PGlite rehearsal only. The
two are never interchangeable in this table, and neither moves Kyle's own
complete-build checklist — only Kyle checks that, after confirming on the
live site himself.

## Final wipe (parts 1–6, once, before any outreach seed)

After every batch above is signed off or explicitly parked: wipe **all**
proof/test data in Kyle's Scope Iron company and the throwaway/demo/test
companies (test clients/projects, proof estimates/proposals and their
public share links, invoices/draws/change orders, signed safety/log/demo
records, closure leftovers, approved orphan removals verified gone,
digest/trial claim test rows, test-mode billing artefacts) via the scoped,
backed-up cleanup — several proof records are signed/locked or sent, so UI
delete alone will not clear them. Then verify dashboard-zero (empty
dashboard, no leftover share links, no left files unaccounted for) and
file before/after screenshots. **Only after this wipe + dashboard-zero
verification may the own-inbox seed run; outreach sending stays off until
separately approved after the seed proof. No outreach or sending to people
before then.**

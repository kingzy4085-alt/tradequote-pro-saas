# Signed-in proof batches part 2 — remaining lanes (Batches F/G/H)

Lane AG (docs/scripts only). Compiled 2026-12-20 from open PR bodies +
checkpoint comments on `kingzy4085-alt/tradequote-pro-saas` (base
`release/v1` @ `acb856d`, production `6d8587f` at compile time, Vercel
daily deployment limit blocking production). **Nothing here is proof.**
This is the runbook for the lane PRs that opened after Lane AC compiled
part 1. No app/lib code, no production access, no email/Stripe/secrets/
personal contact in this lane. Do not merge from this lane.

## How this fits with part 1 (read first, do not duplicate)

- **Part 1 = PR #118** `docs/proof-batches-2026-12-20.md` — Batches
  A–E for #84/#89/#91/#93/#94/#97/#98/#100–#114, plus the governing
  rules, preconditions, evidence-pack naming, proof-data inventory +
  wipe sequence, checklist update rules, and stop/fix criteria.
  **All of those sections govern Batches F/G/H unchanged** and are not
  repeated here. In particular: proof only counts signed-in on
  scopeiron.ca production (desktop + phone ~390px, screenshot per row,
  pass = expected seen after reload); proof records are named
  `PROOF-1220-*` and logged in the part-1 inventory as created; all
  proof data is wiped and dashboard-zero verified before any outreach;
  Kyle's own complete-build checklist is never touched.
- **Lane G #99** `docs/end-to-end-final-run-checklist.md` — final
  full-suite run once on the merged tip, batch-merge order, seed gate.
  Batches F/G/H slot into that order (see Sequencing); they do not
  replace the final run.
- **Lane AA merge playbook** (workspace file) — merge mechanics.
  Cross-referenced only, as in part 1.
- Evidence naming continues part 1: `proof-2026-12-20/<batch><step>-<pr>-<desktop|phone>-<slug>.png`,
  e.g. `proof-2026-12-20/G2-116-desktop-template-picker.png`. SQL/CLI
  evidence (Batch F/H) is saved as text beside the screenshots with
  the same prefix; never screenshot a secret, token, or personal
  email/phone — crop/redact before filing.

Manifest for this part (offline, read-only, PR bodies never copied):

```bash
node scripts/proof-manifest-part2.ts prs.json        # saved list_pull_requests JSON
node scripts/proof-manifest-part2.ts prs.json --json
node scripts/proof-manifest-part2.ts --selftest      # fixture check
```

Exit 3 = an open PR ≥ #115 landed in no batch and is not a known
cross-reference. Assign it in this doc first; never guess a batch
mid-proof and never drop a PR to make the manifest pass. When #118
merges, fold the F/G/H assignments from
`scripts/proof-manifest-part2.ts` into `scripts/proof-manifest.ts`
and delete the part-2 script in that same PR — one manifest, one
source of truth.

## Coverage at compile time

| PR | Lane | Head | Batch | State at compile |
|----|------|------|-------|------------------|
| #115 | N parked DB migrations (NOT APPLIED) | `b5f070d` | F | Rehearsed in PGlite only; apply needs Kyle's explicit approval |
| #116 | U document/terms templates | `7cb92b1` | G | Built + tests; signed-in proof owed |
| #117 | X API robustness | `08bc881` | G | Built + tests; live proof owed |
| #118 | AC proof batches part 1 | `03aa41d` | cross-ref | Runbook itself; verified in H5, not a proof subject |
| #119 | AD dependency/supply-chain audit | `e6d2f13` | H | Docs + guard tests; no package/lockfile change |
| #120 | AB ops runbook / backup-rollback / env inventory | `bb2c16e` | H | Docs/scripts; Supabase backup/PITR retention unverified (Kyle gap) |
| — | cron / files / auth lanes | — | G (intake) | **No PR open at compile time** — see G-intake |
| — | code-health / CI lanes | — | H (intake) | **No PR open at compile time** — see H-intake |

All heads above are on base `release/v1` @ `acb856d`; re-record heads
at merge time — if a head moved, re-read that PR body before proof.

## Sequencing (with part 1 + Lane G)

1. Lane AA merge + Lane G final full suite once on the merged tip +
   one production deploy; part-1 preconditions all true (deployed
   SHA = merged tip recorded).
2. **Batch G before Batch F's smoke rows**: templates/API proof needs
   only the deploy. Batch F additionally needs Kyle's apply approval
   and a backup window — never let F block A–E/G proof.
3. Batches A–E per part 1 (order there stands; Batch D seed last,
   sending stays off).
4. **Batch F** only after Kyle explicitly approves applying each
   migration (build/test approval is not apply approval — #115 doc).
   F can run after A–E/G; its smoke rows reuse `PROOF-1220-*` records,
   so run F **before the final wipe** if approval lands in time,
   otherwise F creates its own throwaway records and wipes them in F9.
5. **Batch H** last, alongside sign-off: it verifies the evidence
   pack, docs, and ops readiness that A–G produced.
6. Final wipe + dashboard-zero (part 1 §Wipe) after the last batch
   that created records. No outreach/sending before that, ever.

---

## Batch F — Parked DB migrations apply/verify (#115, Lane N)

Source of truth for procedure: `docs/db-parked-migrations.md` in #115.
This batch is the evidence wrapper around it — if the two disagree,
stop and follow #115's doc. Five migrations, all **NOT APPLIED** at
compile: `20261220130100` fleet alerts verify, `20261220130200` AI
usage refund, `20261220130300` holdback release lines,
`20261220130400` change-order history, `20261220130500` portal local
date. Ordering trap: outreach canonical migration `20261220120000`
(#101, Batch D) sorts **before** this bundle — apply in timestamp
order across PRs, or confirm tooling accepts out-of-order before
applying F ahead of it. Never rename a migration after it has been
applied anywhere. Each migration can be approved/applied
individually; record per-migration decisions in the sign-off table.

| Step | Route / surface | Action | Expected | Screenshot / evidence | Wipe |
|------|-----------------|--------|----------|------------------------|------|
| F1 | Kyle approval gate (chat/record, not app) | Get Kyle's explicit approval naming **which** of the 5 migrations may be applied to production | Approval recorded verbatim with date/time; unapproved migrations stay parked and their rows below are marked PARKED, not skipped silently | Text record filed as `F1-115-approval.txt` (no personal contact details) | — |
| F2 | Supabase dashboard → backups (Kyle/owner session) | Confirm a fresh production backup/snapshot exists; note timestamp + retention | Backup timestamp recorded; if none or retention unknown (see #120 gap), **stop** — do not apply | Dashboard screenshot, cropped to backup list/timestamp | — |
| F3 | SQL editor (read-only) | Mandatory function-diff for #3/#5: `pg_get_functiondef` for `price_invoice_lines(uuid,uuid,uuid,jsonb)`, `guard_invoice()`, `guard_invoice_send()` (vs `20261104000320`) and `create_proposal_share(uuid,text)`, `portal_view(text)` (vs `20261113000115`) — exact SQL in #115 doc | Production definitions match repo copies beyond whitespace. **Any mismatch = stop**, bundle is re-derived, never forced | Full definitions + diff saved as `F3-115-function-diff.txt` | — |
| F4 | SQL editor (read-only) | Existence checks: `automation_rules`, `companies` + `ai_usage`, `change_orders` signature columns; confirm `20261220060000` applied or first; confirm #101 `20261220120000` ordering decision from F1 | All prerequisites present, or the affected migration is parked with reason | Query output text | — |
| F5 | Migration tooling | Apply approved migrations **one file at a time, filename order**, transaction where tooling allows, quiet period | Each applies cleanly; a failure mid-bundle stops the batch — already-applied files stay (idempotent, inert without follow-up code), unapplied stay parked | Apply log per file, `F5-115-apply-<nn>.txt` | — |
| F6 | SQL editor (read-only) | Run #115 doc's verify queries after each apply: fleet rule keys present; `refund_ai_message` execute = service_role only (authenticated = false); `holdback_release` present in `price_invoice_lines`; `change_order_history` approved backfill count; `alert_local_date` present in `portal_view` | Every verify returns the doc's expected value | Query output text per migration | — |
| F7 | scopeiron.ca signed-in: proposal share + portal link | Share a `PROOF-1220-` proposal with `valid_until` = today; open the portal link | Link works through end of today **company-local** (not dead at 6pm Regina / midnight UTC); `created_on` is local date | Desktop + phone portal view | inventory |
| F8 | scopeiron.ca signed-in: change orders + invoices | Approve then reopen a throwaway `PROOF-1220-` change order; create + send a normal `PROOF-1220-` invoice (own company only) | CO approve/reopen both succeed and signature evidence survives reopen (history row exists — F6 count increments; UI surface is optional follow-up, not required here); normal invoice prices/sends exactly as pre-apply | Desktop + phone CO + invoice; history count query text | inventory |
| F9 | Inventory / wipe | Log every F-created record; if A–E/G wipe already ran, wipe F records now and re-verify dashboard zero | No `PROOF-1220-` rows remain; dashboard zero re-confirmed | Dashboard-zero screenshot (part-1 wipe standard) | delete now |

**Explicitly not proven by Batch F** (follow-up code not in #115 —
do not claim): AI refund actually firing (needs server callers in
assistant + AI estimate routes), holdback release lines in the editor
(needs picker + `lib/billing-math.ts` mirror + job-cost/dashboard
sums), CO history UI/export. Each gets its own proof rows in the PR
that ships that code. Also owed before marketing holdback release:
accountant confirms no-tax-on-release assumption (#115 doc).

**Batch F stop criteria** (in addition to part-1 stops): no fresh
backup; function-diff mismatch; Kyle approval absent/ambiguous for a
migration about to be applied; verify query returns unexpected value;
signed-in smoke (F7/F8) regresses vs pre-apply behaviour. Rollback
per #115 doc only, independently per migration; never drop
`ai_usage_refunds` or `change_order_history` tables (audit/evidence)
without Kyle's explicit call.

## Batch G — Templates / API / auth / files / cron (#116, #117 + intake)

### G1–G3 · Document/terms templates (#116, Lane U)

| Step | Route | Action | Expected | Screenshot | Wipe |
|------|-------|--------|----------|------------|------|
| G1 | Settings → Company, "Start from a wording template" | Open picker; switch through electrical / plumbing / HVAC / general carpenter + any-trade; search | 20 starters render with preview exactly as added and not-legal-advice label; holdback wording only "where the law in {{province}} requires it"; no guaranteed/absolute claims | Desktop + phone picker, one per trade minimum | — (don't save yet) |
| G2 | Settings → Company → Proposal terms | Pick a starter, fill placeholders leaving one blank; append; append same again; then fix the blank, delete the bracketed review note, save, reload | Unfilled-placeholder warning shows; duplicate append refused; review-note validation shows until removed; after save+reload terms persist; no silent truncation past 10,000 chars | Desktop warning + refusal; phone saved terms after reload | Restore Kyle's original company terms after G3 (record them before G2; if blank, return to blank) |
| G3 | Estimate + proposal print/portal (`PROOF-1220-` records) | Open estimate/proposal with blank terms; then one with its own terms | Blank-terms document shows saved company terms; own-terms document still wins; terms render as plain text (no markup executes); no personal email/phone anywhere, support contact is `support@scopeiron.ca` only | Desktop + phone print/portal both cases | inventory |

### G4–G7 · API robustness (#117, Lane X)

Run signed-out rows from a clean session; own-company/test data only.
Full steps + honest ceilings: `docs/api-robustness.md` in #117.
**Never** burst-test beyond the doc's own thresholds, never against
Stripe webhook or cron routes (deliberately unthrottled), and stop
the burst row the moment 429 appears — this proves shedding, it is
not a load test.

| Step | Route | Action | Expected | Screenshot / evidence | Wipe |
|------|-------|--------|----------|------------------------|------|
| G4 | `POST /api/leads` (signed out) | Send >5 KB body; send malformed JSON; send array top-level where object expected | Plain 400/413 errors, no internals/stack/SQL vocabulary; `Cache-Control: no-store` | Request/response text saved `G4-117-*.txt` (headers included) | Delete any lead row created, or inventory it |
| G5 | `POST /api/leads` (signed out) | Burst >20/min from one address until first 429, then stop; wait out the window; one normal signup/lead | 429 + `Retry-After` + `no-store` during burst; single normal request succeeds after | Response text with headers | inventory any created lead |
| G6 | Calculator breakdown email, portal link, unsubscribe link, vendor prices (signed out / own inbox) | Exercise each once normally: breakdown to Kyle's own/test inbox only, open `PROOF-1220-` portal link, open unsubscribe confirm page (do not confirm a real subscription), load calculator vendor prices | Each still works exactly as before #117; breakdown email arrives once; no email to anyone else | Desktop + phone each surface; inbox screenshot cropped | inventory |
| G7 | Signed-in save + list paging | Normal estimate/record save; oversized save attempt; page a list | Normal save persists after reload; oversized refused plainly; paging unchanged | Desktop + phone | inventory |

Not proven by G4–G7 (adoption list in #117 doc, route-owning lanes):
strict limiter on breakdown/proposal-email/AI routes, `portalIp` →
`parseClientIp`, `readJsonObject` adoption, `recordIdSchema` cap,
Stripe webhook body cap, Idempotency-Key on money POSTs (needs
migration decision), namespaced `hashForLimit`, `rateLimited()` 429s.
Each adopting PR adds its own row here before it can be checked off.

### G-intake · Auth / files / cron lanes (no PR at compile time)

No auth, files, or cron lane PR was open when this doc was compiled
(open list checked 2026-12-20: highest PR #120). When one opens:
assign it to Batch G in this doc + `scripts/proof-manifest-part2.ts`
**before** merge, and add rows from its PR body's proof-owed section
using this template — route/action/expected/screenshot/wipe per row,
plus these standing rows adapted to the lane:

- **Auth**: sign-in, sign-out, session expiry, role refusal (crew
  cannot reach owner surfaces) signed-in on production, desktop +
  phone; password reset / confirmation email to own inbox only;
  no personal email/phone on any auth surface. Fail-closed: a broken
  auth config must refuse, never admit.
- **Files/uploads**: upload → reload → download round-trip on a
  `PROOF-1220-` record; oversized/wrong-type refused plainly;
  another company's file unreachable by direct link; delete removes
  it (verify dead link). Wipe: inventory every uploaded file.
- **Cron**: prove from run logs/evidence the job fired once, did its
  work once (idempotent on re-run), and sent nothing externally
  (outreach sending stays off; seed gate is Batch D, part 1). Never
  trigger a cron that emails prospects to "prove" it. Record job
  name, scheduled time, observed run time (CST).

## Batch H — Ops / dependencies / code-health / CI / docs (#119, #120 + intake)

Batch H proves the *evidence and operations layer*, mostly by
inspection + offline scripts. It creates no app records; its wipe
column is about not leaving test artefacts in the repo/evidence pack.

| Step | Route / surface | Action | Expected | Screenshot / evidence | Wipe |
|------|-----------------|--------|----------|------------------------|------|
| H1 | Repo: `docs/dependencies.md` (#119) vs merged tip | Spot-check inventory against `package.json`/lockfile on the deployed tip; run `tests/dependency-guards.test.ts` in CI/merge queue | 10 runtime + 9 dev direct deps match; exact pins hold (next 15.5.29, react/react-dom 19.3.1, lucide 0.545.0); 13/13 guard tests pass; **no** package/lockfile change snuck in with the batch merge | CI run link/text filed `H1-119-guards.txt` | — |
| H2 | #119 known gaps | Confirm each is either fixed by its owning lane or still honestly listed: `@types/node` 20 vs Node 22, duplicate vite/esbuild via vitest, Dependabot ignoring vitest, README/CI still describing Next 14.2.35 | No gap silently claimed fixed; stale README/CI advisory refreshed only after a fresh `npm audit` (CI runs it non-blocking) | Gap checklist text with disposition per item | — |
| H3 | Repo: `docs/ops/*` (#120) | Walk the runbook against reality: deploy/rollback steps match Lane AA + actual Vercel project; env-var inventory is names-only (grep for values/secrets); incident playbook contacts are `support@scopeiron.ca` only | Runbook executable as written; zero secret values, zero personal contact; Vercel quota-conservation steps match Hobby limits actually hit | Review notes `H3-120-runbook.txt` | — |
| H4 | Ops scripts (#120) | Run `scripts/ops-checkpoint-manifest.mjs` + `scripts/ops-env-inventory-check.mjs` read-only/dry-run on the merged tip; confirm `--write` refuses overwrite without `--force` (test on a scratch copy, not the real checkpoint) | Manifest READY on clean tree; env check 17/17 names; no writes outside scratch | Script output text | Delete scratch copy |
| H5 | Docs verification (#118 + this doc) | Run both proof manifests against the final open-PR list; check every merged lane PR appears in exactly one batch A–H or cross-reference; confirm part-1 + part-2 sign-off tables cover the same PR set as the Lane G merge order | 0 unassigned (exit 0 both scripts); no PR double-counted or dropped | Manifest outputs filed with evidence pack | — |
| H6 | Backup/restore readiness (#120 gap) | Kyle confirms Supabase plan backup/PITR retention; record it in `docs/ops/backup-checkpoint-restore.md` §2 via follow-up PR; rehearse restore on a **copy**, never production | Retention known and written down (this also unblocks Batch F2 long-term); restore rehearsal evidence filed | Dashboard screenshot cropped + rehearsal log | Delete rehearsal copy per runbook |

### H-intake · Code-health / CI lanes (no PR at compile time)

No code-health or CI lane PR was open at compile time. When one
opens: assign to Batch H here + manifest script before merge, rows
from its PR body, plus standing expectations: CI green on the merged
tip is necessary but **not** production proof (part-1 rule 1);
typecheck actually ran (several lanes' full `tsc` was OOM-killed in
the shared sandbox — #115/#116/#117/#119 all carry this debt, so the
merge-queue/CI typecheck result must be recorded in H sign-off, not
assumed); no workflow change weakens branch protection or required
checks without Kyle's explicit call; dead-code/duplicate removal
claims verified by search on the merged tip, not by PR description.

## Known gaps carried into F/G/H proof (verify, don't assume)

- #115: apply approval, backup, and function-diff all outstanding;
  AI-refund/holdback/CO-history follow-up code not built (Batch F
  proves schema + smoke only). Rehearsal does not prove production
  function definitions or prod data shapes.
- #116: full-repo `tsc` OOM-killed twice in lane env — CI/merge-queue
  typecheck owed. Templates are starters, not legal advice; Kyle
  reviews wording before relying on it with clients.
- #117: full `tsc` OOM-killed — rerun in merge queue. Burst limiter
  is per-instance in-memory (sheds floods, not the limit of record);
  adoption list (G4–G7 note) still owed by route-owning lanes.
- #118: part-1 manifest knows only A–E; #115–#120 read as
  unassigned (exit 3) until assignments fold in — expected, use the
  part-2 manifest meanwhile, never edit #118's files from this lane.
- #119: offline audit by design — no fresh `npm audit` run in-lane;
  upgrade order (lucide → pglite → vitest → @supabase/ssr → stripe →
  tailwind 4 → next 16/react) is advice, each upgrade is its own PR
  + proof.
- #120: Supabase backup/PITR retention unverified — Kyle gap, gates
  F2/H6. Ops scripts proven offline only.
- Cron/files/auth/code-health/CI lanes: not yet open at compile;
  G-intake/H-intake rows must be filled from their PR bodies before
  those PRs merge, or their proof is undefined.

## Stop / fix criteria (F/G/H additions to part 1)

Stop the batch (and do not start the next) when:

- Batch F: any F-gate fails (approval, backup, function diff,
  verify query) — parked is a valid end state; forced is not.
- A template placeholder, review note, or `__` blank reaches a
  client-facing document, or terms render as HTML anywhere (G2/G3).
- An API guard that should refuse **accepts** (oversized body saved,
  burst never shed, malformed id reaches the DB as a 500 with
  internals), or a normal request is refused (G4–G7) — either
  direction is a fail.
- Any proof step would email a non-test address, complete a live
  Stripe payment, flip `sending_enabled`, trigger a prospect-facing
  cron, or expose a secret/personal contact in evidence. Hard stop.
- Docs/ops verification (H) finds a secret value, personal contact,
  or a runbook step that would destroy data if followed as written.

Fix loop = part 1 (owning lane PR, affected tests only, one redeploy
per fix batch, re-run failed row + batch money/role rows). Migration
fixes never edit an applied migration — new migration, new F1
approval.

## Checklist update rules (F/G/H additions to part 1)

- Verification checklist: #116/#117 check only after G rows pass
  signed-in on production with screenshots. #115 checks per
  migration only after F5+F6+F7/F8 for that migration; parked
  migrations stay unchecked with "parked, awaiting Kyle apply
  approval" noted. #119/#120 check after H1–H4/H6 respectively.
- Maximum-potential checklist: not for #115 until follow-up code
  (refund callers, holdback editor/mirrors) ships and proves; not
  for #117 until the adoption list closes; not for #119/#120 while
  their named gaps stand.
- Kyle's own complete-build checklist: never touch (part 1 rule).

## Batch sign-off (fill in live; blank = not proven)

| Batch | PRs | Deployed SHA | Date/time (CST) | Desktop shots | Phone shots | Result | Wipe rows logged |
|-------|-----|--------------|-----------------|---------------|-------------|--------|------------------|
| F | #115 (per-migration: 130100 ☐ 130200 ☐ 130300 ☐ 130400 ☐ 130500 ☐) | | | | | | |
| G | #116 #117 (+ auth/files/cron intake: ___) | | | | | | |
| H | #119 #120 (+ code-health/CI intake: ___) | | | | | | |
| Cross-ref | #99 Lane G final run · #118 part 1 A–E · Lane AA playbook | | | | | | |

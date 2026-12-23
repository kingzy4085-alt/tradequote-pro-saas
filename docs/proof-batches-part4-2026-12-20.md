# Proof batches part 4 — Batch K (cron/n8n/digest) + Batch L (readme/gitignore/supabase/closure) + Batch M intake (newer PRs)

Compiled 2026-12-20 (Lane AV) while the Vercel daily deployment limit blocks
production (production still `6d8587f`; `release/v1` tip `acb856d`).
**This document is a runbook, not proof. No signed-in or production proof is
claimed here, nothing in it has been run against production, and no PR is
merged by it.**

Part 1 is PR #118 (Batches A–E), part 2 is PR #123 (Batches F/G/H), part 3 is
PR #132 (`docs/proof-batches-part3-2026-12-20.md`, Batch I attachments/auth
#121/#122 + Batch J intake #124–#126). None of those files is edited by this
part (fenced). This part fills the intake part 3 left open for the PRs that
opened after its cutoff (#126): #127 n8n, #128 readme, #129 cron, #130
gitignore, #131 supabase audit, #132 proof part 3 itself. Where this part and
parts 1–3 disagree on generic rules (evidence naming, wipe sequence, checklist
rules, stop criteria), parts 1–3 govern; this part only adds rows.

Guardrails for every row below: docs/proof only — no production writes beyond
the proof actions a row explicitly names, no email sending to anyone (outreach
stays OFF, seed not run), no Stripe action, no secrets in evidence (credential
*names* only, never values), no personal email/phone anywhere (public contact
is support@scopeiron.ca only), all proof/test data wiped + dashboard-zero
verified before any outreach, and Kyle's own complete-build checklist is
untouched — he checks items only after confirming on scopeiron.ca himself.

## Intake snapshot (open PRs read at compile time)

Read via the GitHub connector (PR bodies + checkpoint comments) at the start
of this lane and re-checked before writing; highest open PR both times:
**#132**. No closure, testdb, digest, listings, stripe, apifix, rehearsal, or
revokes PR existed yet — those are Batch M unfilled intake below.

| PR | Lane / title | Head | Base | Batch here |
| --- | --- | --- | --- | --- |
| #127 | Lane AJ n8n blueprint — dry-run workflow templates, runbook, validation | `ad7d60d` | `release/v1` @ `acb856d` | K (n8n) |
| #128 | Lane AH README/STATUS truth refresh + docs guard test (docs only) | `ec1e6a6` | `release/v1` @ `acb856d` | L (readme) |
| #129 | Lane V cron/background jobs reliability — honest partial failures, daily deadline, trial ending truth | `b7a151d` | `release/v1` @ `acb856d` | K (cron/digest) |
| #130 | Lane AN ignore .next-* build/test artifacts + guard test + cleanup doc | `33c7fd6` | `release/v1` @ `acb856d` | L (gitignore) |
| #131 | Lane AL Supabase config/RLS audit + guard tests | `ae31896` | `release/v1` @ `acb856d` | L (supabase) |
| #132 | Lane AM proof batches part 3 — Batch I + Batch J intake (docs only) | `0d7601b` | `release/v1` @ `acb856d` | cross-reference only (fenced); row L-E1 |

Every PR above carries a Vercel-bot comment that its preview deployment
failed on the daily deployment limit (`api-deployments-free-per-day`) — that
is the known blocker, not a code failure, and it is why all proof below is
owed after the batch merge + one production deploy, not before.

Test evidence cited from the source PR bodies/checkpoints (test-proven only,
never production proof): #127 validation 19/19; #128 docs-truth +
support-contact 30/30 and dashboard price guard 1/1; #129 new
cron-reliability 25/25 plus affected suites (trial-emails 13/13, foundation
62/62, hardening-routes 86/86, growth-events 14/14, outreach-fail-closed
10/10, automation cron/digest blocks fixed and re-proven single-test; full
automation PGlite suite and full `tsc --noEmit` not completed under parallel
load — CI/merge must rerun); #130 gitignore guards 29/29; #131 supabase
config guards 17/17. Full suite + typecheck are owed once on the merged tip
(part 3 Batch J-C / Lane G #99), not per lane.

## How to run these batches

- Run only after the batch merge lands on `release/v1` **and** one production
  deploy completes with deployed SHA = merged tip. Record both SHAs in the
  evidence pack before row 1; if they differ, stop (see stop criteria).
- Order inside part 4: L-C (Supabase dashboard truth) and L-A/L-B (docs/repo
  truth) can run before deploy; K runs after deploy, timed around the one
  real Vercel cron (`GET /api/cron/daily`, 15:00 UTC — #129 inventory found
  it is the *only* Vercel cron; README's five-schedule table and
  `.env.example`'s trial-emails claim were stale at #129 compile).
- Evidence per row: screenshot or saved response body named
  `part4-<row-id>-<yyyymmdd-hhmm>.png|json`, secrets/PII cropped or redacted
  before filing. A row with no evidence file is not proven.
- "Wipe/undo" is part of the row, not an afterthought: a row is not done
  until its wipe/undo column is done or explicitly recorded as nothing-to-wipe.

---

## Batch K — cron / n8n / digest (#129 cron, #127 n8n)

### K-A Cron reliability (#129, head `b7a151d`)

Partition reminder from #129: non-outreach, non-vendor cron routes
(automation, daily, digest, events, job-costs, status, trial-emails) +
`lib/cron.ts`/`lib/automation.ts`/`lib/trial-emails.ts` + `docs/cron-runbook.md`.
Outreach (#101), vendor-prices, and suppressions were untouched; no migration,
no sending change, no new email path. Digest/alert email stays exactly as
configured (fail-closed when settings missing). Overlap flags carried:
`lib/cron.ts` auth is shared with outreach/vendor (additive, backward
compatible — same exact Bearer credential, hash-compared); the
transactional-email lane touches trial-emails/automation files, so expect
merge conflicts there and #129's cron-honesty semantics should win.

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| K-A1 | `GET /api/cron/status` (authorized, operator only) | Call once after deploy, before the day's daily run | 200 JSON health body, no bare 500; `lastDigestAt` present (may predate deploy) | Saved JSON + timestamp | Nothing created; nothing to wipe |
| K-A2 | `GET /api/cron/daily?dryRun=1` | Preview call only | Dry-run preview body; no sends, no writes claimed; outreach portion is preview-only with sending still OFF | Saved JSON showing dry-run flags | Nothing to wipe; confirm no mail arrived anywhere |
| K-A3 | `GET /api/cron/daily` (the scheduled 15:00 UTC run) | Observe the scheduled run's result; do **not** fire an extra manual real run if the scheduled run already completed clean that day | Body `ok:true`, `failed:[]`, every part named (automation, trial-emails, digest, status, job-costs, events, outreach preview); a 200 with `failed:1` or `notConfigured:true` anywhere must **not** record clean | Saved JSON of the real daily body | No undo (normal production job); record run time so K-A4/K-A5 compare against it |
| K-A4 | `GET /api/cron/status` again after K-A3 | Re-call status | 200; `lastDigestAt` advanced to the K-A3 run; digest-that-ran-then-stopped >26h would surface as a problem (never-ran digest is not flagged — known limit) | Saved JSON beside K-A1 for diff | Nothing to wipe |
| K-A5 | Automation + digest routes, same day as K-A3 | One authorized same-day rerun of each | `alreadyRun`/`alreadySent` semantics; **no duplicate Brevo mail** to anyone; counts honest, `companies_ok` never negative, `alertsTruncated` flag present if read caps (2000/5000/5000) were hit | Saved JSONs + empty-mailbox check note | Nothing to wipe if idempotent; any duplicate mail = stop criterion |
| K-A6 | Every cron route in the partition (automation, daily, digest, events, job-costs, status, trial-emails) | Call each with a wrong/missing credential | 401 on every route; secret never echoed or logged in the response; whitespace-only/unset secret fails closed (500) rather than opening | Saved status codes only — never screenshot a real credential | Nothing created; nothing to wipe |
| K-A7 | Trial-ending notice logic (test company only) | With Kyle's own test company from part 3 Batch I, set/observe a trial ending inside the final 24h **only if** it can be done without emailing anyone but Kyle's own inbox; otherwise skip and mark test-proven | Notice keyed to real `trial_ends_at` final 24h (not age/day-6): extended trial is not told "ends tomorrow" early, shortened trial still warned; claim race counts `alreadySent`, thrown send releases the claim | Screenshot of the notice in Kyle's own inbox, or explicit "skipped — test-proven only (#129 25/25)" note | Restore the test company's trial dates; delete the notice; company itself is wiped in the final part 1–3 wipe |
| K-A8 | Partial-failure honesty (automation/digest/trial/job-costs/events/daily) | Do **not** induce a production failure to prove this. Verify by reading the merged code path + CI test evidence on the merged tip | Partial failure = 500 with counts in body; daily names every failed part; events `ready:false` stays soft (table not applied); standalone trial/digest `notConfigured` stays 200 but daily treats it as failure; housekeeping/retention failure and unrecorded runs (`runRecorded:false`) count as failed | CI run link/ID on merged tip showing cron-reliability suite green | Nothing to wipe; record as test-proven, not production-proven, in sign-off |
| K-A9 | Daily deadline behaviour | Observe K-A3 duration/body only; no load test against production | Per-path timeouts inside the 270s deadline (automation capped 150s inside daily, status last, outreach never starts with <15s left — named skip instead of platform kill mid-batch); no 504-for-work-that-completed | K-A3 body + duration note | Nothing to wipe |

Known limits carried from #129 (do not claim otherwise at sign-off): full
automation PGlite suite and full typecheck were not completed in-lane (OOM
under parallel lanes, exit 137 — not a type error); both are owed in CI on
the merged tip. Log-PII fix (provider status only, e.g. `Brevo 400`, never a
body that can echo a recipient) is test-proven only unless a real send error
occurs naturally during K-A3/K-A5 — do not force one.

### K-B n8n blueprint (#127, head `ad7d60d`)

Repo docs/JSON only: `docs/n8n/README.md` + four templates in
`docs/n8n/templates/` + `tests/n8n-blueprint.test.ts`. Nothing in #127 changed
live n8n, sent email, or flipped a switch. Existing workflows
(`n8n/scopeiron-outreach-engine.json`, `n8n/biweekly-regional-vendor-price-sync.json`,
both `dryRun:true`) were left untouched (fenced lanes). All templates import
**inactive**, timezone America/Regina, `Settings.dryRun:true`, credential
placeholder by name only (`ScopeIron CRON_SECRET (Bearer)` — name, never a
value in evidence). Kyle's import steps are owed per `docs/n8n/README.md`;
sending stays OFF and the seed has not been run.

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| K-B1 | n8n Cloud (Kyle's instance), import | Import each of the four templates from file, beside — never over — the live workflows; diff against live before replacing anything | Each imports **inactive** with dry-run defaults; live outreach/vendor workflows unchanged | Screenshot of workflow list showing templates inactive, live ones untouched | Delete the imported copies if Kyle does not want them kept; live workflows never edited |
| K-B2 | Each template's HTTP nodes | Attach the Bearer credential by name per runbook clicks | Credential attached by name only; no secret value visible in any screenshot or export | Cropped screenshot showing credential *name* | Detach/delete credential copy if created solely for proof |
| K-B3 | `01-outreach-dry-run-seed-gate-scoreboard.json` | Manual dry run only | Preview (dryRun+checkSender) → seed preview (`seed:true, dryRun:true`) → seedReady gate → read-only scoreboard → summary/blockers; **no live-send node exists by design**, nothing sent, seed not run for real | Screenshot of Summarize output + Executions tab entry | Deactivate (already inactive); confirm zero mail sent |
| K-B4 | `02-vendor-price-sync-dry-run.json` | Manual dry run with `vendorFeedUrl` left empty | Stops before any fetch; if a feed were set, normalize/cap 500 and POST stays hard-coded `dryRun:true` with `written: 0` — do not set a real feed for proof | Screenshot of stopped execution | Nothing written; nothing to wipe |
| K-B5 | `03-alerts-digest-trigger.json` | Inspect gates; manual run only in its shipped state | Status check → double gate (`digestEnabled` + not-dry-run, both off) → digest **not** triggered; digest has no server dry-run and Vercel daily already calls it (see K-C) | Screenshot showing both gates off / execution stopping at gate | Leave gates off; deactivate |
| K-B6 | `04-error-notification.json` | Inspect; trigger only with a harmless test error if the runbook allows | Error Trigger → format (names/ids only, no payload) → triple gate → optional notify POST stays off; log-only as shipped, no email node | Screenshot of formatted log entry, gates off | Delete test execution record if n8n allows; nothing sent |
| K-B7 | Rollback | Deactivate/delete proof imports per runbook | Rollback = deactivate; failure table in runbook covers 401/500/seedReady/cap if any row above hits one — record which, do not improvise a fix live | Screenshot of final workflow list matching pre-proof state (or Kyle-approved kept templates, still inactive) | This row *is* the undo for K-B1–K-B6 |

### K-C Digest ownership decision (gate, not a row to "pass" by running)

The digest currently has exactly one owner: the Vercel daily cron (#129).
Template 03 (#127) would be a second owner, and the digest route has no
server-side dry-run — enabling the n8n trigger while Vercel daily also calls
it risks double digest mail. **Before anyone enables template 03, Kyle picks
one owner** (Vercel daily *or* n8n) and the other is disabled in the same
change. Until that decision is recorded, K-B5's gates stay off and digest
proof is K-A3/K-A4/K-A5 only. A separate digest lane PR, if one opens, is
Batch M intake (M-3) and must state which owner it assumes.

---

## Batch L — readme / gitignore / supabase / closure

### L-A README/STATUS truth (#128, head `ec1e6a6`)

Docs only (README.md, STATUS.md, BUILD_HANDOFF.md, ROADMAP.md +
`tests/docs-truth.test.ts`); no app/lib/package changes, nothing deleted.
Overlap was checked in-lane: no then-open PR touched those files. Truth
asserted: four trades only (electrical/plumbing/HVAC/general carpenter),
SK/AB first, faceless/async, support@scopeiron.ca only, 7-day trial no credit
card, Next.js 15.5.29 / React 19.3.1, AI = Gemini primary / Groq backup,
founding offer disabled, price not hard-coded in README (`PLAN_PRICE_MONTHLY_CAD`
in `lib/plan.ts` is the source; STATUS states $299 CAD/month, no sales tax
while unregistered — never "plus tax").

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| L-A1 | README.md + STATUS.md on merged `release/v1` | Read both at merge time, not compile time | Offer/trades/stack/contact truth as above; **STATUS production SHA and open-PR list re-checked and corrected at merge** (checkpoint explicitly owes this — they will be stale by then) | Screenshot/diff of the merge-time correction, or note that it was already current | Nothing to wipe (docs) |
| L-A2 | CI on merged tip | Confirm `tests/docs-truth.test.ts` + support-contact suite green in the merged-tip run | No retired claims (old trial length, call-based selling, tax wording, Next 14, personal paths), no contact except support@scopeiron.ca, no phone numbers | CI run link/ID | Nothing to wipe; test-proven |
| L-A3 | Stale docs flagged, not edited (#128 fence) | Confirm nobody sends/publishes them as-is: `marketing/*`, `sales/*` (retired trial/call copy, quarantine in #103), `LAUNCH_LISTINGS.md`, `docs/end-to-end-unison-test.md`, `HANDOFF_PROMPT.md`, `COPILOT_HANDOFF.md`, `HANDOVER_AUTH_RECOVERY.md` | Each is either quarantined/superseded-marked by its owning lane or still flagged here as do-not-use; a listings lane fixing `LAUNCH_LISTINGS.md` is Batch M intake (M-4) | List with per-file state at sign-off | Nothing to wipe; do not delete outside owning lane |

### L-B Gitignore / build artifacts (#130, head `33c7fd6`)

Three files, nothing deleted: `.gitignore` adds `/.next-*/`, `/.next-test/`,
`/test-results/`, `/playwright-report/`; `tests/gitignore-guards.test.ts`
pins the rules; `docs/build-artifacts.md` documents cleanup. Problem: 967 of
1,743 tracked files (~223 MB) at `acb856d` are `.next-test/` build output;
`.vercelignore` already excluded `.next-*` from deploys, so production was
never affected — clones/diffs/repo size are.

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| L-B1 | CI on merged tip | Confirm gitignore-guards suite green (29/29 in-lane) | Required rules pinned; fixture artifact paths ignored, source paths not; `.gitignore` at least as strict as `.vercelignore` for `.next-*`; no artifact-shaped path beyond the known `.next-test/` backlog becomes tracked | CI run link/ID | Nothing to wipe; test-proven |
| L-B2 | Fresh clone / `git check-ignore --no-index` | Spot-check `.next-test/`, `.next-dev/`, `test-results/`, `playwright-report/` ignored and a source file not ignored | Matches #130's in-lane verification | Terminal screenshot (no secrets in frame) | Delete the throwaway clone |
| L-B3 | The 967 tracked `.next-test/` files | **Do nothing in this batch.** Untracking (`git rm -r --cached .next-test`, checkpoint bundle first, verify build from source, then drop the guard test's `.next-test/` exemption) needs Kyle's explicit approval and a real git client — snapshot pushes cannot delete tracked files; history rewrite is a further separate decision, not bundled | Sign-off records cleanup as *owed/separate*, never as done; nobody claims the repo is slim until that PR lands | Sign-off entry only | N/A — explicitly not done here |

### L-C Supabase config/RLS audit (#131, head `ae31896`)

Docs + guard tests + local config alignment only: `supabase/config.toml`
(local dev only — password minimum 6→10, email confirmations off→on, redirect
allowlist bare-origin→`/**` wildcards for 127.0.0.1 + localhost, resend
`max_frequency` 1s→60s), `docs/supabase-config-audit.md`,
`tests/supabase-config-guards.test.ts` (17/17). **No production DB was
connected to, read, or written; no migrations or auth code edited.**
Production Auth settings are dashboard-only and were NOT verified from git.
#131's own gate: **do not merge until Kyle completes the dashboard checklist
in section 4 of the audit doc** — or the merge decision explicitly records
that he accepts merging before it, with the checklist still owed before
Batch I auth proof (part 3) is signed off, since auth copy assumes
confirmations on and password minimum 10.

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| L-C1 | Supabase dashboard (Kyle only, section 4 checklist) | Kyle walks the exact checklist: Site URL, redirect URLs, confirm email on, password minimum 10, rate limits, email templates, storage buckets, advisors, optional read-only SQL | Every item matches the audit doc's expected value, or the mismatch is recorded as a fix-before-sign-off item; Site URL correct is critical — templates build links as `{{ .SiteURL }}/auth/callback?token_hash=...`, so a wrong Site URL breaks every confirm/invite/recovery link | Screenshots per dashboard screen, project ref/keys cropped out | Dashboard changes are config, not proof data; record any value changed so it can be reverted |
| L-C2 | Audit doc static scan (git) | Read the RLS scan results on merged tip: 54 migrations, 74 tables, all RLS-enabled, 0 anon/public/true policies, 14 service-role-only no-policy tables pinned, 3 private storage buckets with limits/MIME/policies | Numbers still hold on the merged tip (re-run guard tests in CI); storage buckets private | CI run link/ID + audit doc link | Nothing to wipe; test/static-proven, not a live DB read |
| L-C3 | The 6 service-role-only tables missing explicit revokes | Confirm they are handed to a migration/revokes lane as follow-up (Batch M intake M-8 if that PR opens); do not hand-edit production grants from this batch | Follow-up recorded with the 6 tables named from the audit doc; no claim that revokes are applied until that lane's migration is applied and proven | Sign-off entry naming the follow-up | Nothing to wipe |
| L-C4 | Local `supabase/config.toml` vs production dashboard | Compare L-C1 results against the aligned local config | Local and production agree on password minimum, confirmations, redirect shape, resend frequency; any deliberate difference (e.g. secure-password-change off — no reauth UI) is documented, not accidental | Side-by-side note in evidence pack | Nothing to wipe |

### L-D Closure (no PR yet — unfilled intake, carried from part 3)

No closure PR existed at this lane's intake (highest open PR #132), so these
rows are a template: fill them from the closure PR's body/checkpoint before
it merges, or closure proof is unassigned and stops sign-off for anything
that depends on it. Known carry-overs the closure lane must answer: part 3
Batch I-B recorded that account/company closure **leaves the attachments
bucket behind** (#121 honest limit), and signed/locked proof records cannot
be cleared by UI delete alone (final wipe needs the scoped, backed-up
cleanup + dashboard-zero verification from parts 1–3).

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| L-D1 | Closure PR body/checkpoint (when it opens) | Fill this table from the PR: exact route/action, what is deleted vs retained (rows, storage buckets incl. attachments, auth user, billing), export-before-delete, grace/undo window if any | Rows below replaced with the PR's real behaviour; anything the PR does not state is recorded as unknown, not assumed | Link to PR + filled rows | N/A (intake) |
| L-D2 | Test company only (from part 3 Batch I) | Run closure end-to-end on the throwaway test company, never a real company | Closure completes as documented; signed-in access ends; other companies unaffected; attachments-bucket residue either cleaned or explicitly recorded as known residue with a cleanup owner | Desktop + phone screenshots of closure flow and post-closure sign-in refusal | This *is* a wipe for the test company — coordinate with the final parts 1–3 wipe so dashboard-zero is verified once, after closure |
| L-D3 | Billing/Stripe touchpoints in closure | Inspect only; **no live Stripe action in proof** | Closure's billing behaviour (cancel at period end vs immediate, no refund promises) stated in copy and matching the stripe lane's intake (M-5) if it opens | Screenshot of closure copy | Nothing to wipe; any real subscription change is Kyle's own account action, outside proof |

### L-E Proof part 3 itself (#132, head `0d7601b`)

| ID | Route / surface | Action | Expected | Screenshot / evidence | Wipe / undo |
| --- | --- | --- | --- | --- | --- |
| L-E1 | `docs/proof-batches-part3-2026-12-20.md` on merged tip | Confirm the file landed unedited by later lanes and Batch I/J rows are the ones being run | Part 3 is the runbook for #121/#122/#124/#125/#126; its unfilled intake for cron/readme/n8n/supabase is superseded by this part 4, closure by L-D | File link at merged SHA | Nothing to wipe (docs) |

---

## Batch M — intake for newer PRs (none open at compile; fill before merge)

At compile time the highest open PR was #132. The lanes below were expected
but had **no PR yet**. Each is unfilled intake: when its PR opens, fill rows
(route/action/expected/screenshot/wipe) from its body + checkpoint comment
before it merges — an unassigned PR stops proof planning for its area. Do
not run any M row from this template alone.

| ID | Expected lane | Intake cautions the filled rows must carry |
| --- | --- | --- |
| M-1 | Closure | Use L-D above; attachments-bucket residue and signed-record wipe are the known traps. |
| M-2 | Test DB / testdb | Proof data lives in a test database only (e.g. PGlite/local), never production; rows must state how test data is seeded and destroyed, and that no production connection string is used. Full-suite/PGlite completion owed from #129/J-C lands here or in CI evidence. |
| M-3 | Digest (separate from #129) | Must state the single digest owner (K-C decision) and prove no double-send against the Vercel daily run; digest has no server dry-run, so proof sends go to Kyle's own inbox/test company only, never real companies for proof's sake. |
| M-4 | Listings | `LAUNCH_LISTINGS.md` carried retired claims at #128 compile; filled rows check four trades, $299 CAD/month, 7-day trial no card, never "plus tax", support@scopeiron.ca only, faceless/async — and nothing is published/submitted anywhere without Kyle's explicit go. |
| M-5 | Stripe | **No live charge, refund, or subscription change in proof.** Test-mode only, or read-only dashboard verification by Kyle; copy must match $299 CAD/month, 7-day trial, no credit card, no GST/PST/"plus tax" while unregistered. Any live-mode proof is Kyle's own action outside this runbook. |
| M-6 | API fix / apifix | Rows name the exact route(s), auth expectation (401/403 shape), and error-copy honesty; no probing production with other companies' ids beyond the part 3 cross-company rows already planned. |
| M-7 | Merge rehearsal | Rehearsal merges happen on a rehearsal branch only — never into `release/v1` as a side effect; output is a conflict list (expect trial-emails/automation from #129 vs transactional-email, `lib/cron.ts` shared auth) and a merge order, filed as evidence. |
| M-8 | Revokes | The 6 service-role-only tables missing explicit revokes (#131/L-C3); migration is not applied to production by proof — rows separate "migration written/tested" from "applied", and applying needs its own Kyle-approved window with backup. |
| M-9 | Any PR numbered above #132 | Generic intake: record PR/head/base, partition files, test evidence claimed, production proof owed, and which batch (K/L/M or a part 5) owns its rows before merge. |

Fill procedure for every M row: copy the PR's own "proof owed" section into
rows, keep its honest limits verbatim in substance, add screenshot + wipe
columns if the PR omitted them, and record the filled rows in the evidence
pack (or a part 5 doc) — do not edit parts 1–3 files to add them.

---

## Sequencing vs parts 1–3

1. **Before deploy (docs/dashboard truth):** L-C1 (Kyle's Supabase dashboard
   checklist — also #131's merge gate and a precondition for trusting part 3
   Batch I auth proof), L-A1 merge-time STATUS correction, L-B3/L-C3/M
   follow-ups recorded. L-A2/L-B1/L-C2 evidence comes from the merged-tip CI
   run that part 3 Batch J-C already requires (full suite + typecheck once,
   `verify`/`secrets` check names pinned, ci.yml patch gate from #126 still
   applies).
2. **Merge + one production deploy** (deployed SHA = merged tip). Nothing in
   Batch K is production-proven before this; preview deployments do not
   count, and the Vercel daily-limit failures on #127–#132 are not evidence
   either way.
3. **After deploy, with parts 1–3:** part 3 Batch I auth creates the test
   company that K-A7 and L-D2 reuse; Batch K-A times around the scheduled
   15:00 UTC daily run (K-A1 before, K-A3 the run itself, K-A4/K-A5 after) —
   do not fire extra real daily runs to fit a proof schedule. K-B n8n import
   proof is independent of deploy but its dry runs call production cron
   routes, so run K-B3–K-B6 after deploy too, gates off.
4. **One final wipe:** all proof data from parts 1–4 (test company, closure
   residue, trial-date changes, n8n proof imports, evidence-pack PII) is
   wiped once at the end, then dashboard-zero verification, **before any
   outreach/sending to people**. Outreach remains OFF and the seed unrun
   throughout; K-B3 proves the gate, it does not open it.
5. Kyle's own complete-build checklist stays untouched by all of the above;
   he checks items only after confirming on scopeiron.ca.

## Stop / fix criteria

Stop the batch (record, fix in a lane, re-prove — do not push through) if:

- Deployed SHA ≠ merged tip, or production still serves `6d8587f` content.
- Any cron route answers 200 while its body shows failures, or daily records
  clean with a failed/`notConfigured` part (the exact #129 bug class).
- Any duplicate email (digest, trial, automation, n8n) reaches anyone, or
  any proof action emails a real company/prospect — outreach sending turning
  on, or the seed running, during proof is an immediate stop.
- Any cron route accepts a wrong/missing credential, or a secret value
  appears in a response, log, screenshot, or evidence file.
- n8n template imports active, with `dryRun:false` anywhere, a live-send
  node in template 01, or template 03's gates found on (K-C undecided).
- Supabase dashboard (L-C1) shows confirmations off, password minimum below
  10, wrong Site URL/redirects, or a public storage bucket — fix config
  before Batch I auth sign-off, not after.
- README/STATUS on the merged tip still carry a retired claim or a contact
  other than support@scopeiron.ca, or STATUS still claims the pre-merge
  production SHA/open-PR list as current.
- Anyone proposes untracking the 967 `.next-test/` files, rewriting history,
  applying the revokes migration, or a live Stripe action as part of proof —
  each is a separate Kyle-approved decision (L-B3, M-8, M-5).
- A newer PR (M-9) is about to merge with no filled proof rows.

## Known gaps (honest limits, carried — not waived by this doc)

- Nothing here is production-proven yet; every K row and L-D2 is owed after
  merge + deploy. Test counts cited are from source PR bodies.
- #129: full automation PGlite suite + full typecheck owed in CI; partial-
  failure and log-PII behaviour are test-proven only (K-A8) unless they occur
  naturally in production.
- #127: templates are unimported; live n8n state was not changed or verified
  by the lane, and the Muse n8n connector credential returned 401 at compile
  (placement issue noted in the runbook) — Kyle's manual import/dry-run is
  the proof path.
- #131: production Supabase Auth/RLS state is dashboard-only and unverified
  until L-C1; the RLS scan is static (migrations in git), not a live read.
- #130: the 967 tracked `.next-test/` files remain tracked until the
  separate approved cleanup; repo size/clone pain persists until then.
- Closure, testdb, digest, listings, stripe, apifix, rehearsal, and revokes
  lanes had no PR at compile — Batch M is intake, not coverage.

## Sign-off

Sign-off distinguishes production-proven from test-proven; a batch is signed
only when every row has its evidence file (or an explicit skipped/test-proven
note where the row allows it) and its wipe/undo is done.

| Batch | Scope | Production-proven when | Test-proven only | Signed (name/date) |
| --- | --- | --- | --- | --- |
| K-A | Cron reliability #129 | K-A1–K-A6, K-A9 evidence filed around a real scheduled daily run | K-A7 (if skipped), K-A8, log-PII | |
| K-B | n8n blueprint #127 | K-B1–K-B7 in Kyle's n8n, templates inactive/gates off, zero sends | Template JSON validation 19/19 | |
| K-C | Digest ownership | Kyle's one-owner decision recorded; template 03 stays gated until then | — | |
| L-A | README/STATUS #128 | L-A1 merge-time truth read on `release/v1`; L-A3 stale-doc states recorded | L-A2 guard suites in CI | |
| L-B | Gitignore #130 | L-B2 spot-check; L-B3 cleanup recorded as owed/separate | L-B1 guard suite in CI | |
| L-C | Supabase audit #131 | L-C1 dashboard checklist completed by Kyle; L-C4 local/prod agreement | L-C2 static scan + guards; L-C3 revokes follow-up recorded | |
| L-D | Closure (no PR yet) | L-D1 rows filled from closure PR, then L-D2 on test company | Whatever the closure PR's tests claim | |
| L-E | Proof part 3 #132 | L-E1 file confirmed on merged tip | — | |
| M | Newer PRs (> #132 / expected lanes) | Each M row filled from its PR before merge, then proven per its rows | Per-PR test evidence | |

Final gate after all batches (parts 1–4): proof-data wipe + dashboard-zero
verification complete, outreach still OFF with seed unrun until Kyle opens
it, and Kyle confirms on scopeiron.ca before checking his own checklist.

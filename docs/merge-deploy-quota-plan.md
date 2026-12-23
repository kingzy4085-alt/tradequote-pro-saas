# Merge / deploy quota plan — 48-PR queue without re-exhausting Vercel

Status: **plan only.** This document authorizes nothing. No merge, no
Vercel/GitHub settings change, and no weakening of branch protection may
happen under this plan without Kyle's explicit approval of the option
chosen and the window it runs in. Kyle's own complete-build checklist is
untouched by this plan.

Written 2026-12-20 against `release/v1` tip `acb856d`. Production live at
time of writing: `6d8587f` (the branch is already ahead of what is live,
because the deployment quota stopped the line — see §2).

## 1. What is being merged, and what is already proven locally

Lane AT rehearsed the whole queue locally (playbook:
`scope-iron-merge-playbook-2026-12-20.md`, a workspace file, not in this
repo). Facts carried into this plan from that rehearsal:

- Queue: **48 PRs, #84–#139 minus gaps**, all targeting `release/v1`.
- Rehearsed final tree `2c2ec8d`, rehearsal head `6659f51`.
- Diff vs `acb856d`: **325 files, +27,443 / −2,310, zero
  package.json/lockfile changes.** No dependency install behaviour changes
  in the queue; every build is the same toolchain.
- TypeScript clean and affected tests green **after** integration fixes
  F1–F5 (§7). That proof is local. Nothing in the queue is proven in
  production until it deploys and passes signed-in proof there.
- Conflicts already resolved in the rehearsal, to be replayed exactly:
  #84 search, #98/#104 team, #122/#131 config, #129/#109 cron-email,
  #136/#129 digest. Reordering PRs across those pairs invalidates the
  rehearsal (§5.3).
- PR #120 (ops runbook, still open) already describes the end state this
  plan must land in: batch merge, one deploy, SHA match on scopeiron.ca,
  signed-in proof, promote-previous then reverse-order revert for
  rollback, and Vercel Hobby quota conservation. This plan is the
  quota arithmetic and sequencing in front of that runbook; it does not
  replace it.

## 2. The quota constraint, stated honestly

Observed, 2026-12-20: Vercel Hobby **daily deployment limit** hit;
deployments rate-limited with a retry-after of roughly 24 hours. Kyle
approved the SPF fix and the own-inbox seed, chose to **wait out the
limit rather than pay for Pro**, and told Muse to **stop retrying
Vercel**. No prospect email has been sent; the sending kill switch stays
off.

**Exact quota: UNVERIFIED.** This plan deliberately does not state a
number of deployments per day, because nobody has read one back from
Vercel in this programme, and a remembered or searched number would be
invented precision. The following are all UNVERIFIED until read back at
resume time (§7):

1. The exact daily deployment quota on Kyle's Hobby account/project.
2. Whether preview deployments and production deployments draw from the
   same daily pool, or separate pools.
3. Whether a superseded/cancelled deployment still counts against the
   quota.
4. Whether auto-cancel of superseded deployments is enabled for this
   project (§3).
5. The exact reset time/window (rolling 24h vs calendar day).

Where Kyle/Muse checks these: Vercel dashboard → the Scope Iron project
→ Deployments (the rate-limit error text on the blocked deployment,
read verbatim) and Settings → Usage/Billing for any stated limit; the
project's Git/deployment settings for auto-cancel. Record the exact
wording and numbers seen, with a screenshot, in the merge-window log
before the first merge. If the dashboard does not state a number, the
plan proceeds on the conservative assumption in §4, not on a guess.

Consequence already in force: `OUTREACH_ENABLED=true` is set in Vercel
Production env but **only takes effect on the next production deploy**.
Until a deploy lands, production still runs the old env. That is safe
(fail-closed), and it is also why the seed cannot run before the queue
lands (§9).

## 3. What the repo does and does not configure (evidence)

Checked at `acb856d`:

- `vercel.json` contains only `framework: nextjs` and one cron
  (`/api/cron/daily`, `0 15 * * *`). There is **no** `ignoreCommand`,
  **no** `git.deploymentEnabled` setting, and **nothing in the repo
  configures auto-cancel** of superseded deployments. If auto-cancel is
  on, it is a dashboard setting; that check is owed (§7) and this plan
  does not assert it either way.
- `.vercelignore` excludes tests, SQL, env files, etc. from the upload.
  It does not reduce deployment count; it only shrinks each deployment.
- `.github/workflows/ci.yml` runs on **push and pull_request**, with two
  jobs: `verify` (db:check, typecheck, full test suite, placeholder
  build) and `secrets` (gitleaks). Top-level permissions are
  `contents: read` (the `secrets` job adds `pull-requests: read`).
  There is no `workflows:` permission at this base — the status of the
  #126 ci.yml workflows-permission patch is a pre-flight item (§7),
  because a PR that edits workflow files can be blocked or can fail
  checks for permission reasons unrelated to its content.
- `.github/workflows/smoke-release-v1.yml` is scheduled/manual only; it
  does not deploy and does not burn quota.
- Branch protection / ruleset state is **not in the repo** and cannot be
  read from a clone. Per Kyle's ruleset of 2026-12-20, required checks
  are `verify`, `secrets`, and the Vercel check. The exact read-back —
  exact check names, whether branches must be up to date before merging,
  required approvals, admin bypass, force-push rules — is owed (§7).
  The "up to date" setting is load-bearing for this plan (§5.2).
- Outreach gates in code: `lib/outreach.ts` requires
  `OUTREACH_ENABLED` exactly `true` for any real send; a real batch
  additionally requires `sending_enabled` in `outreach_settings`; the
  own-inbox seed works while `sending_enabled` is false and takes no
  caller-supplied address (`outreach/README.md`). This plan changes none
  of that; `sending_enabled` stays `false` throughout (§9).

Deployment-burn model that follows from the above:

| Action | Vercel cost |
|---|---|
| Merge a PR into `release/v1` | 1 production deployment attempt |
| `update-branch` / push to a PR branch | 1 preview deployment attempt + full CI |
| Open a new PR / push a fix commit | 1 preview deployment attempt + full CI |
| Re-run a failed deployment / retry | 1 more attempt — forbidden as a habit (§8) |
| Local rehearsal, local tests, local tsc | 0 |

So the naive queue costs **at least 48 production attempts plus up to 48
preview attempts** (one update-branch each), before any fix-up pushes.
That is the number this plan exists to avoid spending.

## 4. Options compared

### Option A — 48 sequential merges, wait for each production deploy

Merge one PR, wait for production to go green, proof, repeat 48 times.

- Pros: maximum isolation; any breakage is attributable to exactly one
  PR; rollback is one revert; production is never more than one PR
  behind the branch.
- Cons: **quota death.** 48 production attempts plus previews against a
  daily Hobby limit that is already exhausted today will re-exhaust the
  quota mid-queue — this is Lane AT's explicit warning. Production is
  then stranded half-merged: branch and live site diverge by an
  arbitrary prefix of the queue, `OUTREACH_ENABLED` may or may not have
  taken effect depending on where it stopped, and the remaining PRs sit
  blocked behind a quota reset with heads going stale. It also takes
  days of wall-clock even if quota allowed it.
- Verdict: **rejected as the execution method.** It is only acceptable
  if the §7 read-back proves quota headroom ≥ the full burn, which
  today's rate-limit already contradicts.

### Option B — batched merges in quick succession (recommended, conditional)

Group the queue into risk-sized batches (§5.3). For each batch: bring
each PR up to date **once, immediately before its merge**, wait for its
checks, then merge the batch's PRs back-to-back in quick succession so
intermediate production builds are superseded by the next merge, and
only the batch-final production deployment is waited on and proofed.

- Pros: keeps per-PR review, per-PR required checks, and per-PR revert
  granularity; production deployments that matter drop from 48 to one
  per batch (~6); no settings change; branch protection untouched.
- Cons / unknowns, stated plainly:
  - It only saves quota if superseded production builds are actually
    cancelled **and** cancelled builds do not count (or count less).
    Both are UNVERIFIED (§2). If every attempt counts regardless, batching
    saves wall-clock but not quota, and Option B collapses into a faster
    Option A.
  - If the ruleset requires branches to be up to date before merging,
    each merge makes the next PR stale, forcing an update-branch
    (preview burn + full CI) between every pair of merges. Batching
    still works, but the preview burn is 1-per-PR and the "quick
    succession" window stretches to CI duration each time.
  - If the required Vercel check is red because preview quota is
    exhausted, merges are blocked by protection no matter how good the
    code is. Preview conservation (§5.1) is therefore not optional.
  - A batch-final production failure is attributable to the batch, not
    one PR; bisection inside the batch is local (rehearsal tree +
    affected tests), not by deploying prefixes.
- Verdict: **primary recommendation, conditional on the §7 read-backs**
  (auto-cancel state, cancelled-build counting if stated, up-to-date
  rule, quota headroom). If those read-backs kill it, fall back to
  Option D — do not improvise a hybrid mid-window.

### Option C — one integration branch, one 325-file PR

Push the rehearsal tree (`2c2ec8d` lineage) as a single branch, open one
PR to `release/v1`, merge once: 1 preview + 1 production deployment.
Cheapest possible quota spend.

- Pros: minimal quota; the exact tree was rehearsed and tested as a
  whole; one deploy, one proof, one rollback point.
- Cons: a 325-file, +27k-line PR is not reviewable in any meaningful
  sense; it bypasses the per-PR check history the queue was built
  under (each PR's verify/secrets/Vercel result on its own head);
  conflict resolutions lose attribution to their PRs; rollback is
  all-or-nothing — one bad module means reverting 48 PRs of work or
  fixing forward under pressure; the 48 original PRs must be closed as
  superseded, destroying the merge record Kyle's checklist discipline
  relies on; and it sets a precedent that protection can be routed
  around whenever quota is tight, which is exactly the weakening Kyle
  has ruled out.
- Verdict: **not recommended.** Only if Kyle explicitly chooses it after
  seeing §2 read-backs prove B and D impossible, and then only with:
  original PRs left open until the integration deploy proofs green,
  rehearsal tree re-verified identical to the pushed tree, a pre-merge
  bundle/zip checkpoint, and Kyle's written sign-off recorded on the PR.

### Option D — pause auto-deploy, merge everything, one deploy (fallback)

Temporarily stop Vercel auto-deploying `release/v1`, merge the queue
(per-PR checks still run), then re-enable and deploy once.

- Pros: production attempts drop to ~1 regardless of auto-cancel
  behaviour; per-PR granularity preserved; deterministic quota spend.
- Cons: **it is a settings change and therefore needs Kyle's explicit
  approval** — this plan does not authorize it. Exact steps, to be
  verified against the live dashboard labels at the time (labels move;
  screenshot each screen): Vercel dashboard → Scope Iron project →
  Settings → Git → either disconnect the Git integration or set the
  Ignored Build Step / deployment setting that pauses automatic
  deployments for the production branch; record the prior value before
  changing anything; after the queue merges, restore the exact prior
  value, then trigger one production deployment of the final
  `release/v1` SHA and proof it. (A `vercel.json`
  `git.deploymentEnabled` change is **not** the preferred route: it is
  itself a code change that must merge, it lands in history, and
  removing it is another merge.)
  - Risk window: while paused, `release/v1` advances far ahead of live
    production (`6d8587f`). Anything merged in the window is unproven in
    production until the single deploy; if that deploy fails, the whole
    queue is the suspect set (mitigated by the local rehearsal + CI on
    every PR, not eliminated). Forgetting to re-enable, or re-enabling
    with a different value than recorded, silently breaks future
    deploys. `OUTREACH_ENABLED` stays ineffective until the final
    deploy — safe, but the seed waits (§9).
  - Protection interaction, check owed before choosing D: if pausing
    deployments also stops the required Vercel check from reporting on
    PRs, merges block. Test with the first lowest-risk PR of Batch 1;
    if the check never reports, abort D, restore settings, and return
    to Kyle — do not weaken protection to make D work.
- Verdict: **fallback**, if §7 read-backs show Option B cannot conserve
  quota. Needs Kyle's approval naming the pause, the window, and the
  restore step.

## 5. Recommended execution: Option B, batched

### 5.1 Preview-burn discipline (applies to every option)

1. **No update-branch for all 48 up front.** Heads go stale and previews
   burn for nothing. Update each PR once, immediately before its batch.
2. **Fixes land before the window opens.** F1–F5 and the Lane BE
   decision (§7) are folded into their PRs and locally tested before
   the first merge, so the window contains merges, not debugging.
3. **No empty commits, no re-push to retrigger, no deployment retries.**
   A red check is diagnosed from its log locally first.
4. One operator runs the window; no new lanes merge into `release/v1`
   during it; the queue is frozen at the §7 head-SHA table.

### 5.2 Batch mechanics

For each batch, in order:

1. Record batch start: `release/v1` SHA, live production SHA/deployment,
   quota state as read back.
2. For each PR in the batch, in rehearsed order: update-branch once
   (only if the up-to-date rule or a real conflict requires it), wait
   for `verify` + `secrets` + Vercel check green on the new head,
   confirm head SHA matches the §7 table (or record the new SHA and why
   it moved).
3. Merge the batch's PRs back-to-back. Do not wait for intermediate
   production deployments; do watch that each merge actually lands and
   the next PR is still mergeable.
4. Wait for the **batch-final** production deployment only. Record its
   SHA and deployment URL. It must equal the batch-final `release/v1`
   SHA; a mismatch is a stop criterion (§8), not a shrug.
5. Signed-in smoke proof (§6), screenshot, then next batch.

If the up-to-date rule forces update-branch between every merge, step 2
and 3 interleave per PR; the batch still counts as one production proof
point, and the preview burn is logged against quota honestly.

### 5.3 Batch sizing by risk

Docs/guards first, auth/money/portal last, email/cron dead last because
the seed sequence hangs off it. Indicative six batches (~8 PRs each,
shrunk around high-risk PRs):

| Batch | Contents | Why here |
|---|---|---|
| 1 | Docs, guards, ops runbook (#120), this plan | Lowest blast radius; proves the batch mechanics and quota behaviour on harmless code |
| 2 | Calculators, content/SEO, public pages | Public surface, no auth/money; easy signed-out + signed-in smoke |
| 3 | Module UI depth, non-money workflows | Bulk of the queue; save/reload proof per touched module |
| 4 | Config/security/auth-adjacent (incl. #122/#131, F2) | Auth regressions lock Kyle out; smaller batch, login proof mandatory |
| 5 | Money/portal/team (incl. #98/#104, F5; billing/Stripe-adjacent) | Revenue path; smallest batches, portal + billing smoke |
| 6 | Email/cron/outreach/digest (#129/#109/#136, F1/F4, Lane BE) | Last, so the seed/wipe sequence (§9) runs against final code only |

Constraint that overrides the table: **the rehearsed merge order wins.**
If risk-ordering would reorder a conflict pair (#84; #98/#104;
#122/#131; #129/#109; #136/#129) or otherwise diverge from the Lane AT
sequence, either keep the rehearsed order and shrink the batch around
the high-risk PR, or re-rehearse the new order locally (zero quota)
and prove the final tree still matches before the window opens. Never
reorder silently mid-window.

## 6. Proof checkpoints between batches

Between batches: **signed-in smoke, not full proof.** Full 45-module
proof runs once, after the final batch (§9). Per batch:

- scopeiron.ca loads; live SHA/deployment matches batch-final SHA.
- Kyle's account signs in; dashboard renders with real data.
- One representative surface from the batch works end-to-end
  (save/reload where the batch touched a module; login/logout for
  Batch 4; portal/billing read path for Batch 5; cron dry-run only —
  no send — for Batch 6).
- Screenshot + SHA pair recorded in the merge-window log.

A failed smoke is a stop criterion (§8). Do not merge the next batch on
top of an unproven or broken production to "fix it in the next batch."

## 7. Pre-flight checklist (all items before the first merge)

- [ ] Quota read-back (§2): exact limit if stated, preview/production
      pool behaviour, cancelled-build counting, auto-cancel state,
      reset window — verbatim wording + screenshot. Exact quota stays
      UNVERIFIED in the log if Vercel does not state it; nobody fills
      the gap from memory.
- [ ] Kyle chooses Option B or D (or explicitly C) and the window.
      **No merge and no settings change without Kyle's approval.**
- [ ] All 48 head SHAs re-verified against GitHub and tabled. Heads
      moved during the rehearsal; the playbook table is stale until
      re-read. Any head that moved gets its diff eyeballed and affected
      tests re-run locally before the window.
- [ ] Integration fixes folded into their named PRs (update-branch +
      fix in one push each, locally tested first):
      F1 #129 email mocks; F2 #131 `SERVICE_ROLE_ONLY` +4 tables;
      F3 #125/#97 un-export assistant internals; F4 #129 `SendResult`
      typing; F5 #98 starter-estimate fake client.
- [ ] Lane BE claim-semantics decision applied to F4/#129 (the typing
      fix must encode the decided semantics, not just compile).
- [ ] #126 ci.yml workflows-permission patch status confirmed: merged,
      in-queue (which batch), or still blocked — and whether any queued
      PR edits `.github/workflows/*` and needs that permission to pass
      checks.
- [ ] Branch-protection exact read-back: required check names
      (`verify`, `secrets`, Vercel), up-to-date-before-merge on/off,
      approvals, admin bypass, force-push. Recorded verbatim; nothing
      weakened to make the window easier.
- [ ] Rollback points R0 recorded (§8): branch tip `acb856d`, live
      production `6d8587f`, bundle/zip checkpoint taken.
- [ ] Migration check: list any queued PR carrying a DB migration.
      Code rollback does not undo a migration; those PRs get named in
      the log with their reverse plan before they merge. (No DB change
      is made by this plan.)
- [ ] `OUTREACH_ENABLED=true` confirmed present in Vercel Production
      env (name only, no value exposure beyond `true`), understood to
      be effective only after the next production deploy.
- [ ] `sending_enabled` read back as `false`; it stays `false` through
      the whole window and the seed. No prospect email at any point.
- [ ] SPF state as already fixed (Brevo include, single record) — no
      DNS change in this window.
- [ ] Freeze declared: no other merges to `release/v1`, single
      operator, merge-window log open.

## 8. Stop criteria and rollback points R0–R6

Halt the window immediately — merge nothing further — on any of:

1. **Quota warning / rate-limit** on any deployment in the batch.
   Do not retry; Kyle's stop-retrying instruction stands. Record the
   exact error, leave production on the last proven SHA, report.
2. **Red `verify` or `secrets`** on any PR head in the batch.
3. **TypeScript break** (`tsc` failure in CI or locally) introduced by
   an update-branch or conflict replay.
4. Batch-final production SHA ≠ batch-final `release/v1` SHA, or the
   deployment fails / scopeiron.ca does not serve the new build.
5. Signed-in smoke failure (§6), especially login (Batch 4) or
   money/portal (Batch 5).
6. A head SHA that moved without explanation, or a conflict that does
   not match the rehearsed resolution.
7. Any sign `sending_enabled` is not `false`, or any prospect email
   sent. (Should be impossible; treat as incident if seen.)

On halt: production stays on the last proven batch SHA. Diagnose
locally (rehearsal tree, affected tests). Resume only with the cause
named and, if quota or settings are involved, Kyle's approval.

Rollback points, recorded as (branch SHA, live deployment SHA/URL,
screenshot) at each step:

| Point | Meaning |
|---|---|
| R0 | Before window: branch `acb856d`, live `6d8587f` |
| R1 | After Batch 1 deploy + smoke |
| R2 | After Batch 2 deploy + smoke |
| R3 | After Batch 3 deploy + smoke |
| R4 | After Batch 4 (auth/config) deploy + smoke |
| R5 | After Batch 5 (money/portal) deploy + smoke |
| R6 | After Batch 6 (email/cron) deploy + smoke = final queue state |

Rollback mechanics (per #120 runbook): first **promote the previous
proven deployment** in Vercel to restore service fast, then revert the
batch's merges on `release/v1` in reverse order so branch and live
agree again — a promote alone leaves the next merge redeploying the bad
code. Production SHA is recorded at every batch boundary precisely so
"previous proven" is a fact, not a guess. Migration-carrying PRs follow
their §7 reverse plan; code revert alone is not claimed to undo them.

## 9. After the final deploy only: proof → wipe → seed

Strictly in this order, and only once R6 is deployed and SHA-matched:

1. **Final production deploy** of the full queue; SHA match on
   scopeiron.ca. This is also the moment `OUTREACH_ENABLED=true`
   becomes effective.
2. **Full signed-in proof** (all modules per the verification
   checklist), screenshots. Not before, not interleaved with batches.
3. **Wipe test/proof data** from Kyle's company per the wipe plan,
   then dashboard-zero verification. The seed never runs against a
   company still containing proof records.
4. **Own-inbox seed**: dry-run readiness check first, then the real
   seed to Kyle's own inboxes only, `sending_enabled` still `false`,
   no prospect email. Seed success starts the 30-day seed-proof gate;
   any prospect batch is a separate, later Kyle decision.

Seed-after-wipe and wipe-after-final-proof are hard ordering rules, not
preferences: seeding earlier proves delivery for code that is about to
change, and wiping earlier destroys proof evidence still needed.

## 10. Decision log (filled in at resume, not now)

- Quota read-back (verbatim): _pending_
- Auto-cancel state: _pending_
- Up-to-date-before-merge: _pending_
- Option chosen by Kyle (B / D / C) and window: _pending_
- Batch table with PR numbers and head SHAs: _pending_
- R0–R6 SHA/deployment record: _pending_

Until those are filled, the correct action is the one Kyle already
chose: wait out the limit, retry nothing, merge nothing.

# Production deploy & rollback — scopeiron.ca

Goal state for every ship: **one batch merge → one production deployment →
scopeiron.ca serving exactly that commit → signed-in proof on the live
domain → checkpoint.** Anything less is not shipped, whatever the PR page says.

Context this was written for (2026-12-20): production `6d8587f`,
`release/v1` at `acb856d`, lane PRs #97–#113 open, Vercel Hobby rate limit
blocking deploys. While the rate limit blocks production, work continues in
git; merging waits for the batch window below. Do not weaken branch
protection to get around a quota.

## 1. Batch-merge procedure

### 1.1 Freeze and inventory (before touching merge buttons)

1. Announce a merge freeze: no new lane pushes to PRs in the batch. A PR that
   gets a new push after inventory leaves the batch.
2. List the batch: PR number, head SHA, files touched, checks status,
   dependencies on other PRs in the batch (shared files, migrations, env
   vars). Two PRs touching the same file merge in dependency order, and the
   second one rebases/updates from `release/v1` and re-runs its affected
   tests before merging.
3. Drop from the batch, without drama: PRs with failing checks, PRs needing a
   new env var that is not yet set in Vercel Production (see
   [env-var-inventory.md](env-var-inventory.md) — set the NAME first, value
   entered only in the Vercel dashboard), PRs with a database migration that
   has not been reviewed for backward compatibility with the currently-live
   code (old code must keep working against the new schema during the
   deploy window, and after a rollback).
4. Record the pre-batch state: `release/v1` tip, production commit (Vercel
   dashboard → project → Deployments → the deployment aliased to
   scopeiron.ca), and run the read-only manifest:

   ```sh
   node scripts/ops-checkpoint-manifest.mjs --json --production-sha <prod-sha>
   ```

### 1.2 Pre-merge verification (local, quota-free)

For the batch as a whole, on a local checkout of the merged result (merge the
PR branches locally in the planned order, or use a throwaway integration
branch that is never pushed to `release/v1`):

- Affected tests for every PR in the batch, plus smoke tests. Not the whole
  suite by reflex, and never zero tests because "it is only docs".
- Typecheck with a capped heap if TypeScript changed:
  `NODE_OPTIONS=--max-old-space-size=2048 npx tsc --noEmit`
  (adjust the cap to the machine; the point is it must not OOM-kill the box).
- No local `next build` as a gate — it is slow, memory-hungry, and the
  Vercel production build is the one that counts. `scripts/check-env.ts`
  runs inside the Vercel build and fails the deploy if a required setting is
  missing; that is the safety net, not a reason to skip §1.1 step 3.
- Confirm no PR in the batch adds a secret, a personal email/phone, a
  prospect list, or test/proof data to the repo. Proof data in Kyle's live
  company must be wiped before outreach — that is a separate, backed-up
  cleanup, never bundled into a deploy.

### 1.3 Merge

1. Merge in the recorded dependency order, one PR at a time, waiting for
   checks on `release/v1` between merges when checks exist. If a merge
   conflicts, stop the batch: resolve on the PR branch, re-run its affected
   tests, then resume. Never resolve a conflict by editing `release/v1`
   directly.
2. Use merge commits (not squash/rebase) for lane PRs, so a single PR can be
   reverted cleanly later (§3). Record each merge commit SHA in the batch log.
3. **Do not push anything else to `release/v1` during the batch.** Every
   push is a production deployment attempt and burns Hobby quota (see
   [vercel-quota-conservation.md](vercel-quota-conservation.md)). If Vercel
   is configured to deploy on every push, the merges themselves are the
   deploys — in that case merge the whole batch quickly back-to-back and
   treat only the final deployment as the candidate; cancel superseded
   in-progress deployments in the Vercel dashboard where offered.
4. The batch tip after the last merge is the **candidate SHA**. Write it
   down. Everything below is about proving scopeiron.ca serves that SHA.

### 1.4 One deployment, then SHA match

1. Confirm exactly one production deployment for the candidate SHA reaches
   Ready in Vercel. If the rate limit rejects it, stop: production stays on
   the old commit, the batch stays merged in git, and the deploy retries
   when quota resets — do not merge more PRs on top to "make it worth it",
   and do not buy Pro without Kyle's approval.
2. SHA match, three ways, all must agree:
   - Vercel deployment detail shows commit = candidate SHA and domains
     include scopeiron.ca (and www if aliased).
   - `https://scopeiron.ca` loads the new build (hard refresh / cache-bust;
     Cloudflare may cache HTML briefly — check response headers before
     declaring a mismatch).
   - A change that only exists in the batch is visible live (pick one
     unmistakable marker per batch in advance).
3. If the deployment is Ready but scopeiron.ca serves the old build, check
   in order: domain alias on the deployment, Cloudflare cache, then Vercel
   deployment protection/alias settings. Do not redeploy blindly — each
   redeploy is quota.

### 1.5 Signed-in proof

Run `docs/end-to-end-unison-test.md` signed in on scopeiron.ca (owner/test
company, `E2E`-prefixed data, no prospect email, no real card), plus the
final-run checklist from PR #99 when the batch is a release candidate.
Record PASS/FAIL per step with the figure seen; a step that cannot be done
is FAIL with the reason, never a silent skip. Screenshot desktop + phone
width for Kyle after the milestone.

Proof fails → §3 rollback decision. Proof passes → §2 checkpoint, then the
batch is shipped and the freeze lifts.

## 2. Checkpoint after a proven ship

Follow [backup-checkpoint-restore.md](backup-checkpoint-restore.md):
git bundle + zip + SHA-256 checksums, manifest from
`scripts/ops-checkpoint-manifest.mjs --write <file>`, named with date +
candidate SHA, copied to Kyle's `C:\ScopeIron-Locked\` by Kyle (or with his
explicit go-ahead). Only Kyle checks items on his complete-build checklist;
ops never checks it for him.

## 3. Rollback

Decide fast, in this order of preference. Rolling back code does **not**
roll back data: database rows written by the bad build, Stripe objects, and
sent email stay written. Note what the bad build touched before choosing.

### 3.1 Fastest: promote the previous Vercel deployment

Use when production is broken for customers now.

1. Vercel dashboard → project → Deployments → last known-good production
   deployment (the pre-batch commit from §1.1) → **Promote to Production**
   (a.k.a. instant rollback). This re-aliases scopeiron.ca to the old build
   without a rebuild, so it does not wait on build quota.
2. Verify scopeiron.ca serves the old build (same three-way check as §1.4)
   and signed-in smoke passes.
3. Tell Kyle + note in the batch log: time, from-SHA, to-SHA, symptom.
   Customer-facing copy is in [incident-playbook.md](incident-playbook.md).
4. This buys time; it does not fix git. `release/v1` still contains the bad
   batch and the next push would redeploy it. Continue to §3.2 before any
   further merge.

### 3.2 Durable: revert in git, in reverse order

1. Revert the batch's merge commits **newest first** (reverse merge order),
   one revert PR per original PR, base `release/v1`. Reverse order matters:
   later PRs may build on earlier ones, and reverting oldest-first creates
   conflicts that tempt people into hand-editing.
   ```sh
   git revert -m 1 <merge-commit-sha>   # on a revert branch, then PR it
   ```
2. If only one PR in the batch is bad and the rest are proven good, revert
   only that one — but re-run affected tests for the PRs that depended on it.
3. Merge the revert PRs as their own batch (§1), deploy once, SHA-match,
   signed-in proof. The reverted code can be re-landed later as a fixed PR;
   never un-revert by force-push.
4. Migrations: a revert does not undo a schema change. Prefer forward-fix
   migrations (additive, backward-compatible) over down-migrations on
   production. Any destructive schema step needs Kyle's explicit approval
   and a verified backup first
   ([backup-checkpoint-restore.md](backup-checkpoint-restore.md)).

### 3.3 Never do these to "fix" a deploy

- Force-push or reset `release/v1`; rewrite history; weaken branch
  protection; delete the bad deployment record (it is evidence).
- Edit production env vars as a first resort (rotation is in
  [env-var-inventory.md](env-var-inventory.md); a wrong value breaks auth,
  Stripe, and email at once).
- Run SQL against production, replay Stripe webhooks in bulk, or resend
  email to "catch up" without reading the incident playbook first.
- Declare rollback complete from the Vercel dashboard alone — scopeiron.ca
  itself, signed in, is the proof.

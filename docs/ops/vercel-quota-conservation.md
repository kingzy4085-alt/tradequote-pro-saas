# Vercel quota conservation (Hobby, $0 guardrail)

Scope Iron Pro runs on Vercel **Hobby**. Pro ($20/month) is **not approved**
— Kyle has no spare money until revenue lands. On 2026-12-20 the Hobby
deployment rate limit blocked production deploys while lane PRs #97–#113
waited. The fix is discipline, not a credit card: **build in git all day,
deploy to production in batches.**

Exact Hobby limits change over time; read the current numbers in the Vercel
dashboard (project → Usage / Settings → Billing) instead of trusting any
number written here, and record what the dashboard shows + date when you
check. What matters operationally:

- Every push to `release/v1` is a production deployment attempt.
- Every push to a PR branch is a preview deployment attempt.
- Failed, cancelled, and superseded builds still cost quota/time.
- Promoting an existing deployment (rollback) does not rebuild.

## Rules

1. **Push once per lane.** Finish the work locally, run affected tests +
   capped-heap typecheck locally, then push the branch a single time and
   open the PR. Fix-up commits are sometimes unavoidable — batch them
   locally and push once, not once per typo.
2. **No preview-deployment tourism.** Preview success is a pre-merge check,
   never proof, and never a reason to push. Do not push just to "see it on
   Vercel"; run it locally. Do not open duplicate PRs for the same lane.
3. **Batch merges, one production deploy.** Follow
   [production-deploy-rollback.md](production-deploy-rollback.md) §1:
   inventory → local integration test → merge in dependency order →
   one candidate SHA → SHA-match scopeiron.ca → signed-in proof.
   Merging PRs one per hour all day is how the rate limit wins.
4. **Docs/scripts-only changes ride along.** A runbook or test-only PR does
   not justify its own production deployment; merge it in the next batch.
   (It still gets its one preview build on push — another reason to push
   once, finished.)
5. **Cancel superseded builds.** If a newer push makes an in-progress
   preview/production build pointless, cancel it in the Vercel dashboard
   where offered instead of letting it finish.
6. **No empty commits, no "trigger redeploy" pushes.** If production needs
   a redeploy with no code change (env-var rotation), use the dashboard
   redeploy/promote deliberately, once, and record why.
7. **Env-var changes batch too.** Rotations and new names land together in
   one redeploy ([env-var-inventory.md](env-var-inventory.md) §3). Set new
   required names in Vercel **before** merging the code that needs them, so
   `scripts/check-env.ts` doesn't fail the batch build and waste the slot.
8. **Rate-limited = keep building in git.** When the limit blocks
   production: lanes keep working, PRs keep opening against `release/v1`,
   nothing merges to production branch until the batch window, and nobody
   weakens branch protection, buys Pro, or splits the app across accounts
   to dodge the limit. Production staying on the old proven SHA is safe;
   a half-merged batch is not.
9. **Rollback by promotion, not rebuild.** Promoting the previous
   deployment re-aliases scopeiron.ca without a build (deploy runbook
   §3.1). Save rebuilds for the durable revert batch.
10. **Watch the meter before the batch.** Check Usage before a planned
    batch merge; if quota is nearly gone, shrink the batch to the
    must-ship PRs and defer the rest. Record usage + date in the batch log.

## Before asking Kyle to approve Pro

Bring evidence, not vibes: how many production deploys were blocked, what
revenue/customer impact the delay caused, and whether batching (this file)
was actually followed. Until then: $0, batch, push once.

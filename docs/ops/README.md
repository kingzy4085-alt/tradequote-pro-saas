# Scope Iron Pro — operations runbooks

Production is **https://scopeiron.ca**. The branch that deploys to production
is **`release/v1`** in `kingzy4085-alt/tradequote-pro-saas`. A commit, a pull
request, a merged change, a finished deployment, and a verified live page are
five different states — never report one as proof of the next.

Snapshot when these runbooks were written (2026-12-20): `release/v1` tip
`acb856d`, production serving `6d8587f`, lane PRs #97–#113 open against
`release/v1`, Vercel Hobby deployment rate limit blocking new production
deploys. Re-check all four facts before acting; they go stale fast.

| Situation | Runbook |
| --- | --- |
| Merging lane PRs and shipping to scopeiron.ca, or undoing a bad ship | [production-deploy-rollback.md](production-deploy-rollback.md) |
| Checkpointing a milestone, backing up, rehearsing a restore | [backup-checkpoint-restore.md](backup-checkpoint-restore.md) |
| Site / database / email / Stripe / Sentry trouble | [incident-playbook.md](incident-playbook.md) |
| What environment variables exist, where they live, how to rotate one | [env-var-inventory.md](env-var-inventory.md) |
| Not burning the Vercel Hobby quota | [vercel-quota-conservation.md](vercel-quota-conservation.md) |

Related, owned by other lanes — cross-reference only, do not edit from ops work:

- `docs/end-to-end-unison-test.md` — signed-in production proof script.
- The end-to-end final-run checklist (PR #99) — final proof before outreach.

## Hard rules that apply to every runbook

1. **Production, not preview.** A preview deployment succeeding is a
   pre-merge check only. Done means scopeiron.ca serves the intended commit
   and signed-in proof passes there.
2. **$0 guardrail.** No paid plan, add-on, or domain without Kyle's explicit
   approval. Vercel Pro ($20) is **not** approved.
3. **No secrets in docs, scripts, commits, or chat.** Environment variables
   are referred to by NAME only (see the inventory). Never paste a value.
4. **No personal contact details anywhere.** Public support is
   support@scopeiron.ca. Faceless, asynchronous, self-serve — no phone or
   video support offers.
5. **Scripts are read-only / dry-run by default.** Anything that writes
   needs an explicit flag naming the target. The ops scripts in `scripts/`
   (`ops-checkpoint-manifest.mjs`, `ops-env-inventory-check.mjs`) never touch
   the network, the production database, Stripe, or email.
6. **No history rewrites as routine.** No force-push, no resetting
   `release/v1`, no weakening branch protection. Rollback is a revert PR or
   a Vercel deployment promotion (see the deploy runbook).
7. **Kyle's locked backups are untouched.** `C:\ScopeIron-Locked\` on Kyle's
   laptop is his archive. Ops work creates new checkpoints; it never edits,
   moves, or deletes his.

## Read-only checks you can run any time

```sh
# Where are we? Git tip, branch, dirty count, ops-doc checksums, verdict.
# Offline, git-only, writes nothing.
node scripts/ops-checkpoint-manifest.mjs

# Same, machine-readable, and fail if the tip is not what you expect:
node scripts/ops-checkpoint-manifest.mjs --json --expected-tip acb856d

# Does the env-var inventory still cover every name the code requires?
node scripts/ops-env-inventory-check.mjs
```

Writing a manifest to disk is the only write either script can do, and only
when told exactly where:

```sh
node scripts/ops-checkpoint-manifest.mjs --write checkpoint-manifest.json
# refuses to overwrite an existing file unless --force is also given
```

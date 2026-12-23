# Backup, checkpoint & restore rehearsal

A backup that has never been restored is a hope, not a backup. This runbook
covers three separate things that are often confused:

1. **Code checkpoint** — git bundle + zip + checksums. Cheap, do it at every
   proven milestone.
2. **Database backup** — Supabase. Plan-dependent; see the gap note in §2.
3. **Restore rehearsal** — proving 1 and 2 actually come back, on a copy,
   never on production.

Kyle's existing archive `C:\ScopeIron-Locked\` (bundle + zip) is his and is
not touched by ops work. New checkpoints are handed to Kyle to file there,
or filed only with his explicit go-ahead. When Kyle confirms a milestone
complete and working on scopeiron.ca, that checkpoint is locked unalterable:
never edited, re-zipped, or "tidied" afterwards.

## 1. Code checkpoint (every proven milestone)

Run from a clean checkout of the proven commit (working tree clean —
`scripts/ops-checkpoint-manifest.mjs` reports the dirty count; a dirty
checkpoint is not a checkpoint).

```sh
SHA=$(git rev-parse --short HEAD)
DATE=$(date +%F)                       # e.g. 2026-12-20
NAME="scope-iron-checkpoint-${DATE}-${SHA}"

# 1. Manifest: tip, branch, dirty count, ops-doc checksums, verdict.
#    Read-only until --write names the file; refuses to overwrite.
node scripts/ops-checkpoint-manifest.mjs --json \
  --expected-tip "$SHA" --write "${NAME}-manifest.json"

# 2. Git bundle: full history, restorable without GitHub.
git bundle create "${NAME}.bundle" --all
git bundle verify "${NAME}.bundle"

# 3. Zip of the tree at that commit (no .git, no node_modules, no .env*).
git archive --format=zip -o "${NAME}.zip" HEAD

# 4. Checksums, recorded next to the artifacts.
sha256sum "${NAME}.bundle" "${NAME}.zip" "${NAME}-manifest.json" \
  > "${NAME}-SHA256SUMS.txt"
cat "${NAME}-SHA256SUMS.txt"
```

Rules:

- `git archive` exports tracked files only, which keeps `.env.local` and
  `node_modules` out. Before handing a zip to anyone, list it
  (`unzip -l`) and confirm no `.env*` (other than `.env.example`), no
  prospect/customer lists, and no proof-data exports snuck in as tracked
  files. If one did, stop — that is a repo-hygiene incident, not a backup
  detail. (Known open item: contact/prospect lists were pushed to the public
  repo historically; history cleanup / repo privacy needs Kyle's separate
  approval. Do not rewrite history or force-push as part of checkpointing.)
- Keep at least two copies in different places (e.g. Kyle's
  `C:\ScopeIron-Locked\` + one other location Kyle chooses). A bundle only
  on the same laptop as the working copy is one disk failure from gone.
- Name checkpoints by date + short SHA, always. "final", "final2", and
  "latest" are banned words.

## 2. Database backup (Supabase)

**Gap needing Kyle:** the Supabase project's plan and its backup retention /
point-in-time-recovery (PITR) status are not recorded in the repo and were
not verified when this was written. Do not assume daily backups or PITR
exist. First action, once, with Kyle: open the Supabase dashboard together
and record (in this file, names/dates only — no project ref secrets, no
connection strings) what the plan actually provides.

Dashboard steps (Kyle, or with Kyle present — these need his login):

1. Supabase dashboard → the Scope Iron project → **Database → Backups**.
2. Note: plan name, backup schedule shown, retention shown, whether PITR is
   enabled, timestamp of the most recent successful backup.
3. If a manual backup / download is offered on the plan, take one before
   any risky migration or data cleanup, and file it with the checkpoint
   (§1) with its own SHA-256.
4. **Storage** is separate from the database: buckets holding uploads
   (photos, documents, signatures) are not inside a database backup.
   Record bucket names and whether they are backed up anywhere; if not,
   that is a known gap to close before customer data depends on it.
5. Auth users live in the same Postgres database, but a restore to a new
   project still needs auth settings (site URL, redirect URLs, email
   templates/SMTP via Brevo) re-entered — list them in the checkpoint
   manifest notes, values never.

Hard rules:

- No `pg_dump` / `psql` against production from a script, and never with a
  connection string pasted into chat, docs, or a commit. If a logical dump
  is ever needed, Kyle approves it explicitly, the credential comes from
  the dashboard into a local env var only, and the dump is treated as
  customer data (encrypted at rest, never committed).
- No restore into the production project to "test" it. Ever. §3 is the test.
- Before the pre-outreach proof-data wipe (signed/locked records included),
  a verified backup + rehearsal (§3) is a precondition, and the wipe itself
  is scoped, backed-up, and followed by dashboard-zero verification.

## 3. Restore rehearsal (on a copy)

Rehearse at least: after the first checkpoint under this runbook, before
outreach/sending to people, and before any destructive migration or wipe.

### 3.1 Code

```sh
# Clone from the bundle alone — no GitHub, no network.
git clone "${NAME}.bundle" rehearsal-checkout
cd rehearsal-checkout
git log --oneline -1            # must show the checkpoint SHA
sha256sum -c "../${NAME}-SHA256SUMS.txt"   # from the artifact directory
node scripts/ops-checkpoint-manifest.mjs --expected-tip <checkpoint-sha>
```

PASS = clone succeeds, tip matches, checksums verify, manifest verdict is
READY. Then delete the rehearsal checkout.

### 3.2 Database

1. Create a **separate** Supabase project (free tier) or local Supabase —
   never the production project. $0 guardrail: if a rehearsal would need a
   paid plan, stop and ask Kyle.
2. Restore the backup/dump into the copy using the dashboard restore flow
   for that copy, or the SQL editor / CLI against the copy only.
3. Verify on the copy: table list matches production's schema, row counts
   on core tables (companies, clients, projects, estimates, invoices) are
   plausible for the backup timestamp, RLS is enabled, and a test sign-in
   works if auth data was included.
4. Point a **local** dev build at the copy (env vars by name from
   [env-var-inventory.md](env-var-inventory.md), values entered locally
   only) and click through dashboard → estimate → invoice. Do not point
   scopeiron.ca or a Vercel production deployment at the copy.
5. Record: backup timestamp restored, rehearsal date, result, gaps found.
   Delete the rehearsal project when done so customer data does not linger
   in a forgotten copy.

FAIL at any step = the backup does not count. Fix the backup procedure and
re-rehearse before relying on it for a migration, wipe, or launch.

## 4. Config that is not in git (inventory, don't copy values)

A full rebuild needs these re-created by hand; keep the list current in the
checkpoint notes, names only:

- Vercel project settings: production branch `release/v1`, domains
  scopeiron.ca / www, env vars ([env-var-inventory.md](env-var-inventory.md)),
  cron from `vercel.json` (`/api/cron/daily`).
- Cloudflare: DNS records for scopeiron.ca (export/screenshot the record
  list; scopeiron.com 308-redirects to scopeiron.ca).
- Supabase: auth site/redirect URLs, Brevo SMTP settings, storage buckets,
  RLS policies (in migrations), backup plan (§2 gap).
- Stripe: product/price (price ID is an env var NAME), webhook endpoint
  pointing at scopeiron.ca, tax settings as configured by Kyle.
- Brevo: sender/domain authentication (SPF/DKIM in Cloudflare DNS),
  templates if any.
- n8n: workflows (export JSON into the checkpoint if Kyle approves — check
  exports for embedded credentials first; if in doubt, names/screenshots
  only).
- Sentry: project + DSN (env var name), alert rules.

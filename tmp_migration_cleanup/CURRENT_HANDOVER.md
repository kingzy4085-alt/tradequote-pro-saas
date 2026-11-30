# CURRENT HANDOVER — SCOPEIRON / TRADEQUOTE PRO

## Purpose
This is the current coding handover for Claude Code. It supersedes the older COPILOT_HANDOFF.md where the newer Copilot history provides later evidence.

## Start here
Primary launch worktree used in the newest Copilot session:
C:\\Users\\kylei\\quoteiron-pro-launch

Earlier reconciliation workspace still exists:
C:\\Users\\kylei\\scopeiron-pro-reconcile

Before modifying anything, verify the actual current workspace, branch/HEAD, status, Vercel project link, and Supabase link. Do not assume an older workspace remains authoritative.

## Confirmed hardened baseline before the newest Vendors regression
The later Copilot launch handoff recorded:
- branch: fix/production-dashboard-compat
- hardened HEAD at that point: 386da02 (full 386da020a7f4859c64ddf15d9ac842feb931de7a)
- Production Supabase migrations aligned through 20261124070500
- recent hardening commits:
  - 733d4f3 Restore production job cost rollup compatibility
  - f48611a Repair production UUID workflow compatibility
  - 386da02 Fix production portal company shape
- full suite: 60/60 files, 2,438/2,438 tests passed
- final Next.js production build and TypeScript validation passed
- auth/password recovery focused tests: 95/95 passed
- Stripe/billing focused tests: 159/159 passed
- active email/automation tests: 347/347 passed
- core sellable workflow tests: 375/375 passed
- production smoke had passed for /api/health, /welcome, /login, /reset-password, /pricing, signed-out /job-costing redirect, and signed-out /api/job-costing 401
- logical Production backups had been created outside the repository at C:\\Users\\kylei\\TradeQuoteBackups\\2026-11-24\\
- PITR was not enabled; Supabase Storage objects still required a separate backup strategy

Do NOT restart the old broad database-reconciliation project unless new evidence requires it. The main hardening phase had already been completed before the newest Vendors regression appeared.

## Production deployment provenance discovered later
The Production deployment behind scopeiron.ca was inspected and at that moment reported Git SHA:
f0b96470358118e9a116ac87d3921b82eb461dd0
branch: release/v1

The hardened 386da02 line was confirmed to descend from f0b9647, with subsequent commits including:
7b704f4 -> 126979e -> 7adda51 -> 0bba070 -> 9f93cc7 -> 733d4f3 -> f48611a -> 386da02

Do not infer that the latest hardened HEAD is deployed. Verify deployment SHA before release actions.

## Correct Production services / identifiers
The newest Copilot investigation determined the correct Vercel project for scopeiron.ca is:
quoteiron-pro

Do not use quoteiron-pro-saas for Production logs merely because the GitHub repository uses a similar name.

The Production Supabase project reference recovered from Vercel Production configuration was:
bdnyqiojevpgvfdeqpmb
Project label observed: ScopeIron-Pro (East US / North Virginia)

Another Supabase project was visible to the login:
zwzqwhprncttcijrstqg — ScopeIron-Pro-Secure (Canada Central)

Do not assume the Canada project is Production. The Production configuration investigation identified bdnyqiojevpgvfdeqpmb.

The launch worktree was subsequently linked with:
supabase link --project-ref bdnyqiojevpgvfdeqpmb

Verify current link state before any database command that can mutate the remote project.

## Newest active regression: Vendors
The newest Copilot session found a real Production failure on:
/api/modules/vendors

Observed request:
HTTP 500 on scopeiron.ca/api/modules/vendors

Correct Vercel runtime logs for project quoteiron-pro reported:
Postgres error 42703
column vendors.updated_at does not exist

This is the current active compatibility issue unless later local evidence shows it has already been resolved.

A Production schema dump was inspected and showed a legacy Vendors table containing legacy/generic fields such as id, created_at, name/title/status/description/notes and company_id. The canonical application contract expects updated_at and other canonical Vendors fields.

## Current Vendors migration being authored
A new migration was created in the launch worktree:
supabase/migrations/20261124191810_reconcile_production_vendors.sql

The latest Copilot work was replacing that migration with a compatibility-safe version. The intended design was:
- transaction wrapped
- lock_timeout 5s
- statement_timeout 60s
- additive only
- preserve legacy columns
- add canonical Vendors columns with IF NOT EXISTS
- backfill canonical fields without overwriting populated canonical values
- use to_jsonb(v)->>'legacyColumn' to read optional legacy camelCase columns so a clean canonical replay does not fail merely because a legacy column is absent
- restore/update updated_at behaviour only in a replay-safe manner

Legacy Vendors names specifically discussed as compatibility inputs included:
- vendorName
- name
- description
- tradeCategory
- contactPerson
- insuranceExpiry

Canonical Vendors fields discussed included:
- created_by
- updated_at
- trade_category
- contact_person
- insurance_expiry
- wcb_clearance_expiry

Do NOT assume the migration is complete or applied. Inspect the actual file first.

## Newest test context
The latest Copilot session showed the broader Vitest suite running with many tests passing, including the module registry and trial-email tests. Do not claim the new Vendors migration is validated until the actual current test command/result is checked.

There was also a mistaken attempt to paste TypeScript (`const files = readdirSync(MIGRATIONS_DIR);`) directly into PowerShell. Do not repeat that. TypeScript belongs in source/test files or node execution, not directly at the PowerShell prompt.

## Immediate Claude Code objective
Finish the Vendors compatibility fix safely and quickly, then return to launch completion.

### First actions — READ ONLY
1. cd C:\\Users\\kylei\\quoteiron-pro-launch
2. git rev-parse HEAD
3. git branch --show-current
4. git status --short
5. git diff --check
6. inspect supabase/migrations/20261124191810_reconcile_production_vendors.sql in full
7. inspect .vercel/project.json if present
8. inspect current Supabase link/project reference without changing it
9. check migration list against the linked Production project read-only

### Then validate locally
- Run the migration replay/database test path already used by this repository.
- Run focused Vendors/module tests.
- Run typecheck.
- Run the relevant production build/tests if the migration changes application contract assumptions.
- Confirm a clean migration replay from the repository's migration chain.

### Before any Production mutation
- Confirm the linked Supabase project is bdnyqiojevpgvfdeqpmb.
- Confirm the migration diff contains no unintended destructive changes.
- Confirm git diff only contains intentional changes.
- Confirm an adequate Production backup/recovery point exists.
- Do not touch zwzqwhprncttcijrstqg unless explicitly required.

### After a vetted Production migration
- Exercise /vendors and /api/modules/vendors.
- Inspect Vercel runtime logs on project quoteiron-pro.
- Require the prior 42703 vendors.updated_at error to disappear.
- Check for the next concrete Vendors schema/permission error instead of guessing.
- Re-run launch smoke and focused workflow tests.

## Repository safety
Never casually run:
- git reset --hard
- git clean
- git add .
- destructive mass DROP schema changes
- generated schema-diff SQL without manual review
- a remote database push solely to make schema diff output disappear

Preserve existing untracked recovery artefacts unless deliberately classified and cleaned later.

## Deployment safety
Before release/deploy decisions, verify:
- exact Vercel project is quoteiron-pro
- exact deployment SHA behind scopeiron.ca
- whether hardened HEAD is actually deployed
- correct Production Supabase project reference

Do not infer deployment state from branch names alone.

## Remaining launch work once Vendors is green
1. Re-run Production smoke across the core sellable workflow.
2. Check Production runtime logs for fresh database errors.
3. Confirm no other generic module is missing canonical columns such as updated_at.
4. Validate auth/password recovery, billing/Stripe, email/automation, client portal, estimate/proposal/project workflow, job costing, timecards, invoices/payments, alerts/calendar, files/attachments and role/RLS isolation.
5. Re-run full test suite and production build once final code/migration changes settle.
6. Confirm Vercel environment configuration and deployment provenance.
7. Verify Production logical backup remains current enough for the migration/release.
8. Establish the missing Supabase Storage backup strategy.
9. Decide whether PITR needs to be enabled before public launch.
10. Keep the pre-launch brand rename requirement in mind: ScopeIron must be renamed before launch. Use a replaceable brand placeholder in new launch/marketing assets until the final name is chosen.

## Release readiness definition
Do not call the app finished merely because build/tests pass. Require:
- no fresh Production database/runtime errors during smoke
- core CRUD/workflows function against Production data
- tenant/RLS and privilege boundaries remain correct
- auth recovery works
- Stripe/billing works
- automation/email works
- core estimate -> proposal -> project -> job costing -> invoice/payment path works
- Vendors is repaired
- Production deployment points to the intended hardened release
- migrations replay cleanly
- backup/recovery strategy is adequate
- final brand name is resolved before launch

## Claude Code operating style
Move quickly but verify every irreversible boundary. Prefer one focused change, immediate diff/status review, targeted tests, then broader validation. Do not redo already-completed hardening unless fresh evidence demonstrates a regression.

## The next thing to solve
Inspect and finish `supabase/migrations/20261124191810_reconcile_production_vendors.sql` and prove it replays safely. The last confirmed Production symptom was `column vendors.updated_at does not exist` on `/api/modules/vendors`.

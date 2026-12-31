# ScopeIron - Claude Code Operating Contract and Launch Handoff

## Mission

Take ScopeIron from its current working Production state to a safely sellable v1 as quickly as possible **without destabilising Production, rewriting working subsystems, destroying investigation evidence, or taking speculative/destructive actions**.

The priority is launch-blocker removal and verification, not feature expansion.

## Authoritative workspace

Primary working repository:

`C:\Users\kylei\scopeiron-pro-reconcile`

Current branch observed during the Production repair:

`fix/production-dashboard-compat`

Do not silently switch repositories, branches, Supabase projects, Vercel projects, or environments. Always report the current repo/branch/environment before any release-affecting operation.

## Current verified Production state

As of the handoff preceding the 3 p.m. Claude Code session:

- Production site: `tradequotepro.vercel.app`.
- Production authentication has been exercised successfully with a real signed-in browser session.
- Authenticated `/dashboard`, `/`, `/job-costing`, and `/projects` returned HTTP 200 with no known application/database error text.
- Direct authenticated `GET /api/job-costing` returned HTTP 200, `application/json`, body `{"data":[]}`, and PASS.
- Public `/api/health` returned HTTP 200 with `{"status":"ok"}`.
- Public/signed-out GET API scan found no HTTP 500 responses; protected endpoints returned authentication errors as expected.
- Protected UI routes redirect signed-out users to `/login`.
- Production security headers observed: HSTS, CSP with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and strict-origin referrer policy.
- Production migration `20261124054815_restore_production_job_cost_rollup.sql` has been deployed successfully.
- `supabase migration list --linked` showed Local and Remote aligned through `20261124054815`.
- Live `public.job_cost_rollup(uuid)` was verified in Production: returns jsonb, STABLE, SECURITY DEFINER, empty search_path, anon cannot execute, authenticated and service_role can execute, and body uses `project_expenses`.
- Live `public.recalc_job_costing(uuid)` was verified: SECURITY DEFINER, empty search_path, anon cannot execute, authenticated cannot execute directly, service_role can execute.
- The Production-specific migration was first executed successfully against a disposable Production-shaped local database and then replayed successfully to prove idempotency.
- Canonical local clean migration replay succeeded after the new conditional migration.
- Focused Job Cost/Integration/Money regression suite passed 174/174 after the final migration.
- The full canonical suite had previously returned to the known-good 2,438/2,438 baseline after removal of a bad experimental Job Costing restoration. Re-run the full suite before final release decisions.

## Critical schema reality - DO NOT NORMALISE BLINDLY

Production and canonical local are not identical.

Estimate identities, checked read-only on Production on 2026-12-31:

- `public.estimates.id`, `public.estimate_items.id`, `public.estimate_items.estimate_id`, `public.proposals.estimate_id` and `public.projects.estimate_id` are all `uuid`, the same as canonical local.
- They were `bigint` until `20261217100200_estimate_uuid_ids.sql` was deployed on Production. Older documents, comments and reports that call them bigint describe the time before it.

**Do not convert, retype, drop or recreate these identifiers or tables, or force Production to match canonical local, merely because a diff exists.** Any further identity migration requires an explicit, separately reviewed data-migration plan, backup/rollback plan, compatibility plan, and Production-shaped test.

Production also contains a separate, older UUID estimate system using `estimate_headers` / `estimate_lines` (and `proposal_headers` / `proposal_lines`). The app does not use it. On 2026-12-31 it held only the owner's own test drafts. Do not conflate it with `public.estimates` / `public.estimate_items`, and do not delete it without explicit approval.

Production had drifted from canonical local in access rules, record links, alert rules and safety locks. `20261231200000_production_access_and_links.sql` and `20261231200302_production_alerts_and_locks.sql` brought those back on 2026-12-31. Other differences remain (column types and lengths, older tables and functions), so inspect Production read-only before relying on local structure.

## Known bad approach - NEVER REVIVE

Do not recreate or revive:

`20261124040909_restore_job_costing_subsystem.sql`

That experimental approach attempted to replace/compatibilise the Job Costing subsystem and triggered large cascading failures. It was deliberately removed. The eventual safe repair was a narrow Production-only conditional RPC migration instead.

Do not respond to Production drift by rewriting canonical subsystems that are already covered by tests.

## Deployed migration that MUST remain in repository history

`supabase/migrations/20261124054815_restore_production_job_cost_rollup.sql`

Production already records this migration. It must not be deleted, renamed, silently rewritten, or omitted from the eventual commit history.

At the latest status check it was untracked locally, so preserving it under Git control is a high priority after review.

## Repository safety rules - NON-NEGOTIABLE

### Forbidden destructive Git/file actions

Do not run unless the user explicitly instructs it after reviewing exact targets:

- `git reset --hard`
- `git clean` of any kind
- `git checkout -- .`
- `git restore .`
- bulk deletion of untracked files
- force push
- history rewriting/rebase of shared/release branches

Do not use:

- `git add .`
- `git add -A`

Stage only explicitly reviewed files by exact path.

Before any commit:

1. `git status --short`
2. inspect exact diffs
3. state exactly which files will be staged
4. verify no secrets/temp state/diagnostics are included unintentionally
5. stage exact paths only
6. show staged diff
7. commit only after the intended set is clear

The working tree contains many untracked investigation artefacts. Do not assume they are junk. Do not clean them automatically.

## Production safety rules - NON-NEGOTIABLE

1. Read-only inspection is the default.
2. Never run a Production-writing command because a diff “looks obvious”.
3. Never run `supabase db push --linked` without an immediately preceding reviewed `--dry-run`.
4. The dry-run migration list must contain only migrations expected for that deployment.
5. Production-specific conditional migration branches must be executed against a disposable Production-shaped database before deployment. A local canonical no-op test is insufficient.
6. Do not modify already-applied migration files to retroactively change Production behaviour. Add a new forward migration when another Production change is required.
7. Do not alter/drop/retype Production primary keys or identifier columns without a dedicated migration plan and explicit approval.
8. Do not DROP tables/columns/functions/triggers/policies/constraints based solely on schema diff output.
9. Do not apply generated schema diffs directly to Production.
10. Never expose secrets, database passwords, service-role keys, auth tokens, cookies, Playwright auth state, `.env` contents, or Vercel/Supabase secrets in logs or commits.
11. Do not change Supabase project linkage, Vercel Production branch/domain, or environment bindings without explicit verification and approval.

## Database/security guardrails

- Treat RLS, grants, SECURITY DEFINER functions, search_path, tenant isolation, subscription gating, and role/rank rules as security boundaries.
- Preserve hardened `SET search_path = ''` contracts on SECURITY DEFINER functions unless a tested reason says otherwise.
- Before changing function grants, inspect existing grants and callers/triggers.
- Before changing RLS, add/execute tests for wrong role, other tenant, lapsed subscription, direct SQL bypass, and service-role expectations where applicable.
- Do not grant anon/authenticated execution merely to make a UI error disappear.
- Do not weaken tenant checks to repair legacy data.
- If the first setup/database error causes dozens of downstream test failures, diagnose the first root error before editing multiple components.

## Testing contract

For every meaningful change:

1. Run the smallest relevant focused tests first.
2. Fix the first root failure rather than chasing downstream cascades.
3. Run broader integration/security tests after focused tests pass.
4. Before launch/release, run `npm test` and preserve the summary.
5. Any database migration must pass clean replay (`supabase db reset`) where applicable.
6. Production-specific migrations must be exercised against the Production-shaped disposable database/snapshot when schema drift affects execution.
7. After deployment, perform read-only live verification, then authenticated smoke tests if the change affects signed-in paths.

Known useful focused regression set for Job Costing:

`npx vitest run tests/jobcost.test.ts tests/jobcost.verify.test.ts tests/integration.test.ts tests/review.money.test.ts`

The final version passed 174/174.

## Temporary diagnostics and tools

Current working tree has various untracked diagnostic/recovery artefacts, including schema diffs, review outputs, Production schema dump(s), repair quarantine content, and temporary Playwright smoke scripts.

Examples seen in status include:

- `COPILOT_HANDOFF.md`
- `REMOTE-SCHEMA-FULL-DIFF.sql`
- `canonical-vs-production.sql`
- `clean-schema-diff.sql`
- `production-schema-drift.sql`
- `production-public-schema.sql`
- `production-auth-smoke.cjs`
- `production-job-cost-direct.cjs`
- `supabase/repair-quarantine/`

Do not commit or delete these in bulk. Classify them intentionally as:

- required source/history
- useful diagnostic evidence to retain outside commit
- temporary test tooling
- safe-to-delete only after explicit review

## Temporary Playwright setup

Authenticated Production smoke testing used a disposable Playwright installation outside the repo under the Windows temp directory. Do not add Playwright to application dependencies only for this smoke test unless the team deliberately chooses to make E2E testing permanent.

## Ranked launch queue

### P0 - Before allowing agents to make broad changes

1. **Preserve deployed migration under Git control**
   - Review `supabase/migrations/20261124054815_restore_production_job_cost_rollup.sql` exactly.
   - Confirm it matches the deployed/verified version.
   - Stage only this migration when ready.
   - Do not bulk-stage other untracked artefacts.

2. **Run final full regression**
   - Run `npm test`.
   - Target: restore/confirm 2,438/2,438 passed, 0 failed.
   - If it fails, diagnose the first root failure before making changes.

3. **Snapshot current release evidence**
   - Record branch, commit SHA, migration list, test summary, and Production smoke-test results in the handoff notes.

### P1 - Must pass before first paying customers

4. **Production security audit - READ ONLY FIRST**
   - Audit RLS on exposed tables.
   - Audit anon/authenticated grants.
   - Audit SECURITY DEFINER functions and pinned search_path.
   - Audit tenant isolation and role/rank access.
   - Review Supabase Security Advisor findings.
   - Do not remediate until findings are ranked and verified.

5. **Authentication and recovery audit**
   - Login.
   - Logout/session expiration.
   - Password reset email flow.
   - Recovery redirect/update-password flow.
   - Invalid/expired link behaviour.
   - Confirm email confirmation policy and intended social-provider behaviour.
   - Avoid introducing recovery-link handling that is vulnerable to email-link prefetch/scanning.

6. **Stripe/subscription end-to-end validation**
   - Checkout path.
   - Webhook handling/idempotency.
   - Subscription activation and cancellation.
   - Lapsed/read-only behaviour.
   - Billing portal.
   - Verify Production secrets/config without printing secret values.

7. **Production environment configuration audit**
   - Verify required Vercel Production variables exist and point at the intended Production services.
   - Never print secret values.
   - Verify site URL/domain/redirect configuration.

8. **Transactional email/SMTP readiness**
   - Verify Production auth emails are deliverable.
   - Verify proposal/customer emails if applicable.
   - Confirm sender identity/domain expectations.

9. **Backup and recovery readiness**
   - Establish current Supabase backup/PITR capability for the actual plan.
   - Document recovery procedure.
   - Do not claim recovery readiness without a verified restore path.

### P2 - Important before broader launch

10. **Performance/index audit**
    - Review common query patterns and indexes.
    - Use read-only performance evidence first.
    - Investigate hot/slow queries before adding speculative indexes.

11. **Controlled load test**
    - Prefer staging/isolated environment.
    - Test realistic first-customer concurrency, not destructive stress against live Production.

12. **End-to-end sellable workflow walkthrough**
    Validate the workflows a contractor actually pays for, including as applicable:
    - onboarding/company setup
    - client/customer creation
    - estimating/quote creation
    - proposal send/share/accept/decline
    - project creation
    - Job Costing
    - timecards
    - change orders
    - invoices/draws/payments
    - attachments/photos
    - safety records
    - exports
    - account closure/data export

13. **Usability polish only for launch blockers**
    - Broken buttons, dead ends, misleading copy, severe mobile/layout problems, or workflows that users cannot complete.
    - Do not expand scope into “nice to have” features until launch gates pass.

### P3 - After controlled launch

14. Nonessential features and polish.
15. Broader automation/AI enhancements.
16. Larger-scale performance optimisation based on real telemetry.

## Agent operating model

Agents may work in parallel only on tasks with clearly separated files/domains and no shared migration/Production state.

Recommended parallel tracks after P0:

- Agent A: read-only Supabase security/RLS/grant audit
- Agent B: auth/recovery and transactional email verification
- Agent C: Stripe/subscription validation
- Agent D: frontend sellable-workflow/usability audit
- Agent E: performance/index read-only audit

**Only one agent at a time may own database migration authoring/deployment.** No two agents may independently create or push migrations against the same Production project.

Agents must report:

- evidence inspected
- files changed
- tests run
- risks discovered
- whether Production was touched
- exact next recommended action

Agents must not silently “fix everything they notice”. Findings should be ranked first.

## Definition of sellable v1

ScopeIron is ready for controlled paying customers when:

- full regression is green;
- launch-critical authenticated workflows complete in Production;
- security/RLS/grant audit has no unresolved critical/high exposure finding;
- auth recovery works reliably;
- subscription/payment lifecycle works in Production/test-mode as intended;
- required Production configuration is verified without secret leakage;
- transactional auth email is deliverable;
- backup/recovery capability is known and documented;
- no known launch-blocking 5xx/data-loss/cross-tenant/security issue remains;
- repository and deployed migrations describe the actual Production state.

## Stop conditions

Stop and ask for review before proceeding if any of the following occurs:

- a proposed command drops/retypes/deletes Production data/schema;
- dry-run contains an unexpected migration;
- Local and Remote migration history diverge unexpectedly;
- a change would alter, retype or drop a Production primary key or identifier column, estimate identities included;
- a change would weaken RLS/grants/role checks;
- tests show a broad cascade after one setup/database error;
- a secret appears in output or a file intended for commit;
- the agent is unsure which Supabase/Vercel project/environment is targeted;
- Production verification disagrees with assumptions from local code.

## First commands for the 3 p.m. session

Start read-only:

```powershell
git status --short
git branch --show-current
git rev-parse HEAD
supabase migration list --linked
```

Then run the full regression:

```powershell
npm test
```

Do not clean, reset, bulk-stage, push migrations, or modify Production during startup/orientation.

## Final instruction to Claude Code

**Optimise for a safe sellable release, not maximum code churn. Preserve everything that is working. Prove a defect before fixing it. Prefer the smallest reversible change. Test locally and against the relevant Production-shaped environment before deployment. Never let an autonomous agent make an irreversible Production decision.**

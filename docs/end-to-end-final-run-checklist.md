# Final full run + merge/deploy/proof sequence

For the day every module is maximum-built and the Vercel rate limit has reset.
Kyle's rule stands until then: affected tests per change only; the complete
suite runs **once**, when all modules are maximum complete. Nothing here sends
email, enables outreach, charges a card, or writes to the production database
outside the signed-in proof script's own `E2E ` test records.

## 0. Preconditions (check, don't assume)

- [ ] Maximum-potential checklist: every module checked, or each unchecked
      item named as a blocker with an owner. No silent gaps.
- [ ] Vercel rate limit reset confirmed (a deployment can be created), and
      production still on the last proven commit before merges start.
- [ ] Open PR list re-read live. Known at writing: #84, #89, #91, #93, #94
      plus the all-day lanes. Any PR not on the list gets read before merging,
      not merged on faith.
- [ ] No PR touches another lane's partition unexpectedly; conflicts resolved
      in the PR branch, never by force-pushing `release/v1` or weakening
      branch protection.

## 1. Batch merges (one production deploy, not one per PR)

Merge into `release/v1` in dependency order, smallest blast radius first,
re-checking each PR is green and conflict-free immediately before its merge:

1. [ ] Tests/docs-only PRs first (this lane included) — they cannot break prod.
2. [ ] #84, #89, #91, #93, #94 in the order their authors declare safe;
       if two touch the same files, merge one, update the other from
       `release/v1`, re-run its affected tests, then merge.
3. [ ] Remaining all-day lane PRs the same way.
4. [ ] After the last merge: record the `release/v1` tip SHA. That SHA is
       the only candidate for production. Preview deployments are a
       pre-merge check only, never proof.

If a merge introduces a migration: it applies through the normal production
migration path only after Kyle's explicit go for that migration. No
hand-applied SQL, no production DB writes from an agent shell.

## 2. Final complete test run (once, on the merged tip)

Run on a clean checkout of the recorded tip, dependencies from the lockfile:

```bash
npm ci
npm run typecheck
npm test                      # vitest run — the complete suite, once
npm run db:check
```

Expected counts (fill from the actual run; do not backfill from memory):

| Check | Expected | Actual |
| --- | --- | --- |
| Test files | ___ (107 + new lane files at writing) | |
| Tests passed | ___ | |
| Tests failed / skipped | 0 / 0 unless each is named below | |
| Typecheck | clean | |
| db:check | clean | |

Known slow/flaky risks, already mitigated in tests (do not "fix" by deleting
or skipping):

- `tests/registry-sync.test.ts` boots PGlite three times and replays every
  migration (~41s for the file alone under load; single tests ~12s). It now
  carries explicit 120s timeouts, same as `tests/jobcost.test.ts`. Under the
  old defaults (10s hook / 5s test) it timed out when many database-booting
  files ran in parallel.
- `tests/outreach-growth.test.ts` "the SQL in the README applies the same
  filters" boots a fresh PGlite inside the test (~13s under load). It now
  carries an explicit 120s timeout for the same reason.
- 38 test files boot an embedded database. On a small machine the full run
  is CPU-bound; if it times out wholesale rather than failing an assertion,
  re-run once with fewer workers (`npx vitest run --maxWorkers=2`) and record
  that in the table — a timeout under load is not a product failure, and a
  green run at lower parallelism is still the complete suite.
- Any other failure: stop. Fix on a branch, affected tests, merge, and the
  complete suite runs again on the new tip. The final run is only "final"
  on the exact SHA that ships.

Local end-to-end (optional, needs the local Supabase stack + local app;
refuses any non-local address, sends nothing real):

```bash
npm run build && npm run start -- -p 3200   # .env.local -> local stack
npm run e2e:local
```

## 3. One production deploy

- [ ] Deploy the recorded `release/v1` tip to production on scopeiron.ca
      (one deploy for the whole batch).
- [ ] Confirm the deployed commit SHA on Vercel matches the tested tip.
      If it doesn't, stop: what was tested is not what shipped.
- [ ] Signed-out smoke: `/`, `/pricing`, `/legal/terms`, `/legal/privacy`
      load; $299 CAD/month, 7-day trial, no card, no "plus tax",
      support@scopeiron.ca, four trades, SK/AB line.

## 4. Signed-in proof batches (scopeiron.ca, owner account)

Run `docs/end-to-end-unison-test.md` (23 steps) in batches, screenshot after
each batch, record PASS/FAIL with the actual figure seen:

1. [ ] Batch A — landing/signup + calculator -> estimate -> proposal (steps 0-8)
2. [ ] Batch B — project/client -> change order -> draw -> invoice/receivable
       -> job costing (steps 9-14). The unison figures: contract = estimate
       pre-tax, revised = contract + approved CO price, job-costing budget
       includes the CO cost row (not $0), billed = draws to date.
3. [ ] Batch C — crew schedule/timecards/safety/calendar (steps 15-17),
       desktop + phone width.
4. [ ] Batch D — controls/resources + AI assistant (steps 18-22).
5. [ ] Wipe all proof/test data from Kyle's company after final signed-in
       proof and before any outreach/sending (signed/locked records need the
       scoped, backed-up cleanup, then dashboard-zero verification). No
       personal email or phone number in any proof record, email, or page.
6. [ ] Batch E — outreach readiness, read-only (step 23): `OUTREACH_ENABLED`
       and `sending_enabled` stay off; seed dry run only. A real seed to
       Kyle's own inboxes runs only on his explicit approval of that exact
       step, after the 30-day own-inbox seed-proof gate in the outreach
       engine is satisfied — never as part of this checklist by default.

Automated pre-proof (runs anywhere, offline, deterministic):
`npx vitest run tests/unison-money-crew.test.ts` pins the same money and
crew chains at unit/integration level before anyone touches production.

## 5. Sign-off

- [ ] Unison sign-off table filled (date, commit/deploy, tester, steps /23).
- [ ] Verification + maximum-potential checklists updated from proof, not
      from merge state. Kyle's own complete-build checklist is his alone.
- [ ] Checkpoint: tag/bundle the shipped tip; Kyle-confirmed items locked
      per his `C:\ScopeIron-Locked` rule.
- [ ] Failures filed as blockers with step + figure seen before anyone calls
      the build selling-ready.

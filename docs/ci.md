# CI and test-suite health

Audit of `release/v1` @ `acb856d` (2026-12-20, Lane AF). Config only — no test
was weakened, skipped, or removed, and the required check names (`verify`,
`secrets`) are unchanged.

## Suite shape (static inventory)

- 107 test files, ~30.5k lines under `tests/`.
- 35 files import `tests/helpers/db.ts` and boot PGlite: **83 `bootDb` calls**,
  each replaying all 54 migrations in `supabase/migrations/`. This is the
  suite's cost centre; everything else is comparatively cheap.
- 40 files use `tests/helpers/fake-supabase.ts` (no DB boot).
- No `.only`/`.skip`/`xit`/`xdescribe` anywhere (now pinned by
  `tests/ci-config-guard.test.ts`).
- Largest / most boot-heavy files (static proxy for slowest):
  `billing.verify` (1622 lines, 3 boots), `automation` (1524), `jobcost.verify`
  (1106, 3), `billing` (1054, 3), `timecards` (981), `jobcost` (937, 6
  `beforeAll`s, already carried a 120s hook timeout), `safety.verify` (928, 3),
  `automation.verify` (924, 3), `registry-sync` / `price-book` / `gaps`
  (4 boots each).

## What was wrong

1. **Default timeouts vs PGlite.** `vitest.config.ts` set no timeouts, so
   Vitest defaults applied: 5s per test, 10s per hook — while `beforeAll`
   boots PGlite and replays 54 migrations, and schema-comparison tests run
   far longer than 5s on a loaded machine. Result: false timeouts
   (registry-sync, outreach-growth) patched file-by-file by lanes.
   Baseline evidence (shared 4-core/8GB VM, many lanes running, single
   worker): `tests/registry-sync.test.ts` took 204s, one test legitimately
   ran 54.7s, and one **failed on the 5s default test timeout**.
2. **Duplicate CI runs.** `ci.yml` triggered on every `push` *and*
   `pull_request`, so each lane-branch commit ran the identical
   verify+secrets jobs twice. No concurrency cancellation either, so
   superseded PR pushes burned full verify slots.
3. **No build cache.** Only the npm cache (via setup-node) existed; the Next
   build and incremental `tsc` started cold every run.
4. **Worker-cap footgun.** With vitest 2.1.8, `--maxWorkers=1` alone crashes
   tinypool (`minThreads and maxThreads must not conflict`); it needs
   `--minWorkers=1` alongside. On a shared machine where many lanes run
   suites at once, uncapped workers are the OOM/flake source.
5. **Stale audit comment.** The `continue-on-error` audit step blamed
   next 14.2.35; the repo is on next 15.5.29. Behaviour left unchanged —
   someone should check whether `npm audit --audit-level=high` now passes
   and drop `continue-on-error` if so (vitest 2 dev advisories may remain).

## What changed

- `vitest.config.ts`
  - Bounded timeout tiers: `testTimeout: 60s`, `hookTimeout: 120s`
    (matches the 120s hook precedent already in `jobcost.test.ts`).
    A hung test still fails in bounded time; legitimate PGlite work no
    longer false-fails. Per-file timeout patches from other lanes become
    redundant but harmless.
  - `pool: 'forks'` + `isolate: true` made explicit — do not trade
    isolation for speed; PGlite/module state would leak between files.
  - `VITEST_MAX_WORKERS=<1-16>` env knob caps workers (with `minWorkers: 1`
    pinned). Unset = Vitest default, so CI speed is unchanged. Locally,
    with several lanes on one box: `VITEST_MAX_WORKERS=2 npm test`, or run
    single affected files.
- `.github/workflows/ci.yml` (job ids `verify`/`secrets` untouched)
  - `push` restricted to `release/v1` + `main`; lane branches are covered
    by their PR run. Halves CI executions per lane commit, same checks.
  - `concurrency` cancels superseded PR runs only; `release/v1` push runs
    are never cancelled.
  - `actions/cache` for `.next/cache` + `*.tsbuildinfo`, content-keyed.
    Typecheck/tests/build still run in full every time.
  - Step order was already right (db:check → typecheck → tests → build →
    audit) and is unchanged.
- `tests/ci-config-guard.test.ts` pins: timeout bounds, fork isolation,
  full-suite discovery, min/max worker pairing, no `.only`/`.skip`, the
  `verify`/`secrets` names, presence of all verify steps, and that only
  the audit step may `continue-on-error`.

## Typecheck memory

`tsconfig.json` already has `incremental: true`, `skipLibCheck: true`, and
excludes `tests/`. `include: ["**/*.ts", "**/*.tsx", …]` also pulls in
`scripts/` and root files — correct, they should typecheck. The OOM seen
under parallel lanes is contention (many `tsc` + PGlite workers on one
8GB box), not config: run one full `npm run typecheck` at a time locally,
keep the `*.tsbuildinfo` it writes (gitignored) so reruns are incremental,
and if needed `NODE_OPTIONS=--max-old-space-size=2048`. CI (single job,
16GB) is not the constraint. Note tests are excluded from `tsc`, so test
files get type feedback only from Vitest/esbuild (no type errors) — a
separate `tsconfig` for tests is a possible future lane, not done here.

## Rules of the road

- Affected tests per change; **one** full suite at the end, not per lane.
  Locally: `npx vitest run tests/<file>.test.ts` (add
  `VITEST_MAX_WORKERS=2` on a shared box).
- Never add `.only`/`.skip` to go green; the guard test fails the suite.
- Never rename the `verify`/`secrets` jobs — branch protection requires
  those exact check names.

## Final full-run recommendations (when lanes merge)

1. Run the full suite **once** on the merged `release/v1`, unloaded if
   possible, and record per-file durations (`--reporter=verbose` or the
   JSON reporter) to replace the static slowest-file proxy above with
   measured data before any sharding decision.
2. Do **not** shard `verify` into a matrix casually: matrix jobs rename
   checks to `verify (1)` etc., which breaks the required-check names in
   branch protection. If sharding is ever wanted, keep a final `verify`
   job that `needs` the shards and passes only if all do.
3. Watch the 20-minute `verify` timeout as boots grow: each new migration
   is replayed 83+ times. The structural fix, if it bites, is booting one
   migrated template DB per file and cloning it (PGlite `dumpDataDir` /
   `loadDataDir`) instead of replaying migrations per `bootDb` — that is
   a helpers change for its own lane, with its own proof.
4. Recheck the audit step (item 5 above) and drop `continue-on-error`
   if it passes.

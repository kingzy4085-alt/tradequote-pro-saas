# Test DB template-clone prototype

Status: **prototype, opt-in only.** Nothing imports
`tests/helpers/db-template.ts` yet, `bootDb` in `tests/helpers/db.ts` is
unchanged, and no existing test file was modified. This doc records what was
built, what it measured, and how to adopt it without weakening any test.

## Problem

35 test files boot an embedded Postgres (PGlite) via `bootDb`: 48
`await bootDb(...)` calls, each replaying the Supabase stub plus all 54
migrations in `supabase/migrations` (~712 KB of SQL). That replay is the cost
centre of the DB suites and the reason hook timeouts need tiers.

Of the 48 boots, 36 are default full-schema boots and 12 pass
`baselineSql`/`include` (upgrade and partial-migration tests). Only the 36
can ever use a snapshot; the 12 must keep replaying exactly what they replay
today.

## Design

`bootDbFromTemplate(users, options?)` in `tests/helpers/db-template.ts` is a
drop-in alternative to `bootDb` for the default case:

1. **Migrate once.** Replay stub + migrations into a throwaway PGlite
   instance, snapshot its PGDATA directory with `dumpDataDir('none')`
   (45,916,672 bytes), then close the template instance. Only the snapshot
   bytes are retained.
2. **Clone per boot.** Each call loads the snapshot with
   `PGlite.create({ loadDataDir: blob })`, inserts the caller's
   `auth.users`, and returns the same `TestDb` wrapper shape as `bootDb`.
   Every load is a fresh in-memory filesystem, so clones cannot see each
   other's mutations, and the snapshot blob is reusable unchanged.
3. **Two snapshot sources**, in priority order:
   - a prebuilt file (`snapshotPath` option or
     `$SCOPE_IRON_TEST_DB_SNAPSHOT`), written once by
     `writeTemplateSnapshot(path)` together with a `<path>.json` manifest;
   - an in-process build on first use, cached per worker (concurrent first
     calls share one build; a failed build is never cached).
4. **Fail closed on staleness.** The manifest carries a SHA-256 of the stub
   plus every migration filename and contents in replay order
   (`templateSourceHash()`). Loading a snapshot whose hash does not match
   the current inputs throws instead of silently testing an old schema.
5. **Fallback, never approximation.** Calls with `baselineSql` or `include`
   delegate to the exact `bootDb` replay. A full-schema snapshot cannot
   stand in for an upgrade/partial test.

Why `dumpDataDir`/`loadDataDir` rather than PGlite 0.4.3's `clone()`:
`clone()` measured slower (below), keeps the template instance alive for the
worker's lifetime, and is typed as returning `PGliteInterface` rather than
`PGlite`. The dump/load pair is also what makes cross-worker sharing
possible: one process writes the file, every worker loads it.

The `TestDb` wrapper is currently duplicated in `db-template.ts` because
`db.ts` does not export it. `tests/db-template.test.ts` exercises every
wrapper method against a clone; adoption step 1 below removes the copy.

## Measured timings

Environment: this repo at `release/v1` (`acb856d`), PGlite 0.4.3, Node 24,
4-CPU shared box with other lanes running in parallel. Absolute numbers move
with contention; ratios and CPU time are the signal. No full suite was run.

Raw boot costs, standalone probe (least contended run):

| Operation | Time |
| --- | --- |
| Replay stub + 54 migrations, cold WASM | 26.6 s |
| Replay, warm | 15.6 s |
| `dumpDataDir('none')` | 0.84 s (45.9 MB) |
| `dumpDataDir('gzip')` | 4.36 s (5.6 MB) |
| Load snapshot (`'none'`), per boot | 1.9–2.2 s (one 4.4 s outlier) |
| Load snapshot (`'gzip'`), per boot | 3.2 s |
| `clone()` from a live template, per boot | 2.6–2.7 s |

Under parallel-lane contention the same operations measured: build
31–33 s, dump 1.3–1.6 s, load 4.6–4.8 s. `'none'` wins on both dump and
load; gzip only wins on disk size, which does not matter for a temp file.

Representative suites, run affected-only, identical test bodies. The clone
runs used a temporary copy of each suite with only the boot import swapped
to `bootDbFromTemplate` and a prebuilt snapshot supplied via
`$SCOPE_IRON_TEST_DB_SNAPSHOT` (temporary copies deleted, not shipped).
Both runs used `--hookTimeout=300000 --testTimeout=300000` so the replay
baseline could complete under contention.

| Suite | Tests | Baseline duration (tests segment) | Clone duration (tests segment) | User CPU base → clone |
| --- | --- | --- | --- | --- |
| `tests/rls.test.ts` | 37/37 pass both | 49.5 s (45.2 s) | 24.9 s (18.0 s) | 12.3 s → 7.8 s |
| `tests/safety.test.ts` | 84/84 pass both | 73.8 s (50.6 s) | 42.5 s (21.3 s) | 15.4 s → 11.1 s |
| `tests/integration.test.ts` | 13/13 pass both | 49.6 s (37.0 s) | 52.5 s (32.0 s) | 13.9 s → 9.5 s |

The integration wall time is noise-dominated (collect/prepare spiked on the
shared box); its tests segment and CPU still dropped. The other two suites
each saved roughly one replay minus one load (~25–31 s of duration).

Arithmetic for the full DB set (estimate, not a measured full-suite run):
36 snapshot-eligible boots × ~15.6 s warm replay ≈ 9.4 min of boot CPU
serially, versus one build+dump (~16.4 s) + 36 loads × ~2 s ≈ 1.5 min.
The 12 option boots keep replaying either way. Parallel workers divide wall
time but not total CPU, which is the binding constraint on a 4-core box/CI.

Important honesty note: **in-process caching alone saves little.** Most DB
files boot once, and vitest workers do not share module state across files,
so a single-boot file using only the in-process build pays replay + dump +
load and gains nothing. The win requires the prebuilt snapshot file shared
across workers (globalSetup). The in-process path is still useful for
multi-boot files and as the builder `writeTemplateSnapshot` uses.

## Isolation proof

`tests/db-template.test.ts` (4 tests) proves, against the real 54-migration
schema:

- full schema boots from a clone (75 public tables, late-migration table
  present, stub roles `anon`/`authenticated`/`service_role` preserved) and
  the whole `TestDb` wrapper works: `createCompany`, `join`, `as` with RLS
  visibility, `fails`, `asService`, `setLapsed`;
- mutations in one clone (company rows, DDL, extra `auth.users`, updates)
  are invisible to clones booted afterwards, including two clones booted
  concurrently, and each clone is independently writable;
- exactly one migration replay happens per process no matter how many
  clones boot (`templateStats().builds === 1`);
- `include`-filtered calls fall back to replay and get the partial schema;
- a prebuilt snapshot file boots with zero replays, a tampered/stale
  manifest is refused, and a missing snapshot errors clearly.

## Adoption plan (separate, later changes)

1. **Extract the shared wrapper.** In `tests/helpers/db.ts`, export
   `wrapTestDb(pg, users)` from `bootDb`'s existing body (behaviour
   unchanged), import it in `db-template.ts`, delete the duplicated copy.
2. **Wire globalSetup** (touches `vitest.config.ts`, deliberately not done
   here): a global setup that calls `writeTemplateSnapshot()` into a temp
   dir once per run and sets `SCOPE_IRON_TEST_DB_SNAPSHOT` for workers.
   Skip building when the selected test files contain no DB suites, so
   affected-only unit runs stay fast. Delete the ~46 MB temp file in
   teardown; never commit it.
3. **Swap imports file by file**, starting with single-boot full-schema
   suites (`rls`, `safety`, `integration` already proven identical above):
   `bootDb` → `bootDbFromTemplate`. Files with option boots can swap too —
   those calls fall back to replay automatically — but review each one.
   Keep at least one suite on plain `bootDb` so the replay path itself
   stays covered end-to-end (the 12 option boots already do this).
4. **Revisit timeout tiers** only after the swap is measured in CI; clone
   boots (~2 s warm) should not need DB-tier hook timeouts, but do not
   lower any timeout on the strength of this prototype alone.
5. **Guardrails to keep:** manifest hash check stays fail-closed; snapshot
   is rebuilt from current migrations every run (no committed/cached-across-
   runs snapshot without the hash check); fallback for
   `baselineSql`/`include` stays exact.

## Risks and open questions

- **Memory:** each worker retains the 46 MB snapshot plus its live clone(s).
  With several parallel workers on a small CI runner this is worth watching;
  gzip (5.6 MB retained, ~1 s slower per load) is the fallback knob.
- **PGlite internals:** the snapshot is a PGDATA tarball; it is only valid
  for the same PGlite/Postgres version that produced it. Rebuilding every
  run (step 2) makes this a non-issue; do not cache it across dependency
  upgrades. The manifest hash covers stub+migrations, not the PGlite
  version — add that to the manifest if cross-run caching is ever proposed.
- **Seeded data:** migrations seed catalog data; clones inherit the seeded
  state exactly as a replay would, including sequence positions. A test
  that mutates seeded rows affects only its own clone (proven above), same
  as today's fresh-replay isolation.
- **Wrapper drift** until adoption step 1 lands: if `bootDb`'s wrapper
  changes, the copy in `db-template.ts` must change with it. Nothing imports
  the prototype yet, so drift cannot affect existing suites.

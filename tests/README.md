# Tests

107 files, ~30.5k lines. Two families:

- **DB tests** (35 files) import `helpers/db.ts`: each `bootDb()` boots an
  embedded Postgres (PGlite) and replays every migration in
  `supabase/migrations/`, so tests prove what the database itself enforces
  (RLS, grants, triggers). 83 boots total — this is the slow part.
- **Unit/route tests** use `helpers/fake-supabase.ts` (40 files) or plain
  imports. Fast; no DB boot.

## Running

```bash
# Affected file(s) only — the per-change rule. Full suite once at the end.
npx vitest run tests/registry-sync.test.ts

# Shared/low-memory machine with several lanes running: cap workers.
VITEST_MAX_WORKERS=2 npx vitest run tests/registry-sync.test.ts

# Full suite (final gate / CI only)
npm test
```

Notes:

- Do not use a bare `--maxWorkers=1` on vitest 2.1.8 — tinypool crashes
  (`minThreads and maxThreads must not conflict`). Use
  `VITEST_MAX_WORKERS=1` or pass `--minWorkers=1 --maxWorkers=1`.
- Timeouts are tiered in `vitest.config.ts`: 60s per test, 120s per hook
  (PGlite boot + migrations live in `beforeAll`). If a test needs more than
  that, it is probably doing too much — split it rather than raising caps.
- Fork isolation is on and must stay on; PGlite/module state must not leak
  between files.
- No `.only`/`.skip` — `tests/ci-config-guard.test.ts` fails the suite if
  any appear, and also pins the timeout bounds and CI check names.
- Tests are excluded from `tsconfig.json`, so `npm run typecheck` does not
  typecheck this folder; Vitest/esbuild transpiles without type errors.

See `docs/ci.md` for the full audit, slowest-file inventory, and CI rules.

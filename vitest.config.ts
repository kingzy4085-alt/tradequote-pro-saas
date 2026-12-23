import { defineConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Optional worker cap for shared/low-memory machines running several lanes at
// once, e.g. VITEST_MAX_WORKERS=2. Unset = Vitest default (CI behaviour is
// unchanged). minWorkers must be pinned alongside it: with vitest 2.1.8 a lone
// --maxWorkers=1 crashes tinypool ("minThreads and maxThreads must not
// conflict") because the default minThreads can exceed the cap.
const workerCap = Number(process.env.VITEST_MAX_WORKERS);
const cappedWorkers =
  Number.isInteger(workerCap) && workerCap >= 1 && workerCap <= 16
    ? { minWorkers: 1, maxWorkers: workerCap }
    : {};

export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'react' },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.git/**', '**/.claude/**', '**/.worktrees/**'],
    // Forks + isolation stay explicit: 35 files boot PGlite (83 bootDb calls,
    // each replaying every migration), so module/DB state must never leak
    // between files. Do not flip isolate:false for speed.
    pool: 'forks',
    isolate: true,
    ...cappedWorkers,
    // Bounded timeout tiers (was: Vitest defaults 5s test / 10s hook).
    // PGlite boot + 54 migrations run inside beforeAll, and schema-comparison
    // tests legitimately run for tens of seconds on a loaded machine — the
    // defaults produced false timeouts (e.g. registry-sync, outreach-growth)
    // that lanes then patched file-by-file. These caps keep a hung test
    // failing in bounded time while ending the per-file patch churn.
    // Pinned by tests/ci-config-guard.test.ts; see docs/ci.md.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
  resolve: {
    alias: [
      { find: '@/middleware', replacement: path.resolve(__dirname, 'middleware.ts') },
      { find: '@/lib', replacement: path.resolve(__dirname, 'lib') },
      { find: '@/app', replacement: path.resolve(__dirname, 'app') },
      { find: '@/components', replacement: path.resolve(__dirname, 'components') },
      { find: '@', replacement: path.resolve(__dirname, '.') },
    ],
    extensions: ['.js', '.ts', '.tsx', '.json'],
    dedupe: ['react', 'react-dom'],
  },
});

#!/usr/bin/env node
// The one command every agentic commit must pass. Runs each check in order, stops at the first failure,
// and on success writes .claude/.verify-stamp.json holding a fingerprint of the exact tree it verified.
// The PreToolUse guard (.claude/hooks/guard.mjs) refuses `git commit` and `vercel --prod` unless the
// fingerprint still matches, so any edit after a passing run means running this again.
//
//   npm run verify:gate              migrations, RLS lint, typecheck, unit tests, production build
//   npm run verify:gate -- --e2e     also the Playwright suite against the built app (needed to deploy)
//
// When .env.production.local exists (`vercel env pull .env.production.local --environment=production`)
// it also runs check-env against it with --force. Values are never printed, only names and rules.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAMP_PATH, changedPaths, worktreeFingerprint } from '../.claude/hooks/guard-lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const E2E = process.argv.includes('--e2e');
const PROD_ENV_FILE = '.env.production.local';

// The same stand-ins CI builds with, used only for names .env.local doesn't provide
const PLACEHOLDERS = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://placeholder.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder',
  SUPABASE_SERVICE_ROLE_KEY: 'placeholder',
  NEXT_PUBLIC_SITE_URL: 'https://placeholder.example.com',
  STRIPE_SECRET_KEY: 'placeholder',
  STRIPE_WEBHOOK_SECRET: 'placeholder',
  STRIPE_PRICE_ID: 'placeholder',
  ANTHROPIC_API_KEY: 'placeholder',
  CRON_SECRET: 'placeholder',
};

const steps = [
  { name: 'Migration versions are unique', cmd: 'npm run db:check' },
  { name: 'Migration RLS safety lint', cmd: 'npm run db:rls' },
  { name: 'TypeScript compiler', cmd: 'npm run typecheck' },
  { name: 'Unit and database tests', cmd: 'npm test' },
];
if (existsSync(join(ROOT, PROD_ENV_FILE))) {
  steps.push({ name: 'Production settings (check-env --force)', cmd: `node --env-file=${PROD_ENV_FILE} scripts/check-env.ts --force` });
}
steps.push({
  name: 'Production build (check-env + next build)',
  cmd: 'npm run build',
  env: existsSync(join(ROOT, '.env.local')) ? {} : Object.fromEntries(Object.entries(PLACEHOLDERS).filter(([k]) => !process.env[k])),
});
if (E2E) steps.push({ name: 'Playwright end-to-end suite', cmd: 'npx playwright test' });

rmSync(join(ROOT, STAMP_PATH), { force: true });

const results = [];
for (const step of steps) {
  console.log(`\n== ${step.name}\n   ${step.cmd}`);
  const started = Date.now();
  const run = spawnSync(step.cmd, { cwd: ROOT, stdio: 'inherit', shell: true, env: { ...process.env, ...step.env } });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  results.push({ name: step.name, seconds, ok: run.status === 0 });
  if (run.status !== 0) {
    console.error(`\nverify-gate FAILED at "${step.name}" after ${seconds}s. No stamp written; commits stay blocked.`);
    process.exit(1);
  }
}

// Fingerprint last: typecheck and build may rewrite generated files, and the stamp must match what's on disk now
const stamp = {
  fingerprint: worktreeFingerprint(ROOT),
  at: new Date().toISOString(),
  e2e: E2E,
  prodEnvChecked: existsSync(join(ROOT, PROD_ENV_FILE)),
  changedPaths: changedPaths(ROOT),
  steps: results,
};
mkdirSync(dirname(join(ROOT, STAMP_PATH)), { recursive: true });
writeFileSync(join(ROOT, STAMP_PATH), `${JSON.stringify(stamp, null, 2)}\n`);
console.log(`\nverify-gate PASSED (${results.length} checks${E2E ? ', with e2e' : ''}). Stamp written to ${STAMP_PATH}.`);
console.log('Commit now. Any further edit invalidates the stamp.');

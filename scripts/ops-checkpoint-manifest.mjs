#!/usr/bin/env node
// Read-only checkpoint / health manifest generator for Scope Iron Pro ops.
//
// Offline and git-only: no network, no production DB, no Stripe, no email,
// no env-var VALUES (presence booleans only, and only for names you pass).
// Writes nothing unless --write <path> is given; refuses to overwrite an
// existing file unless --force is also given. See docs/ops/README.md.
//
// Usage:
//   node scripts/ops-checkpoint-manifest.mjs [--json]
//     [--repo <path>] [--expected-tip <sha-prefix>]
//     [--production-sha <sha-prefix>] [--env-names NAME,NAME]
//     [--write <path> [--force]]
//
// Exit codes: 0 = verdict READY, 1 = NOT READY, 2 = usage / IO error.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const OPS_DOCS = [
  'docs/ops/README.md',
  'docs/ops/production-deploy-rollback.md',
  'docs/ops/backup-checkpoint-restore.md',
  'docs/ops/incident-playbook.md',
  'docs/ops/env-var-inventory.md',
  'docs/ops/vercel-quota-conservation.md',
];

export const OPS_SCRIPTS = [
  'scripts/ops-checkpoint-manifest.mjs',
  'scripts/ops-env-inventory-check.mjs',
];

const VALUE_FLAGS = new Set([
  '--repo',
  '--expected-tip',
  '--production-sha',
  '--env-names',
  '--write',
]);

export function parseArgs(argv) {
  const opts = { json: false, force: false, repo: process.cwd() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--force') opts.force = true;
    else if (VALUE_FLAGS.has(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} needs a value`);
      }
      i += 1;
      if (arg === '--repo') opts.repo = value;
      else if (arg === '--expected-tip') opts.expectedTip = value;
      else if (arg === '--production-sha') opts.productionSha = value;
      else if (arg === '--env-names') {
        opts.envNames = value.split(',').map((s) => s.trim()).filter(Boolean);
      } else if (arg === '--write') opts.write = value;
    } else {
      throw new Error(`unknown flag: ${arg}`);
    }
  }
  if (opts.force && !opts.write) throw new Error('--force only applies with --write');
  for (const name of opts.envNames ?? []) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) {
      throw new Error(`--env-names expects NAMES only, got: ${name}`);
    }
  }
  return opts;
}

function git(repo, args) {
  return execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function fileReport(repo, relPaths) {
  return relPaths.map((rel) => {
    const abs = join(repo, rel);
    return existsSync(abs)
      ? { path: rel, present: true, sha256: sha256File(abs) }
      : { path: rel, present: false, sha256: null };
  });
}

export function buildManifest(opts, env = process.env) {
  const repo = resolve(opts.repo);
  const head = git(repo, ['rev-parse', 'HEAD']);
  const branch = git(repo, ['branch', '--show-current']) || '(detached)';
  // Count only: changed paths can name sensitive local files, and a count is
  // all a checkpoint verdict needs.
  const porcelain = git(repo, ['status', '--porcelain']);
  const dirtyCount = porcelain ? porcelain.split('\n').length : 0;
  const recentCommits = git(repo, ['log', '--oneline', '-5'])
    .split('\n')
    .filter(Boolean);

  const docs = fileReport(repo, OPS_DOCS);
  const scripts = fileReport(repo, OPS_SCRIPTS);

  const reasons = [];
  if (dirtyCount > 0) reasons.push(`working tree dirty (${dirtyCount} path(s))`);
  for (const f of [...docs, ...scripts]) {
    if (!f.present) reasons.push(`missing ${f.path}`);
  }
  if (opts.expectedTip && !head.startsWith(opts.expectedTip.toLowerCase())) {
    reasons.push(`HEAD ${head.slice(0, 12)} does not match --expected-tip ${opts.expectedTip}`);
  }

  const manifest = {
    tool: 'ops-checkpoint-manifest',
    generatedAt: new Date().toISOString(),
    repo,
    branch,
    head,
    headShort: head.slice(0, 12),
    dirtyCount,
    recentCommits,
    productionSha: opts.productionSha ?? null,
    productionMatchesHead: opts.productionSha
      ? head.startsWith(opts.productionSha.toLowerCase())
      : null,
    // Presence booleans only — values are never read into the manifest.
    envPresence: Object.fromEntries(
      (opts.envNames ?? []).map((name) => [name, Boolean(env[name]?.trim())]),
    ),
    docs,
    scripts,
    verdict: reasons.length === 0 ? 'READY' : 'NOT READY',
    reasons,
  };
  manifest.manifestSha256 = createHash('sha256')
    .update(JSON.stringify({ ...manifest, generatedAt: null }))
    .digest('hex');
  return manifest;
}

export function renderHuman(m) {
  const lines = [
    `Scope Iron Pro checkpoint manifest — ${m.verdict}`,
    `  repo:        ${m.repo}`,
    `  branch:      ${m.branch}`,
    `  HEAD:        ${m.head}`,
    `  dirty paths: ${m.dirtyCount}`,
  ];
  if (m.productionSha) {
    lines.push(
      `  production:  ${m.productionSha} (${m.productionMatchesHead ? 'matches HEAD' : 'differs from HEAD'})`,
    );
  }
  for (const [name, present] of Object.entries(m.envPresence)) {
    lines.push(`  env ${name}: ${present ? 'present' : 'ABSENT'} (value not read)`);
  }
  for (const f of [...m.docs, ...m.scripts]) {
    lines.push(`  ${f.present ? 'ok  ' : 'MISS'} ${f.path}${f.sha256 ? `  sha256:${f.sha256.slice(0, 12)}…` : ''}`);
  }
  for (const r of m.reasons) lines.push(`  NOT READY: ${r}`);
  lines.push(`  manifest sha256: ${m.manifestSha256}`);
  return lines.join('\n');
}

export function run(argv, env = process.env) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    console.error(`ops-checkpoint-manifest: ${err.message}`);
    return 2;
  }
  let manifest;
  try {
    manifest = buildManifest(opts, env);
  } catch (err) {
    console.error(`ops-checkpoint-manifest: ${err.message}`);
    return 2;
  }
  if (opts.write) {
    const target = resolve(opts.write);
    if (existsSync(target) && !opts.force) {
      console.error(
        `ops-checkpoint-manifest: refusing to overwrite ${target} (pass --force to replace)`,
      );
      return 2;
    }
    writeFileSync(target, `${JSON.stringify(manifest, null, 2)}\n`);
    console.error(`ops-checkpoint-manifest: wrote ${target}`);
  }
  console.log(opts.json ? JSON.stringify(manifest, null, 2) : renderHuman(manifest));
  return manifest.verdict === 'READY' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = run(process.argv.slice(2));
}

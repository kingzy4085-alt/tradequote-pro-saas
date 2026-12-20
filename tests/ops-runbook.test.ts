import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Lane AB ops runbooks: docs exist, cross-reference (never duplicate) the
// e2e proof docs, carry no secrets/personal contact, and the read-only ops
// scripts behave: offline, dry-run by default, explicit --write only.

const ROOT = process.cwd();
const DOCS = [
  'docs/ops/README.md',
  'docs/ops/production-deploy-rollback.md',
  'docs/ops/backup-checkpoint-restore.md',
  'docs/ops/incident-playbook.md',
  'docs/ops/env-var-inventory.md',
  'docs/ops/vercel-quota-conservation.md',
];

function read(rel: string) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

function runNode(script: string, args: string[], cwd = ROOT, env = process.env) {
  return spawnSync('node', [join(ROOT, script), ...args], { cwd, env, encoding: 'utf8' });
}

describe('ops runbooks', () => {
  it('all runbooks exist and are linked from the index', () => {
    const index = read('docs/ops/README.md');
    for (const doc of DOCS) {
      expect(existsSync(join(ROOT, doc)), doc).toBe(true);
      if (doc !== 'docs/ops/README.md') {
        expect(index).toContain(doc.replace('docs/ops/', ''));
      }
    }
  });

  it('deploy runbook covers batch merge, SHA match, signed-in proof, reverse-order revert', () => {
    const doc = read('docs/ops/production-deploy-rollback.md');
    for (const needle of [
      'release/v1',
      'scopeiron.ca',
      'candidate SHA',
      'signed-in proof',
      'reverse',
      'Promote to Production',
      'force-push',
    ]) {
      expect(doc.toLowerCase()).toContain(needle.toLowerCase());
    }
    // Cross-reference the e2e proof docs owned by other lanes, do not fork them.
    expect(doc).toContain('docs/end-to-end-unison-test.md');
    expect(doc).toContain('#99');
  });

  it('backup runbook covers bundle, checksum, Supabase dashboard, restore on a copy', () => {
    const doc = read('docs/ops/backup-checkpoint-restore.md');
    for (const needle of [
      'git bundle create',
      'git bundle verify',
      'sha256',
      'C:\\ScopeIron-Locked',
      'Database → Backups',
      'never the production project',
      'rehearsal',
    ]) {
      expect(doc).toContain(needle);
    }
  });

  it('incident playbook covers all five failure modes with support@ copy', () => {
    const doc = read('docs/ops/incident-playbook.md');
    for (const needle of [
      'Site down',
      'Database down',
      'Email down',
      'Brevo',
      'Stripe webhook',
      'Sentry spike',
      'support@scopeiron.ca',
    ]) {
      expect(doc).toContain(needle);
    }
  });

  it('runbooks contain no secret values or personal contact details', () => {
    for (const doc of DOCS) {
      const text = read(doc);
      expect(text, doc).not.toMatch(/sk_live_[A-Za-z0-9]/);
      expect(text, doc).not.toMatch(/whsec_[A-Za-z0-9]/);
      expect(text, doc).not.toMatch(/re_[A-Za-z0-9]{8,}/);
      // The only email address allowed anywhere in ops docs is public support.
      const emails = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
      for (const email of emails) expect(email, doc).toBe('support@scopeiron.ca');
    }
  });

  it('env inventory documents every required name (script agrees)', () => {
    const result = runNode('scripts/ops-env-inventory-check.mjs', ['--json']);
    expect(result.status, result.stderr).toBe(0);
    const parsed = JSON.parse(result.stdout);
    expect(parsed.missing).toEqual([]);
    expect(parsed.required).toContain('STRIPE_WEBHOOK_SECRET');
    expect(parsed.required.length).toBeGreaterThanOrEqual(17);
  });
});

describe('ops-checkpoint-manifest script', () => {
  it('reports HEAD and docs, writes nothing by default, never leaks env values', () => {
    const result = runNode('scripts/ops-checkpoint-manifest.mjs', [
      '--json',
      '--env-names',
      'OPS_TEST_SECRET',
    ], ROOT, { ...process.env, OPS_TEST_SECRET: 'super-secret-value' });
    // Working tree may be dirty in CI/dev, so verdict may be NOT READY (1).
    expect([0, 1]).toContain(result.status);
    const manifest = JSON.parse(result.stdout);
    expect(manifest.head).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.envPresence).toEqual({ OPS_TEST_SECRET: true });
    expect(result.stdout).not.toContain('super-secret-value');
    expect(manifest.docs.every((d: { present: boolean }) => d.present)).toBe(true);
    expect(manifest.manifestSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('fails verdict on expected-tip mismatch and rejects unknown flags', () => {
    const mismatch = runNode('scripts/ops-checkpoint-manifest.mjs', [
      '--json',
      '--expected-tip',
      'deadbeef',
    ]);
    expect(mismatch.status).toBe(1);
    expect(JSON.parse(mismatch.stdout).verdict).toBe('NOT READY');

    const bad = runNode('scripts/ops-checkpoint-manifest.mjs', ['--push-to-prod']);
    expect(bad.status).toBe(2);
  });

  it('only writes with --write, and refuses overwrite without --force', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ops-manifest-'));
    try {
      // Minimal clean git repo with the ops docs/scripts copied in shape only:
      // manifest checks presence by path, so create empty placeholders.
      spawnSync('git', ['init', '-q', '-b', 'main', dir]);
      for (const rel of [...DOCS, 'scripts/ops-checkpoint-manifest.mjs', 'scripts/ops-env-inventory-check.mjs']) {
        mkdirSync(join(dir, rel, '..'), { recursive: true });
        writeFileSync(join(dir, rel), 'placeholder\n');
      }
      spawnSync('git', ['-C', dir, 'add', '-A']);
      spawnSync('git', [
        '-C', dir,
        '-c', 'user.email=ops@example.invalid',
        '-c', 'user.name=Ops Test',
        'commit', '-qm', 'checkpoint fixture',
      ]);

      const clean = runNode('scripts/ops-checkpoint-manifest.mjs', ['--repo', dir, '--json']);
      expect(clean.status, clean.stderr).toBe(0);
      expect(JSON.parse(clean.stdout).verdict).toBe('READY');
      expect(existsSync(join(dir, 'manifest.json'))).toBe(false);

      const target = join(dir, 'manifest.json');
      const wrote = runNode('scripts/ops-checkpoint-manifest.mjs', [
        '--repo', dir, '--json', '--write', target,
      ]);
      expect(wrote.status).toBe(0);
      expect(existsSync(target)).toBe(true);

      const overwrite = runNode('scripts/ops-checkpoint-manifest.mjs', [
        '--repo', dir, '--json', '--write', target,
      ]);
      expect(overwrite.status).toBe(2);
      expect(overwrite.stderr).toContain('refusing to overwrite');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

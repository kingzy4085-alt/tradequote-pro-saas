// Guard: test/CI configuration invariants (Lane AF, test-suite health).
// These pin the settings that keep the suite honest and bounded: no focused or
// skipped tests sneaking in, timeouts finite and capped, worker isolation on,
// and the required CI check names (verify / secrets) unchanged. They assert
// configuration only — they never weaken or replace a behavioural test.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- vitest.config.ts sits outside the tsconfig "tests" exclude; imported for its values only.
import config from '../vitest.config';

const test = (config as { test: Record<string, unknown> }).test;

describe('vitest config invariants', () => {
  it('keeps timeouts bounded (finite tiers, never infinite or runaway)', () => {
    // PGlite boots replay every migration inside beforeAll, so hooks need more
    // than Vitest's 10s default under load; tests themselves stay tight.
    expect(test.hookTimeout).toBeGreaterThanOrEqual(30_000);
    expect(test.hookTimeout).toBeLessThanOrEqual(120_000);
    expect(test.testTimeout).toBeGreaterThanOrEqual(5_000);
    expect(test.testTimeout).toBeLessThanOrEqual(60_000);
  });

  it('keeps fork isolation on (PGlite/module state must not leak between files)', () => {
    expect(test.pool).toBe('forks');
    expect(test.isolate).not.toBe(false);
  });

  it('still discovers the whole suite', () => {
    expect(test.include).toContain('tests/**/*.test.ts');
    const exclude = (test.exclude as string[]).join(' ');
    expect(exclude).not.toMatch(/tests\//);
  });

  it('pairs minWorkers with maxWorkers when a cap is set (tinypool conflict guard)', () => {
    if (test.maxWorkers !== undefined) {
      expect(test.minWorkers).toBe(1);
      expect(Number(test.maxWorkers)).toBeGreaterThanOrEqual(1);
      expect(Number(test.maxWorkers)).toBeLessThanOrEqual(16);
    }
  });
});

describe('no focused or skipped tests', () => {
  it('no test file uses .only/.skip/xit/xdescribe', () => {
    // Built dynamically so this guard file does not match its own scan.
    const banned = new RegExp(
      '\\b(?:it|test|describe)\\.' + '(?:only|skip)\\b|\\b' + '(?:xit|xdescribe)\\s*\\(',
    );
    const offenders = readdirSync('tests')
      .filter((f) => f.endsWith('.test.ts') && f !== 'ci-config-guard.test.ts')
      .filter((f) => banned.test(readFileSync(`tests/${f}`, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

describe('CI workflow invariants', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');

  it('keeps the required check names verify and secrets', () => {
    expect(ci).toMatch(/^ {2}verify:$/m);
    expect(ci).toMatch(/^ {2}secrets:$/m);
  });

  it('runs typecheck, tests and build inside verify (no step dropped for speed)', () => {
    for (const step of ['npm run db:check', 'npm run typecheck', 'npm test', 'npm run build']) {
      expect(ci).toContain(step);
    }
  });

  it('does not blanket-swallow failures (only the audit step may continue on error)', () => {
    const occurrences = ci.match(/continue-on-error:\s*true/g) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(ci).toMatch(/Audit dependencies[\s\S]{0,200}continue-on-error: true/);
  });
});

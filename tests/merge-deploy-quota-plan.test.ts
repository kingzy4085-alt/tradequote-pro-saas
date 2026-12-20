import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guard test for docs/merge-deploy-quota-plan.md (Lane BF).
// Pins the plan's load-bearing honesty and safety rules so a later edit
// cannot quietly turn it into "just merge all 48" or invent a quota number.

const doc = readFileSync(
  join(process.cwd(), 'docs', 'merge-deploy-quota-plan.md'),
  'utf8',
);
const flat = doc.replace(/\s+/g, ' ');

describe('merge/deploy quota plan', () => {
  it('is a plan only: no merge or settings change without Kyle', () => {
    expect(flat).toContain('plan only');
    expect(flat).toContain(
      'No merge, no Vercel/GitHub settings change, and no weakening of branch protection may happen under this plan without Kyle',
    );
    expect(flat).toContain(
      'No merge and no settings change without Kyle\'s approval',
    );
    expect(flat).toContain("Kyle's own complete-build checklist is untouched");
  });

  it('states the rehearsed queue facts it is planning around', () => {
    for (const fact of [
      '48 PRs, #84–#139 minus gaps',
      'acb856d',
      '6d8587f',
      '2c2ec8d',
      '6659f51',
      '325 files, +27,443 / −2,310',
      'zero package.json/lockfile changes',
      '#98/#104 team',
      '#122/#131 config',
      '#129/#109 cron-email',
      '#136/#129 digest',
    ]) {
      expect(flat, fact).toContain(fact);
    }
  });

  it('is honest that the exact Vercel quota is unverified', () => {
    expect(flat).toContain('Exact quota: UNVERIFIED');
    expect(flat).toContain('daily deployment limit');
    expect(flat).toContain('wait out the limit rather than pay for Pro');
    expect(flat).toContain('stop retrying Vercel');
    // No invented deployments-per-day number anywhere in the plan.
    expect(doc).not.toMatch(/\b\d+\s*(deployments?|deploys?)\s*(per|\/)\s*day\b/i);
    expect(doc).not.toMatch(/\bquota (is|of) \d+/i);
    // Where to verify it is named instead.
    expect(flat).toContain('Vercel dashboard');
    expect(flat).toContain('verbatim');
  });

  it('does not assert auto-cancel or protection state the repo cannot prove', () => {
    expect(flat).toContain('nothing in the repo configures auto-cancel');
    expect(flat).toContain('does not assert it either way');
    expect(flat).toContain('Branch protection / ruleset state is **not in the repo**');
    expect(flat).toContain('up to date before merging');
    expect(flat).toContain('vercel.json');
    expect(flat).toContain('.github/workflows/ci.yml');
  });

  it('compares all four options and names a primary plus a fallback', () => {
    expect(flat).toContain('Option A — 48 sequential merges');
    expect(flat).toContain('quota death');
    expect(flat).toContain('stranded half-merged');
    expect(flat).toContain('Option B — batched merges in quick succession (recommended, conditional)');
    expect(flat).toContain('primary recommendation, conditional on the §7 read-backs');
    expect(flat).toContain('Option C — one integration branch, one 325-file PR');
    expect(flat).toContain('not recommended');
    expect(flat).toContain('Option D — pause auto-deploy, merge everything, one deploy (fallback)');
    expect(flat).toContain('it is a settings change and therefore needs Kyle\'s explicit approval');
    expect(flat).toContain('do not weaken protection to make D work');
  });

  it('pins preview-burn discipline: update-branch once, immediately before merge', () => {
    expect(flat).toContain('No update-branch for all 48 up front');
    expect(flat).toContain('once, immediately before its merge');
    expect(flat).toContain('No empty commits, no re-push to retrigger, no deployment retries');
  });

  it('sizes batches by risk, docs first and email/cron last', () => {
    expect(flat).toContain('Docs/guards first, auth/money/portal last, email/cron dead last');
    expect(flat).toContain('the rehearsed merge order wins');
    expect(flat).toContain('Never reorder silently mid-window');
    expect(flat).toContain('signed-in smoke, not full proof');
  });

  it('pins stop criteria and rollback points R0-R6', () => {
    for (const stop of [
      'Quota warning / rate-limit',
      'Red `verify` or `secrets`',
      'TypeScript break',
      'Signed-in smoke failure',
      'Halt the window immediately',
    ]) {
      expect(flat, stop).toContain(stop);
    }
    for (const point of ['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6']) {
      expect(flat, point).toContain(point);
    }
    expect(flat).toContain('promote the previous proven deployment');
    expect(flat).toContain('revert the batch\'s merges on `release/v1` in reverse order');
    expect(flat).toContain('Production SHA is recorded at every batch boundary');
  });

  it('pins the pre-flight checklist: heads, F1-F5, BE, #126, protection read-back', () => {
    for (const item of [
      'All 48 head SHAs re-verified',
      'F1 #129 email mocks',
      'F2 #131 `SERVICE_ROLE_ONLY` +4 tables',
      'F3 #125/#97 un-export assistant internals',
      'F4 #129 `SendResult` typing',
      'F5 #98 starter-estimate fake client',
      'Lane BE claim-semantics decision applied',
      '#126 ci.yml workflows-permission patch status confirmed',
      'Branch-protection exact read-back',
      'effective only after the next production deploy',
      '`sending_enabled` read back as `false`',
    ]) {
      expect(flat, item).toContain(item);
    }
  });

  it('pins seed-after-wipe-after-final-proof ordering', () => {
    const proof = flat.indexOf('Full signed-in proof');
    const wipe = flat.indexOf('Wipe test/proof data');
    const seed = flat.indexOf('Own-inbox seed');
    expect(proof).toBeGreaterThan(-1);
    expect(wipe).toBeGreaterThan(proof);
    expect(seed).toBeGreaterThan(wipe);
    expect(flat).toContain('Seed-after-wipe and wipe-after-final-proof are hard ordering rules');
    expect(flat).toContain('no prospect email');
    expect(flat).toContain('30-day seed-proof gate');
  });
});

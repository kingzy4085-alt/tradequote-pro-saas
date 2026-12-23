import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Build-artifact guard.
 *
 * A local test build once committed 967 files (~223 MB) of `.next-test/`
 * because `.gitignore` covered `/.next/` only, while `.vercelignore`
 * already excluded `.next-*` from deploys. These tests pin the ignore
 * rules so no alternate-distDir / test-output directory can be committed
 * again. See docs/build-artifacts.md for the one-time untracking cleanup
 * of the already-committed `.next-test/` files (ignore rules alone do
 * not untrack them).
 */

const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
const vercelignore = readFileSync(new URL('../.vercelignore', import.meta.url), 'utf8');

const rules = gitignore
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith('#'));

/** Rules that must stay in .gitignore, exactly as written. */
const REQUIRED_RULES = [
  '/.next/',
  '/.next-*/',
  '/.next-test/',
  '/out/',
  '/build',
  '/coverage',
  '/test-results/',
  '/playwright-report/',
  '/node_modules',
];

/**
 * Fixture paths that must be ignored: any new tracked path matching one
 * of these shapes is a build/test artifact, never source. The matcher
 * below is a deliberately small subset of gitignore semantics covering
 * only the rule shapes pinned above (root-anchored dir + `*` glob).
 */
const ARTIFACT_FIXTURE_PATHS = [
  '.next/BUILD_ID',
  '.next-test/BUILD_ID',
  '.next-test/cache/webpack/client-production/0.pack',
  '.next-test/server/app/page.js',
  '.next-dev/types/routes.d.ts',
  '.next-verify/build-manifest.json',
  'out/index.html',
  'build/static/chunks/main.js',
  'coverage/lcov.info',
  'test-results/results.json',
  'playwright-report/index.html',
  'node_modules/next/package.json',
];

/** Real source paths that must never be swallowed by the artifact rules. */
const SOURCE_FIXTURE_PATHS = [
  'app/page.tsx',
  'lib/next-test-helpers.ts',
  'tests/gitignore-guards.test.ts',
  'docs/build-artifacts.md',
  'components/build-summary.tsx',
  'outreach/leads-template.csv',
];

function ruleMatchesPath(rule: string, path: string): boolean {
  const anchored = rule.startsWith('/');
  const body = (anchored ? rule.slice(1) : rule.replace(/^!/, '')).replace(/\/$/, '');
  const pattern = body
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  // A directory rule ignores everything under the matched directory.
  const regex = anchored
    ? new RegExp(`^${pattern}(/|$)`)
    : new RegExp(`(^|/)${pattern}(/|$)`);
  return regex.test(path);
}

// Last matching rule wins, so `!outreach/leads-template.csv` un-ignores
// what `outreach/*.csv` ignored, matching git's own semantics.
const isIgnored = (path: string, ruleSet: string[] = rules) => {
  let ignored = false;
  for (const rule of ruleSet) {
    if (ruleMatchesPath(rule, path)) ignored = !rule.startsWith('!');
  }
  return ignored;
};

describe('.gitignore build-artifact rules', () => {
  it.each(REQUIRED_RULES)('pins required rule %s', (rule) => {
    expect(rules).toContain(rule);
  });

  it('keeps .gitignore at least as strict as .vercelignore for .next-* output', () => {
    // .vercelignore has excluded .next-* from deploys all along; git
    // ignoring less than the deploy pipeline is how .next-test/ (967
    // tracked files) happened.
    expect(vercelignore.split('\n').map((l) => l.trim())).toContain('.next-*');
    expect(rules).toContain('/.next-*/');
  });

  it.each(ARTIFACT_FIXTURE_PATHS)('ignores artifact path %s', (path) => {
    expect(isIgnored(path)).toBe(true);
  });

  it.each(SOURCE_FIXTURE_PATHS)('does not ignore source path %s', (path) => {
    expect(isIgnored(path)).toBe(false);
  });

  it('tracks no artifact paths beyond the known .next-test/ backlog', () => {
    // The 967 already-committed .next-test/ files stay tracked until the
    // cleanup in docs/build-artifacts.md runs in a real git client
    // (snapshot pushes cannot delete tracked files). Anything else
    // artifact-shaped becoming tracked is a regression this guard fails.
    let tracked: string[];
    try {
      tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
        .split('\n')
        .filter(Boolean);
    } catch {
      // No git checkout (e.g. a source tarball): the fixture tests above
      // still pin the rules; there is no index to audit.
      return;
    }
    // Scope to the artifact rules: other tracked-but-ignored files
    // (scripts/*.ps1, .env.example) are deliberate exceptions, not
    // build output.
    const offenders = tracked.filter(
      (path) => isIgnored(path, REQUIRED_RULES) && !path.startsWith('.next-test/'),
    );
    expect(offenders).toEqual([]);
  });
});

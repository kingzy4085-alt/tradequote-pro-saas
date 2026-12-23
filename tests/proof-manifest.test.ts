// Lane AC: offline proof-batch manifest generator. Fixture-only — no
// network, no GitHub/Vercel/Supabase/Brevo/Stripe, no env, no real PR data
// beyond the public lane numbers/titles already in the proof-batches doc.
import { describe, expect, it } from 'vitest';
import { batchForPr, parsePrs, renderManifest, run } from '../scripts/proof-manifest.ts';

const fixture = [
  { number: 94, title: 'Money/core maximum depth', state: 'open', html_url: 'https://example.invalid/pr/94', head: { ref: 'feat/money-maxdepth-lane-v3', sha: 'd5f771f0000000000000000000000000000000aa' }, base: { ref: 'release/v1' }, body: 'must never be copied to output' },
  { number: 97, title: 'AI assistant max depth', state: 'open', head: { ref: 'lane/allday-ai-maxdepth', sha: '1c109e1' }, base: { ref: 'release/v1' } },
  { number: 98, title: 'People/activation', state: 'open', head: { ref: 'lane/allday-people-activation', sha: '0ecca1e' }, base: { ref: 'release/v1' } },
  { number: 101, title: 'Outreach reliability', state: 'open', head: { ref: 'lane/allday-outreach-reliability', sha: '1241ed6' }, base: { ref: 'release/v1' } },
  { number: 114, title: 'Lane T: funnel analytics', state: 'open', head: { ref: 'lane/allday-funnel-analytics', sha: 'f3f5f2b' }, base: { ref: 'release/v1' } },
  { number: 99, title: 'Lane G: e2e unison', state: 'open', head: { ref: 'lane/allday-e2e-unison', sha: 'bd6d38e' }, base: { ref: 'release/v1' } },
];

describe('proof-manifest batch assignment', () => {
  it('maps the 2026-12-20 lane PRs to batches A-E by number', () => {
    expect(batchForPr(84, 'x')).toBe('A');
    expect(batchForPr(89, 'x')).toBe('A');
    expect(batchForPr(100, 'x')).toBe('B');
    expect(batchForPr(106, 'x')).toBe('C');
    expect(batchForPr(111, 'x')).toBe('D');
    expect(batchForPr(113, 'x')).toBe('E');
  });

  it('falls back to title keywords for future lanes, else unassigned', () => {
    expect(batchForPr(500, 'Price book stale safeguards')).toBe('E');
    expect(batchForPr(501, 'Calendar filters')).toBe('B');
    expect(batchForPr(502, 'Something entirely new')).toBe('unassigned');
  });
});

describe('proof-manifest parsing', () => {
  it('parses GitHub-shaped rows, sorts, and separates cross-reference #99', () => {
    const parsed = parsePrs([...fixture].reverse());
    expect(parsed.prs.map((p) => p.number)).toEqual([94, 97, 98, 101, 114]);
    expect(parsed.prs.map((p) => p.batch)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(parsed.crossReference.map((p) => p.number)).toEqual([99]);
    expect(parsed.skipped).toEqual([]);
  });

  it('accepts wrapper objects and flat hand-written rows', () => {
    const parsed = parsePrs({ prs: [{ number: 103, title: 'Landing SEO', branch: 'lane/x', head_sha: 'abc1234', base: 'release/v1' }] });
    expect(parsed.prs[0]).toMatchObject({ number: 103, batch: 'C', branch: 'lane/x', base: 'release/v1' });
  });

  it('skips closed, duplicate and malformed rows with reasons instead of guessing', () => {
    const parsed = parsePrs([
      fixture[0],
      fixture[0],
      { number: 90, title: 'Old lane', state: 'closed' },
      { title: 'No number' },
      'junk',
    ]);
    expect(parsed.prs.map((p) => p.number)).toEqual([94]);
    expect(parsed.skipped.join('\n')).toMatch(/duplicate/);
    expect(parsed.skipped.join('\n')).toMatch(/not open/);
    expect(parsed.skipped.join('\n')).toMatch(/invalid PR number/);
  });

  it('rejects input that is not a PR list', () => {
    expect(() => parsePrs({ nope: true })).toThrow(/array of PRs/);
    expect(() => parsePrs(null)).toThrow(/array of PRs/);
  });
});

describe('proof-manifest rendering + CLI', () => {
  it('renders batches with checkboxes and never copies PR bodies', () => {
    const out = renderManifest(parsePrs(fixture));
    expect(out).toContain('## Batch A');
    expect(out).toContain('- [ ] #94 Money/core maximum depth');
    expect(out).toContain('Cross-reference only');
    expect(out).not.toContain('must never be copied');
    expect(out).toContain('Total: 5 PR(s)');
  });

  it('flags unassigned PRs loudly and exits 3 so proof planning stops', () => {
    const input = JSON.stringify([{ number: 502, title: 'Something entirely new', state: 'open' }]);
    const out = renderManifest(parsePrs(JSON.parse(input)));
    expect(out).toContain('UNASSIGNED');
    expect(run(['fixture.json'], () => input)).toBe(3);
  });

  it('exits 0 on a clean fixture, 1 on bad JSON, 2 with no input path', () => {
    expect(run(['fixture.json'], () => JSON.stringify(fixture))).toBe(0);
    expect(run(['fixture.json'], () => 'not json')).toBe(1);
    expect(run([], () => '')).toBe(2);
  });
});

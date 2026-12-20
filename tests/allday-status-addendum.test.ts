// Lane CK guard test: pins docs/allday-status-addendum-2026-12-20.md —
// the addendum on top of Lane BX's local status snapshot. Docs guard
// only: it reads the document and fails if the pending queues, the
// no-merge rule, the production SHA, or an UNVERIFIED label is dropped
// or softened. It calls no API and proves nothing about GitHub, Vercel,
// or production.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/allday-status-addendum-2026-12-20.md', 'utf8');

describe('all-day status addendum 2026-12-20', () => {
  it('pins base, production SHA, and merge-nothing', () => {
    expect(doc).toContain('`acb856d30711660921c51e0f0929637aef3bdf57`');
    expect(doc).toContain('Production live build: `6d8587f`');
    expect(doc).toContain('Production stays on `6d8587f`');
    expect(doc).toContain('**Merge nothing** from this addendum');
    expect(doc).toContain('merges nothing, applies nothing');
    expect(doc).toContain('an expired approval is dead');
    expect(doc).toContain('nobody\n  retries a write on an expired approval');
  });

  it('pins BX as local-only pending, push expired, not retried', () => {
    expect(doc).toContain('**BX is local only, pending, and its push was not retried.**');
    expect(doc).toContain('absent on `release/v1` (**verified**');
    expect(doc).toContain('neither is\npart of the repository record');
  });

  it('pins the verified queue unchanged: 59 open, max #150', () => {
    expect(doc).toContain('**59 open, max #150, every one based on `release/v1`**');
    expect(doc).toContain('Unchanged since BX: no PR has opened, merged, or closed');
    for (const cite of [
      '#84 `3123267`',
      '#101 `1241ed6`',
      '#115 `b5f070d`',
      '#143 `f564a96`',
      '#144 `4fe4eb2`',
      '#149 `3f00cc6`',
      '#150 `79a6349`',
    ]) {
      expect(doc).toContain(cite);
    }
  });

  it('pins verified absence and the unverified branch list', () => {
    expect(doc).toContain('`lane/allday-status-addendum` did not exist');
    expect(doc).toContain('returned 404');
    expect(doc).toContain('Branch list: **UNVERIFIED in this lane.**');
    expect(doc).toContain('absence of an open PR is **verified**');
  });

  it('pins the post-BX pending lanes, identified and unidentified', () => {
    expect(doc).toContain('BQ, BY, BZ, CA, CD, BR, BU, BV, BS, BT, BW, BP,');
    expect(doc).toContain('**not exhaustive**');
    expect(doc).toContain('**Pending: do not retry any of these');
    for (const lane of [
      '**BQ sensitive columns**',
      '**BY send-result wiring**',
      '**BU pending approvals**',
      '**BV uncertain-email queue**',
      '**BT migration apply tooling**',
    ]) {
      expect(doc).toContain(lane);
    }
    // Unidentified lanes stay unverified, never guessed.
    expect(doc).toContain('BZ, CA, CD,\nBR, BS, BW, BP, BM');
    expect(doc).toContain('do not guess them');
    expect(doc).toContain('BL, BK, BO approval pushes; BI and BN PR creation');
    expect(doc).toContain('no duplicates');
  });

  it('pins resume rules: fresh approval each, exact partition, no merge', () => {
    expect(doc).toContain('Each pending lane resumes only under its own fresh approval');
    expect(doc).toContain('exactly its named partition files');
    expect(doc).toContain('**Merge nothing from\nthis queue**');
    expect(doc).toContain('merging a PR applies no migration');
    expect(doc).toContain('an expired approval is dead,\nno retry, no banking');
  });

  it('pins Kyle decisions carried from BX plus resume order', () => {
    expect(doc).toContain('resetting Dec 23 11:20pm CST');
    expect(doc).toContain('**Vercel: wait vs pay.**');
    expect(doc).toContain('remove only the');
    expect(doc).toContain('Vercel required check, keep PR-required, `verify`, `secrets`');
    expect(doc).toContain('**Lane BE semantics (before Batch 6 / F4).**');
    expect(doc).toContain('claim, never auto-resend');
    expect(doc).toContain('**Quota merge plan (#144, Lane BF @ `4fe4eb2`).**');
    expect(doc).toContain('Option B vs D');
    expect(doc).toContain('**Pending-push resume order.**');
    expect(doc).toContain('its existence approves none of them');
  });

  it('keeps unverified claims labelled unverified', () => {
    expect(doc).toContain('**parent-supplied, UNVERIFIED in');
    expect(doc).toContain('UNVERIFIED in this lane: production SHA `6d8587f`');
    expect(doc).toContain('Re-verify before acting');
    expect(doc).toContain('Nothing in the pending queue is production-proven');
    expect(doc).toContain('production deploy → signed-in proof');
    expect(doc).toContain('dashboard-zero verification → own-inbox seed');
  });

  it('contains no personal contact details', () => {
    const emails = doc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(new Set(emails)).toEqual(new Set(['support@scopeiron.ca']));
    expect(doc).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    expect(doc).not.toMatch(/\(\d{3}\)\s*\d{3}/);
  });
});

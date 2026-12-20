// Guard for docs/pending-approvals-addendum.md (Lane CF): pins the expanded
// pending-approval queue so a later edit cannot drop an item, reorder it,
// soften the no-retry rule, invent an unverified lane identity, or claim
// work landed that has not.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/pending-approvals-addendum.md', 'utf8');

describe('pending approvals addendum queue', () => {
  it('states queue-record-only with base, production, and BU joining its own queue', () => {
    expect(doc).toContain('queue record only — nothing in this document is approved, pushed,');
    expect(doc).toContain('kingzy4085-alt/tradequote-pro-saas');
    expect(doc).toContain('acb856d30711660921c51e0f0929637aef3bdf57');
    expect(doc).toContain('`6d8587f`');
    expect(doc).toContain('BU joins the queue it recorded');
    expect(doc).toContain('resetting Dec 23 11:20pm CST');
    expect(doc).toContain('An expired approval is dead; nobody retries');
  });

  it('records verified GitHub state: 59 PRs max #150, empty and landed branches', () => {
    expect(doc).toContain('**59, max #150**');
    expect(doc).toContain('No PR above #150 exists');
    for (const ref of [
      'lane/allday-migration-queue',
      'lane/allday-closure-retention',
      'lane/allday-testdb-adoption',
      'lane/allday-claim-wiring',
      'lane/allday-trial-outcome',
      'cec188f24b5238760af10ed747e4c24883dcbea4',
      'lane/allday-proof-batches-6',
      '09b1c0e43f926d2e7f3ed2bcf7aeb2ffede9a3d4',
      'lane/allday-pending-approvals',
      'lane/allday-sensitive-columns',
      'lane/allday-explicit-export',
      'lane/allday-provider-scrub',
      'lane/allday-proof-batches-7',
      'lane/allday-proof-batches-8',
      'lane/allday-audit-log-spec',
      'lane/allday-status-casing',
    ]) expect(doc).toContain(ref);
    expect(doc).toContain('branch created, snapshot push never');
    expect(doc).toContain('Only PR creation is owed');
    expect(doc).toContain('The full branch list is UNVERIFIED');
    // Never claim a queued lane already landed.
    expect(doc).not.toMatch(/(pending-approvals|sensitive-columns|explicit-export)[^\n]*\b(merged|deployed|live on scopeiron)/i);
  });

  it('keeps unverified identities unverified (BP, CD, CA, job-cost letter)', () => {
    expect(doc).toContain("BP's topic, branch, and");
    expect(doc).toContain('partition are UNVERIFIED here');
    expect(doc).toContain('CD is local only at `3c8f7ba`, guard 9/9');
    expect(doc).toContain('do not assign it CA or any letter by guess');
    expect(doc).toContain('**HOLD — identity UNVERIFIED.**');
    expect(doc).toContain('identify each from');
  });

  it('pins non-transferable approval, no retry, and stop-if-head-moved', () => {
    expect(doc).toContain('**Approval is non-transferable.**');
    expect(doc).toContain('does not substitute for the connector');
    expect(doc).toContain('**No retry without fresh approval.**');
    expect(doc).toContain('do not route around the approval through another tool');
    expect(doc).toContain('**Stop if a head moved.**');
    for (const head of ['`cec188f`', '`09b1c0e`', '`3f00cc6`', '`1fd2886`', '`fb264cd`', '`d73ac81`', '`a8a9a2d`', '`3c8f7ba`'])
      expect(doc).toContain(head);
    expect(doc).toContain('byte size differs from its fingerprint');
    expect(doc).toContain('BU 11245, BK 28091, BL 16841, BO 22079, BM 35317');
  });

  it('lists the exact resume order 1-22 without reordering', () => {
    const items = [
      '| 1 | BH checkpoint comment, PR #149',
      '| 2 | BI trial-email outcome PR',
      '| 3 | BN proof batches part 6 PR',
      '| 4 | BK migration queue push + PR',
      '| 5 | BO test-DB adoption push + PR',
      '| 6 | BL closure/orphan retention push + PR',
      '| 7 | BM claim-wiring push + PR',
      '| 8 | BU pending approvals push + PR',
      '| 9 | BT migration apply tooling',
      '| 10 | BQ sensitive columns',
      '| 11 | BZ explicit export columns',
      '| 12 | BY send-result wiring',
      '| 13 | BV uncertain-email queue',
      '| 14 | BR audit-log spec',
      '| 15 | BS files-inclusive export spec',
      '| 16 | CB provider-log scrub',
      '| 17 | CE status casing spec',
      '| 18 | BW proof part 7, then CC proof part 8',
      '| 19 | BX status snapshot, then CK status addendum',
      '| 20 | Merge fold-ins; job-cost-shape',
      '| 21 | CD; BP; CA if distinct',
      '| 22 | CF this addendum',
    ];
    let last = -1;
    for (const item of items) {
      const at = doc.indexOf(item);
      expect(at, item).toBeGreaterThan(last);
      last = at;
    }
    expect(doc).toContain('**One item at a time, in queue order. Merge nothing**');
    expect(doc).toContain('no deletions, no force-push, no branch recreation');
    expect(doc).toContain('docs/pending-approvals-addendum.md` + `tests/pending-approvals-addendum.test.ts');
  });

  it('requires checkpointing and keeps Kyle decisions explicit and undecided', () => {
    expect(doc).toContain('**Checkpoint after every landing.**');
    expect(doc).toContain('Record the commit SHA the provider');
    expect(doc).toContain("Kyle's personal complete-build checklist is untouched");
    expect(doc).toContain('## Decisions Kyle still owes (not made by this document)');
    expect(doc).toContain('remove only the');
    expect(doc).toContain('No decision recorded');
    expect(doc).toContain('**Vercel: wait vs pay.**');
    expect(doc).toContain('**Lane BE semantics**');
    expect(doc).toContain('written ≠ applied');
    expect(doc).toContain('production deploy → signed-in proof → wipe test data → dashboard-zero');
    expect(doc).toContain('no history rewrite, force-push, or');
  });

  it('contains no personal contact, tax qualifier, or guaranteed claims', () => {
    expect(doc).not.toMatch(/plus tax/i);
    expect(doc).not.toMatch(/\bguarantee[ds]?\b/i);
    expect(doc).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    const emails = (doc.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []).map((e) => e.replace(/\.$/, ''));
    expect(emails).toEqual(['support@scopeiron.ca']);
  });
});

// Lane BE guard test: pins the trial-email claim-semantics decision document
// (docs/trial-email-claim-semantics.md) so the decision cannot silently drift
// or be deleted before the #109/#129 merge-time owners implement it.
//
// Honest scope: this is a docs-guard / decision-pin test. It reads the
// document and asserts the required decision rows, recommendation, warnings,
// and merge-time test list are present. It does NOT exercise the trial-email
// route, sendEmail, or claim release at runtime, and it sends no email. The
// runtime pin (fake transport throws pre/post-accept, timeout, success,
// duplicate cron run, ...) is specified in the document for the merge-time
// owners; this test only guarantees that specification stays written down.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(
  new URL('../docs/trial-email-claim-semantics.md', import.meta.url),
  'utf8',
);
const lower = doc.toLowerCase();

describe('trial-email claim semantics decision pack (docs guard)', () => {
  it('cites the exact PRs, heads, and base the decision is about', () => {
    expect(doc).toContain('release/v1');
    expect(doc).toContain('acb856d');
    expect(doc).toContain('#109');
    expect(doc).toContain('39a528a');
    expect(doc).toContain('#129');
    expect(doc).toContain('b7a151d');
    expect(doc).toContain('#136');
    // The rehearsal fix this pack recommends against must stay named.
    expect(doc).toContain('73f5c4c');
    expect(lower).toContain('rehearsal-only');
  });

  it('states the SendResult kinds and claimReleasable rule from #109 without inventing kinds', () => {
    for (const kind of ['config', 'recipient', 'transient', 'uncertain']) {
      expect(doc).toContain(`\`${kind}\``);
    }
    expect(doc).toContain('claimReleasable');
    expect(lower).toContain('do not resend blindly');
  });

  it('pins every decision-matrix failure-mode row', () => {
    const rows = [
      'Accepted',
      'Rejected before accept: kind `config`',
      'Rejected before accept: kind `transient`',
      'Rejected before accept: kind `recipient`',
      'Thrown before send',
      'Thrown from `sendEmail`, stage unknown',
      'thrown-after-possible-accept',
      'Timeout, dropped connection, or Brevo 5xx',
      'Process crash/kill after claim',
      'Claim insert error',
      'Duplicate cron run / lost claim race',
      'Claim release itself fails',
      'Dry-run / preview',
    ];
    for (const row of rows) {
      expect(doc, `missing decision row: ${row}`).toContain(row);
    }
    // Matrix columns: release decision, retry timing, both risks.
    expect(doc).toContain('Double-send risk if released');
    expect(doc).toContain('Lost-email risk if kept');
  });

  it('states the recommendation: thrown/unknown is uncertain, keep the claim', () => {
    expect(lower).toContain('a thrown or otherwise unknown send outcome is `uncertain`');
    expect(lower).toContain('keep the');
    expect(lower).toContain('never auto-resend');
    expect(lower).toContain('release a claim only');
    expect(lower).toContain('provably pre-accept');
  });

  it('flags that the rehearsal transient typing contradicts the recommendation', () => {
    expect(doc).toContain("kind: 'transient', uncertain: false");
    expect(lower).toContain('recommends against it');
    expect(lower).toContain('must be changed');
    expect(doc).toContain("kind: 'uncertain', uncertain: true");
  });

  it('carries the double-send warning', () => {
    expect(lower).toContain('double-send warning');
    expect(lower).toContain('same trial email');
    expect(lower).toContain('twice');
  });

  it('specifies the exact merge-time code change, including log hygiene', () => {
    expect(lower).toContain('merge-time code change spec');
    expect(doc).toContain('let result: SendResult;');
    expect(lower).toContain('no separate');
    expect(lower).toContain('unconditional delete');
    expect(lower).toContain('never log the');
    expect(lower).toContain('recipient address');
    expect(lower).toContain('unsubscribe url or token');
    expect(lower).toContain('api key');
  });

  it('lists the runtime tests owed at merge time', () => {
    expect(lower).toContain('runtime tests to pin at merge time');
    const cases = [
      'throws before accept',
      'throws after accept',
      'exactly one',
      'Timeout: fetch stub rejects',
      'Brevo 429',
      'Config failure',
      'Recipient refusal',
      'duplicate cron run',
      'Duplicate/concurrent cron runs',
      'Preparation throw',
      'Claim insert database error',
      'Release delete failure',
      'Log hygiene',
    ];
    for (const c of cases) {
      expect(doc, `missing merge-time runtime case: ${c}`).toContain(c);
    }
  });

  it('covers operator visibility and the manual-release procedure', () => {
    expect(lower).toContain('operator visibility and manual release');
    expect(lower).toContain('indistinguishable');
    expect(lower).toContain('manual release procedure');
    expect(lower).toContain('never bulk-delete');
    expect(lower).toContain('uncertainty resolves to keeping');
  });

  it('covers digest claim expiry and cron dry-run interactions', () => {
    expect(lower).toContain('digest claim expiry');
    expect(doc).toContain('160000');
    expect(lower).toContain('must not expire');
    expect(lower).toContain('burns claims');
    expect(lower).toContain('zero claim writes');
  });

  it('is honest that this lane implements and proves nothing at runtime', () => {
    expect(lower).toContain('not implemented');
    expect(lower).toContain('not proven in production');
    expect(lower).toContain('sends no email');
    expect(lower).toContain('no checklist moves');
  });

  it('contains no personal email address or phone number', () => {
    const emails = doc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    // The only address allowed anywhere in this flow is the public support one.
    expect([...new Set(emails)]).toEqual(['support@scopeiron.ca']);
    // North-American phone shapes; dates/SHAs/prices must not trip this.
    expect(doc).not.toMatch(/\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/);
  });

  it('contains no instruction to send anything now', () => {
    expect(lower).not.toContain('send now');
    expect(lower).not.toContain('send it now');
    expect(lower).not.toContain('trigger a send');
    expect(lower).not.toContain('enable sending');
    expect(lower).not.toContain('turn on sending');
  });
});

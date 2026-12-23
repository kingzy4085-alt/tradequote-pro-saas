// Lane CW guard test: pins docs/outreach-scrub-seed-gate-checklist.md, the
// single ordered gate sequence from scrub landing to Kyle's sending flip.
// Docs guard only: it proves the checklist still states the gate order,
// the blocked-today facts, and the sending-off posture; it does not prove
// any runtime scrubbing, seed, or send.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(
  join(process.cwd(), 'docs/outreach-scrub-seed-gate-checklist.md'),
  'utf8',
);
const flat = doc.replace(/\s+/g, ' ');

describe('Outreach scrub + seed-gate checklist (Lane CW)', () => {
  it('is honest that nothing is implemented, sent, or proven', () => {
    expect(flat).toContain('checklist only. Nothing in this document is implemented, merged, deployed, or proven in production, and no email has been sent');
    expect(flat).toContain('Nothing in this checklist authorizes a merge, a deploy, a migration, a cleanup run, a seed, or a send');
    expect(flat).toContain('Sending stays off: `sending_enabled=false`, no prospect email has ever been sent, and the seed has never run');
    expect(flat).toContain('no checklist moves on this doc');
  });

  it('pins verified heads, PR numbers, and the unapplied migration', () => {
    for (const s of ['acb856d', '6d8587f', 'bfd68c7', '8d9f972', 'fb264cd', '18c75dc', '9e55c6e', '1241ed6', '20261220120000']) {
      expect(doc).toContain(s);
    }
    for (const s of ['PR #155', 'PR #109', 'PR #112', 'PR #101', 'PR #86']) {
      expect(doc).toContain(s);
    }
    expect(flat).toContain('canonical migration `20261220120000`, **NOT APPLIED**');
    expect(flat).toContain('local only at `8d9f972`, branch absent on the remote');
    expect(flat).toContain('local only at `fb264cd`, branch absent on the remote');
    expect(flat).toContain('Still contains provider-body logging (300-char slice)');
  });

  it('pins seed prerequisites without claiming them live', () => {
    expect(flat).toContain('`include:spf.brevo.com`');
    expect(flat).toContain('`OUTREACH_ENABLED=true` is set in Vercel Production but takes effect only on the next production deploy');
    expect(flat).toContain('never handle, paste, or log secret values');
    expect(flat).toContain('Kyle approved SPF + seed on 2026-12-20, waiting out the Vercel limit');
    expect(flat).toContain('do not retry Vercel, do not weaken branch protection');
  });

  it('pins CASL guardrails', () => {
    expect(flat).toContain('documented consent only, no scraped or purchased lists, sender identification plus mailing address plus working unsubscribe in every message, suppression honoured before any send, own-inbox seed first');
    expect(flat).toContain('small Saskatchewan/Alberta electrical batch only on Kyle\'s explicit say-so');
  });

  it('keeps the gate order (a) through (i)', () => {
    const markers = [
      '### (a) Land and deploy the scrub code',
      '### (b) Count-only inventory, backup, separately-approved historical cleanup',
      '### (c) Migration `20261220120000` apply gate',
      '### (d) Deploy with `OUTREACH_ENABLED` effective, `sending_enabled` still false',
      '### (e) Dry seed',
      '### (f) Real own-inbox seed, with inbox and unsubscribe checks',
      '### (g) Proof/test-data wipe and dashboard-zero',
      '### (h) Dry batch, sent 0',
      "### (i) Kyle's explicit flip decision",
    ];
    const positions = markers.map((m) => doc.indexOf(m));
    for (const p of positions) expect(p).toBeGreaterThan(-1);
    expect([...positions].sort((x, y) => x - y)).toEqual(positions);
    expect(flat).toContain('"merged in git" is never "live", and "live" is never "proven" until signed-in production proof is captured');
  });

  it('gives every step precondition, shape, evidence, stop, and rollback', () => {
    for (const label of ['Precondition:', 'Command/route shape:', 'Expected evidence:', 'Stop criteria:', 'Rollback:']) {
      expect(doc.split(label).length - 1).toBe(9);
    }
  });

  it('pins scrub landing choices: amend #109, CL own PR, #112 defence in depth', () => {
    expect(flat).toContain('CB amends PR #109 (preferred) versus standalone');
    expect(flat).toContain('#109 must not merge while it still slices 300 chars of provider body');
    expect(flat).toContain('CL lands as its own outreach PR');
    expect(flat).toContain('PR #112 (Sentry scrubbing, head `9e55c6e`) lands as defence in depth, never as a substitute for scrubbing at the source');
    expect(flat).toContain('One shared provider-code allowlist across transactional and outreach');
  });

  it('pins historical cleanup: count-only, PITR, replace, separate approval', () => {
    expect(flat).toContain('**separate explicit approval for the cleanup run itself**');
    expect(flat).toContain('Counts only: never select, export, paste, or attach the stored values');
    expect(flat).toContain('Confirm a PITR backup point exists before any update');
    expect(flat).toContain('becomes exactly `HTTP <status>`; any other non-conforming value becomes `Scrubbed`');
    expect(flat).toContain('The old seed row is never deleted');
    expect(flat).toContain('second run changing zero rows');
  });

  it('pins the migration gate as per-migration approval plus backup', () => {
    expect(flat).toContain("**Kyle's per-migration approval naming `20261220120000`**");
    expect(flat).toContain('no ad-hoc SQL edits, no other migration bundled in silently');
    expect(flat).toContain('forward-fix migration only, separately approved');
  });

  it('pins deploy verification with sending still false', () => {
    expect(flat).toContain('setting the variable was not the same as it being live');
    expect(flat).toContain('`sendingEnabled: false` (counts only, no addresses)');
    expect(flat).toContain('explicit verification that `sending_enabled=false` in `outreach_settings` after the deploy');
    expect(flat).toContain('The deploy must not flip the kill switch');
  });

  it('pins dry seed before real seed, own inboxes only', () => {
    expect(flat).toContain('body `{ seed: true, dryRun: true }`');
    expect(flat).toContain('body `{ seed: true, dryRun: false }`');
    expect(flat).toContain('no address is accepted from the caller, and no prospect address is ever used as seed proof');
    expect(flat).toContain('A seed that succeeded before the scrub deploy does not satisfy this gate');
    expect(flat).toContain('messages found in the inbox, not spam, at both addresses');
    expect(flat).toContain('a re-seed reports that inbox as opted out and sends it nothing (suppression honoured)');
  });

  it('pins wipe preserving consent records and dry batch sent 0', () => {
    expect(flat).toContain('the wipe must not erase the seed proof or any outreach send-log/consent record');
    expect(flat).toContain('dashboard at zero for test clients/projects and proof records');
    expect(flat).toContain('summary with `dryRun: true`, `sent: 0`, `seedReady: true`, `sendingEnabled: false`');
    expect(flat).toContain('a queue that cannot show consent basis and source per lead fails here, before any flip');
  });

  it('pins the flip as Kyle explicit decision alone, with kill-switch rollback', () => {
    expect(flat).toContain("only on Kyle's explicit say-so naming the flip and the batch scope, set `sending_enabled=true`");
    expect(flat).toContain('No agent flips this on inference, standing approval, or checklist completion');
    expect(flat).toContain('set `sending_enabled=false` immediately — the kill switch is re-checked during a batch');
  });

  it('states plainly what is blocked today and by what', () => {
    expect(flat).toContain('## Blocked today, plainly');
    expect(flat).toContain('CB and CL are local-only packs (branches absent; fresh push approval needed naming each write)');
    expect(flat).toContain('Vercel Hobby daily deployment limit; production still `6d8587f`');
    expect(flat).toContain("Kyle's explicit decision only, after (a)–(h) evidence exists. Not today");
  });

  it('contains no email addresses beyond the two own inboxes', () => {
    const emails = doc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect([...new Set(emails)].sort()).toEqual([
      'hello@scopeiron.ca',
      'support@scopeiron.ca',
    ]);
  });

  it('contains no secret-shaped strings or personal contact details', () => {
    expect(doc).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    expect(doc).not.toMatch(/Bearer\s+[A-Za-z0-9]/);
    expect(doc).not.toMatch(/xkeysib-[A-Za-z0-9]/);
    expect(doc).not.toMatch(/\bsk-[A-Za-z0-9]{8,}/);
    expect(doc).not.toMatch(/\bghp_[A-Za-z0-9]{8,}/);
    expect(doc).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/);
    expect(doc).not.toMatch(/[A-Za-z0-9+/]{40,}={0,2}/);
  });
});

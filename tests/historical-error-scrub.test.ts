// Lane CO guard test: pins docs/historical-error-scrub.md, the
// specification for inventorying, backing up, replacing, and verifying
// error text already stored in outreach_send_log.detail and
// outreach_leads.last_error — count-only, no values ever read out.
// Docs guard only: it proves the spec still says what the cleanup must
// do; it does not prove any production row was counted or scrubbed,
// which the spec lists as owed fixture tests and a count record.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(join(process.cwd(), 'docs/historical-error-scrub.md'), 'utf8');
const flat = doc.replace(/\s+/g, ' ');

describe('Historical error scrub spec (Lane CO)', () => {
  it('is honest that nothing is implemented, merged, or proven', () => {
    expect(flat).toContain('specification only. Nothing in this document is implemented, merged, deployed, or proven in production');
    expect(flat).toContain('Nothing in this spec authorizes a merge, a deploy, a seed, a send, or a delete');
    expect(flat).toContain('no checklist moves on this doc');
    expect(flat).toContain('Running the cleanup itself needs its own explicit approval');
    expect(flat).toContain('local only at `8d9f972` — guard 17/17 locally, not on the remote');
    expect(flat).toContain('Do not cite CL as merged');
  });

  it('names the base and production build', () => {
    for (const s of ['acb856d', '6d8587f', '8d9f972']) {
      expect(doc).toContain(s);
    }
    expect(flat).toContain('Whether any such row exists in production is unknown until the count-only inventory');
    expect(flat).toContain('nobody needs to look at a value to find out');
  });

  it('cites the historical writers into both database fields', () => {
    for (const s of [
      'lib/outreach.ts:481',
      'lib/outreach.ts:482',
      'lib/outreach.ts:483',
      'lib/outreach.ts:486',
      'lib/outreach.ts:498-499',
      'lib/outreach.ts:246',
    ]) {
      expect(doc).toContain(s);
    }
    expect(flat).toContain('200 chars of raw Brevo body');
    expect(flat).toContain('Truncation is not scrubbing');
    expect(flat).toContain('`err.message` verbatim → `last_error` and `detail`');
  });

  it('keeps growth_events inventory-only, never silently updated', () => {
    expect(flat).toContain('`growth_events.last_error` is written at `lib/growth-events.ts:244`');
    expect(flat).toContain('it is **not** updated by this cleanup');
    expect(flat).toContain('a separate decision with its own approval naming that table');
    expect(flat).toContain('does not silently join this cleanup');
  });

  it('pins consent preservation and that no app code reads the error text', () => {
    expect(flat).toContain('**No app code reads `last_error` or `detail` back.**');
    expect(flat).toContain('they are preserved exactly (section 6), never scrub targets');
    expect(flat).toContain('the send log is the consent record');
    expect(flat).toContain('seed proof (`lib/outreach.ts:257`)');
  });

  it('pins schema facts and the production-only leads table', () => {
    expect(flat).toContain('`outreach_send_log.detail` is `text`, nullable, no length or format check');
    expect(flat).toContain('`service_role` only');
    expect(flat).toContain('The definitions of `last_error`, `status`, and `brevo_message_id` are **not in the repo**');
    expect(flat).toContain('guarded-existence pattern');
    expect(flat).toContain('Nothing here assumes either');
  });

  it('pins that no retention job touches these tables', () => {
    expect(flat).toContain('**No retention job touches these tables.**');
    expect(flat).toContain('supabase/migrations/20261104000210_automation.sql:605-632');
    expect(flat).toContain('`outreach_send_log`, `outreach_leads`, and `growth_events` are not in the list');
    expect(flat).toContain('retained indefinitely until someone replaces or deletes it');
    expect(flat).toContain('every database backup, export, and point-in-time-recovery window inherits it');
  });

  it('pins the canonical forms and the replace mapping', () => {
    for (const s of ['HTTP 400 (code invalid_parameter)', 'Network error', 'Scrubbed']) {
      expect(doc).toContain(s);
    }
    expect(flat).toContain('a historical-only placeholder runtime code never writes');
    expect(flat).toContain('**Replace, don\'t delete.**');
    expect(flat).toContain('values are never set to `NULL` to fake a clean history');
    expect(flat).toContain('status 100–599');
    expect(flat).toContain('an empty or whitespace-only string');
    expect(flat).toContain('the cleanup never promotes a body-bearing value');
  });

  it('pins the shared exact-membership allowlist and no check constraint', () => {
    expect(flat).toContain('The code allowlist is exact membership, verified, fail-closed');
    expect(flat).toContain('share one allowlist');
    expect(flat).toContain('any code that cannot be verified drops out');
    expect(flat).toContain('**No check constraint in the cleanup.**');
    expect(flat).toContain('leave log rows stuck at `attempted`');
    expect(flat).toContain('**No new field smuggles the old value back.**');
  });

  it('pins the inventory as read-only, count-only, no values', () => {
    expect(flat).toContain('**Count-only, no values** is the whole design');
    expect(flat).toContain('**Queries return counts only.**');
    expect(flat).toContain('never `DISTINCT`-listed, never sampled');
    expect(flat).toContain('row ids, emails, subjects, and consent sources are never selected');
    expect(flat).toContain('**Read-only execution.**');
    expect(flat).toContain('`BEGIN READ ONLY`');
    expect(flat).toContain('**Nothing leaves the database except counts.**');
    expect(flat).toContain('class counts sum to the non-null total per field');
  });

  it('pins zero as a valid inventory result that stops the cleanup', () => {
    expect(flat).toContain('**Zero is a valid result.**');
    expect(flat).toContain('run no update, take no backup of values');
    expect(flat).toContain('nobody goes looking at values to double-check it');
    expect(flat).toContain('Zero non-conforming stops the cleanup here');
  });

  it('pins backup handling: PITR first, encrypted export, expiry, rehearsed restore', () => {
    expect(flat).toContain('**Prefer a point-in-time checkpoint over a value export.**');
    expect(flat).toContain('a backup of unscrubbed values is itself a copy of the leak');
    expect(flat).toContain('encrypted at rest, access-restricted to the operator, stored outside the repo');
    expect(flat).toContain('given an expiry date at creation');
    expect(flat).toContain('existence is proven by row count matching the inventory');
    expect(flat).toContain('**Restore is rehearsed before it is needed.**');
    expect(flat).toContain('**Rollback is column-scoped and time-boxed.**');
    expect(flat).toContain('never a whole-table restore');
  });

  it('pins the separate batch-update approval gate with no silent retry', () => {
    expect(flat).toContain('**Separate explicit approval.**');
    expect(flat).toContain('Approval of this spec, of CL, or of the implementing PR is not approval to run the update');
    expect(flat).toContain('no silent retry, no "while I\'m here" extension to other tables or fields');
    expect(flat).toContain('**No new leaks during the run.**');
    expect(flat).toContain('anything written after the cutoff is inventoried separately afterwards, never swept in uncounted');
  });

  it('pins batched, idempotent mechanics touching only two columns', () => {
    expect(flat).toContain('**Batched and idempotent.**');
    expect(flat).toContain('a second full run changes zero rows');
    expect(flat).toContain('reporting rows changed per batch as counts only');
    expect(flat).toContain('**Only two columns change.**');
    expect(flat).toContain('No row is deleted; no `attempted` row is "tidied" into another outcome');
    expect(flat).toContain('only counts in the run record');
  });

  it('pins verification by re-inventory and reconciliation, still no values', () => {
    expect(flat).toContain('**Non-conforming count is zero**');
    expect(flat).toContain('using the identical saved queries from section 4');
    expect(flat).toContain('**Totals reconcile.**');
    expect(flat).toContain('**Nothing else moved.**');
    expect(flat).toContain('**Idempotence proven by count.**');
    expect(flat).toContain('investigated from counts, not by reading values out');
  });

  it('pins the fresh own-inbox seed gate and no seed-row deletion', () => {
    expect(flat).toContain('`seedProven` (`lib/outreach.ts:256-260`, enforced at `:289-292`)');
    expect(flat).toContain('Keep `sending_enabled` off until a fresh own-inbox seed has run after the CL scrub deploy');
    expect(flat).toContain('do not delete the old seed row to force it — the row is a send record');
    expect(flat).toContain('that wipe does not delete outreach send-log or consent records');
  });

  it('pins Sentry/log/n8n retention and rotate-first on key material', () => {
    expect(flat).toContain('no `beforeSend`, no `beforeBreadcrumb`, no PII scrubbing configured');
    expect(flat).toContain('onRequestError = Sentry.captureRequestError');
    expect(flat).toContain('**Count-only search.**');
    expect(flat).toContain('**Key material means rotate first.**');
    expect(flat).toContain('scrubbing a log does not un-leak a key');
    expect(flat).toContain('**Recipient data is a retention decision.**');
    expect(flat).toContain('**Backups expire on their own clock.**');
    expect(flat).toContain('`sendDefaultPii` stays unset/false');
  });

  it('pins the fixture tests owed, including inventory output with no values', () => {
    expect(flat).toContain('Fixture rows only, obviously fake canary strings, no real addresses, no production data');
    expect(flat).toContain('its output contains no canary and no stored value of any row');
    expect(flat).toContain('**Idempotence and resume.**');
    expect(flat).toContain('**Cutoff.**');
    expect(flat).toContain('**Gate equivalence.**');
    expect(flat).toContain('**Backup drill.**');
    expect(flat).toContain('**Guarded table.**');
    expect(flat).toContain('they prove nothing about production rows');
  });

  it('pins order and out-of-scope so nobody claims coverage', () => {
    expect(flat).toContain('Merging this spec is not that step, and this spec existing does not enable anything');
    expect(flat).toContain('transactional `lib/email.ts` (Lane CB), AI provider bodies, Supabase auth email');
    expect(flat).toContain('the retired desktop script `scripts/send-outreach.cjs` (it must stay retired)');
    expect(flat).toContain('the honest status is "historical cleanup specified, not run"');
  });

  it('contains no values: no addresses, no sample rows, no value-selecting SQL', () => {
    // The spec must model the rule it sets: placeholders only, never a
    // real or realistic stored value, address, or query that reads one out.
    expect(doc).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    expect(doc.toLowerCase()).not.toContain('select detail');
    expect(doc.toLowerCase()).not.toContain('select last_error');
    expect(doc.toLowerCase()).not.toContain('select distinct');
    expect(doc).not.toMatch(/unsubscribe\?e=/);
    expect(flat).toContain('`HTTP 400: <provider body>`');
    expect(flat).toContain('`HTTP 400 (code <unverified>)`');
  });
});

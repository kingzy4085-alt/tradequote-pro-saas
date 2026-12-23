// Lane CQ guard test: pins docs/semantic-status-decisions.md — the
// semantic status decision pack for Kyle — against the source literals
// it cites. Docs guard only: it reads the document and the cited
// source files and fails if any of the seven decisions is presented
// as decided, if a recommendation hardens into an assumed mapping,
// or if the dashboard/overlay/pipeline consequences are dropped. It
// calls no API, reads no production data, applies no migration, and
// proves nothing about which values production actually holds.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/semantic-status-decisions.md', 'utf8');
const modules = readFileSync('lib/modules.ts', 'utf8');
const pipeline = readFileSync('lib/pipeline.ts', 'utf8');
const dashboard = readFileSync('lib/dashboard.ts', 'utf8');
const jobCost = readFileSync('lib/job-cost.ts', 'utf8');
const alerts = readFileSync('lib/alerts.ts', 'utf8');
const timecards = readFileSync('lib/timecards.ts', 'utf8');
const page = readFileSync('app/(app)/page.tsx', 'utf8');
const restore = readFileSync(
  'supabase/migrations/20261124070000_restore_production_uuid_workflow.sql',
  'utf8',
);
const snapshot = readFileSync(
  'supabase/repair-quarantine/20261123062831_remote_schema.sql',
  'utf8',
);

describe('semantic status decision pack (Lane CQ)', () => {
  it('pins decision-pack-only scope, base, production SHA, merge/apply/backfill nothing', () => {
    expect(doc).toContain('**decision pack only. Every decision below is OPEN. Nothing');
    expect(doc).toContain('here is decided, implemented, merged, applied, backfilled, deployed,');
    expect(doc).toContain('base');
    expect(doc).toContain('`release/v1` @ `acb856d`');
    expect(doc).toContain('Production live build `6d8587f` is **parent-supplied, UNVERIFIED');
    expect(doc).toContain('**Whether any value below exists in production is');
    expect(doc).toContain('**Merge nothing, apply nothing, backfill nothing** from this');
    // Predecessor lane stays local and is not depended on.
    expect(doc).toContain('Lane CP (status normalization migration spec) is');
    expect(doc).toContain('**local only** at `3f57d32`, guard 12/12.');
    expect(doc).toContain('approval is non-transferable');
    expect(doc).toContain('nobody retries a write on an expired');
  });

  it('pins no assumed mapping: recommendations are not decisions, all seven open', () => {
    expect(doc).toContain('**No mapping is assumed**');
    expect(doc).toContain('a recommendation');
    expect(doc).toContain('below is evidence-weighted advice, not a decision, and no');
    expect(doc).toContain("implementer may treat it as Kyle's ruling.");
    expect(doc).toContain('**All seven');
    expect(doc).toContain('checkboxes start unticked and stay unticked until Kyle rules.**');
    // Exactly seven open checkboxes, none ticked.
    expect(doc.match(/- \[ \] \*\*D[1-7] OPEN/g)).toHaveLength(7);
    expect(doc).not.toMatch(/- \[x\]/i);
    expect(doc).toContain('never rewrite an undecided value to the recommended');
    expect(doc).toContain('A semantic guess is the same defect with');
  });

  it('pins canonical registry literals in doc and source', () => {
    expect(modules.match(/statuses: \[/g)).toHaveLength(45);
    expect(modules).toContain("statuses: ['Draft', 'Submitted', 'Won', 'Lost']");
    expect(modules).toContain("statuses: ['Draft', 'Sent', 'Accepted', 'Declined']");
    expect(modules).toContain("statuses: ['Planning', 'Active', 'On Hold', 'Complete']");
    expect(modules).toContain("statuses: ['Submitted', 'Approved', 'Rejected', 'Exported']");
    expect(doc).toContain('Canonical vocabulary is the Title Case module registry,');
  });

  it('D1 pending: workflow evidence says pre-send, Sent option named dangerous', () => {
    expect(restore).toContain("'pending',");
    expect(snapshot).toContain(
      "if p_status = 'sent'     and p.status <> 'pending'              then raise exception 'proposal is %, cannot mark sent', p.status; end if;",
    );
    expect(snapshot).toContain(
      "if p.status <> 'sent' then raise exception 'proposal is % and cannot be decided', p.status; end if;",
    );
    expect(doc).toContain('`pending` is');
    expect(doc).toContain('**pre-send**, not awaiting-decision:');
    expect(doc).toContain('**Recommendation (not a decision): A, `Draft`**');
    expect(doc).toContain('B is the dangerous one.');
    expect(page).toContain(
      "{ label: 'Proposals Out', slug: 'proposals', caption: 'Sent, awaiting decision', statuses: ['Sent'] }",
    );
  });

  it('D2 estimate sent: ruled as a pair with D1, pipeline Submitted evidence', () => {
    expect(restore).toContain("set status = 'sent'");
    expect(pipeline).toContain(
      "{ key: 'sent', label: 'Sent', hint: 'Waiting on the client', accepts: { estimates: 'Submitted', proposals: 'Sent' }, tone: 'amber' }",
    );
    expect(doc).toContain('Canonical estimates have no `Sent`:');
    expect(doc).toContain('**Recommendation (not a decision): A, `Submitted`, but only');
    expect(doc).toContain('together with D1**');
    expect(doc).toContain('The pair must be');
    expect(doc).toContain('ruled as a pair');
    expect(page).toContain(
      "{ label: 'Open Estimates', slug: 'estimates', caption: 'Draft or submitted bids', statuses: ['Draft', 'Submitted'] }",
    );
  });

  it('D3 converted: Won evidence, win-rate consequence, adjacent values separate', () => {
    expect(restore).toContain("set status = 'converted'");
    expect(pipeline).toContain(
      "{ key: 'won', label: 'Won', hint: 'Accepted', accepts: { estimates: 'Won', proposals: 'Accepted' }, tone: 'green' }",
    );
    expect(doc).toContain('**Recommendation (not a decision): A, `Won`**');
    expect(doc).toContain('win rate');
    expect(doc).toContain('**Adjacent values Kyle should know exist in the snapshot');
    expect(doc).toContain('they are **not** covered by D3 and must not be swept');
    expect(snapshot).toContain(
      "update estimate_headers set status = case when p_accept then 'approved' else 'rejected' end where id = p.estimate_id;",
    );
  });

  it('D4 timecard open: stuck unreviewable today, Submitted vs new entry status', () => {
    expect(snapshot).toContain(
      "if tc.status <> 'submitted' then raise exception 'timecard not awaiting review (is %)', tc.status; end if;",
    );
    expect(timecards).toContain("status: 'Submitted',");
    expect(alerts).toContain("statuses: ['Submitted'], ageDays: 4, soon: 'Waiting on approval for {n}'");
    expect(doc).toContain('an `open` row is');
    expect(doc).toContain('**stuck**: entered, but not reviewable, not approvable');
    expect(doc).toContain('**Recommendation (not a decision): A, `Submitted`, if inventory');
    expect(doc).toContain('(C Rejected: closed as not viable.)');
    expect(page).toContain('label="Timecards to Approve"');
  });

  it('D5 approval_status: gate vocabulary, never conflated with estimate status', () => {
    expect(restore).toContain("e.approval_status <> 'approved'");
    expect(snapshot).toContain(
      '"approval_status" text                     NOT NULL DEFAULT \'not_required\'::text,',
    );
    expect(doc).toContain('Canonical base has **no**');
    expect(doc).toContain('**Hard rule under any option:** `approval_status = \'approved\'`');
    expect(doc).toContain('It must');
    expect(doc).toContain('never be mapped to `Won`, `Submitted`, or any registry status');
    expect(doc).toContain('is the approval gate itself wanted?');
  });

  it('D6 projects active: Active vs Planning, dashboard and overlay consequences', () => {
    expect(restore).toContain("'active', p.subtotal, p_start");
    expect(dashboard).toContain(
      "const active = jobs.filter((j) => j.project_status === 'Active' && j.status !== 'Closed');",
    );
    expect(page).toContain(
      "{ label: 'Active Projects', slug: 'projects', caption: 'Jobs in progress', statuses: ['Active'] }",
    );
    expect(doc).toContain('**Recommendation (not a decision): A, `Active`**');
    expect(doc).toContain('mapping to');
    expect(doc).toContain('Planning hides started jobs and their money.');
    expect(doc).toContain('it is a');
    expect(doc).toContain("lifecycle ruling, not a casing fix, so it is Kyle's to make.");
  });

  it('D7 blanket Active: vocabulary drift, per-module ruling, no global rename', () => {
    expect(modules).toContain("statuses: ['Lead', 'Active Client', 'Inactive']");
    expect(modules).toContain("statuses: ['To Do', 'In Progress', 'Done']");
    expect(modules).toContain("statuses: ['To Approve', 'Approved', 'Paid']");
    expect(doc).toContain('**This is vocabulary drift, not casing. There is no global');
    expect(doc).toContain('rename.** Each module needs its own ruling');
    expect(doc).toContain('**Recommendation (not a decision): A, module by module, with');
    expect(doc).toContain('No global rename under any option.');
    // Snapshot really carries the blanket defaults cited.
    expect(snapshot.match(/SET DEFAULT 'Active'::text;/g)?.length).toBeGreaterThan(10);
  });

  it('pins cross-cutting consequences: dashboard zeros, overlay, pipeline, writers', () => {
    expect(jobCost).toContain(".in('status', ['Sent', 'Overdue', 'Paid'])");
    expect(jobCost).toContain(".eq('status', 'Approved')");
    expect(pipeline).toContain(
      'return PIPELINE_STAGES.find((s) => s.accepts[card.kind] === card.status)?.key ?? null;',
    );
    expect(doc).toContain('**Dashboard honesty.**');
    expect(doc).toContain('dashboard zeros are not evidence:');
    expect(doc).toContain('**Overlay money.**');
    expect(doc).toContain('**Pipeline completeness.**');
    expect(doc).toContain('**Writer pairing.**');
    expect(doc).toContain('writers before backfill, constraints after');
    expect(doc).toContain('**Unknown stays unknown.**');
    expect(doc).toContain('No `else` branch, no coalesce to plausible.');
    // No consumer-side case folding as the fix.
    expect(doc).toContain('no D1–D7 option may be implemented by folding case');
  });

  it('contains no personal contact details and closes with all decisions open', () => {
    const emails = doc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(new Set(emails)).toEqual(new Set(['support@scopeiron.ca']));
    expect(doc).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    expect(doc).not.toMatch(/\(\d{3}\)\s*\d{3}/);
    expect(doc).toContain('**All seven decisions —');
    expect(doc).toContain('remain open for Kyle.**');
    expect(doc).toContain('Production presence of every value');
    expect(doc).toContain('above remains unestablished until the inventory gate runs');
  });
});

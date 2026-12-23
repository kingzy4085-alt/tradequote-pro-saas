// Lane CI guard test: pins docs/migration-renumber-checklist.md — the
// step-by-step for Option C (renumber 20261220170000 -> 20261220200000 in
// PR #140) if Kyle chooses it. Docs guard only: it reads the document and
// fails if the never-renumber-applied guard, an option, a reference site,
// or a proof step is dropped or softened. It renumbers nothing, connects
// to no database, and proves nothing about production history.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/migration-renumber-checklist.md', 'utf8');

describe('migration renumber checklist (Option C, Kyle decision owed)', () => {
  it('states up front that it renumbers, applies, merges, authorizes nothing', () => {
    expect(doc).toContain('renumbers nothing, applies nothing, merges');
    expect(doc).toContain('nothing, and authorizes nothing');
    expect(doc).toContain('if and only if Kyle chooses it');
    expect(doc).toContain('Until Kyle decides, no step below');
    expect(doc).toContain('`release/v1` @ `acb856d`');
    expect(doc).toContain('`6d8587f`');
    expect(doc).toContain('PR #140 @ `883afb0`, open, unmerged');
  });

  it('explains why: hardening last, filename order disagrees', () => {
    expect(doc).toContain('20261220170000');
    expect(doc).toContain('goes **last**, after');
    expect(doc).toContain('20261220180000');
    expect(doc).toContain('20261220190000');
    expect(doc).toContain('fail-closed default privileges only');
    expect(doc).toContain('supabase db push');
    expect(doc).toContain('Filename order and recommended order disagree');
  });

  it('keeps all four options with BT verdicts, C recommended conditional', () => {
    expect(doc).toContain('Option A — manual apply in recommended order, then repair history');
    expect(doc).toContain('supabase migration repair --status applied <version>');
    expect(doc).toContain('db push --include-all');
    expect(doc).toContain('Option B — `supabase db push` in filename order, as-is');
    expect(doc).toContain('**Not recommended**');
    expect(doc).toContain('Option C — renumber `170000` to `20261220200000` before it is applied');
    expect(doc).toContain('Recommended, conditional');
    expect(doc).toContain('Option D — split `170000`');
    expect(doc).toContain('Decision owed from Kyle');
    expect(doc).toContain('choose A2, or choose D');
  });

  it('pins the hard guard: never renumber an applied migration, no exceptions', () => {
    expect(doc).toContain('never renumber an applied migration');
    expect(doc).toContain('**Never rename or renumber a migration that has been applied anywhere**');
    expect(doc).toContain('only while `170000` is applied');
    expect(doc).toContain('nowhere**, and proving that is Phase 1, not an assumption');
    expect(doc).toContain('inviting a');
    expect(doc).toContain('double-apply');
    expect(doc).toContain('This');
    expect(doc).toContain('guard has no exceptions');
  });

  it('phase 0/1: renumber approval distinct, history proof applied-nowhere', () => {
    expect(doc).toContain('Kyle explicitly approves renumbering `20261220170000`');
    expect(doc).toContain('It is **not** apply approval');
    expect(doc).toContain('supabase migration list --linked');
    expect(doc).toContain('supabase_migrations.schema_migrations');
    expect(doc).toContain("where version in ('20261220170000', '20261220200000')");
    expect(doc).toContain('Expected: **zero rows**');
    expect(doc).toContain('Ask, don\'t assume');
    expect(doc).toContain('preview branches, staging projects');
    expect(doc).toContain('no existing `20261220200000_*` file');
    expect(doc).toContain('timestamp after `20261220200000`');
    expect(doc).toContain('20261220060000_fleet_service_alerts.sql');
  });

  it('phase 2: reference search commands and every known #140 site named', () => {
    for (const cmd of [
      "git grep -n '20261220170000'",
      "git grep -n '170000'",
      "git grep -n 'public_privilege_hardening'",
      "git grep -n 'public-privilege-hardening'",
    ]) {
      expect(doc).toContain(cmd);
    }
    expect(doc).toContain('docs/public-privilege-hardening.md` line 3');
    expect(doc).toContain('then this `…170000` last');
    expect(doc).toContain('Queued migrations 120000–160000 are unaffected');
    expect(doc).toContain('tests/public-privilege-hardening.test.ts` line 1');
    expect(doc).toContain('tests/public-privilege-hardening.test.ts` line 12');
    expect(doc).toContain("const MIGRATION = '20261220170000_public_privilege_hardening.sql'");
    expect(doc).toContain('tests/public-privilege-hardening.test.ts` line 91');
    expect(doc).toContain("describe('20261220170000_public_privilege_hardening'");
    // Internal names carry no timestamp and must not be churned.
    expect(doc).toContain('**Not** renamed');
    // Local BK/BT packs cite 170000 and must not land stale.
    expect(doc).toContain('docs/migration-queue.md');
    expect(doc).toContain('docs/migration-apply-tooling.md');
    expect(doc).toContain('neither may land still saying `170000`');
    expect(doc).toContain('a stale `170000` reference anywhere after the rename is a');
  });

  it('phase 3: #140 owner renames in #140, git mv, no SQL content change', () => {
    expect(doc).toContain('The #140 owner does the rename in #140');
    expect(doc).toContain('not a drive-by in another');
    expect(doc).toContain('git mv supabase/migrations/20261220170000_public_privilege_hardening.sql');
    expect(doc).toContain('supabase/migrations/20261220200000_public_privilege_hardening.sql');
    expect(doc).toContain('**No SQL content change.**');
    expect(doc).toContain('byte-identical');
    expect(doc).toContain('git diff --find-renames');
    expect(doc).toContain('written, NOT APPLIED, merging applies nothing');
  });

  it('phase 4: db:check limits stated, rehearsal and neighbours re-run', () => {
    expect(doc).toContain('npm run db:check');
    expect(doc).toContain('scripts/check-migrations.ts');
    expect(doc).toContain('It does not');
    expect(doc).toContain('check apply order, history, or content');
    expect(doc).toContain('tests/public-privilege-hardening.test.ts');
    expect(doc).toContain('idempotent x2');
    expect(doc).toContain('tests/rls.test.ts');
    expect(doc).toContain('tests/portal.test.ts');
    expect(doc).toContain('npm run typecheck');
    expect(doc).toContain('zero live');
    expect(doc).toContain('hardening last by construction');
  });

  it('phase 5: apply approval re-names new timestamp, dry-run, history proof', () => {
    expect(doc).toContain('Kyle explicitly approves applying `20261220200000`');
    expect(doc).toContain('Approval');
    expect(doc).toContain('given earlier for `170000` does not transfer to `200000`');
    expect(doc).toContain('pre-apply read-only checks 1–5');
    expect(doc).toContain('fresh production backup/snapshot');
    expect(doc).toContain('reviewed `--dry-run`');
    expect(doc).toContain('history shows');
    expect(doc).toContain('`20261220200000` recorded once, in order');
    expect(doc).toContain('No `supabase migration repair` is needed under Option C');
    expect(doc).toContain('merge lanes →');
    expect(doc).toContain('signed-in proof → wipe test data → own-inbox seed');
  });

  it('rollback: revert only pre-apply, post-apply per #140, mid-window stop', () => {
    expect(doc).toContain('rollback is reverting the rename');
    expect(doc).toContain('only** while the migration is still applied');
    expect(doc).toContain('nowhere under either name');
    expect(doc).toContain('object-by-object from the saved pre-apply');
    expect(doc).toContain('never a blanket `grant all … to public`');
    expect(doc).toContain('migration repair --status reverted');
    expect(doc).toContain('Discovered mid-window that `170000` was applied somewhere after all');
    expect(doc).toContain('stop the session');
  });

  it('stop criteria and honesty limits are explicit', () => {
    expect(doc).toContain('Stop criteria (any one halts the renumber)');
    expect(doc).toContain('Kyle has not explicitly approved the renumber');
    expect(doc).toContain('applied-nowhere');
    expect(doc).toContain('cannot be proven');
    expect(doc).toContain('No production database was connected to or written');
    expect(doc).toContain('no migration was applied or renumbered, nothing was merged');
    expect(doc).toContain('20261220190000` remains pending-PR');
  });

  it('contains no personal contact details', () => {
    const emails = doc.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(new Set(emails)).toEqual(new Set(['support@scopeiron.ca']));
    expect(doc).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    expect(doc).not.toMatch(/\(\d{3}\)\s*\d{3}/);
  });
});

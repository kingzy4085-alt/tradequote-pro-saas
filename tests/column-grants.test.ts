// Guard for docs/column-grants.md: five tables (companies, timecards, projects,
// change_orders, proposal_follow_ups) have column-level SELECT grants for `authenticated` instead of
// table-wide SELECT, so a column added later gets no privilege until a migration
// grants it — the trap Lane BC hit in PR #141. This suite re-parses the
// migrations so a sixth column-grant table (or a new grant on a known one)
// cannot land without the inventory doc being updated.
//
// Limits, honestly: parsing is textual. It recognises plain
// `grant|revoke <priv> (<cols>) on public.<table>` and the dynamic
// `format('grant select (%s) on public.<table> …')` form the existing
// migrations use. A grant assembled by concatenation, a loop over table names,
// or `execute` with a variable table name would evade it. It also cannot see
// production: grants made by hand in the dashboard are invisible here, which is
// why the doc carries read-only verification SQL.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(root, 'supabase', 'migrations');
const doc = readFileSync(join(root, 'docs', 'column-grants.md'), 'utf8');

const migrationFiles = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort();
const migrations = migrationFiles.map((name) => ({
  name,
  sql: readFileSync(join(migrationsDir, name), 'utf8'),
}));

type ColumnGrant = { file: string; verb: string; privilege: string; table: string };

// Plain form: grant update (name, …) on public.companies to authenticated;
// Dynamic form: execute format('grant select (%s) on public.companies to …', …)
// Function grants (grant execute on function …) never match: the privilege word
// must be a table privilege immediately followed by a column list.
const COLUMN_GRANT =
  /\b(grant|revoke)\s+(select|insert|update|delete|references)\s*\(([^)]*)\)\s+on\s+(?:table\s+)?public\.([a-z_][a-z0-9_]*)/gi;

const columnGrants: ColumnGrant[] = migrations.flatMap(({ name, sql }) =>
  [...sql.matchAll(COLUMN_GRANT)].map((m) => ({
    file: name,
    verb: m[1].toLowerCase(),
    privilege: m[2].toLowerCase(),
    table: m[4].toLowerCase(),
  })),
);

// Pinned from the 2026-12-20 audit of all 54 migrations on release/v1 (acb856d).
// If this set legitimately grows, add the table to docs/column-grants.md first,
// then extend this pin in the same PR.
const KNOWN_TABLES = ['change_orders', 'companies', 'projects', 'proposal_follow_ups', 'timecards'];

// Columns each dynamic re-grant deliberately withholds from `authenticated`,
// with the migration that withholds them. The doc must name every one, so a
// future author can tell a deliberate exclusion from the trap.
const EXCLUSIONS: Record<string, { file: string; columns: string[] }> = {
  companies: {
    file: '20261104000320_review_fixes.sql',
    columns: ['default_labour_rate', 'default_markup', 'stripe_customer_id', 'stripe_subscription_id'],
  },
  timecards: {
    file: '20261104000100_timecards.sql',
    columns: ['hourly_cost', 'labour_cost'],
  },
  projects: {
    file: '20261104000310_contract_rules.sql',
    columns: ['contract_value', 'approved_changes', 'revised_contract'],
  },
  change_orders: {
    file: '20261104000320_review_fixes.sql',
    columns: ['material_cost', 'labour_rate', 'markup_pct', 'budget_cost', 'cost_impact', 'price', 'tax', 'total'],
  },
};

describe('column-grant inventory (docs/column-grants.md)', () => {
  it('finds the column-level grants in the migrations at all', () => {
    // Sanity floor: if the parser ever stops matching (SQL style change), fail
    // loudly here instead of silently guarding nothing. Audit found 10
    // statements: 4 dynamic select re-grants, companies named update list x2,
    // tax_number select+update, logo_path select+update.
    expect(migrationFiles.length).toBeGreaterThanOrEqual(54);
    expect(columnGrants.length).toBeGreaterThanOrEqual(10);
  });

  it('every table with column-level grants is in the doc inventory', () => {
    const tables = [...new Set(columnGrants.map((g) => g.table))].sort();
    expect(tables).toEqual(KNOWN_TABLES);
    for (const table of tables) {
      expect(doc, `docs/column-grants.md must inventory public.${table}`).toContain(`public.${table}`);
    }
  });

  it('every migration containing a column grant is cited in the doc', () => {
    for (const file of [...new Set(columnGrants.map((g) => g.file))]) {
      expect(doc, `docs/column-grants.md must cite ${file}`).toContain(file);
    }
  });

  it('the withheld columns and their source migrations are named in the doc', () => {
    for (const [table, { file, columns }] of Object.entries(EXCLUSIONS)) {
      expect(doc).toContain(file);
      for (const column of columns) {
        expect(doc, `${table}.${column} exclusion must be documented`).toContain(column);
      }
      // The exclusion list in the migration itself still matches the pin.
      const sql = migrations.find((m) => m.name === file)?.sql ?? '';
      for (const column of columns) {
        expect(sql, `${file} should still withhold ${table}.${column}`).toContain(`'${column}'`);
      }
    }
  });

  it('post-grant companies columns that granted correctly stay documented', () => {
    for (const needle of [
      '20261112000030_company_tax_number.sql',
      'tax_number',
      '20261113000140_company_logo_and_closure.sql',
      'logo_path',
    ]) {
      expect(doc).toContain(needle);
    }
  });

  it('queued written-not-applied migrations are assessed, incl. PR #141', () => {
    for (const stamp of [
      '20261220120000',
      '20261220130100',
      '20261220130200',
      '20261220130300',
      '20261220130400',
      '20261220130500',
      '20261220140000',
      '20261220150000',
      '20261220160000',
      '20261220170000',
      '20261220180000',
    ]) {
      expect(doc, `queued migration ${stamp} must be assessed`).toContain(stamp);
    }
    // Lane BC did it right: select grant on the two new companies columns,
    // no update grant on billing state.
    expect(doc).toContain('PR #141');
    expect(doc).toContain('cancel_at_period_end');
    expect(doc).toContain('canceled_at');
  });

  it('doc carries the author checklist', () => {
    for (const needle of [
      'Author checklist',
      'only if the UI',
      'Never grant `update` on billing or security state',
      '`service_role` is unaffected',
      'RLS and column privileges are different gates',
      'which **rows**',
      'which **columns**',
    ]) {
      expect(doc, `checklist must mention: ${needle}`).toContain(needle);
    }
  });

  it('doc carries failure symptoms and diagnosis steps', () => {
    for (const needle of [
      'permission denied for column',
      '42501',
      'PostgREST',
      'Diagnosis steps',
      'Works in the dashboard, breaks in',
    ]) {
      expect(doc, `diagnosis must mention: ${needle}`).toContain(needle);
    }
  });

  it('doc carries read-only production verification SQL', () => {
    for (const needle of [
      'information_schema.column_privileges',
      'information_schema.columns',
      'information_schema.table_privileges',
      'pg_attribute',
      'attacl',
      'read-only',
    ]) {
      expect(doc, `verification SQL must mention: ${needle}`).toContain(needle);
    }
    // The SQL in the doc is for Kyle to run in production: it must stay
    // read-only. No grant/revoke/update/delete/insert statements in sql fences.
    const sqlBlocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(sqlBlocks.length).toBeGreaterThanOrEqual(3);
    for (const block of sqlBlocks) {
      expect(block.trimStart().toLowerCase()).toMatch(/^select\b/);
      expect(block).not.toMatch(/\b(grant|revoke|insert|update|delete|alter|drop|create)\b/i);
    }
  });

  it('doc contains no personal contact details', () => {
    expect(doc).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    expect(doc).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
  });
});

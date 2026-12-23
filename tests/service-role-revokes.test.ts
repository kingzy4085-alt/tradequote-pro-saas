// Lane AU rehearsal for 20261220140000_service_role_explicit_revokes.sql (file only, NOT applied
// to production by this PR). Embedded Postgres (PGlite) with Supabase's default privileges, which
// start every new table open to anon/authenticated/service_role until a migration revokes that.
//
// Two shapes are rehearsed:
//   fresh      — bootDb runs every migration in filename order, this one included, on an empty DB.
//   prod-like  — the six tables are then re-granted to the client roles, simulating the production
//                drift Lane AL (PR #131) reported, and the migration is re-run twice on top.
// In both shapes anon and authenticated must be denied at the privilege layer (not merely see zero
// rows through RLS), and the service-role path the cron/webhook/email senders use must be unaffected.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const MIGRATION = '20261220140000_service_role_explicit_revokes.sql';
const TABLES = [
  'automation_events',
  'automation_rules',
  'automation_runs',
  'digest_sends',
  'stripe_events',
  'trial_emails',
] as const;

const users = { owner: { id: '00000000-0000-4000-8000-000000001400', email: 'owner@revokes.ca' } };
type Row = Record<string, any>;

let t: TestDb<keyof typeof users>;

const clientGrants = () =>
  t.asSystem<Row>(
    `select table_name, grantee, privilege_type
       from information_schema.role_table_grants
      where table_schema = 'public' and table_name = any($1) and grantee in ('anon', 'authenticated')
      order by 1, 2, 3`,
    [[...TABLES]],
  );

async function expectClientsDenied() {
  for (const table of TABLES) {
    // Privilege-layer denial, for a visitor and for a signed-in user, on read and on write.
    expect(await t.fails(null, `select * from public.${table} limit 1`), `anon select ${table}`).toMatch(/permission denied/);
    expect(await t.fails('owner', `select * from public.${table} limit 1`), `authenticated select ${table}`).toMatch(/permission denied/);
    expect(await t.fails(null, `delete from public.${table}`), `anon delete ${table}`).toMatch(/permission denied/);
    expect(await t.fails('owner', `truncate public.${table}`), `authenticated truncate ${table}`).toMatch(/permission denied/);
  }
  expect(await clientGrants()).toEqual([]);
}

async function expectServiceRoleUnaffected(tag: string) {
  for (const table of TABLES) {
    const rows = await t.asService<Row>(`select count(*)::int as n from public.${table}`);
    expect(rows[0].n, `service_role select ${table}`).toBeGreaterThanOrEqual(0);
  }
  // The two tables with no foreign keys take a real service-role write, as the webhook/cron do.
  await t.asService(`insert into public.stripe_events (id, type) values ($1, 'lane.au.rehearsal')`, [`evt_lane_au_${tag}`]);
  await t.asService(`insert into public.automation_runs (run_date, job) values (current_date, $1)`, [`lane-au-${tag}`]);
  const [evt] = await t.asService<Row>(`select type from public.stripe_events where id = $1`, [`evt_lane_au_${tag}`]);
  expect(evt.type).toBe('lane.au.rehearsal');
}

beforeAll(async () => {
  t = await bootDb(users);
});

describe('the migration file itself', () => {
  it('revokes from anon/authenticated only and never touches service_role', () => {
    const sql = readMigration(MIGRATION);
    expect(sql).toMatch(/revoke all on table public\.%I from anon, authenticated/);
    for (const table of TABLES) expect(sql, table).toContain(`'${table}'`);
    // service_role may be mentioned in comments, but no grant/revoke statement may name it.
    const statements = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    expect(statements).not.toMatch(/(grant|revoke)[^;]*service_role/i);
    expect(statements).not.toMatch(/create policy|drop policy/i);
  });

  it('sorts after the parked lane migrations it must not collide with', () => {
    // Lane N parked 20261220130100-130500, outreach #101 parked 20261220120000.
    expect(MIGRATION > '20261220130500').toBe(true);
    expect(readFileSync(`supabase/migrations/${MIGRATION}`, 'utf8').length).toBeGreaterThan(0);
  });
});

describe('fresh database (all migrations, this one included)', () => {
  it('all six tables exist with RLS enabled and no client policies', async () => {
    const rows = await t.asSystem<Row>(
      `select c.relname as table_name, c.relrowsecurity as rls
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = any($1) order by 1`,
      [[...TABLES]],
    );
    expect(rows.map((r) => r.table_name)).toEqual([...TABLES].sort());
    expect(rows.every((r) => r.rls === true)).toBe(true);
    const policies = await t.asSystem<Row>(
      `select tablename, policyname from pg_policies where schemaname = 'public' and tablename = any($1)`,
      [[...TABLES]],
    );
    expect(policies).toEqual([]);
  });

  it('anon and authenticated are denied; service_role still reads and writes', async () => {
    await expectClientsDenied();
    await expectServiceRoleUnaffected('fresh');
  });
});

describe('prod-like drift, migration re-run twice', () => {
  it('re-granting the client roles is undone by the migration, twice in a row', async () => {
    // Simulate production drift: default privileges / a stray grant left the client roles holding
    // privileges, so only RLS-with-no-policy stood between them and the rows.
    for (const table of TABLES) {
      await t.asSystem(`grant all on table public.${table} to anon, authenticated`);
    }
    expect((await clientGrants()).length).toBeGreaterThan(0);
    // With a grant but no policy, a signed-in read succeeds and sees nothing — the weak state.
    expect(await t.as('owner', `select * from public.stripe_events limit 1`)).toEqual([]);

    const sql = readMigration(MIGRATION);
    await t.pg.exec(sql);
    await expectClientsDenied();
    await expectServiceRoleUnaffected('drift1');

    // Idempotent: a second run changes nothing and does not error.
    await t.pg.exec(sql);
    await expectClientsDenied();
    await expectServiceRoleUnaffected('drift2');
  });
});

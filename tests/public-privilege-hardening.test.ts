// PUBLIC/default-privilege hardening (20261220170000), rehearsed in PGlite.
// Fresh migrations already end with no PUBLIC grant anywhere, so this file first
// manufactures production-like drift -- PUBLIC granted all over the service-role
// tables, a tenant table, a column, the portal RPCs and a trigger function --
// then proves the migration removes exactly that, keeps service_role and
// authenticated working, leaves an unknown PUBLIC-only function alone, makes
// future objects fail closed, and can be replayed.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const MIGRATION = '20261220170000_public_privilege_hardening.sql';
const SQL = readMigration(MIGRATION);
const SERVICE_TABLES = [
  'stripe_events', 'trial_emails', 'automation_rules',
  'automation_events', 'automation_runs', 'digest_sends',
];

let t: TestDb<'owner'>;

async function as(role: 'anon' | 'authenticated' | 'service_role', sql: string): Promise<unknown[] | string> {
  await t.pg.exec(`set role ${role}`);
  try {
    return (await t.pg.query(sql)).rows;
  } catch (e) {
    return (e as Error).message;
  } finally {
    await t.pg.exec('reset role');
  }
}

/** Objects in schema public whose ACL still names PUBLIC (grantee 0). */
async function publicGrants(): Promise<string[]> {
  const rows = await t.asSystem<{ name: string }>(`
    select c.relname as name from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r','p','v','m','S')
       and c.relacl is not null
       and exists (select 1 from aclexplode(c.relacl) x where x.grantee = 0)
    union all
    select c.relname || '.' || a.attname from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped
       and a.attacl is not null
       and exists (select 1 from aclexplode(a.attacl) x where x.grantee = 0)
    order by 1`);
  return rows.map((r) => r.name);
}

beforeAll(async () => {
  // Every migration except this one, in order, on the Supabase-shaped stub.
  t = await bootDb(
    { owner: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.ca' } },
    { include: (file) => file !== MIGRATION },
  );

  // The fresh state the audit found: no PUBLIC anywhere, portal service-only.
  expect(await publicGrants()).toEqual([]);
  const [{ anon_portal }] = await t.asSystem<{ anon_portal: boolean }>(
    `select has_function_privilege('anon', 'public.portal_view(text)', 'execute') as anon_portal`);
  expect(anon_portal).toBe(false);

  // Production-like drift: PUBLIC (so, every role incl. anon) granted back in.
  await t.pg.exec(`
    grant all on public.stripe_events, public.trial_emails, public.automation_rules,
      public.automation_events, public.automation_runs, public.digest_sends to public;
    grant all on public.projects, public.growth_scoreboard to public;
    grant select (recipient) on public.trial_emails to public;
    grant execute on function public.portal_view(text),
      public.portal_decide(text,text,text,text,text,text,text),
      public.portal_notice(text), public.set_updated_at(),
      public.create_proposal_share(uuid, text) to public;
    -- An unknown function whose only grant is PUBLIC: not created by any migration.
    create function public.drift_unknown_helper() returns integer
      language sql stable as $$ select 1 $$;
    revoke execute on function public.drift_unknown_helper() from anon, authenticated, service_role;
  `);
  expect((await publicGrants()).length).toBeGreaterThan(0);
  // Drift really does expose a service table to a visitor (RLS has no anon policy,
  // but the privilege itself is there -- and TRUNCATE is not RLS-checked).
  const [{ anon_truncate }] = await t.asSystem<{ anon_truncate: boolean }>(
    `select has_table_privilege('anon', 'public.stripe_events', 'truncate') as anon_truncate`);
  expect(anon_truncate).toBe(true);
}, 240_000);

afterAll(async () => {
  await t.pg.close();
});

describe('20261220170000_public_privilege_hardening', () => {
  it('removes every PUBLIC relation/column grant and is idempotent', async () => {
    await t.pg.exec(SQL);
    await t.pg.exec(SQL);
    expect(await publicGrants()).toEqual([]);
  });

  it('denies anon and authenticated on the six service-role tables, keeps service_role', async () => {
    for (const table of SERVICE_TABLES) {
      for (const role of ['anon', 'authenticated'] as const) {
        expect(await as(role, `select count(*) from public.${table}`), `${role} select ${table}`)
          .toMatch(/permission denied/);
        expect(await as(role, `truncate public.${table}`), `${role} truncate ${table}`)
          .toMatch(/permission denied/);
      }
      const svc = await as('service_role', `select count(*)::int as n from public.${table}`);
      expect(svc, `service ${table}`).toEqual([{ n: expect.any(Number) }]);
    }
  });

  it('keeps the signed-out portal working through service_role only', async () => {
    // Invalid token hash: portal_view returns null rather than raising.
    expect(await as('service_role', `select public.portal_view('not-a-hash') as v`)).toEqual([{ v: null }]);
    for (const role of ['anon', 'authenticated'] as const) {
      expect(await as(role, `select public.portal_view('not-a-hash')`), `${role} portal_view`)
        .toMatch(/permission denied/);
      expect(await as(role, `select public.portal_notice('not-a-hash')`), `${role} portal_notice`)
        .toMatch(/permission denied/);
    }
  });

  it('keeps authenticated tenant access and RPCs, drops only the PUBLIC widening', async () => {
    const [row] = await t.asSystem<Record<string, boolean>>(`
      select has_table_privilege('authenticated', 'public.projects', 'insert') as auth_select,
             has_table_privilege('anon', 'public.projects', 'insert') as anon_select,
             has_function_privilege('authenticated', 'public.create_proposal_share(uuid,text)', 'execute') as auth_share,
             has_function_privilege('anon', 'public.create_proposal_share(uuid,text)', 'execute') as anon_share,
             has_function_privilege('anon', 'public.set_updated_at()', 'execute') as anon_trigger_fn`);
    expect(row).toEqual({
      auth_select: true, anon_select: false,
      auth_share: true, anon_share: false, anon_trigger_fn: false,
    });
    // A signed-in RPC still runs (no company yet, so null -- not permission denied).
    expect(await as('authenticated', 'select public.user_company_id() as id')).toEqual([{ id: null }]);
  });

  it('leaves an unknown PUBLIC-only function untouched for a human decision', async () => {
    expect(await as('anon', 'select public.drift_unknown_helper() as n')).toEqual([{ n: 1 }]);
  });

  it('locks the service-table identity sequence against client roles', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      expect(await as(role, `select nextval('public.regional_vendor_price_runs_id_seq')`), role)
        .toMatch(/permission denied/);
    }
    const rows = await as('service_role', `select nextval('public.regional_vendor_price_runs_id_seq')::int as n`);
    expect(rows).toEqual([{ n: expect.any(Number) }]);
  });

  it('makes future tables, sequences and functions fail closed', async () => {
    await t.pg.exec(`
      create table public.future_probe (id bigint generated always as identity primary key, note text);
      create function public.future_probe_fn() returns integer language sql stable as $$ select 2 $$;
    `);
    for (const role of ['anon', 'authenticated'] as const) {
      expect(await as(role, 'select count(*) from public.future_probe'), `${role} future table`)
        .toMatch(/permission denied/);
      expect(await as(role, `select nextval('public.future_probe_id_seq')`), `${role} future sequence`)
        .toMatch(/permission denied/);
    }
    expect(await as('service_role', 'select count(*)::int as n from public.future_probe')).toEqual([{ n: 0 }]);
    // Functions: signed-out roles get nothing by default; the named roles keep the
    // established RPC pattern (authenticated + service_role).
    expect(await as('anon', 'select public.future_probe_fn() as n')).toMatch(/permission denied/);
    expect(await as('authenticated', 'select public.future_probe_fn() as n')).toEqual([{ n: 2 }]);
    expect(await as('service_role', 'select public.future_probe_fn() as n')).toEqual([{ n: 2 }]);
    const [{ pub }] = await t.asSystem<{ pub: boolean }>(`
      select exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'future_probe_fn'
                        and (p.proacl is null
                             or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0))) as pub`);
    expect(pub).toBe(false);
  });

  it('touches no policies and never revokes service_role (static guard)', () => {
    const body = SQL.replace(/--.*$/gm, '');
    expect(body).not.toMatch(/\b(create|drop|alter)\s+policy\b/i);
    expect(body).not.toMatch(/revoke[^;]*\bfrom\b[^;]*\bservice_role\b/i);
    expect(body).not.toMatch(/grant[^;]*\bto\s+(public|anon)\b/i);
    expect(readFileSync('docs/public-privilege-hardening.md', 'utf8')).toContain('NOT APPLIED');
  });
});

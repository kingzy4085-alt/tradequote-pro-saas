// Who can reach company_signup_sources, on a real Postgres (PGlite) with every migration applied: the server only.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { AttributionSchema, sourceOnly } from '@/lib/attribution';
import { HEARD_FROM } from '@/lib/signup-source';
import { bootDb, type TestDb } from './helpers/db';

const MIGRATION = 'supabase/migrations/20270101061143_company_signup_sources.sql';
const users = {
  owner: { id: '00000000-0000-4000-8000-000000000001', email: 'owner@alpha.example' },
  other: { id: '00000000-0000-4000-8000-000000000002', email: 'owner@bravo.example' },
};

describe('company_signup_sources', () => {
  let t: TestDb<keyof typeof users>;
  let alpha: string;
  let bravo: string;
  const add = (company: string, attribution: unknown = {}, heard: string | null = null) =>
    t.asService('insert into public.company_signup_sources (company_id, attribution, heard_from) values ($1, $2::jsonb, $3)', [company, JSON.stringify(attribution), heard]);

  beforeAll(async () => {
    t = await bootDb(users);
    alpha = await t.createCompany('owner', 'Alpha Electric');
    bravo = await t.createCompany('other', 'Bravo Power');
    await add(alpha, { utm_source: 'facebook' }, 'facebook_group');
  });

  it('is closed to visitors and to every signed-in user, the company’s own owner included', async () => {
    for (const who of ['owner', 'other', null] as const) {
      for (const sql of [
        'select * from public.company_signup_sources',
        `insert into public.company_signup_sources (company_id) values ('${bravo}')`,
        'update public.company_signup_sources set is_test = true',
        'delete from public.company_signup_sources',
      ]) expect(await t.fails(who, sql), `${who}: ${sql}`).toMatch(/permission denied/);
    }
    const [table] = await t.asSystem(`select relrowsecurity as rls, (select count(*)::int from pg_policies where tablename = 'company_signup_sources') as policies from pg_class where oid = 'public.company_signup_sources'::regclass`);
    expect(table).toEqual({ rls: true, policies: 0 });
  });

  it('lets the server read, add and mark', async () => {
    await t.asService('update public.company_signup_sources set is_test = true where company_id = $1', [alpha]);
    expect(await t.asService('select attribution, heard_from, is_test from public.company_signup_sources')).toEqual([{ attribution: { utm_source: 'facebook' }, heard_from: 'facebook_group', is_test: true }]);
  });

  it('takes every answer the form offers and the largest record the app can make, and nothing looser', async () => {
    const utm = (prefix: string) => Object.fromEntries(['source', 'medium', 'campaign', 'content', 'term'].map((k) => [`${prefix}utm_${k}`, 'x'.repeat(k === 'source' || k === 'medium' ? 100 : 150)]));
    const path = `/${'x'.repeat(199)}`;
    const now = new Date().toISOString();
    const largest = sourceOnly(AttributionSchema.parse({ ...utm(''), ...utm('last_'), landing: path, last_landing: path, referrer: `${'x'.repeat(196)}.com`, first_seen: now, first_tagged_at: now, last_tagged_at: now }));
    expect(Object.values(largest).filter(Boolean)).toHaveLength(16);
    for (const { value } of HEARD_FROM) {
      await add(bravo, largest, value);
      await t.asSystem('delete from public.company_signup_sources where company_id = $1', [bravo]);
    }
    await expect(add(bravo, [])).rejects.toThrow(/check constraint/);
    await expect(add(bravo, { a: 'x'.repeat(4001) })).rejects.toThrow(/check constraint/);
    await expect(add(bravo, {}, 'Call me at 306')).rejects.toThrow(/check constraint/);
    await expect(add(alpha)).rejects.toThrow(/duplicate key/);
  });

  it('can be applied twice, and keeps what is there', async () => {
    await t.pg.exec(readFileSync(MIGRATION, 'utf8'));
    expect(await t.asService('select company_id from public.company_signup_sources')).toEqual([{ company_id: alpha }]);
  });

  it('goes with the company when the owner closes it', async () => {
    await t.as('owner', 'select public.close_company($1)', ['Alpha Electric']);
    expect(await t.asService('select * from public.company_signup_sources')).toEqual([]);
  });
});

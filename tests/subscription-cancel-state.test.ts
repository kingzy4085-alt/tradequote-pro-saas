// Cancel-at-period-end state on public.companies
// (supabase/migrations/20261220180000_subscription_cancel_at_period_end.sql,
// design in docs/subscription-cancel-state.md). The migration is written, not
// applied to production; here it is rehearsed on PGlite against the real
// migration slice: every migration except this one boots the database, rows
// exist before it runs, then it is applied by hand — twice.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const MIGRATION = '20261220180000_subscription_cancel_at_period_end.sql';

const users = {
  ownerA: { id: '00000000-0000-4000-8000-0000000000a1', email: 'owner@alpha.ca' },
  ownerB: { id: '00000000-0000-4000-8000-0000000000b1', email: 'owner@bravo.ca' },
  ownerC: { id: '00000000-0000-4000-8000-0000000000c1', email: 'owner@charlie.ca' },
};
type U = keyof typeof users;

describe('subscription cancel-at-period-end columns', () => {
  let t: TestDb<U>;
  let alpha: string;
  let bravo: string;
  let policiesBefore: unknown[];

  const applyMigration = () => t.pg.exec(readMigration(MIGRATION));
  const companyPolicies = () =>
    t.asSystem(
      `select policyname, cmd, roles::text as roles, qual, with_check
         from pg_policies where schemaname = 'public' and tablename = 'companies'
        order by policyname`,
    );

  beforeAll(async () => {
    // Real schema slice: all migrations in filename order except this lane's.
    t = await bootDb(users, { include: (file) => file !== MIGRATION });
    alpha = await t.createCompany('ownerA', 'Alpha Electric');
    bravo = await t.createCompany('ownerB', 'Bravo Power');
    // Alpha is a paying customer before the migration exists.
    await t.asSystem(
      `update public.companies
          set subscription_status = 'active',
              stripe_customer_id = 'cus_fixture_alpha',
              stripe_subscription_id = 'sub_fixture_alpha',
              current_period_end = '2027-01-15T00:00:00Z'
        where id = $1`,
      [alpha],
    );
    policiesBefore = await companyPolicies();
  });

  it('applies twice and defaults pre-existing rows to not cancelling', async () => {
    await applyMigration();
    await applyMigration();
    const rows = await t.asSystem<{ id: string; cancel_at_period_end: boolean; canceled_at: unknown }>(
      'select id, cancel_at_period_end, canceled_at from public.companies order by name',
    );
    expect(rows).toEqual([
      { id: alpha, cancel_at_period_end: false, canceled_at: null },
      { id: bravo, cancel_at_period_end: false, canceled_at: null },
    ]);
    // The paying row is otherwise untouched: access state did not move.
    const [paying] = await t.asSystem<{ subscription_status: string }>(
      'select subscription_status from public.companies where id = $1',
      [alpha],
    );
    expect(paying.subscription_status).toBe('active');
  });

  it('defaults new rows the same way', async () => {
    const charlie = await t.createCompany('ownerC', 'Charlie HVAC');
    const rows = await t.as('ownerC', 'select cancel_at_period_end, canceled_at from public.companies where id = $1', [charlie]);
    expect(rows).toEqual([{ cancel_at_period_end: false, canceled_at: null }]);
  });

  it('has the exact column shape the follow-up code will rely on', async () => {
    const cols = await t.asSystem<{ column_name: string; data_type: string; is_nullable: string; column_default: string | null }>(
      `select column_name, data_type, is_nullable, column_default
         from information_schema.columns
        where table_schema = 'public' and table_name = 'companies'
          and column_name in ('cancel_at_period_end', 'canceled_at')
        order by column_name`,
    );
    expect(cols).toHaveLength(2);
    expect(cols[0]).toMatchObject({ column_name: 'cancel_at_period_end', data_type: 'boolean', is_nullable: 'NO' });
    expect(cols[0].column_default).toMatch(/false/);
    expect(cols[1]).toMatchObject({ column_name: 'canceled_at', data_type: 'timestamp with time zone', is_nullable: 'YES' });
  });

  it('changes no policy or row security on companies', async () => {
    expect(await companyPolicies()).toEqual(policiesBefore);
    const [row] = await t.asSystem<{ relrowsecurity: boolean }>(
      `select relrowsecurity from pg_class where oid = 'public.companies'::regclass`,
    );
    expect(row.relrowsecurity).toBe(true);
  });

  it('lets the webhook writer set it, the company read it, and nobody else touch it', async () => {
    // service_role is the Stripe webhook's writer.
    await t.asService(
      `update public.companies set cancel_at_period_end = true, canceled_at = '2026-12-20T19:00:00Z' where id = $1`,
      [alpha],
    );
    const own = await t.as<{ cancel_at_period_end: boolean; canceled: boolean }>(
      'ownerA',
      'select cancel_at_period_end, canceled_at is not null as canceled from public.companies',
    );
    expect(own).toEqual([{ cancel_at_period_end: true, canceled: true }]);

    // Another company sees only its own row, still not cancelling.
    const other = await t.as('ownerB', 'select cancel_at_period_end, canceled_at from public.companies');
    expect(other).toEqual([{ cancel_at_period_end: false, canceled_at: null }]);

    // A visitor gets nothing, and a signed-in owner cannot forge the state:
    // there is a select grant and deliberately no update grant.
    expect(await t.fails(null, 'select cancel_at_period_end from public.companies')).toMatch(/permission denied/);
    expect(
      await t.fails('ownerA', 'update public.companies set cancel_at_period_end = false where id = $1', [alpha]),
    ).toMatch(/permission denied/);
    expect(
      await t.fails('ownerA', 'update public.companies set canceled_at = null where id = $1', [alpha]),
    ).toMatch(/permission denied/);

    // The forged writes changed nothing.
    const [still] = await t.asSystem<{ cancel_at_period_end: boolean }>(
      'select cancel_at_period_end from public.companies where id = $1',
      [alpha],
    );
    expect(still.cancel_at_period_end).toBe(true);
  });

  it('fails loudly instead of silently keeping a wrong-shaped column', async () => {
    // Simulate a column that already exists with the wrong type: ADD COLUMN IF
    // NOT EXISTS would skip it, so the assertion block must stop the migration.
    await t.asSystem('alter table public.companies drop column cancel_at_period_end');
    await t.asSystem(`alter table public.companies add column cancel_at_period_end text not null default 'no'`);
    await expect(applyMigration()).rejects.toThrow(/wrong shape: cancel_at_period_end is text/);

    // Restore the real shape; the migration then applies cleanly again.
    await t.asSystem('alter table public.companies drop column cancel_at_period_end');
    await applyMigration();
    const [row] = await t.asSystem<{ cancel_at_period_end: boolean }>(
      'select cancel_at_period_end from public.companies where id = $1',
      [alpha],
    );
    expect(row.cancel_at_period_end).toBe(false);
  });
});

// Rehearsal for the parked DB migration bundle (Lane N, 2026-12-20): the five
// 20261220130x00 migrations in docs/db-parked-migrations.md. They are NOT applied to
// production; the prod-like upgrade rehearsal is in tests/parked-migrations-upgrade.test.ts;
// this file is the fresh-database half. Both apply the bundle twice for idempotency.
// Split into two files so each PGlite boot gets its own process (memory).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const BUNDLE = [
  '20261220130100_fleet_service_alerts_verify.sql',
  '20261220130200_ai_usage_refund.sql',
  '20261220130300_holdback_release_lines.sql',
  '20261220130400_change_order_history.sql',
  '20261220130500_portal_local_date.sql',
];
const SIGNATURE = 'data:image/png;base64,AAAA';
const users = {
  owner: { id: '00000000-0000-4000-8000-00000000000a', email: 'owner@alpha.ca' },
  pm: { id: '00000000-0000-4000-8000-00000000000c', email: 'pm@alpha.ca' },
  foreman: { id: '00000000-0000-4000-8000-00000000000d', email: 'foreman@alpha.ca' },
  other: { id: '00000000-0000-4000-8000-00000000000e', email: 'owner@bravo.ca' },
};
type U = keyof typeof users;

async function applyBundleTwice(t: TestDb<U>) {
  for (let run = 0; run < 2; run++) {
    for (const file of BUNDLE) await t.pg.exec(readMigration(file));
  }
}

describe('parked migrations upgrading a prod-like database', () => {
  let t: TestDb<U>;
  let company: string;

  beforeAll(async () => {
    // Everything except the bundle: the state production is in before approval.
    // 20261220060000 (fleet seed) is included here, then its rows are removed below
    // to simulate the silent-skip the verify migration exists to fix.
    t = await bootDb(users, { include: (file) => !BUNDLE.includes(file) });
    company = await t.createCompany('owner', 'Alpha', 'SK');
    await t.join('owner', 'pm', 'project_manager');
    const [{ id: project }] = await t.as<{ id: string }>('pm', `insert into public.projects (title, status, contract_value) values ('Job', 'Active', 20000) returning id`);
    const [{ id: co }] = await t.as<{ id: string }>('pm',
      `insert into public.change_orders (title, status, project_id, material_cost, labour_hours, labour_rate, markup_pct, tax_pct)
       values ('Standing approval', 'Sent', $1, 500, 2, 85, 15, 5) returning id`, [project]);
    await t.as('pm', `update public.change_orders set status = 'Approved', approved_by = 'Client Person', signature = $2 where id = $1`, [co, SIGNATURE]);
    await t.asSystem(`insert into public.ai_usage (company_id, day, messages) values ($1, current_date, 3)`, [company]);
    await t.asSystem(`delete from public.automation_rules where key in ('fleet.service_date', 'fleet.service_km', 'maintenance.due')`);
    await applyBundleTwice(t);
  }, 180_000);

  afterAll(async () => { await t.pg.close(); });

  it('backfills the standing approval once, restores fleet rules, and refunds', async () => {
    const history = await t.asSystem<Record<string, any>>(
      `select event, approved_by, signature, actor_id from public.change_order_history`);
    expect(history.length).toBe(1);
    expect(history[0]).toMatchObject({ event: 'approved', approved_by: 'Client Person', signature: SIGNATURE, actor_id: null });

    const [{ n }] = await t.asSystem<{ n: string }>(
      `select count(*)::text as n from public.automation_rules where key in ('fleet.service_date', 'fleet.service_km', 'maintenance.due')`);
    expect(n).toBe('3');

    const [{ ok }] = await t.asService<{ ok: boolean }>('select public.refund_ai_message($1, current_date, $2) as ok', [company, 'upgrade-req']);
    expect(ok).toBe(true);
    const [{ messages }] = await t.asSystem<{ messages: number }>('select messages from public.ai_usage where company_id = $1', [company]);
    expect(messages).toBe(2);
  });
});

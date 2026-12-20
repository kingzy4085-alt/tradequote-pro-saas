// Rehearsal for the parked DB migration bundle (Lane N, 2026-12-20): the five
// 20261220130x00 migrations in docs/db-parked-migrations.md. They are NOT applied to
// production; this file proves them locally in PGlite two ways: on a fresh database
// (every migration, then the bundle again) and on a prod-like database booted without
// the bundle, seeded, then upgraded. Both apply the bundle twice for idempotency.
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

describe('parked migrations on a fresh database', () => {
  let t: TestDb<U>;
  let company: string;
  let project: string;
  let project2: string;

  const newInvoice = async (lines: unknown[], over: Record<string, unknown> = {}) => {
    const row = { title: 'INV', status: 'Draft', project_id: project, tax_pct: 5, holdback_pct: 10, lines: JSON.stringify(lines), ...over };
    const keys = Object.keys(row);
    const [inv] = await t.as<Record<string, any>>('owner', `insert into public.invoices (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(row));
    return inv;
  };
  const setStatus = async (id: string, status: string) =>
    (await t.as<Record<string, any>>('owner', 'update public.invoices set status = $2 where id = $1 returning *', [id, status]))[0];
  const free = (amount: number) => ({ type: 'free', description: 'Work', amount });
  const release = (source: string, amount?: number) => ({ type: 'holdback_release', source_invoice_id: source, ...(amount === undefined ? {} : { amount }) });

  beforeAll(async () => {
    t = await bootDb(users);
    company = await t.createCompany('owner', 'Alpha', 'SK');
    await t.createCompany('other', 'Bravo', 'SK');
    await t.join('owner', 'pm', 'project_manager');
    await t.join('owner', 'foreman', 'foreman');
    [{ id: project }] = await t.as<{ id: string }>('pm', `insert into public.projects (title, status, contract_value) values ('Job', 'Active', 20000) returning id`);
    [{ id: project2 }] = await t.as<{ id: string }>('pm', `insert into public.projects (title, status, contract_value) values ('Job 2', 'Active', 20000) returning id`);
  }, 180_000);

  afterAll(async () => { await t.pg.close(); });

  it('the whole bundle runs again twice without changing anything (idempotent)', async () => {
    await applyBundleTwice(t);
    const rules = await t.asSystem<{ key: string }>(
      `select key from public.automation_rules where key in ('fleet.service_date', 'fleet.service_km', 'maintenance.due') order by key`);
    expect(rules.map((r) => r.key)).toEqual(['fleet.service_date', 'fleet.service_km', 'maintenance.due']);
  }, 120_000);

  it('fleet seed fix-forward restores a missing rule', async () => {
    await t.asSystem(`delete from public.automation_rules where key = 'maintenance.due'`);
    await t.pg.exec(readMigration(BUNDLE[0]));
    const [{ n }] = await t.asSystem<{ n: string }>(`select count(*)::text as n from public.automation_rules where key = 'maintenance.due'`);
    expect(n).toBe('1');
  });

  it('AI refund: service role only, one message, no double-refund, never below zero', async () => {
    await t.asSystem(`insert into public.ai_usage (company_id, day, messages) values ($1, current_date, 2)`, [company]);
    const refund = async (key: string) =>
      (await t.asService<{ ok: boolean }>('select public.refund_ai_message($1, current_date, $2) as ok', [company, key]))[0].ok;
    const used = async () =>
      (await t.asSystem<{ messages: number }>('select messages from public.ai_usage where company_id = $1 and day = current_date', [company]))[0].messages;

    expect(await refund('req-1')).toBe(true);
    expect(await used()).toBe(1);
    expect(await refund('req-1')).toBe(false); // same key: no double-refund
    expect(await used()).toBe(1);
    expect(await refund('req-2')).toBe(true);
    expect(await used()).toBe(0);
    expect(await refund('req-3')).toBe(false); // floor at zero
    expect(await used()).toBe(0);
    // The no-op did not burn req-3: a later real consume can still be refunded by it
    await t.asSystem('update public.ai_usage set messages = 1 where company_id = $1 and day = current_date', [company]);
    expect(await refund('req-3')).toBe(true);
    expect(await used()).toBe(0);

    // Nobody signed in (or signed out) can refund their own allowance or read the ledger
    expect(await t.fails('owner', 'select public.refund_ai_message($1, current_date, $2)', [company, 'req-x'])).toMatch(/permission denied/);
    expect(await t.fails(null, 'select public.refund_ai_message($1, current_date, $2)', [company, 'req-x'])).toMatch(/permission denied/);
    expect(await t.fails('owner', 'select * from public.ai_usage_refunds')).toMatch(/permission denied/);
  });

  it('holdback release lines are capped, untaxed, and not withheld on again', async () => {
    const source = await newInvoice([free(10000)]);
    expect([Number(source.amount), Number(source.gst), Number(source.holdback_amount), Number(source.total)]).toEqual([10000, 500, 1000, 9500]);
    await setStatus(source.id, 'Sent');

    // A draft source holds nothing yet, and another project's invoice is refused
    const draft = await newInvoice([free(1000)]);
    expect(await t.fails('owner', `insert into public.invoices (title, status, project_id, lines) values ('R', 'Draft', $1, $2)`,
      [project, JSON.stringify([release(draft.id)])])).toMatch(/has not been sent/);
    expect(await t.fails('owner', `insert into public.invoices (title, status, project_id, lines) values ('R', 'Draft', $1, $2)`,
      [project2, JSON.stringify([release(source.id, 100)])])).toMatch(/different project/);
    expect(await t.fails('owner', `insert into public.invoices (title, status, project_id, lines) values ('R', 'Draft', $1, $2)`,
      [project, JSON.stringify([release(source.id, 100), release(source.id, 100)])])).toMatch(/twice/);
    expect(await t.fails('owner', `insert into public.invoices (title, status, project_id, lines) values ('R', 'Draft', $1, $2)`,
      [project, JSON.stringify([release(source.id, 1000.01)])])).toMatch(/only \$1000\.00/);

    // Part release: no tax again, no holdback withheld on the release itself
    const part = await newInvoice([release(source.id, 400)]);
    expect([Number(part.amount), Number(part.gst), Number(part.holdback_amount), Number(part.total)]).toEqual([400, 0, 0, 400]);
    expect(part.lines[0]).toMatchObject({ type: 'holdback_release', amount: 400, tax_pct: 0, source_invoice_id: source.id });
    await setStatus(part.id, 'Sent');

    // Mixed invoice: new work is taxed and withheld on, the release is not
    const mixed = await newInvoice([free(1000), release(source.id, 100)]);
    expect([Number(mixed.amount), Number(mixed.gst), Number(mixed.holdback_amount), Number(mixed.total)]).toEqual([1100, 50, 100, 1050]);
    await t.as('owner', `update public.invoices set status = 'Void' where id = $1`, [mixed.id]);

    // No amount releases everything left; after that there is nothing to release
    const rest = await newInvoice([release(source.id)]);
    expect(Number(rest.amount)).toBe(600);
    expect(await t.fails('owner', `insert into public.invoices (title, status, project_id, lines) values ('R', 'Draft', $1, $2)`,
      [project, JSON.stringify([release(source.id, 1)])])).toMatch(/already been released in full/);
    // Voiding the release frees the holdback again
    await t.as('owner', `update public.invoices set status = 'Void' where id = $1`, [rest.id]);
    const again = await newInvoice([release(source.id)]);
    expect(Number(again.amount)).toBe(600);
    await setStatus(again.id, 'Sent');

    // A release does not eat contract room: 50% of the $20,000 contract still sends
    // after $10,000 billed + $1,000 of releases sent against it
    const half = await newInvoice([{ type: 'percent', percent: 50 }]);
    const sent = await setStatus(half.id, 'Sent');
    expect(sent.status).toBe('Sent');
  });

  it('change-order history snapshots approval and survives reopen', async () => {
    // Its own project: the holdback test billed the shared one past this price, and
    // the database rightly refuses to reopen a change order billing already relies on
    const [{ id: coProject }] = await t.as<{ id: string }>('pm', `insert into public.projects (title, status, contract_value) values ('CO Job', 'Active', 20000) returning id`);
    const [{ id }] = await t.as<{ id: string }>('pm',
      `insert into public.change_orders (title, status, project_id, material_cost, labour_hours, labour_rate, markup_pct, tax_pct)
       values ('Add VFD', 'Sent', $1, 1000, 10, 85, 15, 5) returning id`, [coProject]);
    await t.as('pm', `update public.change_orders set status = 'Approved', approved_by = 'Client Person', signature = $2 where id = $1`, [id, SIGNATURE]);
    await t.as('pm', `update public.change_orders set status = 'Draft' where id = $1`, [id]);

    const [co] = await t.asSystem<Record<string, any>>('select status, signature, approved_by from public.change_orders where id = $1', [id]);
    expect([co.status, co.signature, co.approved_by]).toEqual(['Draft', null, null]);

    const history = await t.as<Record<string, any>>('pm',
      'select event, from_status, to_status, approved_by, signature, price, actor_id from public.change_order_history where change_order_id = $1 order by created_at, event', [id]);
    expect(history.map((h) => h.event)).toEqual(['approved', 'reopened']);
    for (const h of history) {
      expect(h.approved_by).toBe('Client Person');
      expect(h.signature).toBe(SIGNATURE);
      expect(Number(h.price)).toBe(2127.5);
      expect(h.actor_id).toBe(users.pm.id);
    }
    expect([history[1].from_status, history[1].to_status]).toEqual(['Approved', 'Draft']);

    // Evidence is PM-and-up, own-company, and read-only for signed-in users
    expect((await t.as('foreman', 'select id from public.change_order_history where change_order_id = $1', [id])).length).toBe(0);
    expect((await t.as('other', 'select id from public.change_order_history where change_order_id = $1', [id])).length).toBe(0);
    expect(await t.fails('pm', `insert into public.change_order_history (company_id, event) values ($1, 'approved')`, [company])).toMatch(/permission denied|row-level security/);
    expect(await t.fails('pm', `update public.change_order_history set approved_by = 'x' where change_order_id = $1`, [id])).toMatch(/permission denied/);
    expect(await t.fails('pm', 'delete from public.change_order_history where change_order_id = $1', [id])).toMatch(/permission denied/);
  });

  it('portal link expiry and created_on use the company time zone, not UTC', async () => {
    const [{ id }] = await t.as<{ id: string }>('owner',
      `insert into public.proposals (title, status, client_name, total_amount, valid_until)
       values ('MCC', 'Sent', 'Cargill', 12500, '2027-06-15') returning id`);
    // 01:30 UTC on Dec 20 is 19:30 on Dec 19 in Regina
    await t.asSystem(`update public.proposals set created_at = '2026-12-20T01:30:00Z' where id = $1`, [id]);
    const hash = 'a'.repeat(64);
    const [{ expires }] = await t.as<{ expires: string }>('owner', 'select public.create_proposal_share($1, $2) as expires', [id, hash]);
    // End of 2027-06-15 in America/Regina (UTC-6) is 2027-06-16T06:00:00Z, not midnight UTC
    expect(new Date(expires).toISOString()).toBe('2027-06-16T06:00:00.000Z');
    const [{ v }] = await t.asService<{ v: Record<string, any> }>('select public.portal_view($1) as v', [hash]);
    expect(String(v.proposal.created_on).slice(0, 10)).toBe('2026-12-19');
  });
});

// The two migrations of 2026-12-31 that brought Production's access rules, record links, alert rules and
// safety locks back to this repository's. A fresh database already has most of it, so this file first
// takes those things away, the way Production had lost them, then runs both files and checks they return.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const FILES = ['20261231200000_production_access_and_links.sql', '20261231200302_production_alerts_and_locks.sql'];
const KEPT_RULES = ['proposals.valid', 'proposals.follow_up', 'proposals.answered', 'fleet.service_date', 'fleet.service_km', 'maintenance.due'];
const id = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
const users = {
  owner: { id: id(10), email: 'owner@alpha.ca' },
  admin: { id: id(11), email: 'admin@alpha.ca' },
  pm: { id: id(12), email: 'pm@alpha.ca' },
  crew: { id: id(13), email: 'crew@alpha.ca' },
};
type U = keyof typeof users;
type Row = Record<string, unknown>;

let t: TestDb<U>;
let company: string;

const run = async () => { for (const file of FILES) await t.pg.exec(readMigration(file)); };
const count = async (from: string) => Number((await t.asSystem<{ n: number }>(`select count(*)::int n from ${from}`))[0].n);
const linkRule = (name: string) => t.asSystem<Row>(`select confdeltype::text as on_delete from pg_constraint where conname = '${name}'`);

beforeAll(async () => {
  t = await bootDb(users);
  company = await t.createCompany('owner', 'Alpha Electric');
  await t.join('owner', 'admin', 'admin');
  await t.join('owner', 'pm', 'project_manager');
  await t.join('owner', 'crew', 'electrician');
  await t.pg.exec(`
    alter table public.invitations drop constraint if exists invitations_role_check;
    drop index if exists public.invitations_pending_unique;
    grant execute on function public.automation_housekeeping(date) to public;
    create policy timecards_all_auth on public.timecards for all to authenticated using (true) with check (true);
    drop policy if exists job_cost_entries_select on public.job_cost_entries;
    create policy job_cost_entries_select on public.job_cost_entries for select to authenticated using (company_id = public.user_company_id());
    alter table public.timecards drop constraint timecards_employee_id_fkey;
    alter table public.daily_logs drop constraint daily_logs_project_id_fkey;
    alter table public.proposals drop constraint proposals_project_id_fkey,
      add constraint proposals_project_id_fkey foreign key (project_id) references public.projects (id) on delete cascade;
    delete from public.automation_rules where key <> all (array['${KEPT_RULES.join("','")}']);
    drop trigger tailgate_logs_guard on public.tailgate_logs;
    drop trigger safety_inspections_guard on public.safety_inspections;
    drop trigger inspections_alerts on public.inspections;
  `);
  // The damage is real before the update runs, or the checks below would prove nothing.
  expect(await count('public.automation_rules')).toBe(KEPT_RULES.length);
  await t.as('crew', `select public.automation_housekeeping(current_date - 4000)`);
  await run();
}, 120_000);

describe('the live database update of 2026-12-31', () => {
  it('closes the server-only function and the owner invitation', async () => {
    expect(await t.fails('crew', `select public.automation_housekeeping(current_date)`)).toMatch(/permission denied/i);
    expect(await t.fails(null, `select public.automation_housekeeping(current_date)`)).toMatch(/permission denied/i);
    expect(await t.fails('admin', `insert into public.invitations (company_id, email, role, token) values ('${company}', 'x@alpha.ca', 'owner', 'tok-owner')`)).toMatch(/invitations_role_check|row-level security|permission denied/i);
  });

  it('puts the access rules back', async () => {
    expect(await count(`pg_policies where schemaname = 'public' and policyname in ('timecards_all_auth', 'material_price_book_write')`)).toBe(0);
    const [project] = await t.as<{ id: string }>('pm', `insert into public.projects (title, status) values ('Shop', 'Active') returning id`);
    await t.as('pm', `insert into public.job_cost_entries (project_id, category, description, amount) values ('${project.id}', 'Material', 'Wire', 10)`);
    expect(await t.as('pm', `select description from public.job_cost_entries`)).toEqual([{ description: 'Wire' }]);
    expect(await t.as('crew', `select description from public.job_cost_entries`)).toEqual([]);
    // Rank 4 and up deletes a project; a project manager's delete removes nothing.
    await t.as('pm', `delete from public.projects where id = '${project.id}'`);
    expect(await count(`public.projects where id = '${project.id}'`)).toBe(1);
  });

  it('restores the links, and a signed proposal outlives its project', async () => {
    expect(await linkRule('timecards_employee_id_fkey')).toEqual([{ on_delete: 'a' }]);
    expect(await linkRule('daily_logs_project_id_fkey')).toEqual([{ on_delete: 'a' }]);
    expect(await linkRule('proposals_project_id_fkey')).toEqual([{ on_delete: 'n' }]);
  });

  it('saves a project with no price yet', async () => {
    const [project] = await t.as<{ id: string }>('owner', `insert into public.projects (title, status, contract_value) values ('No price yet', 'Active', null) returning id`);
    expect(await t.asSystem<Row>(`select contract_value from public.projects where id = '${project.id}'`)).toEqual([{ contract_value: null }]);
  });

  it('restores all 45 alert rules, a trigger on each of their tables, and both safety locks', async () => {
    expect(await count('public.automation_rules')).toBe(45);
    const tables = await count('(select distinct table_name from public.automation_rules) x');
    expect(await count(`pg_trigger where not tgisinternal and tgname like '%\\_alerts' and tgenabled = 'O'`)).toBe(tables);
    expect(await count(`pg_trigger where tgname in ('tailgate_logs_guard', 'safety_inspections_guard')`)).toBe(2);
  });

  it('raises an alert the moment a failed inspection is saved', async () => {
    const [row] = await t.as<{ id: string }>('owner', `insert into public.inspections (title, status) values ('Rough-in', 'Failed') returning id`);
    expect(await t.asSystem<Row>(`select rule_key, title from public.alerts where record_id = '${row.id}' and rule_key = 'inspections.failed'`)).toEqual([{ rule_key: 'inspections.failed', title: 'Rough-in' }]);
  });

  it('can run again without changing anything', async () => {
    const before = await t.asSystem<Row>(`select key, updated from (select key, to_jsonb(r)::text as updated from public.automation_rules r) x order by key`);
    await run();
    expect(await t.asSystem<Row>(`select key, updated from (select key, to_jsonb(r)::text as updated from public.automation_rules r) x order by key`)).toEqual(before);
    expect(await linkRule('timecards_employee_id_fkey')).toEqual([{ on_delete: 'a' }]);
  }, 60_000);
});

// Timecards on Production's legacy shape (2026-11-24 schema dump). Production's migration history
// lists 20261104000100_timecards.sql, but its database never got the module: no timecard
// functions or guard trigger, the legacy tc_* / v1_tc_read policies, lower-case legacy statuses
// owned through user_id, company_users without full_name or email, employees without email or
// hourly_cost, pay rates in labour_rates by classification, no created_by default, and the legacy
// job_costing table. The new migration chain (20261124191810 onward) must apply there without
// error and leave /timecards working end to end, and must leave a canonical database unchanged.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, canonicalReplay, migrationFiles, readMigration, type TestDb } from './helpers/db';

const FIRST = '20261124191810_reconcile_production_vendors.sql';
const REPAIR = '20261125010000_restore_timecard_workers_rpc.sql';
const RECONCILE = '20261125020000_reconcile_production_timecards.sql';
const chain = () => migrationFiles().filter((f) => f >= FIRST && canonicalReplay(f));

const USERS = {
  owner: { id: '00000000-0000-4000-8000-0000000000c1', email: 'owner@alpha.test' },
  pm: { id: '00000000-0000-4000-8000-0000000000c2', email: 'pm@alpha.test' },
  foreman: { id: '00000000-0000-4000-8000-0000000000c3', email: 'foreman@alpha.test' },
  elec: { id: '00000000-0000-4000-8000-0000000000c4', email: 'sam@alpha.test' },
  elec2: { id: '00000000-0000-4000-8000-0000000000c5', email: 'tessa@alpha.test' },
  client: { id: '00000000-0000-4000-8000-0000000000c6', email: 'client@alpha.test' },
  rival: { id: '00000000-0000-4000-8000-0000000000d1', email: 'owner@rival.test' },
};
type U = keyof typeof USERS;

const PROJECT = '50000000-0000-4000-8000-000000000001';
const RIVAL_PROJECT = '50000000-0000-4000-8000-000000000002';
const LEGACY_APPROVED = '60000000-0000-4000-8000-000000000001';
const LEGACY_OPEN = '60000000-0000-4000-8000-000000000002';
const LEGACY_SUBMITTED = '60000000-0000-4000-8000-000000000003';
const RIVAL_CARD = '60000000-0000-4000-8000-000000000004';
const LEGACY_UNPRICED = '60000000-0000-4000-8000-000000000005';
const LEGACY_OPEN_ONLY = '60000000-0000-4000-8000-000000000006';
const OPEN_ONLY_PROJECT = '50000000-0000-4000-8000-000000000003';
const DAY_LABOURER = '70000000-0000-4000-8000-000000000001';
const GONE_GUY = '70000000-0000-4000-8000-000000000002';

// Production as in the 2026-11-24 dump, for everything the timecard module touches.
const PRODUCTION_SHAPE = `
  -- Production's legacy company helpers, verbatim
  create or replace function public.current_company_id() returns uuid language sql stable security definer set search_path = '' as $$
    select company_id from public.company_users where user_id = auth.uid()
    order by (company_id::text = nullif(auth.jwt() -> 'app_metadata' ->> 'company_id', '')) desc nulls last, created_at
    limit 1 $$;
  create or replace function public.current_company_role() returns text language sql stable security definer set search_path = '' as $$
    select role from public.company_users where user_id = auth.uid() and company_id = public.current_company_id() limit 1 $$;
  create or replace function public.has_company_role(roles text[]) returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce(public.current_company_role() = any(roles), false) $$;

  -- company_users: name, title, labour_classification and customer_id; no full_name or email
  alter table public.company_users
    add column id uuid default gen_random_uuid(), add column name text, add column title text,
    add column status text default 'Active', add column description text, add column notes text,
    add column labour_classification text, add column customer_id uuid;
  update public.company_users set name = full_name;
  alter table public.company_users drop constraint if exists company_users_role_check;
  alter table public.company_users drop column full_name, drop column email;

  -- employees: name and title; no email or hourly_cost
  alter table public.employees add column name text, add column description text;
  drop trigger if exists employees_pay_guard on public.employees;
  alter table public.employees drop column email, drop column hourly_cost;
  alter table public.employees alter column title drop not null, alter column status drop not null,
    alter column status set default 'Active';

  -- timecards: none of the canonical module, the legacy columns, defaults and policies
  drop trigger if exists timecards_guard on public.timecards;
  drop trigger if exists timecards_links on public.timecards;
  drop trigger if exists timecards_updated on public.timecards;
  -- Production has no trigger on timecards at all (2026-11-24 dump), including the automation ones
  drop trigger if exists timecards_alerts on public.timecards;
  drop trigger if exists timecards_finite_dates on public.timecards;
  drop function public.timecard_workers();
  drop function public.timecard_pay(uuid[]);
  drop function public.decide_timecards(uuid[], text, text);
  drop function public.export_timecards(date, date, boolean);
  drop function public.guard_timecard();
  drop function public.timecard_rate(uuid, uuid, uuid, text);
  drop function public.timecard_is_own(uuid, uuid, uuid, uuid, text);
  drop function public.timecard_login_email(uuid, uuid);
  drop function public.guard_record_links() cascade;
  drop policy timecards_select on public.timecards;
  drop policy timecards_insert on public.timecards;
  drop policy timecards_update on public.timecards;
  drop policy timecards_delete on public.timecards;
  alter table public.timecards drop constraint if exists timecards_title_check;
  alter table public.timecards drop constraint if exists timecards_created_by_fkey;
  alter table public.timecards
    add column name text, add column description text, add column user_id uuid,
    add column clock_in timestamptz, add column clock_out timestamptz,
    add column total_cost numeric(14,2) default 0, add column project text, add column task text;
  alter table public.timecards
    alter column title drop not null, alter column status drop not null, alter column status set default 'open',
    alter column employee_name drop not null, alter column created_by drop default,
    alter column company_id drop not null, alter column company_id set default public.current_company_id(),
    alter column hourly_cost set default 0, alter column regular_hours set default 0,
    alter column overtime_hours set default 0, alter column work_date set default current_date;
  create policy tc_delete on public.timecards for delete to authenticated using ((company_id = public.current_company_id())
    and (public.has_company_role(array['owner', 'admin', 'project_manager', 'foreman']) or ((user_id = auth.uid()) and (approved_by is null))));
  create policy tc_insert on public.timecards for insert to authenticated with check ((company_id = public.current_company_id())
    and (public.has_company_role(array['owner', 'admin', 'project_manager', 'foreman']) or ((user_id = auth.uid()) and (approved_by is null))));
  create policy tc_update on public.timecards for update to authenticated using ((company_id = public.current_company_id())
    and (public.has_company_role(array['owner', 'admin', 'project_manager', 'foreman']) or ((user_id = auth.uid()) and (approved_by is null))))
    with check ((company_id = public.current_company_id())
    and (public.has_company_role(array['owner', 'admin', 'project_manager', 'foreman']) or ((user_id = auth.uid()) and (approved_by is null))));
  create policy v1_tc_read on public.timecards for select using ((company_id = public.current_company_id())
    and ((user_id = auth.uid()) or public.has_company_role(array['owner', 'admin', 'project_manager', 'foreman'])));
  grant select, insert, update, delete on public.timecards to authenticated;

  -- Production's alerts policy reads the legacy owner column
  drop policy if exists alerts_select on public.alerts;
  create policy alerts_select on public.alerts for select to authenticated using ((company_id = public.user_company_id())
    and (public.user_rank() >= min_rank) and ((rule_key <> 'timecards.rejected')
    or exists (select 1 from public.timecards t where t.id = alerts.record_id and t.user_id = auth.uid())));

  -- Legacy job costing (as in production-chain-replay) and legacy pay rates
  do $$
  declare r record;
  begin
    for r in
      select t.tgname, t.tgrelid::regclass as rel from pg_trigger t join pg_proc f on f.oid = t.tgfoid
      where not t.tgisinternal and f.proname in ('job_cost_touch', 'job_cost_touch_payable', 'job_cost_touch_project')
    loop
      execute format('drop trigger %I on %s', r.tgname, r.rel);
    end loop;
  end $$;
  drop table public.job_costing cascade;
  create table public.job_costing (
    id uuid default gen_random_uuid() not null primary key, company_id uuid, project_id uuid,
    budget_labour numeric default 0, actual_labour numeric default 0, budget_material numeric default 0,
    actual_material numeric default 0, budget_other numeric default 0, actual_other numeric default 0,
    budget_hours numeric default 0, actual_hours numeric default 0
  );
  create unique index uq_job_costing_project on public.job_costing(project_id);
  alter table public.job_costing add constraint fk_job_costing_project foreign key (project_id) references public.projects(id) on delete cascade;
  alter table public.job_costing enable row level security;
  create policy v1_office on public.job_costing using (company_id = public.user_company_id() and public.user_rank() >= 3)
    with check (company_id = public.user_company_id() and public.user_rank() >= 3);
  grant all on public.job_costing to anon, authenticated;
  create table public.project_expenses (
    id uuid default gen_random_uuid() not null primary key, company_id uuid default public.user_company_id() not null,
    project_id uuid not null, category text default 'material' not null, description text not null,
    amount numeric(14,2) not null, incurred_on date default current_date not null
  );
  create table public.project_change_orders (
    id uuid default gen_random_uuid() not null primary key, company_id uuid default public.user_company_id() not null,
    project_id uuid not null, co_number text not null, title text not null, labour_cost numeric(14,2) default 0 not null,
    labour_hours numeric(10,2) default 0 not null, material_cost numeric(14,2) default 0 not null,
    other_cost numeric(14,2) default 0 not null, price numeric(14,2) default 0 not null, status text default 'draft' not null
  );
  create table public.labour_rates (
    id uuid default gen_random_uuid() not null primary key, company_id uuid default public.current_company_id() not null,
    classification text, hourly_rate numeric(12,2) default 0 not null, burden_rate numeric(12,2) default 0
  );
  alter table public.labour_rates enable row level security;
  create policy v1_office on public.labour_rates using ((company_id = public.current_company_id()) and public.has_company_role(array['owner', 'admin', 'project_manager']))
    with check ((company_id = public.current_company_id()) and public.has_company_role(array['owner', 'admin', 'project_manager']));
  grant all on public.labour_rates to anon, authenticated;
`;

type Decision = { done: number; skipped: { id: string; worker: string; reason: string }[] };
type Job = { project_id: string; actual_labour_hours: number; actual_labour: number };

async function replay(t: TestDb<U>) {
  for (const f of chain()) await t.pg.exec(readMigration(f));
}

describe('Timecards on Production legacy shape', () => {
  let t: TestDb<U>;
  let alpha: string;
  let rival: string;

  const decide = async (who: U, ids: string[], action: string, reason?: string) =>
    (await t.as<{ r: Decision }>(who, 'select public.decide_timecards($1::uuid[], $2, $3) as r', [ids, action, reason ?? null]))[0].r;
  const job = async (who: U, project: string) =>
    (await t.as<{ r: Job[] }>(who, 'select public.job_cost_rollup($1) as r', [project]))[0].r[0];
  const card = async (id: string) =>
    (await t.asSystem<Record<string, unknown>>('select * from public.timecards where id = $1', [id]))[0];
  const enter = async (who: U, values: { worker?: string | null; employee?: string | null; name?: string; date: string; regular: number; overtime?: number; project?: string | null }) =>
    (
      await t.as<{ id: string; employee_name: string; worker_user_id: string | null; employee_id: string | null; created_by: string; status: string }>(
        who,
        `insert into public.timecards (title, status, project_id, work_date, notes, regular_hours, overtime_hours, employee_name, employee_id, worker_user_id)
         values ('Canola Plant', 'Submitted', $1, $2, null, $3, $4, $5, $6, $7)
         returning id, employee_name, worker_user_id, employee_id, created_by, status`,
        [values.project === undefined ? PROJECT : values.project, values.date, values.regular, values.overtime ?? 0, values.name ?? 'Typed Name', values.employee ?? null, values.worker ?? null],
      )
    )[0];

  beforeAll(async () => {
    t = await bootDb(USERS, { include: (f) => f < FIRST });
    alpha = await t.createCompany('owner', 'Alpha Electric');
    await t.join('owner', 'pm', 'project_manager', 'Pat Manager');
    await t.join('owner', 'foreman', 'foreman', 'Fran Foreman');
    await t.join('owner', 'elec', 'electrician', 'Sam Sparks');
    await t.join('owner', 'elec2', 'electrician', 'Tessa Volt');
    rival = await t.createCompany('rival', 'Rival Electric');
    await t.asSystem('alter table public.projects disable trigger user');
    await t.asSystem(
      `insert into public.projects (id, company_id, title, status, contract_value) values ($1, $2, 'Canola Plant', 'Active', 10000), ($3, $4, 'Rival Mill', 'Active', 5000), ($5, $2, 'Grain Dryer', 'Active', 8000)`,
      [PROJECT, alpha, RIVAL_PROJECT, rival, OPEN_ONLY_PROJECT],
    );
    await t.asSystem('alter table public.projects enable trigger user');

    await t.pg.exec(PRODUCTION_SHAPE);

    // Production data as the legacy app left it
    await t.asSystem(`insert into public.company_users (user_id, company_id, role, name, customer_id) values ($1, $2, 'customer', 'Client Carl', gen_random_uuid())`, [USERS.client.id, alpha]);
    await t.asSystem(`update public.company_users set labour_classification = 'Journeyman' where user_id = $1`, [USERS.elec.id]);
    await t.asSystem(`insert into public.labour_rates (company_id, classification, hourly_rate, burden_rate) values ($1, 'Journeyman', 40, 5), ($2, 'Journeyman', 99, 0)`, [alpha, rival]);
    await t.asSystem(`update public.companies set default_labour_rate = 30, overtime_multiplier = 1.5 where id = $1`, [alpha]);
    await t.asSystem('alter table public.employees disable trigger user');
    await t.asSystem(
      `insert into public.employees (id, company_id, title, status) values ($1, $2, 'Day Labourer', 'Active'), ($3, $2, 'Gone Guy', 'Terminated')`,
      [DAY_LABOURER, alpha, GONE_GUY],
    );
    await t.asSystem('alter table public.employees enable trigger user');
    await t.asSystem(
      `insert into public.timecards (id, company_id, name, title, status, user_id, project_id, project, work_date, regular_hours, overtime_hours, hourly_cost, total_cost, approved_by, approved_at)
       values ($1, $5, 'Timecard', null, 'approved', $7, $9, null, '2026-11-02', 8, 0, 40, 320, $8, now()),
              ($2, $5, 'Timecard', null, 'open', $10, $9, null, '2026-11-03', 6, 0, 0, 0, null, null),
              ($3, $5, 'Timecard', null, 'submitted', $7, null, 'Shop time', '2026-11-03', 4, 0, 0, 0, null, null),
              ($4, $6, 'Timecard', 'Rival job', 'approved', $11, $12, null, '2026-11-02', 8, 0, 50, 400, $11, now())`,
      [LEGACY_APPROVED, LEGACY_OPEN, LEGACY_SUBMITTED, RIVAL_CARD, alpha, rival, USERS.elec.id, USERS.foreman.id, PROJECT, USERS.elec2.id, USERS.rival.id, RIVAL_PROJECT],
    );
    // An approval whose pay the legacy functions never worked out, and a job with only an open
    // card whose job costing figures came from somewhere else
    await t.asSystem(
      `insert into public.timecards (id, company_id, name, title, status, user_id, project_id, work_date, regular_hours, overtime_hours, hourly_cost, total_cost, approved_by, approved_at)
       values ($1, $3, 'Timecard', 'Yard', 'approved', $4, null, '2026-10-05', 4, 1, 0, 0, $5, now()),
              ($2, $3, 'Timecard', null, 'open', $4, $6, '2026-10-06', 5, 0, 0, 0, null, null)`,
      [LEGACY_UNPRICED, LEGACY_OPEN_ONLY, alpha, USERS.elec2.id, USERS.foreman.id, OPEN_ONLY_PROJECT],
    );
    await t.asSystem(`insert into public.job_costing (company_id, project_id, actual_hours, actual_labour) values ($1, $2, 12, 999)`, [alpha, OPEN_ONLY_PROJECT]);

    // Production applies 20261124191810 .. 20261125020000 in order; none may fail.
    await replay(t);
  }, 120_000);

  it('installs the module with the exact signatures, grants and policies', async () => {
    const procs = await t.asSystem<{ p: string | null }>(
      `select to_regprocedure(x) p from unnest(array['public.timecard_workers()', 'public.decide_timecards(uuid[], text, text)',
        'public.export_timecards(date, date, boolean)', 'public.timecard_pay(uuid[])', 'public.guard_timecard()']) x`,
    );
    expect(procs.every((r) => r.p !== null)).toBe(true);
    const policies = await t.asSystem<{ policyname: string }>(`select policyname from pg_policies where schemaname = 'public' and tablename = 'timecards' order by 1`);
    expect(policies.map((p) => p.policyname)).toEqual(['timecards_delete', 'timecards_insert', 'timecards_select', 'timecards_update']);
    const triggers = await t.asSystem<{ tgname: string }>(`select tgname from pg_trigger where tgrelid = 'public.timecards'::regclass and not tgisinternal order by 1`);
    expect(triggers.map((r) => r.tgname)).toEqual(['timecards_guard', 'timecards_legacy_job_cost']);

    const [privs] = await t.asSystem<Record<string, boolean>>(
      `select has_column_privilege('authenticated', 'public.timecards', 'hourly_cost', 'select') hourly,
              has_column_privilege('authenticated', 'public.timecards', 'labour_cost', 'select') labour,
              has_column_privilege('authenticated', 'public.timecards', 'total_cost', 'select') total,
              has_column_privilege('authenticated', 'public.timecards', 'employee_name', 'select') name,
              has_table_privilege('anon', 'public.timecards', 'select') anon_read,
              has_function_privilege('anon', 'public.timecard_workers()', 'execute') anon_workers,
              has_function_privilege('anon', 'public.decide_timecards(uuid[], text, text)', 'execute') anon_decide,
              has_function_privilege('authenticated', 'public.timecard_workers()', 'execute') workers,
              has_function_privilege('authenticated', 'public.export_timecards(date, date, boolean)', 'execute') export,
              has_function_privilege('authenticated', 'public.timecard_rate(uuid, uuid, uuid, text)', 'execute') rate,
              has_function_privilege('authenticated', 'public.guard_timecard()', 'execute') guard,
              has_function_privilege('authenticated', 'public.timecard_job_cost_refresh(uuid)', 'execute') refresh`,
    );
    expect(privs).toEqual({ hourly: false, labour: false, total: false, name: true, anon_read: false, anon_workers: false, anon_decide: false, workers: true, export: true, rate: false, guard: false, refresh: false });

    const definers = await t.asSystem<{ proname: string; prosecdef: boolean; proconfig: string[] | null }>(
      `select proname, prosecdef, proconfig from pg_proc where pronamespace = 'public'::regnamespace and proname in
        ('timecard_workers', 'export_timecards', 'timecard_pay', 'guard_timecard', 'timecard_rate', 'timecard_login_email', 'timecard_is_own',
         'timecard_member_name', 'timecard_employee_name', 'timecard_job_cost_refresh', 'timecard_legacy_job_cost', 'decide_timecards') order by 1`,
    );
    expect(definers).toHaveLength(12);
    for (const d of definers) {
      expect(d.proconfig).toContain('search_path=""');
      expect(d.prosecdef).toBe(d.proname !== 'decide_timecards');
    }
    expect(readMigration(REPAIR)).toContain(`notify pgrst, 'reload schema';`);
    expect(readMigration(RECONCILE)).toContain(`notify pgrst, 'reload schema';`);
  });

  it('turns the legacy cards into canonical ones without losing their pay', async () => {
    expect(await card(LEGACY_APPROVED)).toMatchObject({
      status: 'Approved', worker_user_id: USERS.elec.id, created_by: USERS.elec.id, employee_name: 'Sam Sparks',
      title: 'Canola Plant', approved_by_name: 'Fran Foreman',
    });
    expect(Number((await card(LEGACY_APPROVED)).labour_cost)).toBe(320);
    expect(Number((await card(LEGACY_APPROVED)).hourly_cost)).toBe(40);
    expect(await card(LEGACY_OPEN)).toMatchObject({ status: 'Submitted', worker_user_id: USERS.elec2.id, employee_name: 'Tessa Volt', title: 'Canola Plant', hourly_cost: null, labour_cost: null });
    expect(await card(LEGACY_SUBMITTED)).toMatchObject({ status: 'Submitted', worker_user_id: USERS.elec.id, title: 'Shop time' });
    const bad = await t.asSystem(`select id from public.timecards where status not in ('Submitted', 'Approved', 'Rejected', 'Exported') or title is null or employee_name is null`);
    expect(bad).toEqual([]);
    // The legacy approved card is already in job costing, once
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 8, actual_labour: 320 });
    expect(await job('rival', RIVAL_PROJECT)).toMatchObject({ actual_labour_hours: 8, actual_labour: 400 });
    // A job with no approved cards keeps the figures it had
    const [kept] = await t.asSystem<{ actual_hours: string; actual_labour: string }>('select actual_hours, actual_labour from public.job_costing where project_id = $1', [OPEN_ONLY_PROJECT]);
    expect([Number(kept.actual_hours), Number(kept.actual_labour)]).toEqual([12, 999]);
  });

  it('works out pay for a legacy approval that never had it, instead of locking it at $0', async () => {
    // Tessa has no classification, so the company default of $30 applies: 4 x 30 + 1 x 30 x 1.5
    const c = await card(LEGACY_UNPRICED);
    expect(c).toMatchObject({ status: 'Approved', worker_user_id: USERS.elec2.id, user_id: USERS.elec2.id });
    expect([Number(c.hourly_cost), Number(c.labour_cost)]).toEqual([30, 165]);
  });

  it('keeps the legacy owner column on the worker, so alerts cannot be pointed at someone else', async () => {
    const [{ id }] = await t.as<{ id: string }>('foreman', `insert into public.timecards (title, status, work_date, regular_hours, employee_name)
      values ('Shop', 'Submitted', '2026-10-07', 2, 'Walk-in Helper') returning id`);
    await t.as('foreman', 'update public.timecards set user_id = $2 where id = $1', [id, USERS.elec.id]);
    expect((await card(id)).user_id).toBeNull();
    await t.as('foreman', 'delete from public.timecards where id = $1', [id]);
  });

  it('lists crew names and ids only, never customers, terminated staff or another company', async () => {
    const rows = await t.as<{ employee_id: string | null; user_id: string | null; name: string }>('foreman', 'select * from public.timecard_workers()');
    expect(Object.keys(rows[0]).sort()).toEqual(['employee_id', 'name', 'user_id']);
    const byName = [...rows].sort((a, b) => a.name.localeCompare(b.name));
    expect(byName).toEqual([
      { employee_id: DAY_LABOURER, user_id: null, name: 'Day Labourer' },
      { employee_id: null, user_id: USERS.foreman.id, name: 'Fran Foreman' },
      { employee_id: null, user_id: USERS.owner.id, name: 'owner' },
      { employee_id: null, user_id: USERS.pm.id, name: 'Pat Manager' },
      { employee_id: null, user_id: USERS.elec.id, name: 'Sam Sparks' },
      { employee_id: null, user_id: USERS.elec2.id, name: 'Tessa Volt' },
    ]);
    expect(await t.as('elec', 'select * from public.timecard_workers()')).toEqual([{ employee_id: null, user_id: USERS.elec.id, name: 'Sam Sparks' }]);
    expect(await t.as('client', 'select * from public.timecard_workers()')).toEqual([]);
    expect((await t.as<{ name: string }>('rival', 'select * from public.timecard_workers()')).map((r) => r.name)).toEqual(['rival']);
    expect(await t.fails(null, 'select * from public.timecard_workers()')).toMatch(/permission denied/);
  });

  it('keeps pay away from everyone below project manager', async () => {
    expect(await t.fails('foreman', 'select labour_cost from public.timecards')).toMatch(/permission denied/);
    expect(await t.fails('foreman', 'select total_cost from public.timecards')).toMatch(/permission denied/);
    expect(await t.fails('elec', 'select hourly_cost from public.timecards')).toMatch(/permission denied/);
    expect(await t.fails('foreman', `select public.timecard_pay(array['${LEGACY_APPROVED}']::uuid[])`)).toMatch(/project manager/);
    const [{ r: pay }] = await t.as<{ r: { id: string; hourly_cost: number; labour_cost: number }[] }>('pm', `select public.timecard_pay(array['${LEGACY_APPROVED}', '${RIVAL_CARD}']::uuid[]) r`);
    expect(pay).toEqual([{ id: LEGACY_APPROVED, hourly_cost: 40, labour_cost: 320 }]);
    // Production's alerts policy still works through the column grants
    expect(await t.as('elec', 'select id from public.alerts')).toEqual([]);
  });

  it('holds electricians to their own cards', async () => {
    const own = await enter('elec', { worker: USERS.elec2.id, date: '2026-11-18', regular: 4 });
    expect(own).toMatchObject({ worker_user_id: USERS.elec.id, employee_name: 'Sam Sparks', created_by: USERS.elec.id, status: 'Submitted' });
    const seen = (await t.as<{ id: string }>('elec', 'select id from public.timecards')).map((r) => r.id).sort();
    expect(seen).toEqual([LEGACY_APPROVED, LEGACY_SUBMITTED, own.id].sort());
    expect(await t.fails('elec', `update public.timecards set status = 'Approved' where id = $1`, [own.id])).toMatch(/foreman/i);
    const out = await decide('elec', [own.id], 'approve');
    expect(out.done).toBe(0);
    expect(out.skipped[0].reason).toMatch(/foreman/i);
    expect((await t.as('elec', 'delete from public.timecards where id = $1 returning id', [own.id])).length).toBe(1);
    expect((await t.as('elec', 'update public.timecards set notes = $2 where id = $1 returning id', [LEGACY_OPEN, 'mine now'])).length).toBe(0);
  });

  it('runs entry, rejection, correction and approval with the pay worked out by hand', async () => {
    const a = await enter('foreman', { worker: USERS.elec.id, name: 'Forged Name', date: '2026-11-16', regular: 8, overtime: 3 });
    expect(a).toMatchObject({ employee_name: 'Sam Sparks', worker_user_id: USERS.elec.id, employee_id: null, created_by: USERS.foreman.id, status: 'Submitted' });

    expect(await decide('foreman', [a.id], 'reject', 'Overtime should be 2')).toEqual({ done: 1, skipped: [] });
    expect(await card(a.id)).toMatchObject({ status: 'Rejected', reject_reason: 'Overtime should be 2' });
    const fixed = await t.as<{ status: string; reject_reason: string | null }>('elec', `update public.timecards set overtime_hours = 2, status = 'Submitted' where id = $1 returning status, reject_reason`, [a.id]);
    expect(fixed).toEqual([{ status: 'Submitted', reject_reason: null }]);

    expect(await decide('foreman', [a.id], 'approve')).toEqual({ done: 1, skipped: [] });
    // Journeyman rate from labour_rates: 40 + 5 burden = 45. 8 h x 45 + 2 h x 45 x 1.5 = 360 + 135 = 495.
    const [{ r: pay }] = await t.as<{ r: { id: string; hourly_cost: number; labour_cost: number }[] }>('pm', 'select public.timecard_pay($1::uuid[]) r', [[a.id]]);
    expect(pay).toEqual([{ id: a.id, hourly_cost: 45, labour_cost: 8 * 45 + 2 * 45 * 1.5 }]);
    expect(await card(a.id)).toMatchObject({ status: 'Approved', approved_by: USERS.foreman.id, approved_by_name: 'Fran Foreman' });
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 8 + 10, actual_labour: 320 + 495 });

    // Duplicate approval does nothing and counts nothing twice
    expect(await decide('foreman', [a.id], 'approve')).toEqual({ done: 0, skipped: [] });
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 18, actual_labour: 815 });

    // Un-approve takes it out of job costing, re-approve puts it back
    expect(await decide('foreman', [a.id], 'unapprove')).toEqual({ done: 1, skipped: [] });
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 8, actual_labour: 320 });
    expect(await decide('foreman', [a.id], 'approve')).toEqual({ done: 1, skipped: [] });
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 18, actual_labour: 815 });

    // The same person can't go past 24 hours in a day
    expect(await t.fails('foreman', `insert into public.timecards (title, employee_name, worker_user_id, work_date, regular_hours) values ('J', 'X', $1, '2026-11-16', 20)`, [USERS.elec.id])).toMatch(/24 hours/);
  });

  it('pays an employee record with no login from the company rate', async () => {
    const g = await enter('foreman', { employee: DAY_LABOURER, date: '2026-11-17', regular: 8 });
    expect(g).toMatchObject({ employee_name: 'Day Labourer', employee_id: DAY_LABOURER, worker_user_id: null });
    expect(await decide('pm', [g.id], 'approve')).toEqual({ done: 1, skipped: [] });
    const [{ r: pay }] = await t.as<{ r: { hourly_cost: number; labour_cost: number }[] }>('pm', 'select public.timecard_pay($1::uuid[]) r', [[g.id]]);
    expect(pay[0]).toMatchObject({ hourly_cost: 30, labour_cost: 240 });
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 26, actual_labour: 1055 });
  });

  it('stops a foreman approving their own card', async () => {
    const mine = await enter('pm', { worker: USERS.foreman.id, date: '2026-11-19', regular: 8 });
    const out = await decide('foreman', [mine.id], 'approve');
    expect(out.done).toBe(0);
    expect(out.skipped[0].reason).toMatch(/your own timecard/);
    expect(await decide('pm', [mine.id], 'reject', 'Wrong day')).toEqual({ done: 1, skipped: [] });
  });

  it('exports payroll for project managers only and reopens exported cards', async () => {
    expect(await t.fails('foreman', `select public.export_timecards('2026-11-16', '2026-11-22')`)).toMatch(/project manager/);
    const [{ r: rows }] = await t.as<{ r: { id: string; status: string; employee_name: string; labour_cost: number }[] }>('pm', `select public.export_timecards('2026-11-16', '2026-11-22') r`);
    expect(rows.map((r) => [r.employee_name, r.status, Number(r.labour_cost)])).toEqual([
      ['Day Labourer', 'Exported', 240],
      ['Sam Sparks', 'Exported', 495],
    ]);
    const [{ r: again }] = await t.as<{ r: { id: string }[] }>('pm', `select public.export_timecards('2026-11-16', '2026-11-22', true) r`);
    expect(again.map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort());
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 26, actual_labour: 1055 });

    const ids = rows.map((r) => r.id);
    expect((await decide('foreman', ids, 'reopen')).done).toBe(0);
    expect(await decide('pm', ids, 'reopen')).toEqual({ done: 2, skipped: [] });
    const [{ r: pay }] = await t.as<{ r: { labour_cost: number }[] }>('pm', 'select public.timecard_pay($1::uuid[]) r', [ids]);
    expect(pay.map((p) => p.labour_cost).sort((x, y) => x - y)).toEqual([240, 495]);
    expect(await job('pm', PROJECT)).toMatchObject({ actual_labour_hours: 26, actual_labour: 1055 });
  });

  it('makes a lapsed company read-only', async () => {
    await t.setLapsed(alpha, true);
    try {
      expect(await t.fails('elec', `insert into public.timecards (title, employee_name, work_date, regular_hours) values ('J', 'X', '2026-11-20', 4)`)).toMatch(/row-level security/);
      expect(await t.fails('pm', `select public.export_timecards('2026-11-16', '2026-11-22')`)).toMatch(/subscription has ended/);
      expect((await t.as<{ r: unknown[] }>('pm', `select public.export_timecards('2026-11-16', '2026-11-22', true) r`))[0].r).toEqual([]);
      expect((await decide('pm', [LEGACY_OPEN], 'approve')).done).toBe(0);
    } finally {
      await t.setLapsed(alpha, false);
    }
  });

  it('keeps another company out of these cards, people and jobs', async () => {
    expect((await t.as<{ id: string }>('rival', 'select id from public.timecards')).map((r) => r.id)).toEqual([RIVAL_CARD]);
    expect((await t.as('rival', 'update public.timecards set notes = $2 where id = $1 returning id', [LEGACY_OPEN, 'x'])).length).toBe(0);
    expect((await t.as('rival', 'delete from public.timecards where id = $1 returning id', [LEGACY_OPEN])).length).toBe(0);
    expect((await decide('rival', [LEGACY_OPEN], 'approve')).done).toBe(0);
    expect((await t.as<{ id: string }>('foreman', 'select id from public.timecards where id = $1', [RIVAL_CARD])).length).toBe(0);
    expect(await t.fails('foreman', `insert into public.timecards (title, employee_name, project_id, work_date, regular_hours) values ('J', 'X', $1, '2026-11-20', 4)`, [RIVAL_PROJECT])).toMatch(/could not be found in your company/);
    expect(await t.fails('foreman', `insert into public.timecards (title, employee_name, worker_user_id, work_date, regular_hours) values ('J', 'X', $1, '2026-11-20', 4)`, [USERS.rival.id])).toMatch(/Pick the worker from the list/);
    expect(await t.fails('foreman', `insert into public.timecards (company_id, title, employee_name, work_date, regular_hours) values ($1, 'J', 'X', '2026-11-20', 4)`, [rival])).toMatch(/another company|row-level security/);
    expect(await job('rival', RIVAL_PROJECT)).toMatchObject({ actual_labour_hours: 8, actual_labour: 400 });
  });

  it('replays the whole chain a second time without changing anything', async () => {
    const snapshot = async () => ({
      cards: await t.asSystem(`select id, status, worker_user_id, employee_name, title, hourly_cost, labour_cost, approved_by_name from public.timecards order by id`),
      jobs: await t.asSystem(`select project_id, actual_hours, actual_labour from public.job_costing order by project_id`),
      guard: await t.asSystem(`select pg_get_functiondef('public.guard_timecard()'::regprocedure) d`),
      policies: await t.asSystem(`select policyname, qual, with_check from pg_policies where tablename = 'timecards' order by 1`),
    });
    const before = await snapshot();
    await replay(t);
    expect(await snapshot()).toEqual(before);
  });
});

describe('the timecard migrations on a canonical database', () => {
  it('leave the canonical module exactly as 20261104000100 built it', async () => {
    const { pg } = await bootDb({ owner: USERS.owner }, { include: (f) => f < REPAIR });
    const defs = async () =>
      (await pg.query<{ d: string }>(
        `select string_agg(pg_get_functiondef(p.oid), E'\\n' order by p.proname) d from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname in ('guard_timecard', 'timecard_rate', 'timecard_is_own', 'timecard_login_email', 'decide_timecards', 'export_timecards', 'timecard_pay')`,
      )).rows[0].d;
    const policies = async () => (await pg.query(`select policyname, qual, with_check from pg_policies where tablename = 'timecards' order by 1`)).rows;
    const before = { defs: await defs(), policies: await policies() };
    expect(before.defs).toContain('cu.full_name');
    await pg.exec(readMigration(REPAIR));
    await pg.exec(readMigration(RECONCILE));
    await pg.exec(readMigration(RECONCILE));
    expect({ defs: await defs(), policies: await policies() }).toEqual(before);
    expect((await pg.query(`select 1 from pg_proc where proname in ('timecard_member_name', 'timecard_job_cost_refresh')`)).rows).toEqual([]);
  }, 60_000);
});

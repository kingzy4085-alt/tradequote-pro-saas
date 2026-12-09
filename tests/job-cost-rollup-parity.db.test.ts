// Production Job Costing rollup parity: on the legacy Production shape the only live writers
// (recalc_job_costing via review_timecard / trg_expense_rollup, decide_change_order,
// create_project_from_proposal) fill the legacy job_costing columns. job_cost_rollup must turn
// those into the canonical figures /job-costing shows, without a second writer, and must be a
// no-op on a clean canonical database.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, canonicalReplay, migrationFiles, readMigration, type TestDb } from './helpers/db';


const PARITY = '20261124235000_production_job_cost_rollup_parity.sql';
const JOB_COSTING = '20261124210000_reconcile_production_job_costing.sql';

const users = {
  owner: { id: '00000000-0000-4000-8000-0000000000a1', email: 'owner@a.test' },
  pm: { id: '00000000-0000-4000-8000-0000000000a2', email: 'pm@a.test' },
  foreman: { id: '00000000-0000-4000-8000-0000000000a3', email: 'foreman@a.test' },
  sparky: { id: '00000000-0000-4000-8000-0000000000a4', email: 'sparky@a.test' },
  other: { id: '00000000-0000-4000-8000-0000000000b1', email: 'owner@b.test' },
};
type U = keyof typeof users;

const PROJECT_A = '40000000-0000-4000-8000-000000000011';
const PROJECT_B = '40000000-0000-4000-8000-000000000012';

// Production as in the 2026-11-24 schema dump: no canonical rollup triggers, the legacy
// job_costing table, and the legacy writers verbatim (schema-qualified).
const LEGACY_SHAPE = `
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
    id uuid default gen_random_uuid() not null primary key,
    company_id uuid,
    project_id uuid,
    budget_labour numeric default 0,
    actual_labour numeric default 0,
    budget_material numeric default 0,
    actual_material numeric default 0,
    budget_other numeric default 0,
    actual_other numeric default 0,
    budget_hours numeric default 0,
    actual_hours numeric default 0
  );
  create unique index uq_job_costing_project on public.job_costing(project_id);
  alter table public.job_costing add constraint fk_job_costing_project foreign key (project_id) references public.projects(id) on delete cascade;
  alter table public.job_costing enable row level security;
  create policy v1_office on public.job_costing using (company_id = public.user_company_id() and public.user_rank() >= 3)
    with check (company_id = public.user_company_id() and public.user_rank() >= 3);
  grant all on public.job_costing to anon, authenticated;

  alter table public.projects add column if not exists project_name text;
  alter table public.timecards add column if not exists total_cost numeric(14,2) default 0;

  create table public.project_expenses (
    id uuid default gen_random_uuid() not null primary key,
    company_id uuid default public.user_company_id() not null,
    project_id uuid not null,
    category text default 'material' not null check (category in ('material', 'equipment', 'subcontract', 'other')),
    description text not null,
    vendor text,
    amount numeric(14,2) not null check (amount >= 0),
    incurred_on date default current_date not null,
    created_by uuid default auth.uid(),
    created_at timestamptz default now()
  );
  create table public.project_change_orders (
    id uuid default gen_random_uuid() not null primary key,
    company_id uuid default public.user_company_id() not null,
    project_id uuid not null,
    co_number text not null,
    title text not null,
    labour_cost numeric(14,2) default 0 not null,
    labour_hours numeric(10,2) default 0 not null,
    material_cost numeric(14,2) default 0 not null,
    other_cost numeric(14,2) default 0 not null,
    price numeric(14,2) default 0 not null,
    status text default 'draft' not null check (status in ('draft', 'submitted', 'approved', 'rejected'))
  );

  create function public.recalc_job_costing(p_project uuid) returns void
  language plpgsql security definer set search_path = '' as $f$
  declare cid uuid;
  begin
    select company_id into cid from public.projects where id = p_project;
    if cid is null then return; end if;
    insert into public.job_costing(company_id, project_id) values (cid, p_project) on conflict (project_id) do nothing;
    update public.job_costing set
      actual_hours    = coalesce((select sum(coalesce(regular_hours,0)+coalesce(overtime_hours,0)) from public.timecards where project_id = p_project and status = 'approved'),0),
      actual_labour   = coalesce((select sum(total_cost) from public.timecards where project_id = p_project and status = 'approved'),0),
      actual_material = coalesce((select sum(amount) from public.project_expenses where project_id = p_project and category = 'material'),0),
      actual_other    = coalesce((select sum(amount) from public.project_expenses where project_id = p_project and category <> 'material'),0)
    where project_id = p_project;
  end $f$;

  create function public.trg_expense_rollup() returns trigger
  language plpgsql security definer set search_path = '' as $f$
  begin
    if tg_op in ('UPDATE','DELETE') then perform public.recalc_job_costing(old.project_id); end if;
    if tg_op in ('INSERT','UPDATE') then perform public.recalc_job_costing(new.project_id); end if;
    return coalesce(new, old);
  end $f$;
  create trigger trg_expense_rollup after insert or delete or update on public.project_expenses
    for each row execute function public.trg_expense_rollup();
`;

type Job = Record<string, unknown> & { entries: Record<string, unknown> };

describe('job cost rollup parity on the legacy Production shape', () => {
  let t: TestDb<U>;
  let companyA: string;
  let companyB: string;
  const rollup = async (who: U, project?: string) =>
    (await t.as<{ r: Job[] }>(who, 'select public.job_cost_rollup($1) as r', [project ?? null]))[0].r;

  beforeAll(async () => {
    t = await bootDb(users, { include: (f) => canonicalReplay(f) && f !== PARITY && f !== JOB_COSTING });
    companyA = await t.createCompany('owner', 'Alpha Electric');
    companyB = await t.createCompany('other', 'Bravo Electric');
    await t.join('owner', 'pm', 'project_manager');
    await t.join('owner', 'foreman', 'foreman');
    await t.join('owner', 'sparky', 'electrician');

    await t.pg.exec(LEGACY_SHAPE);
    // Production runs 20261124210000 before the parity migration.
    await t.pg.exec(readMigration(JOB_COSTING));

    await t.asSystem('alter table public.projects disable trigger user');
    await t.asSystem(
      `insert into public.projects (id, company_id, title, project_name, status, contract_value)
       values ($1, $2, 'Canola Plant Shutdown', 'CPS legacy name', 'Active', 10000), ($3, $4, 'Bravo Mill', null, 'Active', 5000)`,
      [PROJECT_A, companyA, PROJECT_B, companyB],
    );
    await t.asSystem('alter table public.projects enable trigger user');

    // create_project_from_proposal's budget insert
    await t.asSystem(
      `insert into public.job_costing (company_id, project_id, budget_labour, budget_hours, budget_material, budget_other)
       values ($1, $2, 4000, 80, 3000, 1000), ($3, $4, 2000, 20, 0, 0)`,
      [companyA, PROJECT_A, companyB, PROJECT_B],
    );

    // decide_change_order approving CO-1, statement for statement
    await t.asSystem(
      `insert into public.project_change_orders (company_id, project_id, co_number, title, labour_cost, labour_hours, material_cost, other_cost, price, status)
       values ($1, $2, 'CO-1', 'Extra MCC bucket', 500, 10, 300, 0, 1200, 'approved'),
              ($1, $2, 'CO-2', 'Rejected idea', 999, 99, 999, 999, 9999, 'rejected')`,
      [companyA, PROJECT_A],
    );
    await t.asSystem(`update public.projects set contract_value = contract_value + 1200 where id = $1`, [PROJECT_A]);
    await t.asSystem(
      `update public.job_costing set budget_labour = budget_labour + 500, budget_hours = budget_hours + 10, budget_material = budget_material + 300 where project_id = $1`,
      [PROJECT_A],
    );

    // Expenses through the live trigger, timecards through review_timecard's recalc call
    await t.asSystem(
      `insert into public.project_expenses (company_id, project_id, category, description, amount)
       values ($1, $2, 'material', 'Wire', 2000), ($1, $2, 'subcontract', 'Crane', 1500), ($3, $4, 'material', 'Bravo wire', 100)`,
      [companyA, PROJECT_A, companyB, PROJECT_B],
    );
    await t.asSystem('alter table public.timecards disable trigger user');
    await t.asSystem(
      `insert into public.timecards (company_id, title, status, employee_name, project_id, regular_hours, overtime_hours, total_cost)
       values ($1, 'Day 1', 'approved', 'Sam', $2, 40, 5, 3000), ($1, 'Day 2', 'submitted', 'Sam', $2, 8, 0, 9999)`,
      [companyA, PROJECT_A],
    );
    await t.asSystem('alter table public.timecards enable trigger user');
    await t.asSystem('select public.recalc_job_costing($1)', [PROJECT_A]);
  });

  it('shows the gap before the migration: no canonical figures for a linked job', async () => {
    const [job] = await rollup('pm', PROJECT_A);
    expect(job.budget ?? null).toBeNull();
    expect(job.actual_cost ?? null).toBeNull();
    expect(job.margin ?? null).toBeNull();
  });

  it('derives the canonical figures from the legacy columns after the migration', async () => {
    await t.pg.exec(readMigration(PARITY));
    const [job] = await rollup('pm', PROJECT_A);
    expect(job).toMatchObject({
      project_id: PROJECT_A,
      project_title: 'Canola Plant Shutdown',
      revised_contract: 11200,
      budget: 8800,
      budget_labour: 4000,
      budget_material: 3000,
      budget_other: 1000,
      budget_labour_hours: 80,
      co_cost: 800,
      co_revenue: 1200,
      co_labour_hours: 10,
      actual_cost: 6500,
      actual_labour: 3000,
      actual_material: 2000,
      actual_other: 1500,
      actual_labour_hours: 45,
      committed: 0,
      billed_amount: 0,
      paid_amount: 0,
      margin: 4700,
      margin_pct: 41.96,
      cost_used_pct: 73.86,
      status: 'On Track',
    });
    expect(job.entries).toEqual({ Material: 2000, Subcontract: 1500 });
    // Nothing was written: the stored canonical columns stay as 20261124210000 left them.
    expect(await t.asSystem('select budget, actual_cost, margin from public.job_costing where project_id = $1', [PROJECT_A])).toEqual([
      { budget: null, actual_cost: null, margin: null },
    ]);
  });

  it('follows the live legacy writer, and Closed never changes', async () => {
    await t.asSystem(
      `insert into public.project_expenses (company_id, project_id, category, description, amount) values ($1, $2, 'equipment', 'Lift', 1000)`,
      [companyA, PROJECT_A],
    );
    let [job] = await rollup('pm', PROJECT_A);
    expect(job).toMatchObject({ actual_cost: 7500, actual_other: 2500, cost_used_pct: 85.23, status: 'At Risk' });
    expect(job.entries).toEqual({ Material: 2000, Subcontract: 1500, Equipment: 1000 });

    await t.asSystem(`update public.job_costing set status = 'Closed' where project_id = $1`, [PROJECT_A]);
    [job] = await rollup('pm', PROJECT_A);
    expect(job.status).toBe('Closed');
    await t.asSystem(`update public.job_costing set status = null where project_id = $1`, [PROJECT_A]);
  });

  it('keeps companies isolated and holds the rollup to project managers and up', async () => {
    expect((await rollup('owner')).map((j) => j.project_id)).toEqual([PROJECT_A]);
    expect((await rollup('other')).map((j) => j.project_id)).toEqual([PROJECT_B]);
    expect(await rollup('other', PROJECT_A)).toEqual([]);
    const [b] = await rollup('other');
    expect(b).toMatchObject({ budget: 2000, actual_cost: 100, co_cost: 0, entries: { Material: 100 } });
    expect(await t.fails('foreman', 'select public.job_cost_rollup()')).toMatch(/project manager/);
    expect(await t.fails('sparky', 'select public.job_cost_rollup()')).toMatch(/project manager/);
    expect(await t.fails(null, 'select public.job_cost_rollup()')).toMatch(/permission denied/);
  });

  it('can run again with the same result', async () => {
    const before = await rollup('pm');
    const def = `select pg_get_functiondef('public.job_cost_rollup(uuid)'::regprocedure) as d, proacl::text as acl from pg_proc where oid = 'public.job_cost_rollup(uuid)'::regprocedure`;
    const defBefore = await t.asSystem(def);
    await t.pg.exec(readMigration(PARITY));
    expect(await t.asSystem(def)).toEqual(defBefore);
    expect(await rollup('pm')).toEqual(before);
  });
});

describe('job cost rollup parity on a clean canonical database', () => {
  it('is a no-op after the full chain', async () => {
    expect(migrationFiles()).toContain(PARITY);
    const t = await bootDb({ owner: users.owner }, { include: (f) => canonicalReplay(f) && f !== PARITY });
    const def = `select pg_get_functiondef('public.job_cost_rollup(uuid)'::regprocedure) as d, proacl::text as acl from pg_proc where oid = 'public.job_cost_rollup(uuid)'::regprocedure`;
    const before = await t.asSystem(def);
    await t.pg.exec(readMigration(PARITY));
    await t.pg.exec(readMigration(PARITY));
    expect(await t.asSystem(def)).toEqual(before);
  });
});

// The Production Job Costing reconcile migration: it must upgrade the legacy Production
// job_costing shape to the canonical contract (columns, roles, isolation) without losing
// legacy data or breaking the legacy view, and must be a no-op on a clean canonical database.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, canonicalReplay, migrationFiles, readMigration, type TestDb } from './helpers/db';


const JOB_COSTING = '20261124210000_reconcile_production_job_costing.sql';

const users = {
  owner: { id: '00000000-0000-4000-8000-0000000000a1', email: 'owner@a.test' },
  admin: { id: '00000000-0000-4000-8000-0000000000a5', email: 'admin@a.test' },
  pm: { id: '00000000-0000-4000-8000-0000000000a2', email: 'pm@a.test' },
  foreman: { id: '00000000-0000-4000-8000-0000000000a3', email: 'foreman@a.test' },
  sparky: { id: '00000000-0000-4000-8000-0000000000a4', email: 'sparky@a.test' },
  other: { id: '00000000-0000-4000-8000-0000000000b1', email: 'owner@b.test' },
};
type U = keyof typeof users;

const PROJECT_A = '40000000-0000-4000-8000-000000000001';
const PROJECT_B = '40000000-0000-4000-8000-000000000002';
const OLD_A = '50000000-0000-4000-8000-000000000001';
const LINKED_A = '50000000-0000-4000-8000-000000000002';
const OLD_B = '50000000-0000-4000-8000-000000000003';

// The legacy Production shape, as seen in the 2026-11-24 Production schema dump.
const LEGACY_SHAPE = `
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
  create view public.job_costing_summary with (security_invoker = true) as
    select jc.company_id, jc.project_id, jc.budget_hours, jc.actual_hours,
      (jc.budget_labour + jc.budget_material + jc.budget_other) as budget_cost,
      (jc.actual_labour + jc.actual_material + jc.actual_other) as actual_cost
    from public.job_costing jc join public.projects p on p.id = jc.project_id;
`;

describe('job costing reconcile on the legacy Production shape', () => {
  let t: TestDb<U>;
  let companyA: string;
  let companyB: string;

  beforeAll(async () => {
    t = await bootDb(users, { include: (f) => canonicalReplay(f) && f !== JOB_COSTING });
    companyA = await t.createCompany('owner', 'Alpha Electric');
    companyB = await t.createCompany('other', 'Bravo Electric');
    await t.join('owner', 'admin', 'admin');
    await t.join('owner', 'pm', 'project_manager');
    await t.join('owner', 'foreman', 'foreman');
    await t.join('owner', 'sparky', 'electrician');

    await t.pg.exec(LEGACY_SHAPE);
    // Projects inserted with the canonical rollup triggers off: they would write the canonical
    // job_costing columns, which the legacy table does not have yet.
    await t.asSystem('alter table public.projects disable trigger user');
    await t.asSystem(
      `insert into public.projects (id, company_id, title, status) values ($1, $2, 'Canola Plant Shutdown', 'Active'), ($3, $4, 'Bravo Mill', 'Active')`,
      [PROJECT_A, companyA, PROJECT_B, companyB],
    );
    await t.asSystem('alter table public.projects enable trigger user');
    await t.asSystem(
      `insert into public.job_costing (id, company_id, project_id, budget_labour, budget_material, budget_other, actual_labour, actual_material, actual_other, budget_hours, actual_hours)
       values ($1, $4, null, 1000, 500.5, 0, 800, 200, 10, 40, 32),
              ($2, $4, $6, 2000, 0, 0, 100, 0, 0, 80, 4),
              ($3, $5, null, 50, 0, 0, 0, 0, 0, 0, 0),
              ('50000000-0000-4000-8000-000000000004', null, null, 1, 0, 0, 0, 0, 0, 0, 0)`,
      [OLD_A, LINKED_A, OLD_B, companyA, companyB, PROJECT_A],
    );

    await t.pg.exec(readMigration(JOB_COSTING));
  });

  it('runs the old-jobs query that 500ed and backfills frozen unlinked figures', async () => {
    const rows = await t.as<Record<string, unknown>>('pm', 'select id, title, budget::text as budget, actual_cost::text as actual_cost from public.job_costing where project_id is null order by created_at');
    expect(rows).toEqual([{ id: OLD_A, title: 'Legacy job 50000000', budget: '1500.50', actual_cost: '1010.00' }]);
  });

  it('serves the generic list columns, titles linked rows from their project and keeps legacy columns', async () => {
    const rows = await t.as<Record<string, unknown>>(
      'pm',
      `select id, title, status, notes, created_at is not null as c, updated_at is not null as u, budget, budget_hours::text as bh, actual_labour::text as al
       from public.job_costing where id = $1`,
      [LINKED_A],
    );
    // Linked rows are left to the rollup: no one-off copy that would go stale.
    expect(rows).toEqual([{ id: LINKED_A, title: 'Canola Plant Shutdown', status: null, notes: null, c: true, u: true, budget: null, bh: '80', al: '100' }]);
    expect(await t.asSystem('select budget_cost::text as b from public.job_costing_summary where project_id = $1', [PROJECT_A])).toEqual([{ b: '2000' }]);
  });

  it('never deletes rows and leaves company_id nullable while an orphan exists', async () => {
    expect(await t.asSystem('select count(*)::int as n from public.job_costing')).toEqual([{ n: 4 }]);
    expect(await t.asSystem(`select attnotnull from pg_attribute where attrelid = 'public.job_costing'::regclass and attname = 'company_id'`)).toEqual([{ attnotnull: false }]);
  });

  it('lets project managers and up read, not foremen or electricians', async () => {
    expect(await t.as('owner', 'select id from public.job_costing')).toHaveLength(2);
    expect(await t.as('foreman', 'select id from public.job_costing')).toEqual([]);
    expect(await t.as('sparky', 'select id from public.job_costing')).toEqual([]);
  });

  it('keeps companies isolated and closes the legacy anon grant', async () => {
    expect((await t.as<{ id: string }>('other', 'select id from public.job_costing')).map((r) => r.id)).toEqual([OLD_B]);
    await t.as('other', `update public.job_costing set title = 'hijack' where id = $1`, [OLD_A]);
    expect(await t.asSystem(`select 1 from public.job_costing where title = 'hijack'`)).toEqual([]);
    await t.as('pm', `update public.job_costing set company_id = $1 where id = $2`, [companyB, OLD_A]);
    expect(await t.asSystem('select company_id from public.job_costing where id = $1', [OLD_A])).toEqual([{ company_id: companyA }]);
    expect(await t.fails(null, 'select id from public.job_costing')).toMatch(/permission denied/);
    expect(await t.fails('pm', 'truncate public.job_costing')).toMatch(/permission denied/);
  });

  it('lets project managers write with created_by stamped, refuses foremen, bad titles and foreign projects', async () => {
    const [row] = await t.as<{ created_by: string; company_id: string }>('pm', `insert into public.job_costing (title, status) values ('Typed job', 'On Track') returning created_by, company_id`);
    expect(row).toEqual({ created_by: users.pm.id, company_id: companyA });
    expect(await t.fails('foreman', `insert into public.job_costing (title) values ('Nope')`)).toMatch(/row-level security/);
    expect(await t.fails('pm', `insert into public.job_costing (title) values ('')`)).toMatch(/job_costing_title_check/);
    // Production has no guard_record_links trigger: the policy alone must refuse another company's project.
    await t.asSystem('drop trigger job_costing_links on public.job_costing');
    expect(await t.fails('pm', `insert into public.job_costing (title, project_id) values ('Steal', $1)`, [PROJECT_B])).toMatch(/row-level security/);
    expect(await t.fails('pm', `update public.job_costing set project_id = $1 where id = $2`, [PROJECT_B, OLD_A])).toMatch(/row-level security/);
  });

  it('refuses writes once the subscription lapses', async () => {
    await t.setLapsed(companyA, true);
    expect(await t.fails('pm', `insert into public.job_costing (title) values ('Lapsed')`)).toMatch(/row-level security/);
    await t.setLapsed(companyA, false);
  });

  it('holds deletes to admins and up', async () => {
    expect(await t.as('pm', 'delete from public.job_costing where id = $1 returning id', [OLD_A])).toEqual([]);
    expect(await t.as('admin', 'delete from public.job_costing where id = $1 returning id', [OLD_A])).toEqual([{ id: OLD_A }]);
  });

  it('keeps only the canonical policies and can run again', async () => {
    await t.pg.exec(readMigration(JOB_COSTING));
    const policies = await t.asSystem<{ polname: string }>(`select polname from pg_policy where polrelid = 'public.job_costing'::regclass order by polname`);
    expect(policies.map((p) => p.polname)).toEqual(['job_costing_delete', 'job_costing_insert', 'job_costing_select', 'job_costing_update']);
  });
});

describe('job costing reconcile on a clean canonical database', () => {
  it('is a no-op after the full chain: same columns, policies, grants and data', async () => {
    expect(migrationFiles()).toContain(JOB_COSTING);
    const t = await bootDb({ owner: users.owner }, { include: (f) => canonicalReplay(f) && f !== JOB_COSTING });
    const snapshot = async () => ({
      cols: await t.asSystem(
        `select column_name, data_type, is_nullable, column_default from information_schema.columns
         where table_schema = 'public' and table_name = 'job_costing' order by column_name`,
      ),
      policies: await t.asSystem(
        `select polname, polcmd, pg_get_expr(polqual, polrelid) as q, pg_get_expr(polwithcheck, polrelid) as w
         from pg_policy where polrelid = 'public.job_costing'::regclass order by polname`,
      ),
      grants: await t.asSystem(
        `select grantee, privilege_type from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'job_costing' and grantee in ('anon', 'authenticated') order by 1, 2`,
      ),
      triggers: await t.asSystem(`select tgname from pg_trigger where tgrelid = 'public.job_costing'::regclass and not tgisinternal order by 1`),
    });
    const before = await snapshot();
    await t.pg.exec(readMigration(JOB_COSTING));
    await t.pg.exec(readMigration(JOB_COSTING));
    expect(await snapshot()).toEqual(before);
    // Signed-in users still get no direct insert/update on the canonical table, and visitors nothing.
    const privileges = (before.grants as { grantee: string; privilege_type: string }[]).map((g) => `${g.grantee}:${g.privilege_type}`);
    expect(privileges).toEqual(expect.arrayContaining(['authenticated:SELECT', 'authenticated:DELETE']));
    expect(privileges).not.toContain('authenticated:INSERT');
    expect(privileges).not.toContain('authenticated:UPDATE');
    expect(privileges.filter((g) => g.startsWith('anon:'))).toEqual([]);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import {
  bootDb,
  canonicalReplay,
  readMigration,
  type TestDb,
} from './helpers/db';

const REPAIR =
  '20261209123000_fix_project_insert_text_money_rollup.sql';

const users = {
  owner: {
    id: '00000000-0000-4000-8000-0000000000e1',
    email: 'owner@legacy-rollup.test',
  },
  admin: {
    id: '00000000-0000-4000-8000-0000000000e2',
    email: 'admin@legacy-rollup.test',
  },
  pm: {
    id: '00000000-0000-4000-8000-0000000000e3',
    email: 'pm@legacy-rollup.test',
  },
};

type U = keyof typeof users;

const PROJECT = '90000000-0000-4000-8000-000000000001';
const PO = '90000000-0000-4000-8000-000000000002';
const PAYABLE = '90000000-0000-4000-8000-000000000003';
const INVOICE = '90000000-0000-4000-8000-000000000004';

const LEGACY_TEXT_MONEY_SHAPE = `
  do $$
  declare
    r record;
  begin
    for r in
      select conrelid::regclass as rel, conname
      from pg_constraint
      where contype = 'c'
        and conrelid in (
          'public.payables'::regclass,
          'public.purchase_orders'::regclass,
          'public.invoices'::regclass
        )
        and pg_get_constraintdef(oid) ~
          '(amount|is_finite_number)'
    loop
      execute format(
        'alter table %s drop constraint %I',
        r.rel,
        r.conname
      );
    end loop;
  end
  $$;

  alter table public.payables
    alter column amount drop default,
    alter column amount type text using amount::text;

  alter table public.purchase_orders
    alter column amount drop default,
    alter column amount type text using amount::text;

  alter table public.invoices
    alter column amount drop default,
    alter column amount type text using amount::text;
`;

describe(
  'project rollup repair on Production legacy text-money shape',
  () => {
    let t: TestDb<U>;
    let company: string;

    beforeAll(async () => {
      t = await bootDb(users, {
        include: (file) =>
          canonicalReplay(file) && file !== REPAIR,
      });

      company = await t.createCompany(
        'owner',
        'Legacy Rollup Electric',
      );

      await t.join('owner', 'admin', 'admin');
      await t.join('owner', 'pm', 'project_manager');

      await t.pg.exec(LEGACY_TEXT_MONEY_SHAPE);

      const types = await t.asSystem<{
        table_name: string;
        data_type: string;
      }>(
        `select table_name, data_type
         from information_schema.columns
         where table_schema = 'public'
           and column_name = 'amount'
           and table_name in (
             'payables',
             'purchase_orders',
             'invoices'
           )
         order by table_name`,
      );

      expect(types).toEqual([
        { table_name: 'invoices', data_type: 'text' },
        { table_name: 'payables', data_type: 'text' },
        { table_name: 'purchase_orders', data_type: 'text' },
      ]);

      await t.pg.exec(readMigration(REPAIR));
    });

    it(
      'creates a Project through projects_cost_ins without sum(text)',
      async () => {
        const rows = await t.as<{ id: string }>(
          'pm',
          `insert into public.projects (
             id,
             company_id,
             title,
             status,
             contract_value
           )
           values ($1, $2, 'Legacy Browser Project', 'Planning', 5000)
           returning id`,
          [PROJECT, company],
        );

        expect(rows).toEqual([{ id: PROJECT }]);

        const jobs = await t.asSystem<{
          project_id: string;
        }>(
          `select project_id
           from public.job_costing
           where project_id = $1`,
          [PROJECT],
        );

        expect(jobs).toEqual([{ project_id: PROJECT }]);
      },
    );

    it(
      'rolls up text PO, Payable and Invoice amounts correctly',
      async () => {
        await t.asSystem(
          `insert into public.purchase_orders (
             id,
             company_id,
             title,
             status,
             project_id,
             amount
           )
           values ($1, $2, 'Legacy PO', 'Issued', $3, '1000.00')`,
          [PO, company, PROJECT],
        );

        await t.asSystem(
          `insert into public.payables (
             id,
             company_id,
             title,
             status,
             project_id,
             purchase_order_id,
             amount
           )
           values (
             $1,
             $2,
             'Legacy Bill',
             'Approved',
             $3,
             $4,
             '700.00'
           )`,
          [PAYABLE, company, PROJECT, PO],
        );

        await t.asSystem(
          `insert into public.invoices (
             id,
             company_id,
             title,
             status,
             project_id,
             amount,
             holdback_amount
           )
           values (
             $1,
             $2,
             'Legacy Invoice',
             'Paid',
             $3,
             '2000.00',
             200
           )`,
          [INVOICE, company, PROJECT],
        );

        await t.asSystem(
          'select public.recalc_job_cost($1)',
          [PROJECT],
        );

        const [job] = await t.asSystem<{
          actual_material: string;
          committed: string;
          billed_amount: string;
          paid_amount: string;
        }>(
          `select
             actual_material::text,
             committed::text,
             billed_amount::text,
             paid_amount::text
           from public.job_costing
           where project_id = $1`,
          [PROJECT],
        );

        expect({
          actualMaterial: Number(job.actual_material),
          committed: Number(job.committed),
          billed: Number(job.billed_amount),
          paid: Number(job.paid_amount),
        }).toEqual({
          actualMaterial: 700,
          committed: 300,
          billed: 2000,
          paid: 1800,
        });
      },
    );

    it(
      'ignores blank and malformed legacy text money safely',
      async () => {
        await t.asSystem(
          `update public.payables
           set amount = 'abc123'
           where id = $1`,
          [PAYABLE],
        );

        await t.asSystem(
          `update public.purchase_orders
           set amount = '12oops34'
           where id = $1`,
          [PO],
        );

        await t.asSystem(
          `update public.invoices
           set amount = 'invalid'
           where id = $1`,
          [INVOICE],
        );

        await t.asSystem(
          'select public.recalc_job_cost($1)',
          [PROJECT],
        );

        const [job] = await t.asSystem<{
          actual_material: string;
          committed: string;
          billed_amount: string;
          paid_amount: string;
        }>(
          `select
             actual_material::text,
             committed::text,
             billed_amount::text,
             paid_amount::text
           from public.job_costing
           where project_id = $1`,
          [PROJECT],
        );

        expect({
          actualMaterial: Number(job.actual_material),
          committed: Number(job.committed),
          billed: Number(job.billed_amount),
          paid: Number(job.paid_amount),
        }).toEqual({
          actualMaterial: 0,
          committed: 0,
          billed: 0,
          paid: 0,
        });
      },
    );
  },
);

describe('project rollup repair on canonical numeric shape', () => {
  let t: TestDb<U>;
  let company: string;

  beforeAll(async () => {
    t = await bootDb(users, {
      include: (file) =>
        canonicalReplay(file) && file !== REPAIR,
    });

    company = await t.createCompany(
      'owner',
      'Canonical Rollup Electric',
    );

    await t.join('owner', 'pm', 'project_manager');
    await t.pg.exec(readMigration(REPAIR));
  });

  it('keeps canonical numeric Project creation working', async () => {
    const rows = await t.as<{ id: string }>(
      'pm',
      `insert into public.projects (
         title,
         status,
         contract_value
       )
       values ('Canonical Project', 'Planning', 1000)
       returning id`,
    );

    expect(rows).toHaveLength(1);

    const jobs = await t.asSystem<{ count: number }>(
      `select count(*)::integer as count
       from public.job_costing
       where project_id = $1`,
      [rows[0].id],
    );

    expect(jobs[0].count).toBe(1);
  });
});
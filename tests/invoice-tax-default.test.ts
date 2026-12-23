// A new invoice takes its tax from the job's signed estimate
// (supabase/migrations/20261223120000_invoice_tax_from_signed_quote.sql).
// Production's invoices table carried fixed column defaults (tax 5, holdback 0) from an older
// schema, which filled every new invoice before guard_invoice could look up the estimate. The
// migration slice here has no such defaults, so the test puts them back first, shows the old
// result, then applies the migration (twice) and shows the new one.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const MIGRATION = '20261223120000_invoice_tax_from_signed_quote.sql';
const users = { owner: { id: '00000000-0000-4000-8000-0000000000d1', email: 'owner@delta.ca' } };
type U = keyof typeof users;

describe('invoice tax comes from the signed estimate', () => {
  let t: TestDb<U>;
  let project: string;

  const newInvoice = async (title: string, extra = '') => {
    const [row] = await t.as<{ tax_pct: string; holdback_pct: string }>(
      'owner',
      `insert into public.invoices (title, status, lines${extra ? ', tax_pct' : ''}${project && title !== 'No job' ? ', project_id' : ''})
       values ($1, 'Draft', '[]'::jsonb${extra ? `, ${extra}` : ''}${project && title !== 'No job' ? `, '${project}'` : ''})
       returning tax_pct, holdback_pct`,
      [title],
    );
    return { tax: Number(row.tax_pct), holdback: Number(row.holdback_pct) };
  };

  beforeAll(async () => {
    t = await bootDb(users, { include: (file) => file !== MIGRATION });
    const company = await t.createCompany('owner', 'Delta Electric', 'NS');
    await t.asSystem(`update public.companies set default_tax = 5, default_holdback_pct = 10 where id = $1`, [company]);
    // The fixed defaults Production has on this table
    await t.asSystem(`alter table public.invoices alter column tax_pct set default 5, alter column holdback_pct set default 0`);
    const [est] = await t.as<{ id: string }>(
      'owner',
      `insert into public.estimates (title, status, tax_percentage, labour_rate, markup_percentage) values ('EV charger', 'Won', 14, 95, 15) returning id`,
    );
    const [job] = await t.as<{ id: string }>(
      'owner',
      `insert into public.projects (title, status, estimate_id, contract_value) values ('EV charger', 'Planning', $1, 1058) returning id`,
      [est.id],
    );
    project = job.id;
  });

  it('with the fixed defaults, an invoice for a 14% quote comes out at 5% and ignores the company holdback', async () => {
    expect(await newInvoice('Before')).toEqual({ tax: 5, holdback: 0 });
  });

  it('after the migration, the invoice takes the signed estimate tax and the company holdback', async () => {
    await t.pg.exec(readMigration(MIGRATION));
    await t.pg.exec(readMigration(MIGRATION));
    expect(await newInvoice('After')).toEqual({ tax: 14, holdback: 10 });
  });

  it('an invoice with no job falls back to the company default tax', async () => {
    expect(await newInvoice('No job')).toEqual({ tax: 5, holdback: 10 });
  });

  it('a tax typed in by hand is kept', async () => {
    expect((await newInvoice('Typed', '13')).tax).toBe(13);
  });

  it('leaves both columns with no default of their own', async () => {
    const rows = await t.asSystem<{ column_name: string; column_default: string | null }>(
      `select column_name, column_default from information_schema.columns
        where table_schema = 'public' and table_name = 'invoices' and column_name in ('tax_pct', 'holdback_pct')`,
    );
    expect(rows.map((r) => r.column_default)).toEqual([null, null]);
  });
});

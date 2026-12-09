// Sub Compliance (subcontractor WCB clearance and insurance) on Production. Production's
// migration history lists the generated migrations that create public.sub_compliance, but a
// read-only check on 2026-11-25 found no such table there. The migration chain from
// 20261124191810 must create it with the canonical rules, wire it into attachments, and leave a
// canonical database (which already has the table) exactly as it was.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, canonicalReplay, migrationFiles, readMigration, type TestDb } from './helpers/db';

const FIRST = '20261124191810_reconcile_production_vendors.sql';
const SUB = '20261124233900_reconcile_production_sub_compliance.sql';
// Sub Compliance attachments are wired by this later migration when it is part of the tree.
const ATTACHMENTS = '20261124234000_attachments_more_modules.sql';
const attachmentsWired = () => migrationFiles().includes(ATTACHMENTS);

const USERS = {
  owner: { id: '00000000-0000-4000-8000-0000000000e1', email: 'owner@alpha.test' },
  pm: { id: '00000000-0000-4000-8000-0000000000e2', email: 'pm@alpha.test' },
  foreman: { id: '00000000-0000-4000-8000-0000000000e3', email: 'foreman@alpha.test' },
  elec: { id: '00000000-0000-4000-8000-0000000000e4', email: 'sam@alpha.test' },
  rival: { id: '00000000-0000-4000-8000-0000000000f1', email: 'owner@rival.test' },
};
type U = keyof typeof USERS;

const POLICY_SNAPSHOT = `select policyname, cmd, roles::text, qual, with_check from pg_policies
  where schemaname = 'public' and tablename = 'sub_compliance' order by policyname`;
const COLUMN_SNAPSHOT = `select column_name, data_type, is_nullable, column_default from information_schema.columns
  where table_schema = 'public' and table_name = 'sub_compliance' order by ordinal_position`;

describe('Sub Compliance on Production, where the table is missing', () => {
  let t: TestDb<U>;
  let alpha: string;
  let rival: string;

  beforeAll(async () => {
    t = await bootDb(USERS, { include: (f) => f < FIRST });
    alpha = await t.createCompany('owner', 'Alpha Electric');
    await t.join('owner', 'pm', 'project_manager', 'Pat Manager');
    await t.join('owner', 'foreman', 'foreman', 'Fran Foreman');
    await t.join('owner', 'elec', 'electrician', 'Sam Sparks');
    rival = await t.createCompany('rival', 'Rival Electric');

    // Production's shape: no sub_compliance table at all
    await t.pg.exec('drop table public.sub_compliance cascade');

    for (const f of migrationFiles().filter((m) => m >= FIRST && canonicalReplay(m))) await t.pg.exec(readMigration(f));
  }, 120_000);

  it('creates the table with RLS, the canonical policies and no anon access', async () => {
    const [{ rls }] = await t.asSystem<{ rls: boolean }>(`select relrowsecurity rls from pg_class where oid = 'public.sub_compliance'::regclass`);
    expect(rls).toBe(true);
    const policies = await t.asSystem<{ policyname: string }>(POLICY_SNAPSHOT);
    expect(policies.map((p) => p.policyname)).toEqual(['sub_compliance_delete', 'sub_compliance_insert', 'sub_compliance_select', 'sub_compliance_update']);
    const [privs] = await t.asSystem<Record<string, boolean>>(
      `select has_table_privilege('anon', 'public.sub_compliance', 'select') anon_read,
              has_table_privilege('anon', 'public.sub_compliance', 'insert') anon_write,
              has_table_privilege('authenticated', 'public.sub_compliance', 'select') auth_read`,
    );
    expect(privs).toEqual({ anon_read: false, anon_write: false, auth_read: true });
    expect(readMigration(SUB)).toContain(`notify pgrst, 'reload schema';`);
  });

  it('lets project managers record WCB clearance, foremen read it, and nobody else', async () => {
    const [row] = await t.as<{ id: string; company_id: string; created_by: string }>(
      'pm',
      `insert into public.sub_compliance (title, status, trade_type, wcb_account_number, liability_expiry, wcb_clearance_expiry, safety_cert_verified)
       values ('Apex Insulation', 'Compliant', 'Insulation', '123456', '2027-03-01', '2026-12-15', true) returning id, company_id, created_by`,
    );
    expect(row).toMatchObject({ company_id: alpha, created_by: USERS.pm.id });

    expect((await t.as('foreman', 'select title, wcb_clearance_expiry::text d from public.sub_compliance'))).toEqual([{ title: 'Apex Insulation', d: '2026-12-15' }]);
    expect(await t.fails('foreman', `insert into public.sub_compliance (title, status) values ('Foreman Sub', 'Compliant')`)).toMatch(/row-level security/);
    expect(await t.as('foreman', `update public.sub_compliance set status = 'Non-Compliant' where id = $1 returning id`, [row.id])).toEqual([]);
    expect(await t.as('elec', 'select id from public.sub_compliance')).toEqual([]);
    expect(await t.fails(null, 'select id from public.sub_compliance')).toMatch(/permission denied/);

    expect(await t.as('pm', `update public.sub_compliance set status = 'Expiring' where id = $1 returning status`, [row.id])).toEqual([{ status: 'Expiring' }]);
    const [{ ok }] = await t.as<{ ok: boolean }>('pm', `select public.attachment_record_exists('sub-compliance', $1) ok`, [row.id]);
    expect(ok).toBe(attachmentsWired());
  });

  it('keeps each company to its own subcontractors', async () => {
    expect(await t.as('rival', 'select id from public.sub_compliance')).toEqual([]);
    expect(await t.fails('rival', `insert into public.sub_compliance (company_id, title, status) values ($1, 'Planted', 'Compliant')`, [alpha])).toMatch(/row-level security/);
    expect(await t.as('rival', `delete from public.sub_compliance returning id`)).toEqual([]);
    const [{ ok }] = await t.as<{ ok: boolean }>('rival', `select public.attachment_record_exists('sub-compliance', (select id from public.sub_compliance limit 1)) ok`);
    expect(ok).toBe(false);
    expect((await t.as('rival', `insert into public.sub_compliance (title, status) values ('Rival Sub', 'Compliant') returning company_id`))[0]).toEqual({ company_id: rival });
  });

  it('refuses writes once the trial has ended, but keeps the records readable', async () => {
    await t.setLapsed(alpha, true);
    try {
      expect(await t.fails('pm', `insert into public.sub_compliance (title, status) values ('Late Sub', 'Compliant')`)).toMatch(/row-level security/);
      expect(await t.as('pm', `delete from public.sub_compliance returning id`)).toEqual([]);
      expect((await t.as('pm', 'select title from public.sub_compliance'))).toEqual([{ title: 'Apex Insulation' }]);
    } finally {
      await t.setLapsed(alpha, false);
    }
  });

  it('replays without changing the table or its rows', async () => {
    const before = { policies: await t.asSystem(POLICY_SNAPSHOT), columns: await t.asSystem(COLUMN_SNAPSHOT), rows: await t.asSystem('select * from public.sub_compliance order by id') };
    await t.pg.exec(readMigration(SUB));
    expect({ policies: await t.asSystem(POLICY_SNAPSHOT), columns: await t.asSystem(COLUMN_SNAPSHOT), rows: await t.asSystem('select * from public.sub_compliance order by id') }).toEqual(before);
  });
});

describe('Sub Compliance migration on a canonical database', () => {
  it('leaves the existing table, policies and rows exactly as they were', async () => {
    const t = await bootDb(USERS, { include: (f) => f < SUB });
    await t.createCompany('owner', 'Alpha Electric');
    await t.join('owner', 'pm', 'project_manager', 'Pat Manager');
    await t.as('pm', `insert into public.sub_compliance (title, status, wcb_clearance_expiry) values ('Existing Sub', 'Compliant', '2027-01-31')`);
    const snapshot = async () => ({
      policies: await t.asSystem(POLICY_SNAPSHOT),
      columns: await t.asSystem(COLUMN_SNAPSHOT),
      triggers: await t.asSystem(`select tgname from pg_trigger where tgrelid = 'public.sub_compliance'::regclass and not tgisinternal order by 1`),
      rows: await t.asSystem('select * from public.sub_compliance order by id'),
    });
    const before = await snapshot();
    await t.pg.exec(readMigration(SUB));
    await t.pg.exec(readMigration(SUB));
    expect(await snapshot()).toEqual(before);
  }, 120_000);
});

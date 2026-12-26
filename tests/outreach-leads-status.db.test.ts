// outreach_leads.status after 20261225130000. Production's older check refused 'replied', so marking a reply
// failed there while every test passed: the reply tests run on an in-memory fake with no check constraints.
// This boots every other migration, gives outreach_leads the exact check Production had on 2026-12-25, and
// proves the fix lets 'replied' in, touches no row, grant, column, other constraint, index, policy or trigger,
// still refuses unknown statuses and can run twice. It also proves the file stops, changing nothing, when the
// table has another check that reads status, whatever its shape; that a fresh database, with every migration in
// order, ends up with the very same check; and that the file holds exactly the statements reviewed.
import { describe, expect, it } from 'vitest';
import { bootDb, readMigration, type TestDb } from './helpers/db';

const FIX = '20261225130000_outreach_leads_status_replied.sql';
const CANONICAL = '20261220120000_outreach_canonical.sql';
const OWNER = { id: '00000000-0000-4000-8000-000000000001', email: 'o@a.ca' };

// Production's definition, exactly as pg_get_constraintdef printed it in the read-only preflight of 2026-12-25.
const PRODUCTION_CHECK =
  "CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'uncertain'::text, 'bounced'::text, 'unsubscribed'::text])))";
// The canonical definition: what a fresh database gets, and what the fix must leave on Production. Compared whole,
// so an extra value, a lost one or NOT VALID would show.
const CANONICAL_CHECK =
  "CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'bounced'::text, 'unsubscribed'::text, 'uncertain'::text, 'replied'::text])))";
const PRODUCTION_STATUSES = ['pending', 'processing', 'sent', 'uncertain', 'bounced', 'unsubscribed'];
// What the code writes: the queue and sender (pending, processing, sent, uncertain), suppressions (bounced,
// unsubscribed), and markReply and the Brevo webhook (replied).
const WRITTEN = [...PRODUCTION_STATUSES, 'replied'];

// Other checks that read status, each refusing 'replied', in every shape the guard has to see.
const OTHER_STATUS_CHECKS: [name: string, check: string][] = [
  ['lead_status_valid', `check (status <> 'replied')`], // a name unlike the real one
  ['outreach_leads_status_email_chk', `check (status <> 'replied' or email = '')`], // two columns
  ['outreach_leads_status_lower_chk', `check (lower(status) <> 'replied')`], // a function of status
  ['outreach_leads_status_cast_chk', `check (status::varchar(20) <> 'replied')`], // a cast
  ['outreach_leads_status_new_chk', `check (status <> 'replied') not valid`], // not validated yet
  ['outreach_leads_row_chk', `check ((to_jsonb(outreach_leads.*) ->> 'status') <> 'replied')`], // the whole row
];

type Db = TestDb<'owner'>;

/** Production's shape, made from the canonical one: the same name, the list without 'replied'. */
const productionShape = (t: Db) =>
  t.asSystem(`
    alter table public.outreach_leads
      drop constraint outreach_leads_status_check,
      add constraint outreach_leads_status_check
        check (status = any (array['pending', 'processing', 'sent', 'uncertain', 'bounced', 'unsubscribed']))`);

/** Every check constraint on outreach_leads that names the status column. */
const statusChecks = (t: Db) =>
  t.asSystem<{ conname: string; def: string }>(`
    select c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.outreach_leads'::regclass and c.contype = 'c' and a.attname = 'status'
    order by c.conname`);

/** The definition of outreach_leads_status_check itself. */
const mainCheck = async (t: Db) =>
  (
    await t.asSystem<{ def: string }>(`
      select pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid = 'public.outreach_leads'::regclass and conname = 'outreach_leads_status_check'`)
  ).map((r) => r.def);

/**
 * Everything about the table except outreach_leads_status_check: its storage (a rewrite gets a new file), grants,
 * row level security, columns with their defaults and grants, other constraints, indexes, policies, triggers, and
 * every row with its tuple identity (an UPDATE, even to the same values, gives a row a new ctid and xmin).
 */
const everythingElse = async (t: Db) => ({
  table: await t.asSystem(`
    select relacl::text as acl, relrowsecurity, relforcerowsecurity, pg_relation_filenode(oid)::text as filenode
    from pg_class where oid = 'public.outreach_leads'::regclass`),
  columns: await t.asSystem(`
    select a.attname, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull, pg_get_expr(d.adbin, d.adrelid) as dflt, a.attacl::text as acl
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.outreach_leads'::regclass and a.attnum > 0 and not a.attisdropped
    order by a.attnum`),
  constraints: await t.asSystem(`
    select conname, contype, convalidated, pg_get_constraintdef(oid) as def from pg_constraint
    where conrelid = 'public.outreach_leads'::regclass and conname <> 'outreach_leads_status_check' order by conname`),
  indexes: await t.asSystem(`select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = 'outreach_leads' order by indexname`),
  policies: await t.asSystem(`
    select policyname, cmd, roles::text as roles, qual, with_check from pg_policies
    where schemaname = 'public' and tablename = 'outreach_leads' order by policyname`),
  triggers: await t.asSystem(`
    select tgname, pg_get_triggerdef(oid) as def from pg_trigger
    where tgrelid = 'public.outreach_leads'::regclass and not tgisinternal order by tgname`),
  rows: await t.asSystem(`select ctid::text as ctid, xmin::text as xmin, to_jsonb(l) as row from public.outreach_leads l order by l.email`),
});

/** The list inside "check (status in (...))" in a migration file. */
function statusesIn(file: string): string[] {
  const m = /check \(status in \(([^)]*)\)\)/.exec(readMigration(file));
  if (!m) throw new Error(`no status check in ${file}`);
  return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort();
}

/** A lead with a value in every column but replied_at, so a fix that blanked one would also show in the row. */
const addLead = (t: Db, n: number, status: string) =>
  t.asSystem(
    `insert into public.outreach_leads
       (email, status, contact_name, company_name, personalized_line, trade, province, city, sent_at, brevo_message_id, last_error,
        consent_basis, consent_source, consent_found_on, relevance_note, refusal_checked, reply_classification, reply_note)
     values ($1, $2, 'Pat', 'Acme Electric', 'Hi Pat', 'electrical', 'SK', 'Regina', now(), $3, 'none',
        'published_business_address', 'https://acme.example/contact', '2026-12-20', 'electrical contractor', true, 'other', 'a note')`,
    [`lead${n}@a.ca`, status, `<msg${n}@a.ca>`],
  );

const markReplied = (t: Db, email: string) =>
  t.asSystem(`update public.outreach_leads set status = 'replied', replied_at = now() where email = $1`, [email]);

describe('outreach_leads status check (20261225130000)', () => {
  it('upgrades the Production check: replied goes in, nothing else changes, unknown statuses stay out, and twice is the same', async () => {
    const t = await bootDb({ owner: OWNER }, { include: (file) => file !== FIX });
    await productionShape(t);
    expect(await statusChecks(t)).toEqual([{ conname: 'outreach_leads_status_check', def: PRODUCTION_CHECK }]);

    for (const [i, status] of PRODUCTION_STATUSES.entries()) await addLead(t, i, status);
    // The defect: the write markReply and the webhook make is refused
    await expect(markReplied(t, 'lead2@a.ca')).rejects.toThrow(/outreach_leads_status_check/);
    const before = await everythingElse(t);
    expect(before.rows).toHaveLength(PRODUCTION_STATUSES.length);

    await t.pg.exec(readMigration(FIX));
    expect(await statusChecks(t)).toEqual([{ conname: 'outreach_leads_status_check', def: CANONICAL_CHECK }]);
    expect(await everythingElse(t)).toEqual(before);

    await markReplied(t, 'lead2@a.ca');
    expect(await t.asSystem(`select status, replied_at is not null as stamped from public.outreach_leads where email = 'lead2@a.ca'`)).toEqual([
      { status: 'replied', stamped: true },
    ]);
    await expect(addLead(t, 90, 'archived')).rejects.toThrow(/outreach_leads_status_check/);
    await expect(addLead(t, 91, 'Replied')).rejects.toThrow(/outreach_leads_status_check/);

    // Again: the same check, and nothing else moves, the replied row included
    const after = await everythingElse(t);
    await t.pg.exec(readMigration(FIX));
    expect(await statusChecks(t)).toEqual([{ conname: 'outreach_leads_status_check', def: CANONICAL_CHECK }]);
    expect(await everythingElse(t)).toEqual(after);
  }, 120_000);

  it('stops and changes nothing when the table has another check that reads status, whatever its shape', async () => {
    const t = await bootDb({ owner: OWNER }, { include: (file) => file !== FIX });
    await productionShape(t);
    await addLead(t, 1, 'sent');
    for (const [name, check] of OTHER_STATUS_CHECKS) {
      await t.asSystem(`alter table public.outreach_leads add constraint ${name} ${check}`);
      const before = await everythingElse(t);
      await expect(t.pg.exec(readMigration(FIX)), name).rejects.toThrow(/that reads status; nothing was changed/);
      await t.pg.exec('rollback'); // the file's own transaction is left aborted on this connection
      expect(await mainCheck(t), name).toEqual([PRODUCTION_CHECK]);
      expect(await everythingElse(t), name).toEqual(before);
      await t.asSystem(`alter table public.outreach_leads drop constraint ${name}`);
    }
    // With those gone, the same file goes through
    await t.pg.exec(readMigration(FIX));
    expect(await mainCheck(t)).toEqual([CANONICAL_CHECK]);
  }, 120_000);

  it('a fresh database, every migration in order, has the one canonical status check, which takes every status the code writes', async () => {
    const t = await bootDb({ owner: OWNER });
    expect(await statusChecks(t)).toEqual([{ conname: 'outreach_leads_status_check', def: CANONICAL_CHECK }]);
    for (const [i, status] of WRITTEN.entries()) await addLead(t, i, status);
    await expect(addLead(t, 99, 'archived')).rejects.toThrow(/outreach_leads_status_check/);
  }, 120_000);

  it('keeps the same list as the canonical schema, so the two cannot drift apart again', () => {
    expect(statusesIn(FIX)).toEqual(statusesIn(CANONICAL));
    expect(statusesIn(FIX)).toEqual([...WRITTEN].sort());
  });

  it('holds exactly one transaction: the two timeouts, the guard, then one ALTER that drops and adds the check, and nothing else', () => {
    const statements = readMigration(FIX)
      .replace(/\r\n/g, '\n')
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n')
      .replace(/\$guard\$[\s\S]*?\$guard\$/, () => '$guard$ ... $guard$')
      .split(';')
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    expect(statements).toEqual([
      'begin',
      "set local lock_timeout = '5s'",
      "set local statement_timeout = '60s'",
      'do $guard$ ... $guard$',
      "alter table public.outreach_leads drop constraint if exists outreach_leads_status_check, add constraint outreach_leads_status_check check (status in ('pending', 'processing', 'sent', 'bounced', 'unsubscribed', 'uncertain', 'replied'))",
      'commit',
    ]);
  });
});

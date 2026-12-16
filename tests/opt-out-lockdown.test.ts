// The opt-out tables as production had them: readable and editable by every signed-in user.
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const SQL = readFileSync('supabase/migrations/20261216100000_lock_email_opt_out_tables.sql', 'utf8');
let db: PGlite;

async function as(role: string, sql: string): Promise<{ rows: unknown[] } | string> {
  await db.exec(`set role ${role}`);
  try {
    return { rows: (await db.query(sql)).rows };
  } catch (e) {
    return (e as Error).message;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.email_unsubscribes (email text, scope text default 'marketing', primary key (email, scope));
    create table public.outreach_suppressions (id uuid primary key default gen_random_uuid(), email text, domain text);
    alter table public.email_unsubscribes enable row level security;
    create policy email_unsubscribes_all_auth on public.email_unsubscribes for all to authenticated using (true) with check (true);
    grant all on public.email_unsubscribes, public.outreach_suppressions to anon, authenticated, service_role;
    insert into public.email_unsubscribes (email) values ('out@x.ca');
    insert into public.outreach_suppressions (email) values ('out@x.ca');
  `);
}, 60_000);
afterAll(() => db.close());

describe('lock_email_opt_out_tables on the production shape', () => {
  it('starts exposed, which is what the migration fixes', async () => {
    expect(await as('authenticated', 'select email from public.email_unsubscribes')).toEqual({ rows: [{ email: 'out@x.ca' }] });
  });

  it('shuts out visitors and signed-in users, keeps the server working, and can be replayed', async () => {
    await db.exec(SQL);
    await db.exec(SQL);
    for (const table of ['email_unsubscribes', 'outreach_suppressions']) {
      for (const role of ['anon', 'authenticated']) {
        for (const sql of [`select * from public.${table}`, `insert into public.${table} (email) values ('a@b.ca')`, `update public.${table} set email = 'z@z.ca'`, `delete from public.${table}`]) {
          expect(await as(role, sql), `${role}: ${sql}`).toMatch(/permission denied/);
        }
      }
      expect(await as('service_role', `select email from public.${table}`)).toEqual({ rows: [{ email: 'out@x.ca' }] });
      expect(await as('service_role', `insert into public.${table} (email) values ('new@x.ca')`)).toEqual({ rows: [] });
    }
  });

  it('runs where outreach_suppressions does not exist', async () => {
    await db.exec('alter table public.outreach_suppressions rename to outreach_suppressions_away');
    await db.exec(SQL);
  });
});

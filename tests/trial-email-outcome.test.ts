// Lane BI: trial-email outcome schema (migration written, NOT applied).
// PGlite schema slice: the trial_emails table exactly as
// 20261101000200_trial_emails.sql creates it (plus Supabase-style default
// privileges), legacy rows in place, then 20261220190000 applied twice.
// No route/lib code is exercised; the write-path stamps are spec for the
// #109/#129 owners (docs/trial-email-outcome.md).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const SQL = readFileSync('supabase/migrations/20261220190000_trial_email_outcome.sql', 'utf8');
const DOC = readFileSync('docs/trial-email-outcome.md', 'utf8');

const CO_A = '00000000-0000-4000-8000-00000000000a';
const CO_B = '00000000-0000-4000-8000-00000000000b';
const CO_C = '00000000-0000-4000-8000-00000000000c';

let db: PGlite;

async function as(role: string, sql: string, params: unknown[] = []): Promise<{ rows: Record<string, unknown>[] } | string> {
  await db.exec(`set role ${role}`);
  try {
    return { rows: (await db.query(sql, params)).rows as Record<string, unknown>[] };
  } catch (e) {
    return (e as Error).message;
  } finally {
    await db.exec('reset role');
  }
}

const rows = async (sql: string, params: unknown[] = []) =>
  (await db.query(sql, params)).rows as Record<string, unknown>[];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    -- Supabase default privileges: new tables start open to client roles
    -- until a migration revokes that (tests/helpers/db.ts models the same).
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    create table public.companies (id uuid primary key);
    insert into public.companies values ('${CO_A}'), ('${CO_B}'), ('${CO_C}');
    -- 20261101000200_trial_emails.sql, verbatim shape:
    create table public.trial_emails (
      company_id uuid not null references public.companies(id) on delete cascade,
      step text not null check (char_length(step) between 1 and 40),
      recipient text not null,
      sent_at timestamptz not null default now(),
      primary key (company_id, step)
    );
    alter table public.trial_emails enable row level security;
    revoke all on public.trial_emails from anon, authenticated;
    -- Column-grant trap: a stray named-column grant a table-level revoke
    -- would not remove. The migration must clear it and assert it is gone.
    grant select (recipient) on public.trial_emails to authenticated;
    -- Legacy rows: claimed/sent/uncertain are indistinguishable today.
    insert into public.trial_emails (company_id, step, recipient, sent_at) values
      ('${CO_A}', 'welcome', 'owner-a@example.ca', now() - interval '6 days'),
      ('${CO_A}', 'day3', 'owner-a@example.ca', now() - interval '3 days'),
      ('${CO_B}', 'welcome', 'owner-b@example.ca', now() - interval '2 days');
  `);
}, 60_000);
afterAll(() => db.close());

describe('20261220190000_trial_email_outcome on the production shape', () => {
  it('backfills legacy rows honestly: legacy_unknown, never assumed sent', async () => {
    await db.exec(SQL);
    const legacy = await rows(
      `select outcome, failure_kind, provider_message_id, outcome_at, attempt_count
         from public.trial_emails order by company_id, step`,
    );
    expect(legacy).toHaveLength(3);
    for (const r of legacy) {
      expect(r.outcome).toBe('legacy_unknown');
      expect(r.failure_kind).toBeNull();
      expect(r.provider_message_id).toBeNull();
      expect(r.outcome_at).toBeNull(); // not fabricated from sent_at (claim time)
      expect(r.attempt_count).toBe(1);
    }
  });

  it('is idempotent: a second apply changes nothing and reclassifies nothing', async () => {
    // A live claim and a resolved send recorded after the first apply must
    // survive a re-run untouched (backfill only touches outcome-null rows).
    await db.exec(`
      insert into public.trial_emails (company_id, step, recipient) values ('${CO_C}', 'welcome', 'owner-c@example.ca');
      update public.trial_emails
         set outcome = 'sent', provider_message_id = '<msg-1@brevo.example>', outcome_at = now()
       where company_id = '${CO_B}' and step = 'welcome';
    `);
    await db.exec(SQL);
    await db.exec(SQL);
    const after = await rows(`select step, outcome from public.trial_emails where company_id = '${CO_C}'`);
    expect(after).toEqual([{ step: 'welcome', outcome: 'claimed' }]);
    const sent = await rows(
      `select outcome, provider_message_id from public.trial_emails where company_id = '${CO_B}'`,
    );
    expect(sent).toEqual([{ outcome: 'sent', provider_message_id: '<msg-1@brevo.example>' }]);
    const legacy = await rows(`select count(*)::int as n from public.trial_emails where outcome = 'legacy_unknown'`);
    expect(legacy).toEqual([{ n: 2 }]);
  });

  it('current code ignoring the columns keeps working (claim, release-by-delete)', async () => {
    // Old-style claim insert: no outcome columns named.
    const claim = await as(
      'service_role',
      `insert into public.trial_emails (company_id, step, recipient) values ('${CO_C}', 'day3', 'owner-c@example.ca')
       on conflict (company_id, step) do nothing returning step`,
    );
    expect(claim).toEqual({ rows: [{ step: 'day3' }] });
    const stamped = await rows(
      `select outcome, attempt_count, outcome_at from public.trial_emails where company_id = '${CO_C}' and step = 'day3'`,
    );
    expect(stamped).toEqual([{ outcome: 'claimed', attempt_count: 1, outcome_at: null }]);
    // Duplicate claim still loses the race; release is still a delete.
    const dup = await as(
      'service_role',
      `insert into public.trial_emails (company_id, step, recipient) values ('${CO_C}', 'day3', 'owner-c@example.ca')
       on conflict (company_id, step) do nothing returning step`,
    );
    expect(dup).toEqual({ rows: [] });
    await as('service_role', `delete from public.trial_emails where company_id = '${CO_C}' and step = 'day3'`);
    expect(await rows(`select 1 from public.trial_emails where company_id = '${CO_C}' and step = 'day3'`)).toEqual([]);
  });

  it('check constraints reject bad outcomes and inconsistent evidence', async () => {
    const bad: [string, RegExp][] = [
      // Unknown outcome vocabulary (incl. the deliberately absent 'released').
      [`update public.trial_emails set outcome = 'released', outcome_at = now() where company_id = '${CO_C}'`, /trial_emails_outcome_check/],
      [`update public.trial_emails set outcome = 'delivered', outcome_at = now() where company_id = '${CO_C}'`, /trial_emails_outcome_check/],
      // Unknown failure kind; preparation is not a #109 kind.
      [`update public.trial_emails set outcome = 'failed', failure_kind = 'preparation', outcome_at = now() where company_id = '${CO_C}'`, /trial_emails_failure_kind_check/],
      // Resolved outcome without outcome_at.
      [`update public.trial_emails set outcome = 'uncertain', failure_kind = 'uncertain' where company_id = '${CO_C}'`, /trial_emails_outcome_consistency_check/],
      // Failed without a kind (recipient-vs-uncertain reasons must not merge).
      [`update public.trial_emails set outcome = 'failed', outcome_at = now() where company_id = '${CO_C}'`, /trial_emails_outcome_consistency_check/],
      // Sent carrying a failure kind.
      [`update public.trial_emails set outcome = 'sent', failure_kind = 'transient', outcome_at = now() where company_id = '${CO_C}'`, /trial_emails_outcome_consistency_check/],
      // Provider message id on a non-sent row (evidence not yet resolved to).
      [`update public.trial_emails set provider_message_id = '<msg-2@brevo.example>' where company_id = '${CO_C}'`, /trial_emails_outcome_consistency_check/],
      // Attempt count floor.
      [`update public.trial_emails set attempt_count = 0 where company_id = '${CO_C}'`, /trial_emails_attempt_count_check/],
    ];
    for (const [sql, pattern] of bad) {
      await expect(db.exec(sql), sql).rejects.toThrow(pattern);
    }
    // The valid stamps from the write-path spec all land.
    await db.exec(`
      update public.trial_emails set outcome = 'uncertain', failure_kind = 'uncertain', outcome_at = now()
       where company_id = '${CO_C}' and step = 'welcome';
      insert into public.trial_emails (company_id, step, recipient, outcome, failure_kind, outcome_at)
      values ('${CO_C}', 'ending', 'owner-c@example.ca', 'failed', 'recipient', now());
    `);
  });

  it('operator uncertain queue: uncertain + stale claimed, oldest first, no recipient', async () => {
    await db.exec(`
      insert into public.trial_emails (company_id, step, recipient, sent_at)
      values ('${CO_B}', 'day3', 'owner-b@example.ca', now() - interval '2 hours');
    `); // stale claimed (crash window)
    const queue = await rows(`
      select company_id, step, outcome, failure_kind, attempt_count
        from public.trial_emails
       where outcome = 'uncertain'
          or (outcome = 'claimed' and sent_at < now() - interval '1 hour')
       order by sent_at`);
    expect(queue).toEqual([
      { company_id: CO_B, step: 'day3', outcome: 'claimed', failure_kind: null, attempt_count: 1 },
      { company_id: CO_C, step: 'welcome', outcome: 'uncertain', failure_kind: 'uncertain', attempt_count: 1 },
    ]);
    // legacy_unknown and failed rows stay out of the actionable queue.
    expect(queue.some((r) => r.outcome === 'legacy_unknown' || r.outcome === 'failed')).toBe(false);
    // The partial index exists and can serve the queue predicate.
    const idx = await rows(
      `select indexdef from pg_indexes where schemaname = 'public' and indexname = 'trial_emails_uncertain_queue_idx'`,
    );
    expect(idx).toHaveLength(1);
    expect(String(idx[0].indexdef)).toMatch(/WHERE.*outcome.*uncertain.*claimed/);
    await db.exec('set enable_seqscan = off');
    try {
      const plan = await rows(`
        explain select company_id, step from public.trial_emails
         where outcome = 'uncertain' order by sent_at`);
      expect(plan.map((r) => String(r['QUERY PLAN'])).join('\n')).toMatch(/trial_emails_uncertain_queue_idx/);
    } finally {
      await db.exec('set enable_seqscan = on');
    }
  });

  it('anon/authenticated are denied everything, including the stray column grant', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const sql of [
        'select * from public.trial_emails',
        'select recipient from public.trial_emails',
        'select outcome from public.trial_emails',
        `insert into public.trial_emails (company_id, step, recipient) values ('${CO_A}', 'x', 'a@b.ca')`,
        `update public.trial_emails set outcome = 'sent', outcome_at = now()`,
        'delete from public.trial_emails',
      ]) {
        expect(await as(role, sql), `${role}: ${sql}`).toMatch(/permission denied/);
      }
    }
    const grants = await rows(`
      select grantee from information_schema.column_privileges
       where table_schema = 'public' and table_name = 'trial_emails'
         and grantee in ('PUBLIC', 'anon', 'authenticated')`);
    expect(grants).toEqual([]);
    const rls = await rows(`select relrowsecurity from pg_class where oid = 'public.trial_emails'::regclass`);
    expect(rls).toEqual([{ relrowsecurity: true }]);
    const policies = await rows(`select polname from pg_policy where polrelid = 'public.trial_emails'::regclass`);
    expect(policies).toEqual([]); // no policy added, none weakened
  });

  it('service_role keeps full write access (claim, stamp, manual release)', async () => {
    const stamp = await as(
      'service_role',
      `update public.trial_emails set outcome = 'sent', provider_message_id = '<msg-3@brevo.example>',
              failure_kind = null, outcome_at = now()
        where company_id = '${CO_C}' and step = 'welcome' returning outcome`,
    );
    expect(stamp).toEqual({ rows: [{ outcome: 'sent' }] });
    const release = await as(
      'service_role',
      `delete from public.trial_emails where company_id = '${CO_B}' and step = 'day3' returning step`,
    );
    expect(release).toEqual({ rows: [{ step: 'day3' }] });
  });

  it('fails loud when trial_emails does not exist instead of guessing', async () => {
    const empty = new PGlite();
    try {
      await empty.exec('create role anon; create role authenticated; create role service_role bypassrls;');
      await expect(empty.exec(SQL)).rejects.toThrow(/trial_emails does not exist/);
    } finally {
      await empty.close();
    }
  }, 60_000);
});

describe('docs/trial-email-outcome.md pins the spec', () => {
  it('states not-applied, the apply gate, and queue position', () => {
    expect(DOC).toMatch(/not applied/i);
    expect(DOC).toMatch(/Kyle's explicit approval/);
    expect(DOC).toMatch(/190000/);
    expect(DOC).toMatch(/backup/i);
  });

  it('encodes BE semantics: uncertain keep, release only provably pre-accept', () => {
    expect(DOC).toMatch(/never auto-resend/i);
    expect(DOC).toMatch(/provably pre-accept/);
    expect(DOC).toMatch(/73f5c4c/); // rehearsal transient typing must flip at merge
    expect(DOC).toMatch(/legacy_unknown/);
    expect(DOC).toMatch(/not assumed sent/i);
  });

  it('covers BA expiry exclusion, manual release with Brevo proof, retention, proof owed', () => {
    expect(DOC).toMatch(/exclude `trial_emails` entirely/);
    expect(DOC).toMatch(/one row at a time/);
    expect(DOC).toMatch(/Brevo/);
    expect(DOC).toMatch(/test company/i);
    expect(DOC).toMatch(/own inbox/i);
    expect(DOC).toMatch(/support@scopeiron\.ca/);
  });
});

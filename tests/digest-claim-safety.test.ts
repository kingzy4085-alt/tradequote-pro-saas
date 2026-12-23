// PGlite rehearsal for 20261220160000_digest_claim_safety.sql (written, NOT applied).
// Fresh schema slice mirroring the production shapes that matter here, seeded with
// prod-like duplicates and claims: duplicate operator rows in the generic
// automation_runs log, an already-sent digest row, an already-emailed alert.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const SQL = readFileSync('supabase/migrations/20261220160000_digest_claim_safety.sql', 'utf8');

const COMPANY = '11111111-1111-1111-1111-111111111111';
const USER_SENT = '22222222-2222-2222-2222-222222222222';
const USER_NEW = '33333333-3333-3333-3333-333333333333';
const ALERT_SENT = '44444444-4444-4444-4444-444444444444';
const ALERT_NEW = '55555555-5555-5555-5555-555555555555';
const ALERT_RELEASED = '66666666-6666-6666-6666-666666666666';

let db: PGlite;

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await rows<T>(sql, params))[0];
}
// Dates come back as Date objects from PGlite; normalize to YYYY-MM-DD.
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const ts = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.automation_runs (
      id uuid primary key default gen_random_uuid(),
      run_date date not null,
      job text not null,
      companies_ok integer not null default 0,
      companies_failed integer not null default 0,
      duration_ms integer not null default 0,
      out_of_time boolean not null default false,
      summary jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
    create table public.digest_sends (
      company_id uuid not null,
      user_id uuid not null,
      digest_date date not null,
      sent_at timestamptz not null default now(),
      primary key (company_id, user_id, digest_date)
    );
    create table public.alerts (
      id uuid primary key,
      immediate boolean not null default false,
      emailed_at timestamptz,
      no_email_reason text,
      resolved_at timestamptz,
      created_at timestamptz not null default now()
    );
    -- The old release, as production has it, so the migration's guard is rehearsed.
    create or replace function public.release_digest_send(p_company uuid, p_user uuid, p_date date)
    returns void language sql security definer set search_path = '' as $$
      delete from public.digest_sends d
       where d.company_id = p_company and d.user_id = p_user and d.digest_date = p_date
    $$;

    -- Operator history: two sends on the same Regina evening (Dec 19, 19:30 and 21:00
    -- Regina = Dec 20 UTC, the old key's double-fire), one next Regina morning, and an
    -- unrelated job row that must not seed a claim.
    insert into public.automation_runs (run_date, job, created_at) values
      ('2026-12-20', 'operator-alert', '2026-12-20T01:30:00Z'),
      ('2026-12-20', 'operator-alert', '2026-12-20T03:00:00Z'),
      ('2026-12-20', 'operator-alert', '2026-12-20T14:00:00Z'),
      ('2026-12-20', 'digest',         '2026-12-20T14:05:00Z');
    insert into public.digest_sends (company_id, user_id, digest_date, sent_at)
      values ('${COMPANY}', '${USER_SENT}', '2026-12-20', '2026-12-20T14:00:00Z');
    insert into public.alerts (id, immediate, emailed_at) values
      ('${ALERT_SENT}', true, '2026-12-20T14:00:00Z'),
      ('${ALERT_NEW}', true, null),
      ('${ALERT_RELEASED}', true, null);
  `);
  await db.exec(SQL);
  await db.exec(SQL); // replay must be a no-op
}, 60_000);

afterAll(() => db.close());

describe('digest claim safety migration (rehearsal only, not applied)', () => {
  it('seeds operator claims per Regina date, collapsing duplicates, source rows untouched', async () => {
    const claims = await rows('select alert_date, sent_at, attempts from public.operator_alert_claims order by alert_date');
    expect(claims.map((c) => day(c.alert_date))).toEqual(['2026-12-19', '2026-12-20']);
    // Earliest send wins for the duplicated Regina evening.
    expect(ts(claims[0].sent_at)).toBe('2026-12-20T01:30:00.000Z');
    expect(ts(claims[1].sent_at)).toBe('2026-12-20T14:00:00.000Z');
    expect(await one<{ n: number }>("select count(*)::int as n from public.automation_runs where job = 'operator-alert'")).toEqual({ n: 3 });
  });

  it('rejects a second operator claim the same Regina day, including the 18:00 UTC rollover', async () => {
    // Already seeded as sent on Dec 20 Regina.
    expect(await one("select * from public.claim_operator_alert('2026-12-20T23:00:00Z')"))
      .toMatchObject({ claimed: false });
    // Dec 21: claim at 17:00 Regina (23:00Z), complete, then 19:00 Regina is a new UTC
    // date (01:00Z Dec 22) but the same Regina day — must still be rejected.
    const first = await one<{ claimed: boolean; alert_date: unknown }>(
      "select * from public.claim_operator_alert('2026-12-21T23:00:00Z')");
    expect(first.claimed).toBe(true);
    expect(day(first.alert_date)).toBe('2026-12-21');
    expect(await one("select public.complete_operator_alert('2026-12-21', '2026-12-21T23:01:00Z') as ok"))
      .toEqual({ ok: true });
    expect(await one("select * from public.claim_operator_alert('2026-12-22T01:00:00Z')"))
      .toMatchObject({ claimed: false });
    // Next Regina morning is a new day and may claim.
    expect(await one("select * from public.claim_operator_alert('2026-12-22T14:00:00Z')"))
      .toMatchObject({ claimed: true });
  });

  it('an unexpired operator claim blocks, an expired one is retryable, a sent one never is', async () => {
    // Dec 22 claim above was taken 14:00Z, expires 14:15Z, never completed (crash).
    expect(await one("select * from public.claim_operator_alert('2026-12-22T14:10:00Z')"))
      .toMatchObject({ claimed: false });
    expect(await one("select * from public.claim_operator_alert('2026-12-22T14:16:00Z')"))
      .toMatchObject({ claimed: true });
    expect(await one("select attempts from public.operator_alert_claims where alert_date = '2026-12-22'"))
      .toEqual({ attempts: 2 });
    // Release makes it immediately reclaimable without deleting the row.
    expect(await one("select public.release_operator_alert('2026-12-22', '2026-12-22T14:17:00Z') as ok"))
      .toEqual({ ok: true });
    expect(await one("select * from public.claim_operator_alert('2026-12-22T14:17:30Z')"))
      .toMatchObject({ claimed: true });
    expect(await one("select public.complete_operator_alert('2026-12-22', '2026-12-22T14:18:00Z') as ok"))
      .toEqual({ ok: true });
    // Sent: no reclaim after expiry, release is a no-op.
    expect(await one("select * from public.claim_operator_alert('2026-12-22T20:00:00Z')"))
      .toMatchObject({ claimed: false });
    expect(await one("select public.release_operator_alert('2026-12-22', '2026-12-22T20:00:00Z') as ok"))
      .toEqual({ ok: false });
  });

  it('digest: existing sent row untouched and unclaimable; crashed claim retries after expiry', async () => {
    const claim = (user: string, now: string) =>
      one<{ ok: boolean }>('select public.claim_digest_send_v2($1, $2, $3, $4) as ok',
        [COMPANY, user, '2026-12-20', now]);
    expect(await claim(USER_SENT, '2026-12-20T15:00:00Z')).toEqual({ ok: false });
    const sent = await one('select status, sent_at, claimed_at, attempts from public.digest_sends where user_id = $1', [USER_SENT]);
    expect(sent.status).toBe('sent');
    expect(ts(sent.sent_at)).toBe('2026-12-20T14:00:00.000Z');
    expect(sent.claimed_at).toBeNull();

    expect(await claim(USER_NEW, '2026-12-20T15:00:00Z')).toEqual({ ok: true });
    const claimed = await one('select status, sent_at from public.digest_sends where user_id = $1', [USER_NEW]);
    expect(claimed).toEqual({ status: 'claimed', sent_at: null }); // not masquerading as sent
    expect(await claim(USER_NEW, '2026-12-20T15:10:00Z')).toEqual({ ok: false }); // unexpired
    // The guarded old release must not delete a v2 claim.
    await db.query('select public.release_digest_send($1, $2, $3)', [COMPANY, USER_NEW, '2026-12-20']);
    expect(await one<{ n: number }>('select count(*)::int as n from public.digest_sends where user_id = $1', [USER_NEW]))
      .toEqual({ n: 1 });
    expect(await claim(USER_NEW, '2026-12-20T15:16:00Z')).toEqual({ ok: true }); // expired: retry
    expect(await one('select attempts from public.digest_sends where user_id = $1', [USER_NEW]))
      .toEqual({ attempts: 2 });
    expect(await one('select public.complete_digest_send($1, $2, $3, $4) as ok',
      [COMPANY, USER_NEW, '2026-12-20', '2026-12-20T15:17:00Z'])).toEqual({ ok: true });
    expect(await claim(USER_NEW, '2026-12-20T16:00:00Z')).toEqual({ ok: false }); // sent is final
    expect(await one('select public.release_digest_send_v2($1, $2, $3, $4) as ok',
      [COMPANY, USER_NEW, '2026-12-20', '2026-12-20T16:00:00Z'])).toEqual({ ok: false });
  });

  it('digest: release makes a failed claim immediately retryable', async () => {
    const args = [COMPANY, USER_NEW, '2026-12-21'];
    expect(await one('select public.claim_digest_send_v2($1, $2, $3, $4) as ok', [...args, '2026-12-21T15:00:00Z']))
      .toEqual({ ok: true });
    expect(await one('select public.release_digest_send_v2($1, $2, $3, $4) as ok', [...args, '2026-12-21T15:01:00Z']))
      .toEqual({ ok: true });
    expect(await one('select public.claim_digest_send_v2($1, $2, $3, $4) as ok', [...args, '2026-12-21T15:02:00Z']))
      .toEqual({ ok: true });
  });

  it('alerts: emailed_at stays delivery proof; crashed claim retries, sent never reclaims', async () => {
    const claim = (id: string, now: string) =>
      one<{ ok: boolean }>('select public.claim_alert_email($1, $2) as ok', [id, now]);
    expect(await claim(ALERT_SENT, '2026-12-20T15:00:00Z')).toEqual({ ok: false });
    expect(ts((await one('select emailed_at from public.alerts where id = $1', [ALERT_SENT])).emailed_at))
      .toBe('2026-12-20T14:00:00.000Z');

    expect(await claim(ALERT_NEW, '2026-12-20T15:00:00Z')).toEqual({ ok: true });
    expect((await one('select emailed_at from public.alerts where id = $1', [ALERT_NEW])).emailed_at).toBeNull();
    expect(await claim(ALERT_NEW, '2026-12-20T15:10:00Z')).toEqual({ ok: false }); // unexpired
    expect(await claim(ALERT_NEW, '2026-12-20T15:16:00Z')).toEqual({ ok: true }); // expired: retry
    expect(await one('select email_attempts from public.alerts where id = $1', [ALERT_NEW]))
      .toEqual({ email_attempts: 2 });
    expect(await one('select public.complete_alert_email($1, $2) as ok', [ALERT_NEW, '2026-12-20T15:17:00Z']))
      .toEqual({ ok: true });
    expect(ts((await one('select emailed_at from public.alerts where id = $1', [ALERT_NEW])).emailed_at))
      .toBe('2026-12-20T15:17:00.000Z');
    expect(await claim(ALERT_NEW, '2026-12-20T16:00:00Z')).toEqual({ ok: false });
  });

  it('alerts: release makes a failed claim immediately retryable', async () => {
    expect(await one('select public.claim_alert_email($1, $2) as ok', [ALERT_RELEASED, '2026-12-20T15:00:00Z']))
      .toEqual({ ok: true });
    expect(await one('select public.release_alert_email($1, $2) as ok', [ALERT_RELEASED, '2026-12-20T15:01:00Z']))
      .toEqual({ ok: true });
    expect(await one('select public.claim_alert_email($1, $2) as ok', [ALERT_RELEASED, '2026-12-20T15:02:00Z']))
      .toEqual({ ok: true });
  });

  it('rejects out-of-range TTLs and keeps claims service-role only', async () => {
    await expect(db.query("select * from public.claim_operator_alert('2026-12-23T15:00:00Z', interval '30 seconds')"))
      .rejects.toThrow(/ttl out of range/);
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      try {
        await expect(db.query('select * from public.operator_alert_claims')).rejects.toThrow(/permission denied/);
        await expect(db.query("select * from public.claim_operator_alert('2026-12-23T15:00:00Z')"))
          .rejects.toThrow(/permission denied/);
        await expect(db.query('select public.claim_alert_email($1)', [ALERT_RELEASED]))
          .rejects.toThrow(/permission denied/);
      } finally {
        await db.exec('reset role');
      }
    }
  });
});

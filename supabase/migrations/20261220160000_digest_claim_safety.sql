-- Digest / status claim safety. WRITTEN, NOT APPLIED.
--
-- Applying this needs Kyle's explicit per-migration approval, a backup, and a rehearsal
-- first (docs/digest-claim-safety.md). Nothing here sends email, and applying it alone
-- changes no sending behaviour: the follow-up lib/automation.ts wiring specified in the
-- docs is what starts using these claims. Until that code ships, the old paths keep
-- working exactly as before (see the one guard on release_digest_send below).
--
-- What was wrong (Lane AP, PR #136):
--   1. Operator alert dedupe was read -> send -> insert into the generic automation_runs
--      log (job = 'operator-alert', run_date = UTC date), with no unique constraint.
--      Two concurrent health checks could both send, and the UTC key rolls at 18:00
--      America/Regina, so "once a day" could fire at 17:00 and again at 19:00 the
--      same Regina evening.
--   2. Digest and immediate-alert jobs claim before sending (a digest_sends row, and
--      alerts.emailed_at respectively) with no claim expiry: a crash between claim and
--      send silently lost that member's digest / that alert's email forever.
--
-- Design:
--   * Operator claims get a dedicated table keyed by the America/Regina local date
--     (the operator's day; Regina is UTC-6 year-round, so no DST edge). automation_runs
--     stays a history log: no unique index is added there, because recordRun must stay
--     free to log retries, and historical duplicate operator rows must not be deleted
--     or make this migration fail. Existing operator rows are seeded into the claim
--     table as already-sent, collapsing duplicates deterministically (earliest
--     created_at per Regina date wins); the source rows are untouched.
--   * digest_sends and alerts gain explicit claim state (claimed_at / claim expiry /
--     attempts). Existing rows are legacy-sent and are not rewritten: digest rows get
--     status 'sent' by column default with sent_at untouched, alerts keep emailed_at.
--   * Claims expire (default 15 minutes). An expired, never-completed claim can be
--     reclaimed and retried; a completed (sent) claim can never be reclaimed. This is
--     at-least-once, not exactly-once: if a send actually delivered but the process
--     died before completing the claim, the retry duplicates that one email. That is
--     the deliberate trade against silently losing it; the TTL is far longer than a
--     send call, and completion happens immediately after the provider accepts.
--   * No data is deleted anywhere in this migration. Replay-safe: guarded DDL,
--     create-or-replace functions, seed inserts on conflict do nothing.

-- Operator alert claims -------------------------------------------------------------
create table if not exists public.operator_alert_claims (
  alert_date date primary key,
  claimed_at timestamptz not null default now(),
  claim_expires_at timestamptz not null,
  sent_at timestamptz,
  attempts integer not null default 1 check (attempts > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (claim_expires_at > claimed_at),
  check (sent_at is null or sent_at >= claimed_at)
);
alter table public.operator_alert_claims enable row level security;
revoke all on public.operator_alert_claims from public, anon, authenticated;
grant select, insert, update on public.operator_alert_claims to service_role;

-- Seed history: every operator alert already sent counts as sent on its Regina-local
-- date, so applying this cannot re-send today's alert. run_date in automation_runs is
-- the old UTC key and may be date or text depending on which reconcile landed, so the
-- Regina date is derived from created_at; run_date is only a fallback for a row with
-- no created_at (taken as midday UTC so it lands on that same Regina date).
insert into public.operator_alert_claims (alert_date, claimed_at, claim_expires_at, sent_at, attempts)
select (sent_at at time zone 'America/Regina')::date,
       sent_at,
       sent_at + interval '15 minutes',
       sent_at,
       1
from (
  select min(coalesce(r.created_at, (r.run_date::text::date + interval '12 hours') at time zone 'UTC')) as sent_at
  from public.automation_runs r
  where r.job = 'operator-alert'
  group by (coalesce(r.created_at, (r.run_date::text::date + interval '12 hours') at time zone 'UTC')
            at time zone 'America/Regina')::date
) seeded
on conflict (alert_date) do nothing;

-- Digest claims ---------------------------------------------------------------------
-- status 'sent' is the legacy default: every existing row was inserted by the old
-- claim-before-send path and either sent or released (deleted), so a surviving row
-- means "do not send again" and must keep meaning that. sent_at becomes nullable so a
-- claimed-but-unsent row does not masquerade as sent in last-sent lookups; the old
-- code path never creates a null sent_at, so this is inert until the v2 claim is used.
alter table public.digest_sends
  add column if not exists status text not null default 'sent',
  add column if not exists claimed_at timestamptz,
  add column if not exists claim_expires_at timestamptz,
  add column if not exists attempts integer not null default 1;
alter table public.digest_sends alter column sent_at drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'digest_sends_status_check'
                 and conrelid = 'public.digest_sends'::regclass) then
    alter table public.digest_sends add constraint digest_sends_status_check
      check (status in ('claimed', 'sent'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'digest_sends_attempts_check'
                 and conrelid = 'public.digest_sends'::regclass) then
    alter table public.digest_sends add constraint digest_sends_attempts_check
      check (attempts > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'digest_sends_claim_shape_check'
                 and conrelid = 'public.digest_sends'::regclass) then
    alter table public.digest_sends add constraint digest_sends_claim_shape_check
      check (status = 'sent'
             or (claimed_at is not null and claim_expires_at is not null
                 and claim_expires_at > claimed_at and sent_at is null));
  end if;
end $$;
create index if not exists digest_sends_claim_expiry_idx
  on public.digest_sends (claim_expires_at) where status = 'claimed';

-- Immediate-alert email claims --------------------------------------------------------
-- emailed_at stays the delivery proof and is only set on completion from now on;
-- the claim lives in its own columns instead of overloading emailed_at.
alter table public.alerts
  add column if not exists email_claimed_at timestamptz,
  add column if not exists email_claim_expires_at timestamptz,
  add column if not exists email_attempts integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'alerts_email_attempts_check'
                 and conrelid = 'public.alerts'::regclass) then
    alter table public.alerts add constraint alerts_email_attempts_check
      check (email_attempts >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'alerts_email_claim_shape_check'
                 and conrelid = 'public.alerts'::regclass) then
    alter table public.alerts add constraint alerts_email_claim_shape_check
      check (email_claim_expires_at is null
             or (email_claimed_at is not null and email_claim_expires_at > email_claimed_at));
  end if;
end $$;
create index if not exists alerts_email_claim_expiry_idx
  on public.alerts (email_claim_expires_at)
  where emailed_at is null and email_claimed_at is not null;

-- Claim functions ---------------------------------------------------------------------
-- All service-role only. p_now / p_ttl are parameters so rehearsals and tests can move
-- the clock without waiting; production callers pass neither (defaults apply).

create or replace function public.claim_operator_alert(
  p_now timestamptz default now(),
  p_ttl interval default interval '15 minutes'
) returns table (claimed boolean, alert_date date)
language plpgsql security definer set search_path = '' as $$
declare
  v_date date := (p_now at time zone 'America/Regina')::date;
  v_count integer;
begin
  if p_ttl < interval '1 minute' or p_ttl > interval '6 hours' then
    raise exception 'claim ttl out of range' using errcode = '22023';
  end if;
  insert into public.operator_alert_claims as c
    (alert_date, claimed_at, claim_expires_at, sent_at, attempts)
  values (v_date, p_now, p_now + p_ttl, null, 1)
  on conflict on constraint operator_alert_claims_pkey do update
    set claimed_at = excluded.claimed_at,
        claim_expires_at = excluded.claim_expires_at,
        attempts = c.attempts + 1,
        updated_at = p_now
    where c.sent_at is null and c.claim_expires_at <= p_now;
  get diagnostics v_count = row_count;
  return query select v_count > 0, v_date;
end $$;

create or replace function public.complete_operator_alert(
  p_alert_date date,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.operator_alert_claims
     set sent_at = p_now, updated_at = p_now
   where alert_date = p_alert_date and sent_at is null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

-- Release keeps the row (and its attempt count) and just makes it reclaimable now.
create or replace function public.release_operator_alert(
  p_alert_date date,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.operator_alert_claims
     set claim_expires_at = least(claim_expires_at, p_now), updated_at = p_now
   where alert_date = p_alert_date and sent_at is null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

create or replace function public.claim_digest_send_v2(
  p_company uuid,
  p_user uuid,
  p_date date,
  p_now timestamptz default now(),
  p_ttl interval default interval '15 minutes'
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if p_ttl < interval '1 minute' or p_ttl > interval '6 hours' then
    raise exception 'claim ttl out of range' using errcode = '22023';
  end if;
  insert into public.digest_sends as d
    (company_id, user_id, digest_date, status, sent_at, claimed_at, claim_expires_at, attempts)
  values (p_company, p_user, p_date, 'claimed', null, p_now, p_now + p_ttl, 1)
  on conflict (company_id, user_id, digest_date) do update
    set claimed_at = excluded.claimed_at,
        claim_expires_at = excluded.claim_expires_at,
        attempts = d.attempts + 1
    where d.status = 'claimed' and d.claim_expires_at <= p_now;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

create or replace function public.complete_digest_send(
  p_company uuid,
  p_user uuid,
  p_date date,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.digest_sends
     set status = 'sent', sent_at = p_now, claim_expires_at = null
   where company_id = p_company and user_id = p_user and digest_date = p_date
     and status = 'claimed';
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

create or replace function public.release_digest_send_v2(
  p_company uuid,
  p_user uuid,
  p_date date,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.digest_sends
     set claim_expires_at = least(claim_expires_at, p_now)
   where company_id = p_company and user_id = p_user and digest_date = p_date
     and status = 'claimed';
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

-- The old release deletes the row. Guard it to legacy 'sent' rows (which is all the
-- old claim path ever creates) so a mixed deploy can never delete a v2 claim.
create or replace function public.release_digest_send(p_company uuid, p_user uuid, p_date date)
returns void language sql security definer set search_path = '' as $$
  delete from public.digest_sends d
   where d.company_id = p_company and d.user_id = p_user and d.digest_date = p_date
     and d.status = 'sent'
$$;

create or replace function public.claim_alert_email(
  p_alert uuid,
  p_now timestamptz default now(),
  p_ttl interval default interval '15 minutes'
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if p_ttl < interval '1 minute' or p_ttl > interval '6 hours' then
    raise exception 'claim ttl out of range' using errcode = '22023';
  end if;
  update public.alerts
     set email_claimed_at = p_now,
         email_claim_expires_at = p_now + p_ttl,
         email_attempts = email_attempts + 1
   where id = p_alert
     and emailed_at is null
     and resolved_at is null
     and (email_claimed_at is null or email_claim_expires_at <= p_now);
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

create or replace function public.complete_alert_email(
  p_alert uuid,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.alerts
     set emailed_at = p_now, email_claim_expires_at = null
   where id = p_alert and emailed_at is null and email_claimed_at is not null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

create or replace function public.release_alert_email(
  p_alert uuid,
  p_now timestamptz default now()
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.alerts
     set email_claim_expires_at = least(coalesce(email_claim_expires_at, p_now), p_now)
   where id = p_alert and emailed_at is null and email_claimed_at is not null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

revoke execute on function
  public.claim_operator_alert(timestamptz, interval),
  public.complete_operator_alert(date, timestamptz),
  public.release_operator_alert(date, timestamptz),
  public.claim_digest_send_v2(uuid, uuid, date, timestamptz, interval),
  public.complete_digest_send(uuid, uuid, date, timestamptz),
  public.release_digest_send_v2(uuid, uuid, date, timestamptz),
  public.claim_alert_email(uuid, timestamptz, interval),
  public.complete_alert_email(uuid, timestamptz),
  public.release_alert_email(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.claim_operator_alert(timestamptz, interval),
  public.complete_operator_alert(date, timestamptz),
  public.release_operator_alert(date, timestamptz),
  public.claim_digest_send_v2(uuid, uuid, date, timestamptz, interval),
  public.complete_digest_send(uuid, uuid, date, timestamptz),
  public.release_digest_send_v2(uuid, uuid, date, timestamptz),
  public.claim_alert_email(uuid, timestamptz, interval),
  public.complete_alert_email(uuid, timestamptz),
  public.release_alert_email(uuid, timestamptz)
  to service_role;

notify pgrst, 'reload schema';

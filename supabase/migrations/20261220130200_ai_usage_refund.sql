-- NOT APPLIED TO PRODUCTION. Parked migration bundle, Lane N (2026-12-20).
-- Apply only after Kyle's explicit approval for this file. See docs/db-parked-migrations.md
-- for apply order, pre-apply checks, the required server-code follow-up and rollback.
--
-- AI daily allowance refund. consume_ai_message() (20261101000000) charges one message
-- before the provider call, so a provider failure still burns the company's daily
-- allowance and there is no way to give it back. This adds a service-role-only refund:
-- exactly one message, for one company, for the day the consume landed on, keyed by a
-- caller-supplied idempotency key (one unique key per consumed message, e.g. the
-- request id). Retrying the same key refunds nothing twice; the count never goes
-- below zero; a signed-in user or visitor cannot call it at all, so nobody can refund
-- their own allowance. Backward compatible: nothing existing changes, and the app
-- keeps working before this is applied (it just cannot refund yet).
-- Safe to run more than once.

-- One row per refund actually given. The primary key is the double-refund guard.
create table if not exists public.ai_usage_refunds (
  company_id uuid not null references public.companies(id) on delete cascade,
  day date not null,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (company_id, idempotency_key)
);
create index if not exists ai_usage_refunds_company_day_idx
  on public.ai_usage_refunds (company_id, day);

-- Server only: no policy for authenticated or anon, and no grants to them.
alter table public.ai_usage_refunds enable row level security;
revoke all on public.ai_usage_refunds from public, anon, authenticated;

-- Gives back one consumed message. Returns true only when a message was actually
-- refunded: false when this key already refunded, when the company has no usage row
-- for that day, or when the count is already zero. p_day must be the day the consume
-- was counted on (consume_ai_message counts on current_date, the database/UTC date,
-- so the caller captures that date when it consumes and passes the same date here;
-- refunding "today" after UTC midnight would otherwise credit the wrong day).
create or replace function public.refund_ai_message(p_company uuid, p_day date, p_idempotency_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_messages integer;
begin
  if p_company is null or p_day is null
     or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 200 then
    raise exception 'A company, a day and an idempotency key are required to refund an AI message.'
      using errcode = '22023';
  end if;

  -- Lock the day's usage row so two refunds for the same company and day take turns;
  -- the second one then sees the first one's ledger row and count.
  select u.messages into v_messages
  from public.ai_usage u
  where u.company_id = p_company and u.day = p_day
  for update;
  if not found or v_messages <= 0 then
    return false;
  end if;

  -- Claim the key first. A duplicate key (a retry, or the same key raced on another
  -- day) inserts nothing and refunds nothing.
  insert into public.ai_usage_refunds (company_id, day, idempotency_key)
  values (p_company, p_day, p_idempotency_key)
  on conflict (company_id, idempotency_key) do nothing;
  if not found then
    return false;
  end if;

  update public.ai_usage
  set messages = messages - 1
  where company_id = p_company and day = p_day and messages > 0;
  if not found then
    -- Nothing to give back after all: release the key so a later, real refund for
    -- this request is not blocked by this no-op.
    delete from public.ai_usage_refunds
    where company_id = p_company and idempotency_key = p_idempotency_key;
    return false;
  end if;

  return true;
end $$;

-- Service role only, like the portal functions: the app's server calls this after a
-- provider failure. A signed-in user refunding themselves would defeat the limit.
revoke execute on function public.refund_ai_message(uuid, date, text) from public, anon, authenticated;
grant execute on function public.refund_ai_message(uuid, date, text) to service_role;

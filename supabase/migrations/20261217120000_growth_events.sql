-- What happened on the way from a first visit to a paid subscription. One row per thing that happened, found by
-- its key, so the same thing is never counted or sent twice. Also the queue for the signed n8n webhook.
--
-- Server-only: row level security is on with no policies, and both client roles are revoked.
-- Only adds one table and one view, which nothing else depends on. Safe to run more than once.

create table if not exists public.growth_events (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (char_length(key) between 3 and 300),
  type text not null check (type ~ '^[a-z_]{3,40}$'),
  -- No foreign key: the count must survive an account being closed
  company_id uuid,
  trade text,
  province text,
  campaign text,
  data jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text
);

create index if not exists growth_events_queue_idx on public.growth_events (next_attempt_at) where delivered_at is null;
create index if not exists growth_events_type_day_idx on public.growth_events (type, occurred_at);

alter table public.growth_events enable row level security;
revoke all on table public.growth_events from public, anon, authenticated;
grant select, insert, update, delete on table public.growth_events to service_role;

-- Days run on Regina time. Open it in the Supabase table editor, or read it through /api/cron/scoreboard.
create or replace view public.growth_scoreboard with (security_invoker = true) as
  select (occurred_at at time zone 'America/Regina')::date as day,
         type,
         coalesce(trade, '') as trade,
         coalesce(province, '') as province,
         coalesce(campaign, '') as campaign,
         count(*)::integer as total
  from public.growth_events
  group by 1, 2, 3, 4, 5;

revoke all on public.growth_scoreboard from public, anon, authenticated;
grant select on public.growth_scoreboard to service_role;

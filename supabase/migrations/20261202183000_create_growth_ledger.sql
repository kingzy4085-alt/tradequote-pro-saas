create table if not exists public.growth_ledger (
  ledger_key text primary key,
  event_type text not null,
  email text not null,
  stage text not null,
  first_seen_at timestamptz not null,
  last_updated_at timestamptz not null,
  hits integer not null default 1
);

alter table public.growth_ledger enable row level security;
revoke all on table public.growth_ledger from public, anon, authenticated;

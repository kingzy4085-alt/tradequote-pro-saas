-- Supplier prices by region, written by the biweekly sync (POST /api/cron/vendor-prices).
--
-- Server-only: these are our suppliers' figures, not a company's data, so no signed-in user of any company
-- reads or writes them. Row level security is on with no policies, and both client roles are revoked.
-- Only adds tables. Safe to run more than once.

create table if not exists public.regional_vendor_prices (
  item_code text not null check (char_length(item_code) between 1 and 60),
  region_code text not null check (char_length(region_code) between 2 and 40),
  vendor text not null check (char_length(vendor) between 1 and 120),
  -- CAD before tax, per catalog unit
  unit_cost numeric(12, 4) not null check (unit_cost > 0 and unit_cost <= 1000000),
  unit text not null,
  source_url text,
  observed_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (item_code, region_code, vendor)
);

-- One row per live sync call, with the prices it refused and why
create table if not exists public.regional_vendor_price_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  received integer not null,
  accepted integer not null,
  rejected jsonb not null default '[]'::jsonb,
  outliers jsonb not null default '[]'::jsonb
);

alter table public.regional_vendor_prices enable row level security;
alter table public.regional_vendor_price_runs enable row level security;

revoke all on table public.regional_vendor_prices, public.regional_vendor_price_runs from public, anon, authenticated;
grant select, insert, update, delete on table public.regional_vendor_prices to service_role;
grant select, insert on table public.regional_vendor_price_runs to service_role;

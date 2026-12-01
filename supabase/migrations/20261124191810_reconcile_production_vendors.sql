begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production Vendors compatibility repair.
--
-- Production still carries a legacy Vendors table (camelCase columns, no
-- updated_at, no created_by, company-only policies), so /api/modules/vendors
-- fails with 42703 "column vendors.updated_at does not exist".
--
-- This migration is additive and replay-safe:
-- 1. On the legacy Production table it adds the canonical columns, backfills
--    them from the legacy columns, and restores the canonical defaults,
--    trigger, policies and grants from 20261101000000_saas_core.sql.
-- 2. On a clean canonical database every step is a no-op or an identical
--    re-creation.
--
-- Legacy columns (name, description, vendorName, tradeCategory, contactPerson,
-- wcbStatus, insuranceExpiry) are intentionally preserved. They are read
-- through to_jsonb(v) so their absence on a canonical table returns null
-- instead of aborting with 42703. No rows are deleted.

alter table public.vendors
  add column if not exists created_by uuid
    references auth.users(id) on delete set null,
  add column if not exists title text,
  add column if not exists status text,
  add column if not exists notes text,
  add column if not exists trade_category text,
  add column if not exists contact_person text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists insurance_expiry date,
  add column if not exists wcb_clearance_expiry date,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

-- Backfill canonical columns without overwriting populated canonical values.
-- Legacy status 'Active' (the old column default) and blank statuses become
-- 'Approved', the canonical equivalent, so insurance-expiry alerts (which only
-- watch Preferred/Approved vendors) keep covering legacy suppliers.
update public.vendors as v
set
  title = left(coalesce(
    nullif(btrim(v.title), ''),
    nullif(btrim(to_jsonb(v) ->> 'vendorName'), ''),
    nullif(btrim(to_jsonb(v) ->> 'name'), ''),
    'Legacy vendor ' || left(v.id::text, 8)
  ), 300),
  status = case
    when nullif(btrim(v.status), '') is null then 'Approved'
    when btrim(v.status) = 'Active' then 'Approved'
    when btrim(v.status) in ('Preferred', 'Approved', 'On Hold') then btrim(v.status)
    -- Any other legacy value (e.g. 'Inactive') is held for review rather
    -- than silently treated as approved.
    else 'On Hold'
  end,
  notes = coalesce(
    nullif(btrim(v.notes), ''),
    nullif(btrim(to_jsonb(v) ->> 'description'), '')
  ),
  trade_category = coalesce(
    nullif(btrim(v.trade_category), ''),
    nullif(btrim(to_jsonb(v) ->> 'tradeCategory'), '')
  ),
  contact_person = coalesce(
    nullif(btrim(v.contact_person), ''),
    nullif(btrim(to_jsonb(v) ->> 'contactPerson'), '')
  ),
  -- Only ISO dates are cast, so one malformed legacy value cannot abort the
  -- whole transaction; the legacy column keeps the original for review.
  insurance_expiry = coalesce(
    v.insurance_expiry,
    case
      when to_jsonb(v) ->> 'insuranceExpiry' ~ '^\d{4}-\d{2}-\d{2}$'
      then (to_jsonb(v) ->> 'insuranceExpiry')::date
    end
  ),
  created_at = coalesce(v.created_at, now()),
  updated_at = coalesce(v.updated_at, v.created_at, now())
where v.title is null
   or btrim(v.title) = ''
   or char_length(v.title) > 300
   or v.status is null
   or v.status not in ('Preferred', 'Approved', 'On Hold')
   or (v.notes is null and nullif(btrim(to_jsonb(v) ->> 'description'), '') is not null)
   or (v.trade_category is null and nullif(btrim(to_jsonb(v) ->> 'tradeCategory'), '') is not null)
   or (v.contact_person is null and nullif(btrim(to_jsonb(v) ->> 'contactPerson'), '') is not null)
   or (v.insurance_expiry is null and to_jsonb(v) ->> 'insuranceExpiry' ~ '^\d{4}-\d{2}-\d{2}$')
   or v.created_at is null
   or v.updated_at is null;

-- Canonical defaults and nullability.
alter table public.vendors
  alter column company_id set default public.user_company_id(),
  alter column created_by set default auth.uid(),
  alter column status drop default,
  alter column created_at set default now(),
  alter column updated_at set default now(),
  alter column title set not null,
  alter column status set not null,
  alter column created_at set not null,
  alter column updated_at set not null;

-- company_id is nullable on the legacy table. Tighten it only when no orphan
-- rows exist; orphans are invisible under RLS either way and are never deleted
-- here.
do $$
begin
  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.vendors'::regclass
      and attname = 'company_id'
      and not attnotnull
  ) then
    if not exists (select 1 from public.vendors where company_id is null) then
      alter table public.vendors alter column company_id set not null;
    else
      raise notice 'vendors.company_id left nullable: legacy rows without a company exist';
    end if;
  end if;
end
$$;

-- Canonical title length check (named as Postgres names the inline check in
-- saas_core). Added NOT VALID first so it always protects new rows, then
-- validated when existing data permits.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.vendors'::regclass
      and conname = 'vendors_title_check'
  ) then
    alter table public.vendors
      add constraint vendors_title_check
      check (char_length(title) between 1 and 300) not valid;
    begin
      alter table public.vendors validate constraint vendors_title_check;
    exception when check_violation then
      raise notice 'vendors_title_check left NOT VALID: legacy titles out of range';
    end;
  end if;
end
$$;

create index if not exists vendors_company_idx
  on public.vendors(company_id, created_at desc);

drop trigger if exists vendors_updated on public.vendors;
create trigger vendors_updated
before update on public.vendors
for each row
execute function public.set_updated_at();

-- Canonical Vendors security: read foreman (2), write/delete project manager (3).
alter table public.vendors enable row level security;

drop policy if exists company_select on public.vendors;
drop policy if exists company_insert on public.vendors;
drop policy if exists company_update on public.vendors;
drop policy if exists company_delete on public.vendors;
drop policy if exists v1_office on public.vendors;
drop policy if exists vendors_select on public.vendors;
drop policy if exists vendors_insert on public.vendors;
drop policy if exists vendors_update on public.vendors;
drop policy if exists vendors_delete on public.vendors;

create policy vendors_select
on public.vendors for select to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 2
);

create policy vendors_insert
on public.vendors for insert to authenticated
with check (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
  and created_by = auth.uid()
);

create policy vendors_update
on public.vendors for update to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
)
with check (
  company_id = public.user_company_id()
);

create policy vendors_delete
on public.vendors for delete to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
);

revoke all on table public.vendors from anon, authenticated;
grant select, insert, update, delete on table public.vendors to authenticated;

notify pgrst, 'reload schema';

commit;

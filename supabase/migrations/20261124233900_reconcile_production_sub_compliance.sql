begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production Sub Compliance (subcontractor WCB clearance, liability insurance, safety cert).
--
-- The problem (Production only). The Sub Compliance module (lib/modules.ts, slug
-- 'sub-compliance') reads and writes public.sub_compliance, which the generated
-- 20261101000000_saas_core.sql / 20261104000000_registry_sync.sql create. Production's
-- migration history lists both, but a read-only check on 2026-11-25 shows the table does not
-- exist there, so /sub-compliance and the calendar's "Sub WCB clearance expires" entries fail.
--
-- The fix: the table exactly as registry_sync defines it (same columns, check, defaults, index,
-- updated_at trigger, RLS on, the same four policies and grants: foremen and up read, project
-- managers and up write and delete, writes need an active subscription, anon has nothing).
-- Numbered before 20261124234000_attachments_more_modules.sql so that migration wires
-- Sub Compliance attachments when it runs.
--
-- On a database that already has the table (every canonical one), this only re-states what
-- registry_sync already set: create if not exists, add column if not exists, and the same
-- policies dropped and recreated with identical definitions. No data is touched. Safe to run
-- more than once.

create table if not exists public.sub_compliance (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.user_company_id() references public.companies(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  status text not null,
  notes text,
  trade_type text,
  wcb_account_number text,
  liability_expiry date,
  wcb_clearance_expiry date,
  safety_cert_verified boolean,
  contact_person text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sub_compliance add column if not exists trade_type text;
alter table public.sub_compliance add column if not exists wcb_account_number text;
alter table public.sub_compliance add column if not exists liability_expiry date;
alter table public.sub_compliance add column if not exists wcb_clearance_expiry date;
alter table public.sub_compliance add column if not exists safety_cert_verified boolean;
alter table public.sub_compliance add column if not exists contact_person text;
create index if not exists sub_compliance_company_idx on public.sub_compliance(company_id, created_at desc);

drop trigger if exists sub_compliance_updated on public.sub_compliance;
create trigger sub_compliance_updated before update on public.sub_compliance for each row execute function public.set_updated_at();

alter table public.sub_compliance enable row level security;
drop policy if exists sub_compliance_select on public.sub_compliance;
drop policy if exists sub_compliance_insert on public.sub_compliance;
drop policy if exists sub_compliance_update on public.sub_compliance;
drop policy if exists sub_compliance_delete on public.sub_compliance;
create policy sub_compliance_select on public.sub_compliance for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 2);
create policy sub_compliance_insert on public.sub_compliance for insert to authenticated
  with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write() and created_by = auth.uid());
create policy sub_compliance_update on public.sub_compliance for update to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
  with check (company_id = public.user_company_id());
create policy sub_compliance_delete on public.sub_compliance for delete to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write());
revoke all on public.sub_compliance from anon;
grant select, insert, update, delete on public.sub_compliance to authenticated;

notify pgrst, 'reload schema';

commit;

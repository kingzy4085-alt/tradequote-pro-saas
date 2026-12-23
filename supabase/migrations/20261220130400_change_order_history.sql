-- NOT APPLIED TO PRODUCTION. Parked migration bundle, Lane N (2026-12-20).
-- Apply only after Kyle's explicit approval for this file. See docs/db-parked-migrations.md
-- for apply order, pre-apply checks and rollback.
--
-- Change-order approval/reopen history. Today reopening an approved change order
-- clears approved_by, signature and approved_at on the row itself
-- (guard_change_order, 20261104000320), so the evidence that a client signed, who
-- signed, when, and at what price is destroyed by the reopen. This adds an
-- append-only history table and a trigger that snapshots the sign-off on approval
-- and again, from the pre-reopen row, when an approval is removed. The app does not
-- read this table yet and keeps working before this is applied; after applying,
-- every approve/reopen is recorded whether or not the UI shows it.
-- Safe to run more than once.

create table if not exists public.change_order_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  -- Kept (as null) if the change order itself is later deleted: the snapshot below
  -- still says what was signed. Company deletion still cascades the history away.
  change_order_id uuid references public.change_orders(id) on delete set null,
  event text not null check (event in ('approved', 'reopened')),
  from_status text,
  to_status text,
  co_number text,
  title text,
  project_id uuid,
  price numeric(14,2),
  tax numeric(14,2),
  total numeric(14,2),
  tax_pct numeric,
  approved_by text,
  approved_at timestamptz,
  signature text check (char_length(signature) <= 300000),
  -- Who approved/reopened in the app; null for system writes and the backfill below.
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists change_order_history_company_idx
  on public.change_order_history (company_id, created_at desc);
create index if not exists change_order_history_order_idx
  on public.change_order_history (change_order_id, created_at);

-- Read-only evidence for project managers and above (the ranks that can approve and
-- reopen; stricter than the change-orders read rank because signatures live here).
-- No insert, update or delete for signed-in users: only the trigger below writes.
alter table public.change_order_history enable row level security;
drop policy if exists change_order_history_select on public.change_order_history;
create policy change_order_history_select on public.change_order_history for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);
revoke all on public.change_order_history from public, anon, authenticated;
grant select on public.change_order_history to authenticated;

create or replace function public.record_change_order_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status is distinct from 'Approved' and new.status = 'Approved' then
    insert into public.change_order_history
      (company_id, change_order_id, event, from_status, to_status, co_number, title,
       project_id, price, tax, total, tax_pct, approved_by, approved_at, signature, actor_id)
    values
      (new.company_id, new.id, 'approved', old.status, new.status, new.co_number, new.title,
       new.project_id, new.price, new.tax, new.total, new.tax_pct, new.approved_by,
       new.approved_at, new.signature, auth.uid());
  elsif old.status = 'Approved' and new.status is distinct from 'Approved' then
    -- Snapshot the old row: guard_change_order has already cleared the sign-off on
    -- the new row by the time this after-trigger runs.
    insert into public.change_order_history
      (company_id, change_order_id, event, from_status, to_status, co_number, title,
       project_id, price, tax, total, tax_pct, approved_by, approved_at, signature, actor_id)
    values
      (old.company_id, old.id, 'reopened', old.status, new.status, old.co_number, old.title,
       old.project_id, old.price, old.tax, old.total, old.tax_pct, old.approved_by,
       old.approved_at, old.signature, auth.uid());
  end if;
  return null;
end $$;
revoke execute on function public.record_change_order_history() from public, anon, authenticated;

drop trigger if exists change_orders_history on public.change_orders;
create trigger change_orders_history after update of status on public.change_orders
  for each row execute function public.record_change_order_history();

-- Backfill the approvals that are standing right now, so their evidence survives a
-- future reopen even though the approval predates this table. Idempotent: a change
-- order with an 'approved' snapshot for the same approved_at is skipped.
insert into public.change_order_history
  (company_id, change_order_id, event, from_status, to_status, co_number, title,
   project_id, price, tax, total, tax_pct, approved_by, approved_at, signature, actor_id, created_at)
select co.company_id, co.id, 'approved', null, 'Approved', co.co_number, co.title,
       co.project_id, co.price, co.tax, co.total, co.tax_pct, co.approved_by,
       co.approved_at, co.signature, null, coalesce(co.approved_at, now())
from public.change_orders co
where co.status = 'Approved'
  and not exists (
    select 1 from public.change_order_history h
    where h.change_order_id = co.id and h.event = 'approved'
      and h.approved_at is not distinct from co.approved_at
  );

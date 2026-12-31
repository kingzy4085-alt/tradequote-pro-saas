begin;
-- Part A: close the open doors, restore the missing links, accept a blank contract value.
--
-- Production's structure drifted from this repository's (read-only check of 2026-12-31). Every statement below brings
-- one thing back to what the repository already has and tests, except the two marked "Production only".
-- It changes and deletes no row. Safe to run more than once, and on a fresh database.

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Functions only the server and other functions may run -------------------------------------------------
do $grants$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.automation_housekeeping(date)', 'public.claim_digest_send(uuid, uuid, date)', 'public.release_digest_send(uuid, uuid, date)',
    'public.recalc_job_costs(uuid[])', 'public.next_company_number(uuid, text, bigint)',
    -- Production only, from the older estimate system
    'public.clone_starter_catalog(uuid, uuid)', 'public.clone_starter_catalog(uuid, uuid, uuid)',
    'public.sync_one_estimate_to_legacy(uuid)', 'public.smoke_debug_package()'
  ] loop
    if to_regprocedure(v_fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', v_fn);
      execute format('grant execute on function %s to service_role', v_fn);
    end if;
  end loop;
end $grants$;

-- 2. Access rules ------------------------------------------------------------------------------------------
-- An owner's place can't be handed out by an invitation, however it is sent.
do $invite$
begin
  if not exists (select 1 from pg_constraint c where c.conrelid = 'public.invitations'::regclass and c.conname = 'invitations_role_check') then
    alter table public.invitations add constraint invitations_role_check check (role in ('admin', 'project_manager', 'foreman', 'electrician'));
  end if;
end $invite$;

-- Extra rules that let a request past the stricter ones beside them.
drop policy if exists timecards_all_auth on public.timecards;
drop policy if exists material_price_book_write on public.material_price_book;

-- Projects: the same rules as every other module. Reading stays as it is.
drop policy if exists v1_projects_write on public.projects;
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write() and created_by = auth.uid());
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
  with check (company_id = public.user_company_id());
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 4 and public.company_can_write());

-- Job cost lines: project managers and up, and not once a plan has lapsed.
drop policy if exists job_cost_entries_select on public.job_cost_entries;
create policy job_cost_entries_select on public.job_cost_entries for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);
drop policy if exists job_cost_entries_insert on public.job_cost_entries;
create policy job_cost_entries_insert on public.job_cost_entries for insert to authenticated
  with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write());
drop policy if exists job_cost_entries_update on public.job_cost_entries;
create policy job_cost_entries_update on public.job_cost_entries for update to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
  with check (company_id = public.user_company_id());
drop policy if exists job_cost_entries_delete on public.job_cost_entries;
create policy job_cost_entries_delete on public.job_cost_entries for delete to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write());

-- Production only: a table the app never writes to.
do $expenses$
begin
  if to_regclass('public.project_expenses') is not null then
    revoke insert, update, delete on public.project_expenses from anon, authenticated;
  end if;
end $expenses$;

-- 3. One open invitation per person per company -------------------------------------------------------------
create unique index if not exists invitations_pending_unique on public.invitations (company_id, email) where accepted_at is null;
create index if not exists invitations_email_idx on public.invitations (email) where accepted_at is null;

-- 4. Links between records ----------------------------------------------------------------------------------
-- With these, a project, client, invoice, purchase order or employee that other records use can't be deleted, and
-- closing an account takes everything with it. Counted first: no row on Production points at a missing record.
do $links$
declare
  r record;
begin
  for r in select * from (values
      ('cable_testing', 'cable_testing_project_id_fkey', 'project_id', 'projects', ''),
      ('change_orders', 'change_orders_invoice_id_fkey', 'invoice_id', 'invoices', ''),
      ('change_orders', 'change_orders_project_id_fkey', 'project_id', 'projects', ''),
      ('commissioning', 'commissioning_project_id_fkey', 'project_id', 'projects', ''),
      ('crew_schedule', 'crew_schedule_project_id_fkey', 'project_id', 'projects', ''),
      ('daily_logs', 'daily_logs_project_id_fkey', 'project_id', 'projects', ''),
      ('digest_sends', 'digest_sends_company_id_fkey', 'company_id', 'companies', 'on delete cascade'),
      ('documents', 'documents_project_id_fkey', 'project_id', 'projects', ''),
      ('drawings', 'drawings_project_id_fkey', 'project_id', 'projects', ''),
      ('equipment_rentals', 'equipment_rentals_project_id_fkey', 'project_id', 'projects', ''),
      ('estimates', 'estimates_client_id_fkey', 'client_id', 'crm', ''),
      ('estimates', 'estimates_project_id_fkey', 'project_id', 'projects', 'on delete set null'),
      ('field_logs', 'field_logs_project_id_fkey', 'project_id', 'projects', ''),
      ('inspections', 'inspections_project_id_fkey', 'project_id', 'projects', ''),
      ('invitations', 'invitations_company_id_fkey', 'company_id', 'companies', 'on delete cascade'),
      ('invoices', 'invoices_client_id_fkey', 'client_id', 'crm', ''),
      ('invoices', 'invoices_project_id_fkey', 'project_id', 'projects', ''),
      ('job_cost_entries', 'job_cost_entries_company_id_fkey', 'company_id', 'companies', 'on delete cascade'),
      ('job_cost_entries', 'job_cost_entries_project_id_fkey', 'project_id', 'projects', ''),
      ('loto_permits', 'loto_permits_project_id_fkey', 'project_id', 'projects', ''),
      ('non_conformance', 'non_conformance_project_id_fkey', 'project_id', 'projects', ''),
      ('payables', 'payables_project_id_fkey', 'project_id', 'projects', ''),
      ('payables', 'payables_purchase_order_id_fkey', 'purchase_order_id', 'purchase_orders', ''),
      ('progress_billing', 'progress_billing_invoice_id_fkey', 'invoice_id', 'invoices', ''),
      ('progress_billing', 'progress_billing_project_id_fkey', 'project_id', 'projects', ''),
      ('projects', 'projects_client_id_fkey', 'client_id', 'crm', ''),
      ('proposals', 'proposals_client_id_fkey', 'client_id', 'crm', ''),
      ('punch_list', 'punch_list_project_id_fkey', 'project_id', 'projects', ''),
      ('quality_control', 'quality_control_project_id_fkey', 'project_id', 'projects', ''),
      ('receivables', 'receivables_invoice_id_fkey', 'invoice_id', 'invoices', ''),
      ('receivables', 'receivables_project_id_fkey', 'project_id', 'projects', ''),
      ('rfis', 'rfis_project_id_fkey', 'project_id', 'projects', ''),
      ('safety_inspections', 'safety_inspections_company_id_fkey', 'company_id', 'companies', 'on delete cascade'),
      ('safety_inspections', 'safety_inspections_project_id_fkey', 'project_id', 'projects', ''),
      ('safety_logs', 'safety_logs_project_id_fkey', 'project_id', 'projects', ''),
      ('submittals', 'submittals_project_id_fkey', 'project_id', 'projects', ''),
      ('tailgate_logs', 'tailgate_logs_project_id_fkey', 'project_id', 'projects', ''),
      ('tasks', 'tasks_project_id_fkey', 'project_id', 'projects', ''),
      ('timecards', 'timecards_employee_id_fkey', 'employee_id', 'employees', '')
  ) as x(tbl, con, col, parent, act)
  loop
    if not exists (select 1 from pg_constraint c where c.conrelid = format('public.%I', r.tbl)::regclass and c.conname = r.con) then
      execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I (id) %s', r.tbl, r.con, r.col, r.parent, r.act);
    end if;
  end loop;

  -- Deleting a project used to delete its signed proposal, and cut its purchase orders loose.
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.proposals'::regclass and c.conname = 'proposals_project_id_fkey' and c.confdeltype <> 'n') then
    alter table public.proposals drop constraint proposals_project_id_fkey,
      add constraint proposals_project_id_fkey foreign key (project_id) references public.projects (id) on delete set null;
  end if;
  if exists (select 1 from pg_constraint c where c.conrelid = 'public.purchase_orders'::regclass and c.conname = 'purchase_orders_project_id_fkey' and c.confdeltype <> 'a') then
    alter table public.purchase_orders drop constraint purchase_orders_project_id_fkey,
      add constraint purchase_orders_project_id_fkey foreign key (project_id) references public.projects (id);
  end if;
end $links$;

-- 5. A project can be saved before its price is known ---------------------------------------------------------
alter table public.projects alter column contract_value drop not null;

-- 6. Production only: clearing a rate, name or address on an estimate stays cleared --------------------------
-- The older columns ("clientName" and so on) follow the ones the app uses. They used to put the old value back,
-- after the total had been worked out without it.
do $sync$
begin
  if to_regprocedure('public.sync_estimate_camel_snake()') is not null then
    execute $fn$
create or replace function public.sync_estimate_camel_snake() returns trigger language plpgsql set search_path = '' as $body$
begin
  if tg_op = 'INSERT' then
    new.client_name := coalesce(new.client_name, new."clientName");
    new.client_address := coalesce(new.client_address, new."clientAddress");
    -- The company's own rates are already filled in by estimates_defaults, and the total used them.
    new.labour_rate := coalesce(new.labour_rate, 0);
    new.tax_percentage := coalesce(new.tax_percentage, 0);
    new.markup_percentage := coalesce(new.markup_percentage, 0);
  end if;
  new.project_name := coalesce(new.project_name, new."projectName", new.title, new.name);
  new."clientName" := new.client_name;
  new."clientAddress" := new.client_address;
  new."projectName" := new.project_name;
  new."labourRate" := new.labour_rate;
  new."taxPercentage" := new.tax_percentage;
  new."markupPercentage" := new.markup_percentage;
  return new;
end $body$
    $fn$;
  end if;
end $sync$;
commit;

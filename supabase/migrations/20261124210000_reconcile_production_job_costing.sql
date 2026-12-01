begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production Job Costing compatibility repair.
--
-- Production still carries the legacy public.job_costing shape (id, company_id,
-- project_id, budget_/actual_ labour, material, other and hours as plain numeric,
-- no title/status/notes/created_by/created_at/updated_at, a single v1_office
-- policy and GRANT ALL to anon). The app expects the canonical shape from
-- 20261104000000_registry_sync.sql, so the generic list (id, title, status,
-- notes, created_at, updated_at, ...) and the /job-costing "old jobs" query
-- (select id, title, budget, actual_cost ... order by created_at) fail with 42703.
--
-- Who can see / change rows (same as registry_sync for Job Costing):
--   read: project managers and up (rank 3) in the same company
--   insert/update: project managers and up while the company can write
--   delete: admins and up (rank 4) while the company can write
--   anon: nothing
--
-- This migration is additive and replay-safe:
-- * Missing canonical columns are added. title and status stay nullable on the
--   legacy table: Production's own security-invoker RPCs
--   (create_project_from_proposal, recalc_job_costing) insert rows without them.
-- * Legacy columns (budget_hours, actual_hours, the plain-numeric money columns)
--   are kept untouched: the security-invoker view public.job_costing_summary
--   and Production's rollup functions depend on them. No type narrowing, no
--   column drops, no row deletes.
-- * Backfills only fill NULL canonical columns and only run on the legacy shape
--   (detected by the legacy-only budget_hours column, which is never dropped, so
--   the detection is stable across re-runs).
-- * On a clean canonical database every step is a no-op or an identical
--   re-creation; grants are left exactly as 20261104000200_job_costing.sql left
--   them (select/delete only; numbers come from definer functions).

alter table public.job_costing
  add column if not exists created_by uuid
    references auth.users(id) on delete set null,
  add column if not exists title text,
  add column if not exists status text,
  add column if not exists notes text,
  add column if not exists budget numeric(14,2),
  add column if not exists actual_cost numeric(14,2),
  add column if not exists budget_labour_hours numeric,
  add column if not exists budget_labour numeric(14,2),
  add column if not exists budget_material numeric(14,2),
  add column if not exists budget_other numeric(14,2),
  add column if not exists co_revenue numeric(14,2),
  add column if not exists co_cost numeric(14,2),
  add column if not exists co_labour_hours numeric,
  add column if not exists actual_labour_hours numeric,
  add column if not exists actual_labour numeric(14,2),
  add column if not exists actual_material numeric(14,2),
  add column if not exists actual_other numeric(14,2),
  add column if not exists committed numeric(14,2),
  add column if not exists billed_amount numeric(14,2),
  add column if not exists paid_amount numeric(14,2),
  add column if not exists margin numeric(14,2),
  add column if not exists margin_pct numeric,
  add column if not exists cost_used_pct numeric,
  add column if not exists rolled_up_at timestamptz,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

-- Timestamps: on a canonical table these are already NOT NULL, so no row matches.
update public.job_costing as j
set
  created_at = coalesce(j.created_at, now()),
  updated_at = coalesce(j.updated_at, j.created_at, now())
where j.created_at is null
   or j.updated_at is null;

-- Legacy-only backfills (fill NULLs, never overwrite).
do $$
begin
  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.job_costing'::regclass
      and attname = 'budget_hours'
      and not attisdropped
  ) then
    -- Title from the linked project (same tenant only), else a stable placeholder.
    update public.job_costing as j
    set title = left(coalesce(
      (
        select coalesce(
          nullif(btrim(to_jsonb(p) ->> 'title'), ''),
          nullif(btrim(to_jsonb(p) ->> 'project_name'), ''),
          nullif(btrim(to_jsonb(p) ->> 'name'), '')
        )
        from public.projects p
        where p.id = j.project_id
          and p.company_id is not distinct from j.company_id
      ),
      'Legacy job ' || left(j.id::text, 8)
    ), 300)
    where j.title is null or btrim(j.title) = '';

    -- Unlinked legacy rows are frozen history (no project, so nothing ever
    -- recalculates them): their typed figures become the canonical totals the
    -- "old jobs" list reads. Linked rows are left to the rollup, because a
    -- one-off copy would go stale as Production keeps updating the legacy columns.
    update public.job_costing as j
    set
      budget = round(coalesce(j.budget_labour, 0) + coalesce(j.budget_material, 0) + coalesce(j.budget_other, 0), 2),
      actual_cost = round(coalesce(j.actual_labour, 0) + coalesce(j.actual_material, 0) + coalesce(j.actual_other, 0), 2)
    where j.project_id is null
      and j.budget is null
      and j.actual_cost is null;
  end if;
end
$$;

-- Canonical defaults. title/status nullability is not touched: canonical keeps
-- NOT NULL, legacy stays nullable (see header).
alter table public.job_costing
  alter column company_id set default public.user_company_id(),
  alter column created_by set default auth.uid(),
  alter column created_at set default now(),
  alter column updated_at set default now(),
  alter column created_at set not null,
  alter column updated_at set not null;

-- company_id is nullable on the legacy table. Tighten only when no orphan rows
-- exist; orphans are invisible under RLS either way and are never deleted here.
do $$
begin
  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.job_costing'::regclass
      and attname = 'company_id'
      and not attnotnull
  ) then
    if not exists (select 1 from public.job_costing where company_id is null) then
      alter table public.job_costing alter column company_id set not null;
    else
      raise notice 'job_costing.company_id left nullable: legacy rows without a company exist';
    end if;
  end if;
end
$$;

-- Tenant foreign key (legacy table has none). NOT VALID first so new rows are
-- always checked, validated when existing data permits.
do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.job_costing'::regclass
      and c.contype = 'f'
      and c.confrelid = 'public.companies'::regclass
      and a.attname = 'company_id'
  ) then
    alter table public.job_costing
      add constraint job_costing_company_id_fkey
      foreign key (company_id) references public.companies(id) on delete cascade not valid;
    begin
      alter table public.job_costing validate constraint job_costing_company_id_fkey;
    exception when foreign_key_violation then
      raise notice 'job_costing_company_id_fkey left NOT VALID: legacy rows reference missing companies';
    end;
  end if;
end
$$;

-- Canonical title length check (named as Postgres names the inline check).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.job_costing'::regclass
      and conname = 'job_costing_title_check'
  ) then
    alter table public.job_costing
      add constraint job_costing_title_check
      check (char_length(title) between 1 and 300) not valid;
    begin
      alter table public.job_costing validate constraint job_costing_title_check;
    exception when check_violation then
      raise notice 'job_costing_title_check left NOT VALID: legacy titles out of range';
    end;
  end if;
end
$$;

-- Report (never fix silently) legacy rows linked to another company's project.
do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.job_costing j
  join public.projects p on p.id = j.project_id
  where p.company_id is distinct from j.company_id;
  if v_count > 0 then
    raise notice 'job_costing: % row(s) linked to a project of another company need manual review', v_count;
  end if;
end
$$;

create index if not exists job_costing_company_idx
  on public.job_costing(company_id, created_at desc);

drop trigger if exists job_costing_updated on public.job_costing;
create trigger job_costing_updated
before update on public.job_costing
for each row
execute function public.set_updated_at();

-- Canonical guard triggers, where the canonical guard functions exist (they do
-- not on Production; the project ownership check is then enforced by the
-- policies below).
do $$
begin
  if to_regprocedure('public.guard_record_links()') is not null then
    drop trigger if exists job_costing_links on public.job_costing;
    create trigger job_costing_links
    before insert or update of project_id on public.job_costing
    for each row
    execute function public.guard_record_links('project_id', 'projects');
  end if;
  if to_regprocedure('public.guard_job_costing_delete()') is not null then
    drop trigger if exists job_costing_delete_guard on public.job_costing;
    create trigger job_costing_delete_guard
    before delete on public.job_costing
    for each row
    execute function public.guard_job_costing_delete();
  end if;
end
$$;

-- Canonical Job Costing security: read 3, write 3, delete 4 (lib/modules.ts).
alter table public.job_costing enable row level security;

drop policy if exists v1_office on public.job_costing;
drop policy if exists company_select on public.job_costing;
drop policy if exists company_insert on public.job_costing;
drop policy if exists company_update on public.job_costing;
drop policy if exists company_delete on public.job_costing;
drop policy if exists job_costing_select on public.job_costing;
drop policy if exists job_costing_insert on public.job_costing;
drop policy if exists job_costing_update on public.job_costing;
drop policy if exists job_costing_delete on public.job_costing;

create policy job_costing_select on public.job_costing for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);
create policy job_costing_delete on public.job_costing for delete to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 4 and public.company_can_write());

do $$
begin
  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.job_costing'::regclass
      and attname = 'budget_hours'
      and not attisdropped
  ) then
    -- Legacy shape (Production). Its security-invoker RPCs insert and update
    -- this table as the signed-in user, so authenticated keeps insert/update,
    -- held to the registry_sync rules. Without guard_record_links on that
    -- database, the policies themselves refuse a link to another company's
    -- project, so another tenant's rollup can never land on this row.
    create policy job_costing_insert on public.job_costing for insert to authenticated
      with check (
        company_id = public.user_company_id()
        and public.user_rank() >= 3
        and public.company_can_write()
        and created_by = auth.uid()
        and (
          project_id is null
          or exists (
            select 1 from public.projects p
            where p.id = job_costing.project_id
              and p.company_id = public.user_company_id()
          )
        )
      );
    create policy job_costing_update on public.job_costing for update to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
      with check (
        company_id = public.user_company_id()
        and public.user_rank() >= 3
        and public.company_can_write()
        and (
          project_id is null
          or exists (
            select 1 from public.projects p
            where p.id = job_costing.project_id
              and p.company_id = public.user_company_id()
          )
        )
      );

    -- Close the legacy GRANT ALL (anon, truncate, references, trigger).
    revoke all on table public.job_costing from anon, authenticated;
    grant select, insert, update, delete on table public.job_costing to authenticated;
  else
    -- Canonical shape: identical to 20261104000000_registry_sync.sql.
    create policy job_costing_insert on public.job_costing for insert to authenticated
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write() and created_by = auth.uid());
    create policy job_costing_update on public.job_costing for update to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
      with check (company_id = public.user_company_id());

    -- Grants stay as 20261104000200_job_costing.sql left them (no insert/update
    -- for signed-in users); this only re-asserts that anon has nothing.
    revoke all on table public.job_costing from anon;
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;

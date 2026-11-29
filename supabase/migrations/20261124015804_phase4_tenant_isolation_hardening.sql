begin;

-- ============================================================
-- Phase 4: tenant isolation and privilege hardening
--
-- SAFETY:
--   * No data updates or deletes.
--   * No historical tenant backfill.
--   * No NOT NULL conversions.
--   * No identifier/type conversions.
--   * No bulk RLS replacement.
--   * No trigger restoration.
--   * estimates.id remains untouched.
--
-- Some Production objects are absent from the canonical local
-- replay. Production-specific repairs are therefore conditional
-- on the target object actually existing.
-- ============================================================

set local lock_timeout = '5s';
set local statement_timeout = '30s';


-- ============================================================
-- 1-2. HARDEN CORE TABLE PRIVILEGES
--
-- Remove all direct table privileges from anon.
--
-- Keep authenticated CRUD privileges unchanged, but remove
-- TRUNCATE, REFERENCES and TRIGGER.
--
-- Tables absent from a particular environment are skipped.
-- ============================================================

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'companies',
    'company_users',
    'customers',
    'projects',
    'estimates',
    'proposals',
    'timecards',
    'invoices',
    'purchase_orders',
    'vendors'
  ]
  loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format(
        'revoke all privileges on table public.%I from anon',
        v_table
      );

      execute format(
        'revoke truncate, references, trigger on table public.%I from authenticated',
        v_table
      );
    end if;
  end loop;
end
$$;


-- ============================================================
-- 3. HARDEN TENANT HELPER EXECUTION
--
-- Preserve existing function bodies.
-- Only change privileges.
--
-- Make each repair conditional so the migration remains
-- replay-safe if a helper is absent from an environment.
-- ============================================================

do $$
begin
  if to_regprocedure('public.company_has_access()') is not null then
    revoke execute on function public.company_has_access()
      from public, anon;

    grant execute on function public.company_has_access()
      to authenticated;
  end if;

  if to_regprocedure('public.current_company_id()') is not null then
    revoke execute on function public.current_company_id()
      from public, anon;

    grant execute on function public.current_company_id()
      to authenticated;
  end if;

  if to_regprocedure('public.current_company_role()') is not null then
    revoke execute on function public.current_company_role()
      from public, anon;

    grant execute on function public.current_company_role()
      to authenticated;
  end if;

  if to_regprocedure('public.current_customer_id()') is not null then
    revoke execute on function public.current_customer_id()
      from public, anon;

    grant execute on function public.current_customer_id()
      to authenticated;
  end if;

  if to_regprocedure('public.has_company_role(text[])') is not null then
    revoke execute on function public.has_company_role(text[])
      from public, anon;

    grant execute on function public.has_company_role(text[])
      to authenticated;
  end if;
end
$$;


-- ============================================================
-- 4. REMOVE LEGACY OVERLAPPING TIMECARD POLICY
--
-- The removed policy used user_id alone and did not independently
-- enforce company_id.
--
-- Production's tenant-aware policies remain:
--   * v1_tc_read
--   * tc_insert
--   * tc_update
--   * tc_delete
-- ============================================================

do $$
begin
  if to_regclass('public.timecards') is not null then
    execute
      'drop policy if exists "Users can manage their own timecards"
       on public.timecards';
  end if;
end
$$;


-- ============================================================
-- 5. CUSTOMERS TENANT FOREIGN KEY
--
-- Production preflight:
--   invalid non-NULL company_id = 0
--   NULL company_id = 0
--
-- public.customers is currently Production-specific relative
-- to the canonical local replay, so this section is conditional.
-- ============================================================

do $$
begin
  if to_regclass('public.customers') is not null then
    if not exists (
      select 1
      from pg_constraint
      where conrelid = 'public.customers'::regclass
        and conname = 'customers_company_id_fkey'
        and contype = 'f'
    ) then
      alter table public.customers
        add constraint customers_company_id_fkey
        foreign key (company_id)
        references public.companies(id)
        on delete cascade
        not valid;
    end if;

    alter table public.customers
      validate constraint customers_company_id_fkey;
  end if;
end
$$;


-- ============================================================
-- 6. PROJECTS TENANT FOREIGN KEY
--
-- Production preflight:
--   invalid non-NULL company_id = 0
--   NULL company_id = 0
--
-- Conditional for replay safety.
-- ============================================================

do $$
begin
  if to_regclass('public.projects') is not null then
    if not exists (
      select 1
      from pg_constraint
      where conrelid = 'public.projects'::regclass
        and conname = 'projects_company_id_fkey'
        and contype = 'f'
    ) then
      alter table public.projects
        add constraint projects_company_id_fkey
        foreign key (company_id)
        references public.companies(id)
        on delete cascade
        not valid;
    end if;

    alter table public.projects
      validate constraint projects_company_id_fkey;
  end if;
end
$$;


-- ============================================================
-- 7. TIMECARDS TENANT FOREIGN KEY
--
-- Production preflight:
--   invalid non-NULL company_id = 0
--   historical NULL company_id rows = 2
--
-- NULL remains permitted.
-- No historical ownership is assigned.
-- Conditional for replay safety.
-- ============================================================

do $$
begin
  if to_regclass('public.timecards') is not null then
    if not exists (
      select 1
      from pg_constraint
      where conrelid = 'public.timecards'::regclass
        and conname = 'timecards_company_id_fkey'
        and contype = 'f'
    ) then
      alter table public.timecards
        add constraint timecards_company_id_fkey
        foreign key (company_id)
        references public.companies(id)
        on delete cascade
        not valid;
    end if;

    alter table public.timecards
      validate constraint timecards_company_id_fkey;
  end if;
end
$$;


-- ============================================================
-- 8. REFRESH POSTGREST SCHEMA CACHE
-- ============================================================

notify pgrst, 'reload schema';


-- ============================================================
-- Phase 4 complete.
--
-- Any error above prevents this transaction from reaching COMMIT.
-- ============================================================

commit;

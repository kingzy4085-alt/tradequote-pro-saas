begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production-only repair, forward from 20261222200000_production_job_cost_billed_paid_committed.sql.
--
-- The production job_cost_rollup reads approved change orders from public.project_change_orders
-- with an exact-case filter (c.status = 'approved'), while every other status match in the same
-- function ignores case because production rows mix cases ('draft', 'Issued', ...). An approved
-- change order stored as 'Approved' is silently left out of the rollup's change-order figures.
-- This replaces that one filter with lower(c.status) = 'approved'. Nothing else in the function
-- changes: the new body is built from the live body at apply time, so any other edit already
-- live is preserved byte for byte.
--
-- Guards, same discipline as the 2026-12-22 repair:
--   - Only the Production rollup is touched (it is the one that reads project_change_orders);
--     the canonical chain is left alone.
--   - Already fixed: no-op. Unexpected filter shape: the migration stops and changes nothing.
-- Undo: re-run with the filter reverted, or restore the saved live definition (CREATE OR REPLACE
-- keeps the grants).

do $migration$
declare
  v_src text;
  v_new text;
begin
  select p.prosrc into v_src
  from pg_proc p
  where p.oid = to_regprocedure('public.job_cost_rollup(uuid)');

  if v_src is null or v_src not like '%public.project_change_orders%' then
    return; -- not the Production rollup
  end if;

  if v_src like '%lower(c.status) = ''approved''%' then
    return; -- already applied
  end if;

  if v_src not like '%c.status = ''approved''%' then
    raise exception
      'public.job_cost_rollup(uuid) change-order status filter is not in the expected form. Nothing was changed; review the live function first.';
  end if;

  v_new := replace(v_src, 'c.status = ''approved''', 'lower(c.status) = ''approved''');

  execute 'create or replace function public.job_cost_rollup(p_project uuid default null)
    returns jsonb
    language plpgsql
    stable
    security definer
    set search_path = ''''
    as ' || quote_literal(v_new);

  revoke all on function public.job_cost_rollup(uuid) from public, anon;
  grant execute on function public.job_cost_rollup(uuid) to authenticated, service_role;

  select p.prosrc into v_src
  from pg_proc p
  where p.oid = to_regprocedure('public.job_cost_rollup(uuid)');

  if v_src not like '%lower(c.status) = ''approved''%' then
    raise exception 'job_cost_rollup replacement did not take. Nothing was committed.';
  end if;
end
$migration$;

notify pgrst, 'reload schema';

commit;

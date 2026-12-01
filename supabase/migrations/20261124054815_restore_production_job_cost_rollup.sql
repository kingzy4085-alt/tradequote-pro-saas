begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production-only compatibility repair.
--
-- The canonical migration chain uses UUID public.estimates.id and already
-- provides the complete tested Job Costing subsystem.
--
-- The live Production database uses bigint public.estimates.id and retains
-- an older Job Costing schema. Apply this compatibility RPC only to that
-- Production-shaped schema so the canonical local implementation remains
-- unchanged.

do $migration$
declare
  v_estimate_id_type text;
begin
  select c.data_type
  into v_estimate_id_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'estimates'
    and c.column_name = 'id';

  if v_estimate_id_type = 'bigint' then
    if to_regclass('public.job_costing') is null
       or to_regclass('public.projects') is null
       or to_regclass('public.project_expenses') is null then
      raise exception
        'Production Job Costing compatibility repair requires public.job_costing, public.projects, and public.project_expenses.';
    end if;

    execute $function$
      create or replace function public.job_cost_rollup(
        p_project uuid default null
      )
      returns jsonb
      language plpgsql
      stable
      security definer
      set search_path = ''
      as $body$
      declare
        v_company uuid := public.user_company_id();
        v_rows jsonb;
      begin
        if v_company is null then
          raise exception
            'Sign in to a company first.'
            using errcode = '42501';
        end if;

        if coalesce(public.user_rank(), 0) < 3 then
          raise exception
            'Only a project manager or above can see job costs.'
            using errcode = '42501';
        end if;

        select coalesce(
          jsonb_agg(
            to_jsonb(j)
            || jsonb_build_object(
              'project_title',
                coalesce(p.title, p.project_name, p.name, 'Project'),
              'project_status',
                p.status,
              'client_name',
                p.client_name,
              'contract_value',
                coalesce(p.contract_value, 0),
              'approved_changes',
                coalesce(p.approved_changes, 0),
              'revised_contract',
                coalesce(
                  p.revised_contract,
                  p.contract_value,
                  0
                ),
              'entries',
                (
                  select coalesce(
                    jsonb_object_agg(e.category, e.total),
                    '{}'::jsonb
                  )
                  from (
                    select
                      x.category,
                      sum(x.amount) as total
                    from public.project_expenses x
                    where x.project_id = p.id
                      and x.company_id = v_company
                    group by x.category
                  ) e
                )
            )
            order by
              coalesce(p.title, p.project_name, p.name, 'Project'),
              p.id
          ),
          '[]'::jsonb
        )
        into v_rows
        from public.job_costing j
        join public.projects p
          on p.id = j.project_id
        where j.company_id = v_company
          and p.company_id = v_company
          and (
            p_project is null
            or j.project_id = p_project
          );

        return v_rows;
      end
      $body$
    $function$;

    revoke all
      on function public.job_cost_rollup(uuid)
      from public, anon;

    grant execute
      on function public.job_cost_rollup(uuid)
      to authenticated, service_role;

    if to_regprocedure(
      'public.recalc_job_costing(uuid)'
    ) is not null then
      revoke all
        on function public.recalc_job_costing(uuid)
        from public, anon, authenticated;

      grant execute
        on function public.recalc_job_costing(uuid)
        to service_role;
    end if;
  end if;
end
$migration$;

notify pgrst, 'reload schema';

commit;

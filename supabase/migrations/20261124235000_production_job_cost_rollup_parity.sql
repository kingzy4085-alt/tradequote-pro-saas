begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production Job Costing rollup parity.
--
-- The problem (Production only). /job-costing reads public.job_cost_rollup and shows the
-- canonical summary figures: budget, actual_cost, margin, margin_pct, cost_used_pct, status,
-- committed, billed_amount, paid_amount, budget_labour_hours, actual_labour_hours and co_*.
-- On Production nothing writes those columns for a job linked to a project:
--   * 20261124210000 added them to the legacy public.job_costing table, but left linked rows
--     NULL "for the rollup";
--   * the only live writers on Production are the legacy ones, and they write the legacy
--     columns only: recalc_job_costing (actual_labour/material/other, actual_hours; called by
--     review_timecard and the trg_expense_rollup trigger on project_expenses),
--     create_project_from_proposal (budget_labour/material/other, budget_hours) and
--     decide_change_order (adds an approved change order's costs and hours into the budget_*
--     columns and its price into projects.contract_value);
--   * the canonical writer public.recalc_job_cost (re-created by 20261124233000) has no trigger
--     on Production and reads tables Production does not have (change_orders,
--     job_cost_entries), so it never runs there.
-- The page therefore showed every linked job as $0 budget, $0 cost, "No budget" and no status,
-- and the "entries" keys came back lower case ('material'), not the page's 'Material'.
--
-- The fix. On the legacy shape only (job_costing.budget_hours, public.project_expenses and
-- public.project_change_orders all exist), job_cost_rollup is re-created to derive the
-- canonical figures at read time from the legacy columns the live writers keep current. Nothing
-- is stored, so there is no second writer, nothing to go stale and nothing to double count:
--   budget               = budget_labour + budget_material + budget_other (decide_change_order
--                          already folded approved change orders in, so this is base + co_cost)
--   co_cost / co_revenue / co_labour_hours
--                        = approved project_change_orders (cost, price, hours)
--   budget_labour / budget_material / budget_other / budget_labour_hours
--                        = the legacy figure less the approved change orders folded into it, so
--                          the page's "Approved change orders" line is not counted twice
--   actual_cost          = actual_labour + actual_material + actual_other
--   actual_labour_hours  = actual_hours
--   revised contract     = projects.revised_contract, else contract_value (which already holds
--                          approved change order prices on Production)
--   margin, margin_pct, cost_used_pct, status
--                        = the same formulas and thresholds as recalc_job_cost and
--                          public.job_cost_status (Closed never changes, no budget = On Track)
--   committed, billed_amount, paid_amount
--                        = 0: Production purchase orders carry no amount and its invoices no
--                          project link, so there is nothing true to show
--   entries              = project_expenses by category, keyed 'Material', 'Equipment', ...
--
-- Who can see: unchanged. Project managers and up (rank 3) of the signed-in user's company,
-- every row filtered to public.user_company_id(); the function is security definer only so a
-- project manager sees labour as totals, exactly as before. Execute: authenticated and
-- service_role only, never anon or public. Nobody can change anything through it.
--
-- Not destructive: no table, column, row, trigger or policy is dropped or changed; the legacy
-- writers are left exactly as they are. On a canonical database (no budget_hours column) this
-- migration does nothing. Safe to run more than once.

do $migration$
begin
  if to_regclass('public.job_costing') is null
     or not exists (
       select 1 from pg_attribute
       where attrelid = 'public.job_costing'::regclass
         and attname = 'budget_hours'
         and not attisdropped
     ) then
    -- Canonical shape: recalc_job_cost stores the figures; nothing to do.
    return;
  end if;

  if to_regclass('public.projects') is null
     or to_regclass('public.project_expenses') is null
     or to_regclass('public.project_change_orders') is null then
    raise notice 'job_cost_rollup left unchanged: legacy job_costing without project_expenses / project_change_orders';
    return;
  end if;

  execute $function$
    create or replace function public.job_cost_rollup(p_project uuid default null)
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
        raise exception 'Sign in to a company first.' using errcode = '42501';
      end if;
      if coalesce(public.user_rank(), 0) < 3 then
        raise exception 'Only a project manager or above can see job costs.' using errcode = '42501';
      end if;

      select coalesce(
        jsonb_agg(
          to_jsonb(j) || jsonb_build_object(
            'project_title', f.title,
            'project_status', p.status,
            'client_name', p.client_name,
            'contract_value', coalesce(p.contract_value, 0),
            'approved_changes', coalesce(p.approved_changes, 0),
            'revised_contract', f.revenue,
            'status', f.status,
            'budget', f.budget,
            'budget_labour', round(f.b_labour - co.labour_cost, 2),
            'budget_material', round(f.b_material - co.material_cost, 2),
            'budget_other', round(f.b_other - co.other_cost, 2),
            'budget_labour_hours', f.b_hours - co.hours,
            'co_revenue', co.price,
            'co_cost', round(co.labour_cost + co.material_cost + co.other_cost, 2),
            'co_labour_hours', co.hours,
            'actual_cost', f.actual,
            'actual_labour', round(f.a_labour, 2),
            'actual_material', round(f.a_material, 2),
            'actual_other', round(f.a_other, 2),
            'actual_labour_hours', f.a_hours,
            'committed', 0,
            'billed_amount', 0,
            'paid_amount', 0,
            'margin', round(f.revenue - f.actual, 2),
            'margin_pct', case when f.revenue > 0 then round((f.revenue - f.actual) / f.revenue * 100, 2) end,
            'cost_used_pct', case when f.budget > 0 then round(f.actual / f.budget * 100, 2) end,
            'entries', (
              select coalesce(jsonb_object_agg(e.category, e.total), '{}'::jsonb)
              from (
                select initcap(x.category) as category, sum(x.amount) as total
                from public.project_expenses x
                where x.project_id = p.id
                  and x.company_id = v_company
                group by initcap(x.category)
              ) e
            )
          )
          order by f.title, p.id
        ),
        '[]'::jsonb
      )
      into v_rows
      from public.job_costing j
      join public.projects p on p.id = j.project_id
      cross join lateral (
        select
          coalesce(sum(c.labour_cost), 0) as labour_cost,
          coalesce(sum(c.material_cost), 0) as material_cost,
          coalesce(sum(c.other_cost), 0) as other_cost,
          coalesce(sum(c.labour_hours), 0) as hours,
          coalesce(sum(c.price), 0) as price
        from public.project_change_orders c
        where c.project_id = p.id
          and c.company_id = v_company
          and c.status = 'approved'
      ) co
      cross join lateral (
        select
          s.*,
          round(s.b_labour + s.b_material + s.b_other, 2) as budget,
          round(s.a_labour + s.a_material + s.a_other, 2) as actual,
          case
            when j.status = 'Closed' then 'Closed'
            when round(s.b_labour + s.b_material + s.b_other, 2) <= 0 then 'On Track'
            when round(s.a_labour + s.a_material + s.a_other, 2) / round(s.b_labour + s.b_material + s.b_other, 2) >= 1 then 'Over Budget'
            when round(s.a_labour + s.a_material + s.a_other, 2) / round(s.b_labour + s.b_material + s.b_other, 2) >= 0.85 then 'At Risk'
            else 'On Track'
          end as status
        from (
          select
            coalesce(
              nullif(btrim(to_jsonb(p) ->> 'title'), ''),
              nullif(btrim(to_jsonb(p) ->> 'project_name'), ''),
              nullif(btrim(to_jsonb(p) ->> 'name'), ''),
              'Project'
            ) as title,
            coalesce(p.revised_contract, p.contract_value, 0) as revenue,
            coalesce(j.budget_labour, 0) as b_labour,
            coalesce(j.budget_material, 0) as b_material,
            coalesce(j.budget_other, 0) as b_other,
            coalesce(j.budget_hours, 0) as b_hours,
            coalesce(j.actual_labour, 0) as a_labour,
            coalesce(j.actual_material, 0) as a_material,
            coalesce(j.actual_other, 0) as a_other,
            coalesce(j.actual_hours, 0) as a_hours
        ) s
      ) f
      where j.company_id = v_company
        and p.company_id = v_company
        and (p_project is null or j.project_id = p_project);

      return v_rows;
    end
    $body$
  $function$;

  revoke all on function public.job_cost_rollup(uuid) from public, anon;
  grant execute on function public.job_cost_rollup(uuid) to authenticated, service_role;
end
$migration$;

notify pgrst, 'reload schema';

commit;

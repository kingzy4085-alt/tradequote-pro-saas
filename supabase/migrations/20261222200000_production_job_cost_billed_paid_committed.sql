begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production-only repair, forward from 20261124054815_restore_production_job_cost_rollup.sql.
--
-- The live public.job_cost_rollup(uuid) returns 'committed', 'billed_amount' and 'paid_amount'
-- as a constant 0, so the job costing page, the project page, the dashboard and GET
-- /api/job-costing all show $0 for them. This replaces those three constants with live sums.
-- It also reads budget hours from budget_labour_hours, where set_job_budget saves them (the live
-- body read only the older budget_hours, so hours typed in the app came back as 0; budget_hours
-- is still used when budget_labour_hours is empty).
-- Everything else in the function is copied unchanged from the live definition of 2026-12-22.
--
--   billed    = invoice amounts (before tax) that are Sent, Overdue or Paid
--   paid      = Paid invoice amounts, less the holdback still withheld
--   committed = what Issued / Partially Received / Received purchase orders still owe after
--               the Approved or Paid bills matched to them
--
-- Every sum is limited to the caller's own company: the function is SECURITY DEFINER and
-- reads past RLS. Status matches ignore case, because Production rows mix 'draft' and 'Issued'.
--
-- Which database this is gets decided by the live function itself, not by estimates.id: Production
-- estimates moved to UUID ids after 20261124054815, so that test no longer tells them apart.
-- Only Production's rollup reads public.project_change_orders; the canonical chain never does, so
-- canonical local (with its own tested rollup) is left alone.
-- On Production the function is replaced only when its body is the reviewed one; any other
-- body stops the migration so nobody else's change is overwritten. Re-running is a no-op.
-- Undo: the saved live definition from 2026-12-22 (CREATE OR REPLACE keeps the grants).

do $migration$
declare
  v_src text;
begin
  select p.prosrc into v_src
  from pg_proc p
  where p.oid = to_regprocedure('public.job_cost_rollup(uuid)');

  if v_src is null or v_src not like '%public.project_change_orders%' then
    return; -- not the Production rollup
  end if;

  if v_src like '%''committed'', round(m.committed, 2)%' then
    return; -- already applied (any variant of the new body is left as it is)
  end if;

  -- Exactly the reviewed live body of 2026-12-22, carriage returns ignored. Any other edit,
  -- however small, stops here so it is never overwritten unseen.
  if md5(replace(v_src, chr(13), '')) <> 'c675da5160a2b51c100d328377e02713' then
    raise exception
      'public.job_cost_rollup(uuid) is not the reviewed 2026-12-22 version (fingerprint %). Nothing was changed; review the live function first.',
      md5(replace(v_src, chr(13), ''));
  end if;

  if to_regprocedure('public.is_finite_number(numeric)') is null then
    raise exception 'public.is_finite_number(numeric) is missing. Nothing was changed.';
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
            'committed', round(m.committed, 2),
            'billed_amount', round(m.billed, 2),
            'paid_amount', round(m.paid, 2),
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
            -- set_job_budget saves hours to budget_labour_hours; budget_hours is the older column
            case when coalesce(j.budget_labour_hours, 0) <> 0 then j.budget_labour_hours
                 else coalesce(j.budget_hours, 0) end as b_hours,
            coalesce(j.actual_labour, 0) as a_labour,
            coalesce(j.actual_material, 0) as a_material,
            coalesce(j.actual_other, 0) as a_other,
            coalesce(j.actual_hours, 0) as a_hours
        ) s
      ) f
      cross join lateral (
        select
          coalesce((
            select sum(i.amount)
            from public.invoices i
            where i.project_id = p.id
              and i.company_id = v_company
              and lower(i.status) in ('sent', 'overdue', 'paid')
              and public.is_finite_number(i.amount)
          ), 0) as billed,
          coalesce((
            select sum(i.amount - coalesce(i.holdback_amount, 0))
            from public.invoices i
            where i.project_id = p.id
              and i.company_id = v_company
              and lower(i.status) = 'paid'
              and public.is_finite_number(i.amount)
              and (i.holdback_amount is null or public.is_finite_number(i.holdback_amount))
          ), 0) as paid,
          coalesce((
            select sum(greatest(po.amount - coalesce((
                     select sum(b.amount)
                     from public.payables b
                     where b.purchase_order_id = po.id
                       and b.company_id = v_company
                       and lower(b.status) in ('approved', 'paid')
                       and public.is_finite_number(b.amount)
                   ), 0), 0))
            from public.purchase_orders po
            where po.project_id = p.id
              and po.company_id = v_company
              and lower(po.status) in ('issued', 'partially received', 'received')
              and public.is_finite_number(po.amount)
          ), 0) as committed
      ) m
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

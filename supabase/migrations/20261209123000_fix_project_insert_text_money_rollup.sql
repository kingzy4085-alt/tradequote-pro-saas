-- Forward-only repair for Project creation on the production legacy shape.
--
-- Production retains text money columns on payables, purchase_orders and
-- invoices. Project insertion runs projects_cost_ins -> job_cost_touch_project
-- -> recalc_job_costs -> recalc_job_cost. The rollup used SUM directly on those
-- text values, causing PostgreSQL error 42883: function sum(text) does not exist.
--
-- These helpers accept both legacy text and canonical numeric columns. Invalid
-- or blank legacy values return null and therefore do not corrupt rollup totals.

create or replace function public.scopeiron_numeric(p_value numeric)
returns numeric
language sql
immutable
set search_path = ''
as $function$
  select p_value
$function$;

create or replace function public.scopeiron_numeric(p_value text)
returns numeric
language sql
immutable
set search_path = ''
as $function$
  select case
    when nullif(btrim(p_value), '') is null then null
    when btrim(p_value) ~ '^-?[0-9]+([.][0-9]+)?$'
      then btrim(p_value)::numeric
    else null
  end
$function$;

revoke all on function public.scopeiron_numeric(numeric)
  from public, anon, authenticated;

revoke all on function public.scopeiron_numeric(text)
  from public, anon, authenticated;

grant execute on function public.scopeiron_numeric(numeric)
  to service_role;

grant execute on function public.scopeiron_numeric(text)
  to service_role;
CREATE OR REPLACE FUNCTION "public"."recalc_job_cost"("p_project" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_p public.projects;
  v_est public.estimates;
  v_hours numeric := 0;
  v_labour numeric := 0;
  v_material numeric := 0;
  v_co_revenue numeric;
  v_co_cost numeric;
  v_co_hours numeric;
  v_actual_hours numeric;
  v_actual_labour numeric;
  v_payables numeric;
  v_entry_material numeric;
  v_entry_other numeric;
  v_committed numeric;
  v_billed numeric;
  v_paid numeric;
  v_budget numeric;
  v_actual numeric;
  v_revenue numeric;
  v_margin numeric;
begin


  perform pg_advisory_xact_lock(hashtextextended('job_cost:' || p_project::text, 0));

  select p.* into v_p from public.projects p where p.id = p_project;
  if not found then return false; end if;

  if not exists (select 1 from public.job_costing j where j.project_id = p_project) then

    if v_p.estimate_id is not null then
      select e.* into v_est from public.estimates e where e.id = v_p.estimate_id and e.company_id = v_p.company_id;
      select t.labour_hours, t.labour, t.material into v_hours, v_labour, v_material
      from public.estimate_totals(v_est.id, v_est.labour_rate, v_est.markup_percentage, v_est.tax_percentage) t;
    end if;
    insert into public.job_costing (company_id, created_by, title, status, project_id, budget_labour_hours, budget_labour, budget_material, budget_other)
    values (v_p.company_id, v_p.created_by, v_p.title, 'On Track', p_project, v_hours, v_labour, v_material, 0)
    on conflict (project_id) where project_id is not null do nothing;
  end if;

  select coalesce(sum(co.price), 0), coalesce(sum(co.budget_cost), 0), coalesce(sum(co.labour_hours), 0)
  into v_co_revenue, v_co_cost, v_co_hours
  from public.change_orders co where co.project_id = p_project and co.status = 'Approved';

  select coalesce(sum(coalesce(t.regular_hours, 0) + coalesce(t.overtime_hours, 0))
           filter (where public.is_finite_number(t.regular_hours) and public.is_finite_number(t.overtime_hours)), 0),
         coalesce(sum(t.labour_cost) filter (where public.is_finite_number(t.labour_cost)), 0)
  into v_actual_hours, v_actual_labour
  from public.timecards t where t.project_id = p_project and t.status in ('Approved', 'Exported');

  select coalesce(sum(public.scopeiron_numeric(b.amount)), 0) into v_payables
  from public.payables b
  where b.status in ('Approved', 'Paid') and public.scopeiron_numeric(b.amount) is not null
    and (b.project_id = p_project
         or (b.project_id is null and exists (select 1 from public.purchase_orders po where po.id = b.purchase_order_id and po.project_id = p_project)));

  select coalesce(sum(x.amount) filter (where x.category = 'Material'), 0), coalesce(sum(x.amount) filter (where x.category <> 'Material'), 0)
  into v_entry_material, v_entry_other
  from public.job_cost_entries x where x.project_id = p_project;

  select coalesce(sum(greatest(coalesce(public.scopeiron_numeric(po.amount), 0) - coalesce((
           select sum(public.scopeiron_numeric(b.amount)) from public.payables b
           where b.purchase_order_id = po.id and b.status in ('Approved', 'Paid') and public.scopeiron_numeric(b.amount) is not null), 0), 0)), 0)
  into v_committed
  from public.purchase_orders po
  where po.project_id = p_project and po.status in ('Issued', 'Partially Received', 'Received')
    and public.scopeiron_numeric(po.amount) is not null;


  select coalesce(sum(public.scopeiron_numeric(i.amount)) filter (where i.status in ('Sent', 'Overdue', 'Paid')), 0),
         coalesce(sum(public.scopeiron_numeric(i.amount) - coalesce(i.holdback_amount, 0)) filter (where i.status = 'Paid'), 0)
  into v_billed, v_paid
  from public.invoices i where i.project_id = p_project;

  v_actual := round(v_actual_labour + v_payables + v_entry_material + v_entry_other, 2);
  v_revenue := coalesce(v_p.revised_contract, 0);
  v_margin := round(v_revenue - v_actual, 2);

  select round(coalesce(j.budget_labour, 0) + coalesce(j.budget_material, 0) + coalesce(j.budget_other, 0) + v_co_cost, 2)
  into v_budget from public.job_costing j where j.project_id = p_project;

  update public.job_costing j set
    title = v_p.title,
    budget = v_budget,
    actual_cost = v_actual,
    co_revenue = v_co_revenue,
    co_cost = v_co_cost,
    co_labour_hours = v_co_hours,
    actual_labour_hours = v_actual_hours,
    actual_labour = v_actual_labour,
    actual_material = round(v_payables + v_entry_material, 2),
    actual_other = v_entry_other,
    committed = v_committed,
    billed_amount = v_billed,
    paid_amount = v_paid,
    margin = v_margin,
    margin_pct = case when v_revenue > 0 then round(v_margin / v_revenue * 100, 2) end,
    cost_used_pct = case when v_budget > 0 then round(v_actual / v_budget * 100, 2) end,
    status = public.job_cost_status(v_actual, v_budget, j.status),
    rolled_up_at = now()
  where j.project_id = p_project

    and (j.rolled_up_at is null
         or (j.title, j.budget, j.actual_cost, j.co_revenue, j.co_cost, j.co_labour_hours, j.actual_labour_hours, j.actual_labour,
             j.actual_material, j.actual_other, j.committed, j.billed_amount, j.paid_amount, j.margin, j.margin_pct, j.cost_used_pct, j.status)
         is distinct from
            (v_p.title, v_budget, v_actual, v_co_revenue, v_co_cost, v_co_hours, v_actual_hours, v_actual_labour,
             round(v_payables + v_entry_material, 2), v_entry_other, v_committed, v_billed, v_paid, v_margin,
             case when v_revenue > 0 then round(v_margin / v_revenue * 100, 2) end,
             case when v_budget > 0 then round(v_actual / v_budget * 100, 2) end,
             public.job_cost_status(v_actual, v_budget, j.status)));
  return found;
end $$;
-- Preserve the existing restricted execution model.
revoke all on function public.recalc_job_cost(uuid)
  from public, anon, authenticated;

grant execute on function public.recalc_job_cost(uuid)
  to service_role;

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production-only repair for the UUID estimate/proposal workflow.
-- No tables, columns, IDs, constraints, or business records are modified.

do $migration$
declare
  v_estimate_id_type text;
begin
  select c.data_type into v_estimate_id_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'estimates'
    and c.column_name = 'id';

  if v_estimate_id_type = 'bigint' then
    if to_regclass('public.doc_counters') is null
       or to_regclass('public.companies') is null
       or to_regclass('public.estimate_headers') is null
       or to_regclass('public.estimate_lines') is null
       or to_regclass('public.proposal_headers') is null
       or to_regclass('public.proposal_lines') is null
       or to_regclass('public.projects') is null
       or to_regclass('public.job_costing') is null
       or to_regclass('public.proposals') is null
       or to_regclass('public.proposal_shares') is null then
      raise exception 'Production UUID workflow repair prerequisites are missing.';
    end if;

    execute $function$
      create or replace function public.next_number(cid uuid, k text, prefix text)
      returns text language plpgsql security definer set search_path = '' as $body$
      declare n integer;
      begin
        if cid is distinct from public.current_company_id() then
          raise exception 'company mismatch' using errcode = '42501';
        end if;
        insert into public.doc_counters as dc(company_id, kind, last_value)
        values (cid, k, 1)
        on conflict (company_id, kind) do update set last_value = dc.last_value + 1
        returning last_value into n;
        return prefix || '-' || lpad(n::text, 5, '0');
      end $body$
    $function$;

    execute $function$
      create or replace function public.estimate_totals(p_estimate uuid)
      returns table(cost numeric, lines_total numeric, contingency numeric, overhead numeric, subtotal numeric, tax numeric, total numeric, optional_total numeric)
      language sql stable security invoker set search_path = '' as $body$
        with x as (
          select h.contingency_pct c, h.overhead_pct o, (h.tax_pct + h.tax2_pct) t,
                 coalesce(sum(l.quantity*l.unit_cost) filter (where not l.is_optional),0)::numeric cost,
                 coalesce(sum(l.total) filter (where not l.is_optional),0)::numeric lt,
                 coalesce(sum(l.total) filter (where l.is_optional),0)::numeric opt
          from public.estimate_headers h
          left join public.estimate_lines l on l.estimate_id = h.id
          where h.id = p_estimate group by h.id
        ),
        y as (select *, round(lt*c/100,2) cont from x),
        z as (select *, round((lt+cont)*o/100,2) oh from y),
        w as (select *, (lt+cont+oh) sub from z)
        select cost, lt, cont, oh, sub, round(sub*t/100,2), round(sub*(1+t/100),2), opt from w
      $body$
    $function$;

    execute $function$
      create or replace function public.estimate_needs_approval(p_estimate uuid)
      returns boolean language plpgsql stable security invoker set search_path = '' as $body$
      declare t record; co public.companies%rowtype; m numeric;
      begin
        select c.* into co from public.companies c where c.id = public.current_company_id();
        select totals.* into t from public.estimate_totals(p_estimate) totals;
        if co.approval_threshold > 0 and t.total >= co.approval_threshold then return true; end if;
        if co.approval_below_margin and t.subtotal > 0 then
          m := (t.subtotal - t.cost) / t.subtotal * 100;
          if m < co.target_margin_pct then return true; end if;
        end if;
        return false;
      end $body$
    $function$;

    execute $function$
      create or replace function public.create_proposal_from_estimate(
        p_estimate uuid, p_terms text default null, p_valid_days integer default 30
      ) returns uuid language plpgsql security invoker set search_path = '' as $body$
      declare e public.estimate_headers%rowtype; t record; pid uuid; pos integer;
      begin
        select h.* into e from public.estimate_headers h where h.id = p_estimate for update;
        if not found then raise exception 'estimate not found' using errcode = 'P0002'; end if;
        if e.status <> 'draft' then raise exception 'estimate is % - only a draft can become a proposal', e.status using errcode = 'P0001'; end if;
        if not exists (select 1 from public.estimate_lines l where l.estimate_id = e.id and not l.is_optional) then
          raise exception 'estimate has no lines (optional items alone are not enough)' using errcode = 'P0001';
        end if;
        if public.estimate_needs_approval(e.id) and e.approval_status <> 'approved' and not public.has_company_role(array['owner','admin']) then
          raise exception 'approval required before this estimate can become a proposal' using errcode = '42501';
        end if;
        select totals.* into t from public.estimate_totals(e.id) totals;
        insert into public.proposal_headers(
          company_id, estimate_id, customer_id, proposal_number, title, scope, terms, inclusions, exclusions,
          subtotal, tax, total, valid_until, status, tax_pct, tax2_pct, contingency_pct, overhead_pct
        ) values (
          e.company_id, e.id, e.customer_id, public.next_number(e.company_id,'proposal','PRO'), e.title, e.scope,
          p_terms, e.inclusions, e.exclusions, t.subtotal, t.tax, t.total, current_date + p_valid_days, 'pending',
          e.tax_pct, e.tax2_pct, e.contingency_pct, e.overhead_pct
        ) returning id into pid;
        insert into public.proposal_lines(company_id, proposal_id, position, item_type, description, unit, quantity, unit_cost, markup, total, group_label, is_optional, material_id)
        select e.company_id, pid, coalesce(l.position,0), l.item_type, l.description, l.unit, l.quantity, l.unit_cost, l.markup, l.total, l.group_label, l.is_optional, l.material_id
        from public.estimate_lines l where l.estimate_id = e.id order by l.position;
        select coalesce(max(l.position),0)+1 into pos from public.proposal_lines l where l.proposal_id = pid;
        if e.contingency_pct > 0 then
          insert into public.proposal_lines(company_id, proposal_id, position, item_type, description, quantity, unit_cost, markup, total, group_label, is_adder)
          values (e.company_id, pid, pos, 'other', 'Contingency', 1, 0, 0, t.contingency, 'Contingency', true);
          pos := pos + 1;
        end if;
        if e.overhead_pct > 0 then
          insert into public.proposal_lines(company_id, proposal_id, position, item_type, description, quantity, unit_cost, markup, total, group_label, is_adder)
          values (e.company_id, pid, pos, 'other', 'Overhead and profit', 1, 0, 0, t.overhead, 'Overhead and profit', true);
        end if;
        update public.estimate_headers h set status = 'sent' where h.id = e.id;
        return pid;
      end $body$
    $function$;

    execute $function$
      create or replace function public.create_project_from_proposal(
        p_proposal uuid, p_start date default null
      ) returns uuid language plpgsql security invoker set search_path = '' as $body$
      declare p public.proposal_headers%rowtype; prj uuid;
      begin
        select h.* into p from public.proposal_headers h where h.id = p_proposal for update;
        if not found then raise exception 'proposal not found' using errcode = 'P0002'; end if;
        if p.status <> 'accepted' then raise exception 'proposal must be accepted first (is %)', p.status using errcode = 'P0001'; end if;
        select project.id into prj from public.projects project where project.proposal_id = p.id;
        if prj is not null then return prj; end if;
        insert into public.projects(company_id, customer_id, proposal_id, project_number, project_name, status, contract_value, start_date)
        values (p.company_id, p.customer_id, p.id, public.next_number(p.company_id,'project','PRJ'), p.title, 'active', p.subtotal, p_start)
        returning id into prj;
        insert into public.job_costing(company_id, project_id, budget_labour, budget_hours, budget_material, budget_other)
        select p.company_id, prj,
          coalesce(sum(l.quantity*l.unit_cost) filter (where l.item_type='labour'),0),
          coalesce(sum(l.quantity) filter (where l.item_type='labour'),0),
          coalesce(sum(l.quantity*l.unit_cost) filter (where l.item_type='material'),0),
          coalesce(sum(l.quantity*l.unit_cost) filter (where l.item_type not in ('labour','material')),0)
        from public.proposal_lines l where l.proposal_id = p.id and (not l.is_optional or l.selected)
        on conflict (project_id) do update set
          budget_labour = excluded.budget_labour,
          budget_hours = excluded.budget_hours,
          budget_material = excluded.budget_material,
          budget_other = excluded.budget_other;
        update public.estimate_headers h set status = 'converted' where h.id = p.estimate_id;
        return prj;
      end $body$
    $function$;

    execute $function$
      create or replace function public.portal_view(p_token_hash text)
      returns jsonb language plpgsql security definer set search_path = '' as $body$
      declare
        v_share public.proposal_shares%rowtype;
        v_proposal public.proposals%rowtype;
        v_company public.companies%rowtype;
        v_state text;
        v_view jsonb;
      begin
        if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
        select s.* into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
        if not found then return null; end if;
        select p.* into v_proposal from public.proposals p where p.id = v_share.proposal_id and p.company_id = v_share.company_id;
        if not found then return null; end if;
        select c.* into v_company from public.companies c where c.id = v_share.company_id;
        if not found then return null; end if;
        v_state := public.proposal_share_state(v_share, v_proposal.status);
        if v_state = 'closed' then
          return jsonb_build_object('state','closed','company',jsonb_build_object('name',v_company.name,'phone',v_company.phone,'email',v_company.email));
        end if;
        if v_share.first_viewed_at is null then
          update public.proposal_shares s set first_viewed_at = now() where s.id = v_share.id;
        end if;
        v_view := jsonb_build_object(
          'state', v_state,
          'company', jsonb_build_object('name',v_company.name,'contact',v_company.contact,'phone',v_company.phone,'email',v_company.email,'address',v_company.address,'tax_number',v_company.tax_number),
          'proposal', jsonb_build_object('title',v_proposal.title,'client_name',v_proposal.client_name,'client_address',null,'scope_of_work',v_proposal.scope_of_work,'terms',coalesce(nullif(v_proposal.terms,''),v_company.default_terms),'total_amount',v_proposal.total_amount,'valid_until',v_proposal.valid_until,'created_on',v_proposal.created_at::date),
          'expires_at', v_share.expires_at,
          'decided_at', v_share.decided_at,
          'signer_name', v_share.signer_name
        );
        return v_view;
      end $body$
    $function$;

    revoke all on function public.next_number(uuid,text,text) from public, anon;
    grant execute on function public.next_number(uuid,text,text) to authenticated, service_role;
    revoke all on function public.estimate_totals(uuid) from public, anon;
    grant execute on function public.estimate_totals(uuid) to authenticated, service_role;
    revoke all on function public.estimate_needs_approval(uuid) from public, anon;
    grant execute on function public.estimate_needs_approval(uuid) to authenticated, service_role;
    revoke all on function public.create_proposal_from_estimate(uuid,text,integer) from public, anon;
    grant execute on function public.create_proposal_from_estimate(uuid,text,integer) to authenticated, service_role;
    revoke all on function public.create_project_from_proposal(uuid,date) from public, anon;
    grant execute on function public.create_project_from_proposal(uuid,date) to authenticated, service_role;
    revoke all on function public.portal_view(text) from public, anon, authenticated;
    grant execute on function public.portal_view(text) to service_role;
  end if;
end
$migration$;

notify pgrst, 'reload schema';

commit;

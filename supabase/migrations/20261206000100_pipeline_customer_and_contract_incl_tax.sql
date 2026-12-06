alter table if exists public.estimate_headers add column if not exists customer_id uuid;
alter table if exists public.estimate_headers add column if not exists client_name text;
alter table if exists public.estimate_headers add column if not exists client_address text;

alter table if exists public.proposal_headers add column if not exists customer_id uuid;
alter table if exists public.proposal_headers add column if not exists client_name text;
alter table if exists public.proposal_headers add column if not exists client_address text;
alter table if exists public.proposal_headers add column if not exists total numeric(14,2);

create or replace function public.create_proposal_from_estimate(p_estimate uuid, p_terms text default null, p_valid_days integer default 30)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_hdr public.estimate_headers%rowtype;
  v_prop_id uuid;
  v_client_name text;
  v_client_address text;
begin
  if to_regclass('public.estimate_headers') is not null and to_regclass('public.proposal_headers') is not null then
    select * into v_hdr from public.estimate_headers where id = p_estimate for update;
    if found then
      select id into v_prop_id from public.proposal_headers where estimate_id = p_estimate order by created_at desc limit 1;
      if v_prop_id is not null then return v_prop_id; end if;
      v_client_name := v_hdr.client_name;
      v_client_address := v_hdr.client_address;
      if v_hdr.customer_id is not null and to_regclass('public.customers') is not null then
        select coalesce(nullif(v_client_name, ''), c.name), coalesce(nullif(v_client_address, ''), c.address)
          into v_client_name, v_client_address
        from public.customers c where c.id = v_hdr.customer_id;
      end if;
      insert into public.proposal_headers (
        company_id, estimate_id, customer_id, title, client_name, client_address, scope, terms, valid_until, status
      ) values (
        v_hdr.company_id,
        v_hdr.id,
        v_hdr.customer_id,
        v_hdr.title,
        v_client_name,
        v_client_address,
        v_hdr.scope,
        coalesce(p_terms, v_hdr.terms),
        current_date + greatest(1, coalesce(p_valid_days, 30)),
        'pending'
      ) returning id into v_prop_id;
      return v_prop_id;
    end if;
  end if;
  return public.create_proposal_from_estimate(p_estimate);
end $$;
create or replace function public.create_project_from_proposal(p_proposal uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_ph public.proposal_headers%rowtype;
  v_eh public.estimate_headers%rowtype;
  v_proj_id uuid;
  v_contract_incl_tax numeric(14,2);
  v_client_name text;
  v_site text;
begin
  if to_regclass('public.proposal_headers') is not null then
    select * into v_ph from public.proposal_headers where id = p_proposal for update;
    if found then
      select id into v_proj_id from public.projects where proposal_id = p_proposal limit 1;
      if v_proj_id is not null then return v_proj_id; end if;
      if lower(coalesce(v_ph.status, '')) not in ('accepted', 'approved') then
        raise exception 'Mark this proposal as accepted before creating the project.' using errcode = 'P0001';
      end if;
      if v_ph.estimate_id is not null and to_regclass('public.estimate_headers') is not null then
        select * into v_eh from public.estimate_headers where id = v_ph.estimate_id;
      end if;
      v_contract_incl_tax := coalesce(
        v_ph.total,
        case when v_eh.id is not null then round(coalesce(v_eh.total_amount, 0) * (1 + coalesce(v_eh.tax_pct, 0) / 100.0), 2) else null end,
        0
      );
      v_client_name := coalesce(nullif(v_ph.client_name, ''), v_eh.client_name);
      v_site := coalesce(nullif(v_ph.client_address, ''), v_eh.client_address);
      insert into public.projects (
        company_id, title, status, client_id, client_name, site, contract_value, estimate_id, proposal_id
      ) values (
        v_ph.company_id,
        v_ph.title,
        'Planning',
        coalesce(v_ph.customer_id, v_eh.customer_id),
        v_client_name,
        v_site,
        v_contract_incl_tax,
        v_ph.estimate_id,
        v_ph.id
      ) returning id into v_proj_id;
      if v_ph.estimate_id is not null and to_regclass('public.estimate_headers') is not null then
        update public.estimate_headers set status = 'approved' where id = v_ph.estimate_id;
      end if;
      return v_proj_id;
    end if;
  end if;
  return public.create_project_from_proposal(p_proposal);
end $$;






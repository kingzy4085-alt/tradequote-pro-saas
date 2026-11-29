


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text" DEFAULT NULL::"text") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); e estimate_headers; a assemblies; it record; co companies;
        rate numeric; hrs numeric := 0; pos int; n int := 0;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'quantity must be greater than zero'; end if;
  select * into e from estimate_headers where id = p_estimate and company_id = cid;
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  select * into a from assemblies where id = p_assembly and company_id = cid;
  if not found then raise exception 'assembly not found'; end if;
  select * into co from companies where id = cid;
  select coalesce(max(position), -1) + 1 into pos from estimate_lines where estimate_id = p_estimate;
  for it in select ai.*, m.description m_desc, m.unit m_unit, m.unit_cost m_cost
            from assembly_items ai left join material_catalog m on m.id = ai.material_id
            where ai.assembly_id = a.id order by ai.position, ai.id loop
    if it.item_type = 'material' then
      insert into estimate_lines(company_id, estimate_id, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, material_id)
      values (cid, p_estimate, pos, 'material', coalesce(it.description, it.m_desc, 'Material'),
              round(p_quantity * it.qty_per_unit * (1 + it.waste_pct/100), 3), coalesce(it.unit, it.m_unit, 'ea'),
              coalesce(it.m_cost, it.unit_cost, 0), co.default_material_markup, a.name, a.id, it.material_id);
      pos := pos + 1; n := n + 1;
    else hrs := hrs + p_quantity * it.hours_per_unit; end if;
  end loop;
  if hrs > 0 then
    if p_labour_class is not null and p_labour_class <> '' then
      select hourly_rate + coalesce(burden_rate, 0) into rate from labour_rates where company_id = cid and classification = p_labour_class limit 1;
      if rate is null then raise exception 'labour rate not found: %', p_labour_class; end if;
    else
      select avg(hourly_rate + coalesce(burden_rate, 0)) into rate from labour_rates where company_id = cid;
      if rate is null then raise exception 'add at least one labour rate first (Team & Rates)'; end if;
    end if;
    insert into estimate_lines(company_id, estimate_id, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, labour_hours)
    values (cid, p_estimate, pos, 'labour', 'Labour - ' || a.name, round(hrs * e.labour_factor, 2), 'hr', round(rate, 2), co.default_labour_markup, a.name, a.id, round(hrs, 2));
    n := n + 1;
  end if;
  return n;
end $$;


ALTER FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); tid uuid; s record;
begin
  if p_hours is null or p_hours <= 0 or p_hours > 24 then raise exception 'hours must be between 0 and 24'; end if;
  perform 1 from projects where id = p_project and company_id = cid;
  if not found then raise exception 'project not found'; end if;
  select * into s from public.split_hours(p_hours, cid);
  insert into timecards(company_id, project_id, user_id, work_date, regular_hours, overtime_hours, notes, status, name)
  values (cid, p_project, auth.uid(), p_work_date, s.reg, s.ot, p_notes, 'open', 'Timecard') returning id into tid;
  return tid;
end $$;


ALTER FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_company uuid := public.user_company_id();
begin
  if v_company is null or array_length(v_parts, 1) is distinct from 4 or v_parts[1] is distinct from v_company::text then
    return false;
  end if;
  if coalesce(public.user_rank(), 0) < coalesce(public.attachment_rank(v_parts[2], p_action), 99) then
    return false;
  end if;
  if v_parts[3] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or v_parts[4] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|jpeg|webp|dwg|dxf|docx|xlsx|txt|csv)$' then
    return false;
  end if;
  return public.attachment_record_exists(v_parts[2], v_parts[3]::uuid);
end $_$;


ALTER FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case p_module
    when 'drawings' then case p_action when 'read' then 1 when 'write' then 2 when 'remove' then 3 end
    when 'documents' then case p_action when 'read' then 1 when 'write' then 2 when 'remove' then 3 end
    when 'site-vault' then case p_action when 'read' then 3 when 'write' then 3 when 'remove' then 4 end
  end $$;


ALTER FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(case p_module
    when 'drawings' then exists (select 1 from public.drawings r where r.id = p_record and r.company_id = public.user_company_id())
    when 'documents' then exists (select 1 from public.documents r where r.id = p_record and r.company_id = public.user_company_id())
    when 'site-vault' then exists (select 1 from public.site_vault r where r.id = p_record and r.company_id = public.user_company_id())
  end, false) $$;


ALTER FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_window timestamptz;
  v_hits integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid rate limit' using errcode = '22023';
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits as r (key, window_start, hits, expires_at)
    values (p_key, v_window, 1, v_window + make_interval(secs => p_window_seconds))
    on conflict (key, window_start) do update set hits = r.hits + 1
    returning r.hits into v_hits;
  -- Old windows are only ever read by this function, so clear them now and then
  if random() < 0.01 then
    delete from public.rate_limits where expires_at < now();
  end if;
  return v_hits <= p_limit;
end $$;


ALTER FUNCTION "public"."check_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."client_decide_proposal"("p_proposal" "uuid", "p_accept" boolean, "p_signer_name" "text" DEFAULT NULL::"text", "p_ip" "text" DEFAULT NULL::"text", "p_ua" "text" DEFAULT NULL::"text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare p proposal_headers; h text;
begin
  if public.current_company_role() <> 'client' then raise exception 'forbidden'; end if;
  select * into p from proposal_headers where id = p_proposal and company_id = public.current_company_id() and customer_id = public.current_customer_id() for update;
  if not found then raise exception 'proposal not found'; end if;
  if p.status <> 'sent' then raise exception 'proposal is % and cannot be decided', p.status; end if;
  if p.valid_until is not null and p.valid_until < current_date then raise exception 'proposal has expired'; end if;
  if p_accept then
    if length(trim(coalesce(p_signer_name,''))) < 3 then raise exception 'your full name is required to sign'; end if;
    select encode(digest(p.id::text || '|' || p.total::text || '|' || coalesce((select string_agg(l.description || ':' || l.quantity::text || ':' || l.total::text || ':' || l.is_optional::text || ':' || l.selected::text, ';' order by l.position)
              from proposal_lines l where l.proposal_id = p.id), ''), 'sha256'), 'hex') into h;
    insert into proposal_signatures(company_id, proposal_id, signer_name, signer_user_id, ip, user_agent, total_at_signing, document_hash)
    values (p.company_id, p.id, trim(p_signer_name), auth.uid(), p_ip, left(p_ua, 300), p.total, h);
  end if;
  update proposal_headers set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now() where id = p.id;
  update estimate_headers set status = case when p_accept then 'approved' else 'rejected' end where id = p.estimate_id;
  return case when p_accept then 'accepted' else 'declined' end;
end $$;


ALTER FUNCTION "public"."client_decide_proposal"("p_proposal" "uuid", "p_accept" boolean, "p_signer_name" "text", "p_ip" "text", "p_ua" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."client_select_options"("p_proposal" "uuid", "p_selected" "uuid"[]) RETURNS numeric
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare p proposal_headers; r numeric;
begin
  if public.current_company_role() <> 'client' then raise exception 'forbidden'; end if;
  select * into p from proposal_headers where id = p_proposal and company_id = public.current_company_id() and customer_id = public.current_customer_id() for update;
  if not found then raise exception 'proposal not found'; end if;
  if p.status <> 'sent' then raise exception 'proposal is % and cannot be changed', p.status; end if;
  update proposal_lines set selected = (id = any(coalesce(p_selected, '{}'))) where proposal_id = p.id and is_optional;
  perform public.recalc_proposal(p.id);
  select total into r from proposal_headers where id = p.id; return r;
end $$;


ALTER FUNCTION "public"."client_select_options"("p_proposal" "uuid", "p_selected" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clock_in"("p_project" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); tid uuid;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  perform 1 from projects where id = p_project and company_id = cid and status = 'active';
  if not found then raise exception 'project not found or not active'; end if;
  if exists (select 1 from timecards where user_id = auth.uid() and clock_in is not null and clock_out is null) then
    raise exception 'already clocked in'; end if;
  insert into timecards(company_id, project_id, user_id, clock_in, work_date, status, name)
  values (cid, p_project, auth.uid(), now(), current_date, 'open', 'Timecard') returning id into tid;
  return tid;
end $$;


ALTER FUNCTION "public"."clock_in"("p_project" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clock_out"("p_timecard" "uuid") RETURNS numeric
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare tc timecards; hrs numeric; s record;
begin
  select * into tc from timecards where id = p_timecard and user_id = auth.uid() and status = 'open' and clock_out is null for update;
  if not found then raise exception 'no open clock-in found'; end if;
  hrs := least(24, round(extract(epoch from (now() - tc.clock_in)) / 3600.0, 2));
  select * into s from public.split_hours(hrs, tc.company_id);
  update timecards set clock_out = now(), regular_hours = s.reg, overtime_hours = s.ot where id = tc.id;
  return hrs;
end $$;


ALTER FUNCTION "public"."clock_out"("p_timecard" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."close_company"("p_confirm_name" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_company public.companies%rowtype;
begin
  if auth.uid() is null or coalesce(public.user_rank(), 0) < 5 then
    raise exception 'Only the owner can close the company account.' using errcode = '42501';
  end if;
  select * into v_company from public.companies c where c.id = public.user_company_id() for update;
  if not found then
    raise exception 'Company not found' using errcode = 'P0002';
  end if;
  if p_confirm_name is null or p_confirm_name <> v_company.name then
    raise exception 'Type the company name exactly as it is shown to confirm.' using errcode = '22023';
  end if;
  -- The guards on signed and approved records let only the database itself remove them, which is
  -- how they tell a whole company going from one record being deleted. The checks above are the
  -- gate, so the delete runs with no signed-in user, for the rest of this transaction only.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  delete from public.companies c where c.id = v_company.id;
end $$;


ALTER FUNCTION "public"."close_company"("p_confirm_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."company_billing_ids"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_row jsonb;
begin
  if coalesce(public.user_rank(), 0) < 4 then
    raise exception 'Only the owner or an admin can see billing details.' using errcode = '42501';
  end if;
  select jsonb_build_object('stripe_customer_id', c.stripe_customer_id, 'stripe_subscription_id', c.stripe_subscription_id) into v_row
  from public.companies c where c.id = public.user_company_id();
  return v_row;
end $$;


ALTER FUNCTION "public"."company_billing_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."company_can_write"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.companies c
    where c.id = public.user_company_id()
      and (
        c.subscription_status in ('active', 'past_due')
        or (
          c.subscription_status = 'trialing'
          and c.trial_ends_at > now()
        )
      )
  )
$$;


ALTER FUNCTION "public"."company_can_write"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."company_has_access"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce((select subscription_status in ('active','trialing') or now() < trial_ends_at
                   from companies where id = public.current_company_id()), false) $$;


ALTER FUNCTION "public"."company_has_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_limit integer;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  v_limit := case p_bucket when 'invite' then 20 when 'onboarding' then 10 when 'ai' then 60 end;
  if v_limit is null then raise exception 'Unknown limit' using errcode = '22023'; end if;
  return public.check_rate_limit('user:' || auth.uid()::text || ':' || p_bucket, v_limit, 3600);
end $$;


ALTER FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); new_id uuid;
begin
  perform 1 from projects where id = p_project and company_id = cid; if not found then raise exception 'project not found'; end if;
  if coalesce(trim(p_title),'') = '' then raise exception 'title is required'; end if;
  insert into project_change_orders(company_id, project_id, co_number, title, description, labour_cost, labour_hours, material_cost, other_cost, price, status)
  values (cid, p_project, public.next_number(cid,'co','CO'), trim(p_title), p_description, coalesce(p_labour_cost,0), coalesce(p_labour_hours,0), coalesce(p_material_cost,0), coalesce(p_other_cost,0), coalesce(p_price,0), 'draft') returning project_change_orders.id into new_id;
  return new_id;
end $$;


ALTER FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_company uuid;
  v_user uuid := auth.uid();
  v_full_name text := nullif(btrim(p_full_name), '');
  v_email text := lower(auth.jwt() ->> 'email');
  v_has_name boolean;
  v_has_full_name boolean;
  v_has_email boolean;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  if nullif(btrim(p_name), '') is null then
    raise exception 'A company name is required' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.company_users
    where user_id = v_user
  ) then
    raise exception 'You already belong to a company' using errcode = '23505';
  end if;

  insert into public.companies (name, province)
  values (
    btrim(p_name),
    upper(nullif(btrim(p_province), ''))
  )
  returning id into v_company;

  select
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_users'
        and column_name = 'name'
    ),
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_users'
        and column_name = 'full_name'
    ),
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_users'
        and column_name = 'email'
    )
  into v_has_name, v_has_full_name, v_has_email;

  if v_has_name and v_has_full_name and v_has_email then
    execute 'insert into public.company_users
      (user_id, company_id, role, name, full_name, email)
      values ($1, $2, ''owner'', $3, $3, $4)'
      using v_user, v_company, v_full_name, v_email;

  elsif v_has_name and v_has_full_name then
    execute 'insert into public.company_users
      (user_id, company_id, role, name, full_name)
      values ($1, $2, ''owner'', $3, $3)'
      using v_user, v_company, v_full_name;

  elsif v_has_name and v_has_email then
    execute 'insert into public.company_users
      (user_id, company_id, role, name, email)
      values ($1, $2, ''owner'', $3, $4)'
      using v_user, v_company, v_full_name, v_email;

  elsif v_has_full_name and v_has_email then
    execute 'insert into public.company_users
      (user_id, company_id, role, full_name, email)
      values ($1, $2, ''owner'', $3, $4)'
      using v_user, v_company, v_full_name, v_email;

  elsif v_has_name then
    execute 'insert into public.company_users
      (user_id, company_id, role, name)
      values ($1, $2, ''owner'', $3)'
      using v_user, v_company, v_full_name;

  elsif v_has_full_name then
    execute 'insert into public.company_users
      (user_id, company_id, role, full_name)
      values ($1, $2, ''owner'', $3)'
      using v_user, v_company, v_full_name;

  else
    raise exception 'company_users has neither name nor full_name'
      using errcode = 'P0001';
  end if;

  return v_company;
end
$_$;


ALTER FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text" DEFAULT NULL::"text", "p_tax_pct" numeric DEFAULT 0) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); eid uuid;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  perform 1 from customers where id = p_customer and company_id = cid;
  if not found then raise exception 'customer not found'; end if;
  insert into estimate_headers(company_id, customer_id, estimate_number, title, scope, tax_pct, status)
  values (cid, p_customer, public.next_number(cid,'estimate','EST'), p_title, p_scope, coalesce(p_tax_pct,0), 'draft')
  returning id into eid;
  return eid;
end $$;


ALTER FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); t estimate_templates; eid uuid;
begin
  select * into t from estimate_templates where id = p_template and company_id = cid; if not found then raise exception 'template not found'; end if;
  perform 1 from customers where id = p_customer and company_id = cid; if not found then raise exception 'customer not found'; end if;
  insert into estimate_headers(company_id, customer_id, estimate_number, title, status, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions)
  values (cid, p_customer, public.next_number(cid,'estimate','EST'), coalesce(nullif(trim(p_title),''), t.name), 'draft', t.labour_factor, t.contingency_pct, t.overhead_pct, t.tax_pct, t.tax2_pct, t.inclusions, t.exclusions) returning id into eid;
  insert into estimate_lines(company_id, estimate_id, position, item_type, description, unit, quantity, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional)
  select cid, eid, l.position, l.item_type, l.description, l.unit,
         case when l.item_type = 'labour' and l.labour_hours is not null then round(l.labour_hours * t.labour_factor, 2) else l.quantity end,
         coalesce(case when l.item_type = 'material' then m.unit_cost end, l.unit_cost), l.markup, l.group_label, l.assembly_id, l.material_id, l.labour_hours, l.is_optional
  from estimate_template_lines l left join material_catalog m on m.id = l.material_id where l.template_id = p_template;
  return eid;
end $$;


ALTER FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid", "p_start" "date" DEFAULT NULL::"date") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare p proposal_headers; prj uuid;
begin
  select * into p from proposal_headers where id = p_proposal for update;
  if not found then raise exception 'proposal not found'; end if;
  if p.status <> 'accepted' then raise exception 'proposal must be accepted first (is %)', p.status; end if;
  select id into prj from projects where proposal_id = p.id;
  if prj is not null then return prj; end if;
  insert into projects(company_id, customer_id, proposal_id, project_number, project_name, status, contract_value, start_date)
  values (p.company_id, p.customer_id, p.id, public.next_number(p.company_id,'project','PRJ'), p.title, 'active', p.subtotal, p_start) returning id into prj;
  insert into job_costing(company_id, project_id, budget_labour, budget_hours, budget_material, budget_other)
  select p.company_id, prj,
    coalesce(sum(quantity*unit_cost) filter (where item_type='labour'),0), coalesce(sum(quantity) filter (where item_type='labour'),0),
    coalesce(sum(quantity*unit_cost) filter (where item_type='material'),0), coalesce(sum(quantity*unit_cost) filter (where item_type not in ('labour','material')),0)
  from proposal_lines where proposal_id = p.id and (not is_optional or selected)
  on conflict (project_id) do update set budget_labour = excluded.budget_labour, budget_hours = excluded.budget_hours, budget_material = excluded.budget_material, budget_other = excluded.budget_other;
  update estimate_headers set status = 'converted' where id = p.estimate_id;
  return prj;
end $$;


ALTER FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid", "p_start" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text" DEFAULT NULL::"text", "p_valid_days" integer DEFAULT 30) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare e estimate_headers; t record; pid uuid; pos int;
begin
  select * into e from estimate_headers where id = p_estimate for update;
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % - only a draft can become a proposal', e.status; end if;
  if not exists (select 1 from estimate_lines where estimate_id = e.id and not is_optional) then raise exception 'estimate has no lines (optional items alone are not enough)'; end if;
  if public.estimate_needs_approval(e.id) and e.approval_status <> 'approved' and not public.has_company_role(array['owner','admin']) then
    raise exception 'approval required before this estimate can become a proposal'; end if;
  select * into t from public.estimate_totals(e.id);
  insert into proposal_headers(company_id, estimate_id, customer_id, proposal_number, title, scope, terms, inclusions, exclusions, subtotal, tax, total, valid_until, status,
                               tax_pct, tax2_pct, contingency_pct, overhead_pct)
  values (e.company_id, e.id, e.customer_id, public.next_number(e.company_id,'proposal','PRO'), e.title, e.scope, p_terms, e.inclusions, e.exclusions,
          t.subtotal, t.tax, t.total, current_date + p_valid_days, 'pending', e.tax_pct, e.tax2_pct, e.contingency_pct, e.overhead_pct) returning id into pid;
  insert into proposal_lines(company_id, proposal_id, position, item_type, description, unit, quantity, unit_cost, markup, total, group_label, is_optional, material_id)
  select e.company_id, pid, coalesce(position,0), item_type, description, unit, quantity, unit_cost, markup, total, group_label, is_optional, material_id
  from estimate_lines where estimate_id = e.id order by position;
  select coalesce(max(position),0)+1 into pos from proposal_lines where proposal_id = pid;
  if e.contingency_pct > 0 then
    insert into proposal_lines(company_id, proposal_id, position, item_type, description, quantity, unit_cost, markup, total, group_label, is_adder)
    values (e.company_id, pid, pos, 'other', 'Contingency', 1, 0, 0, t.contingency, 'Contingency', true); pos := pos + 1; end if;
  if e.overhead_pct > 0 then
    insert into proposal_lines(company_id, proposal_id, position, item_type, description, quantity, unit_cost, markup, total, group_label, is_adder)
    values (e.company_id, pid, pos, 'other', 'Overhead and profit', 1, 0, 0, t.overhead, 'Overhead and profit', true); end if;
  update estimate_headers set status = 'sent' where id = e.id;
  return pid;
end $$;


ALTER FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_proposal_share"("p_proposal" "uuid", "p_token_hash" "text") RETURNS timestamp with time zone
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_proposal public.proposals%rowtype;
  v_expires timestamptz;
begin
  if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
    raise exception 'You do not have permission to share this proposal.' using errcode = '42501';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid link.' using errcode = '22023';
  end if;
  select * into v_proposal from public.proposals p where p.id = p_proposal and p.company_id = public.user_company_id() for update;
  if not found then
    raise exception 'Proposal not found' using errcode = 'P0002';
  end if;
  if v_proposal.status <> 'Sent' then
    raise exception 'Set the proposal to Sent before sharing it with the client.' using errcode = 'P0001';
  end if;
  -- Good until the end of the day its prices are, or 30 days when no date is set
  v_expires := coalesce((v_proposal.valid_until + 1)::timestamptz, now() + interval '30 days');
  if v_expires <= now() then
    raise exception 'The prices on this proposal have expired. Change "Prices valid until" before sharing it.' using errcode = 'P0001';
  end if;
  update public.proposal_shares set revoked_at = now() where proposal_id = p_proposal and revoked_at is null and decided_at is null;
  insert into public.proposal_shares (company_id, proposal_id, token_hash, created_by, expires_at)
  values (v_proposal.company_id, p_proposal, p_token_hash, auth.uid(), v_expires);
  return v_expires;
end $_$;


ALTER FUNCTION "public"."create_proposal_share"("p_proposal" "uuid", "p_token_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_company_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select company_id
  from public.company_users
  where user_id = auth.uid()
  order by (
    company_id::text =
    nullif(auth.jwt() -> 'app_metadata' ->> 'company_id', '')
  ) desc nulls last,
  created_at
  limit 1
$$;


ALTER FUNCTION "public"."current_company_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_company_role"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select role
  from public.company_users
  where user_id = auth.uid()
    and company_id = public.current_company_id()
  limit 1
$$;


ALTER FUNCTION "public"."current_company_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_customer_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select customer_id
  from public.company_users
  where user_id = auth.uid()
    and company_id = public.current_company_id()
    and role = 'client'
$$;


ALTER FUNCTION "public"."current_customer_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  v_rank integer := coalesce(public.user_rank(), 0);
  v_monday date;
  v_out jsonb;
  v_part jsonb;
begin
  if v_rank < 1 then
    raise exception 'Sign in to a company first.' using errcode = '42501';
  end if;
  if p_today is null or not isfinite(p_today) then
    raise exception 'A date is required.' using errcode = '22023';
  end if;
  v_monday := p_today - (extract(isodow from p_today)::integer - 1);

  select jsonb_build_object('labour', jsonb_build_object(
    'week_start', v_monday,
    'regular', coalesce(sum(t.regular_hours) filter (where abs(t.regular_hours) < 1e15), 0),
    'overtime', coalesce(sum(t.overtime_hours) filter (where abs(t.overtime_hours) < 1e15), 0),
    'cards', count(*)))
  into v_out
  from public.timecards t
  where t.status <> 'Rejected' and t.work_date between v_monday and v_monday + 6;

  if v_rank >= 2 then
    select jsonb_build_object(
      'total', count(*),
      'fresh', count(*) filter (where a.age <= 3),
      'waiting', count(*) filter (where a.age between 4 and 7),
      'old', count(*) filter (where a.age > 7),
      'oldest_work_date', min(a.work_date))
    into v_part
    from (
      select t.work_date, p_today - (t.created_at at time zone p_zone)::date as age
      from public.timecards t where t.status = 'Submitted'
    ) a;
    v_out := v_out || jsonb_build_object('timecards', v_part);
  end if;

  if v_rank >= 3 then
    select jsonb_build_object(
      'total', round(
        coalesce((select sum(coalesce(p."totalAmount", p.amount)) from public.proposals p where p.status = 'Sent' and abs(coalesce(p."totalAmount", p.amount)) < 1e15), 0)
        + coalesce(sum(e.total_bid) filter (where abs(e.total_bid) < 1e15), 0), 2),
      'proposals', (select count(*) from public.proposals p where p.status = 'Sent'),
      'estimates', count(*))
    into v_part
    from public.estimates e
    where e.status = 'Submitted';
    v_out := v_out || jsonb_build_object('pipeline', v_part);
  end if;

  if v_rank >= 4 then
    v_out := v_out || jsonb_build_object('receivables', jsonb_build_object(
      'outstanding', 0, 'overdue', 0, 'overdue_count', 0,
      'over_30', 0, 'over_60', 0, 'over_90', 0));

    select jsonb_build_object(
      'total', round(coalesce(sum(i.holdback) filter (where abs(i.holdback) < 1e15), 0), 2),
      'invoices', count(*) filter (where coalesce(i.holdback, 0) <> 0),
      'past_release', 0)
    into v_part
    from public.invoices i
    where i.status in ('Sent', 'Overdue', 'Paid');
    v_out := v_out || jsonb_build_object('holdback', v_part);
  end if;

  return v_out;
end;
$$;


ALTER FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare co project_change_orders;
begin
  select * into co from project_change_orders where id = p_co and company_id = public.current_company_id() for update; if not found then raise exception 'change order not found'; end if;
  if co.status not in ('draft','submitted') then raise exception 'change order is % already', co.status; end if;
  if p_approve then
    if length(trim(coalesce(p_customer_name,''))) < 3 then raise exception 'name of the customer who approved is required'; end if;
    update projects set contract_value = contract_value + co.price where id = co.project_id;
    update job_costing set budget_labour = budget_labour + co.labour_cost, budget_hours = budget_hours + co.labour_hours, budget_material = budget_material + co.material_cost, budget_other = budget_other + co.other_cost where project_id = co.project_id;
    update project_change_orders set status = 'approved', customer_approved_by = trim(p_customer_name), approved_at = now() where id = co.id;
  else update project_change_orders set status = 'rejected' where id = co.id; end if;
end $$;


ALTER FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_record_attachments"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  delete from public.record_attachments a
  where a.company_id = old.company_id and a.module = tg_argv[0] and a.record_id = old.id;
  return old;
end $$;


ALTER FUNCTION "public"."delete_record_attachments"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."dismiss_alert"("p_alert" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_bucket text;
begin
  select a.bucket into v_bucket from public.alerts a where a.id = p_alert;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;
  insert into public.alert_member_state as s (alert_id, user_id, dismissed_bucket)
  values (p_alert, auth.uid(), v_bucket)
  on conflict (alert_id, user_id) do update set dismissed_bucket = excluded.dismissed_bucket, updated_at = now();
end $$;


ALTER FUNCTION "public"."dismiss_alert"("p_alert" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); e estimate_headers; nid uuid;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = cid;
  if not found then raise exception 'estimate not found'; end if;
  insert into estimate_headers(company_id, customer_id, estimate_number, title, scope, tax_pct, tax2_pct, status, labour_factor, contingency_pct, overhead_pct, inclusions, exclusions)
  values (cid, e.customer_id, public.next_number(cid,'estimate','EST'), e.title || ' (revised)', e.scope, e.tax_pct, e.tax2_pct, 'draft', e.labour_factor, e.contingency_pct, e.overhead_pct, e.inclusions, e.exclusions)
  returning id into nid;
  insert into estimate_lines(company_id, estimate_id, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional)
  select cid, nid, position, item_type, description, quantity, unit, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional from estimate_lines where estimate_id = p_estimate;
  return nid;
end $$;


ALTER FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."estimate_line_calc"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare par record;
begin
  if tg_op = 'DELETE' then
    select company_id, status into par from estimate_headers where id = old.estimate_id;
    if par.status is not null and par.status <> 'draft' then raise exception 'estimate is % and locked', par.status; end if;
    return old;
  end if;
  select company_id, status into par from estimate_headers where id = new.estimate_id;
  if par.company_id is null then raise exception 'estimate not found'; end if;
  if par.status <> 'draft' then raise exception 'estimate is % and locked', par.status; end if;
  new.company_id := par.company_id;
  new.item_type  := coalesce(new.item_type, 'material');
  if new.item_type not in ('labour','material','equipment','subcontract','other') then
    raise exception 'item_type must be labour, material, equipment, subcontract or other'; end if;
  new.total := round(coalesce(new.quantity,0) * coalesce(new.unit_cost,0) * (1 + coalesce(new.markup,0)/100), 2);
  return new;
end $$;


ALTER FUNCTION "public"."estimate_line_calc"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare t record; co companies; m numeric;
begin
  select * into co from companies where id = public.current_company_id();
  select * into t from public.estimate_totals(p_estimate);
  if co.approval_threshold > 0 and t.total >= co.approval_threshold then return true; end if;
  if co.approval_below_margin and t.subtotal > 0 then
    m := (t.subtotal - t.cost) / t.subtotal * 100; if m < co.target_margin_pct then return true; end if;
  end if;
  return false;
end $$;


ALTER FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."estimate_totals"("p_estimate" "uuid") RETURNS TABLE("cost" numeric, "lines_total" numeric, "contingency" numeric, "overhead" numeric, "subtotal" numeric, "tax" numeric, "total" numeric, "optional_total" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with x as (
    select h.contingency_pct c, h.overhead_pct o, (h.tax_pct + h.tax2_pct) t,
           coalesce(sum(l.quantity*l.unit_cost) filter (where not l.is_optional),0)::numeric cost,
           coalesce(sum(l.total) filter (where not l.is_optional),0)::numeric lt,
           coalesce(sum(l.total) filter (where l.is_optional),0)::numeric opt
    from estimate_headers h left join estimate_lines l on l.estimate_id = h.id where h.id = p_estimate group by h.id),
  y as (select *, round(lt*c/100,2) cont from x),
  z as (select *, round((lt+cont)*o/100,2) oh from y),
  w as (select *, (lt+cont+oh) sub from z)
  select cost, lt, cont, oh, sub, round(sub*t/100,2), round(sub*(1+t/100),2), opt from w $$;


ALTER FUNCTION "public"."estimate_totals"("p_estimate" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); prj projects; r record; poid uuid; n int := 0;
begin
  select * into prj from projects where id = p_project and company_id = cid; if not found then raise exception 'project not found'; end if;
  delete from purchase_orders where project_id = p_project and status = 'draft';
  for r in select coalesce(nullif(m.supplier,''), 'Unassigned') sup from proposal_lines l left join material_catalog m on m.id = l.material_id
           where l.proposal_id = prj.proposal_id and l.item_type = 'material' and (not l.is_optional or l.selected) group by 1 order by 1 loop
    insert into purchase_orders(company_id, project_id, po_number, supplier) values (cid, p_project, public.next_number(cid,'po','PO'), r.sup) returning id into poid;
    insert into purchase_order_lines(company_id, po_id, material_id, description, unit, quantity, unit_cost)
    select cid, poid, l.material_id, l.description, l.unit, round(sum(l.quantity), 3), max(l.unit_cost)
    from proposal_lines l left join material_catalog m on m.id = l.material_id
    where l.proposal_id = prj.proposal_id and l.item_type = 'material' and (not l.is_optional or l.selected) and coalesce(nullif(m.supplier,''), 'Unassigned') = r.sup
    group by l.material_id, l.description, l.unit;
    n := n + 1;
  end loop;
  return n;
end $$;


ALTER FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_invoice_payment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_invoice record;
  v_paid numeric;
  v_left numeric;
begin
  if tg_op = 'UPDATE' then
    -- Clearing who recorded it, when their login is deleted, is the only change the database itself makes
    if (to_jsonb(new) - 'created_by'::text) is distinct from (to_jsonb(old) - 'created_by'::text) then
      raise exception 'A recorded payment cannot be changed. Delete it and record it again.' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- The same people as invoice_payments_insert. The service role is trusted, as everywhere else.
  if auth.uid() is not null then
    if new.company_id is distinct from public.user_company_id() or public.user_rank() < 4 or not public.company_can_write() then
      raise exception 'You do not have permission to do that.' using errcode = '42501';
    end if;
    -- When it was recorded, for the bookkeeper: not something the client sends
    new.created_at := now();
  end if;

  -- The lock makes two payments recorded at once take turns, so they can't both take what is left.
  -- Only an invoice of the payment's own company is looked at, or locked.
  select i.status, i.total into v_invoice from public.invoices i
  where i.id = new.invoice_id and i.company_id = new.company_id
  for update;
  if not found then
    raise exception 'That invoice could not be found.' using errcode = '22023';
  elsif v_invoice.status = 'Draft' then
    raise exception 'Mark this invoice as sent before recording a payment on it.' using errcode = 'P0001';
  elsif v_invoice.status not in ('Sent', 'Overdue', 'Paid') then
    raise exception 'This invoice is void, so it takes no payments.' using errcode = 'P0001';
  elsif v_invoice.total is null or not public.is_finite_number(v_invoice.total) then
    raise exception 'This invoice has no total to pay against.' using errcode = 'P0001';
  end if;

  if new.amount is null or not public.is_finite_number(new.amount) or new.amount <= 0 then
    raise exception 'Enter an amount above zero.' using errcode = '22023';
  end if;
  -- Money that came in has a date that has come. A day ahead of the server's date allows for time zones.
  if new.paid_on is null or not isfinite(new.paid_on) or new.paid_on < date '2000-01-01' then
    raise exception 'Enter the date the payment came in.' using errcode = '22023';
  elsif new.paid_on > current_date + 1 then
    raise exception 'A payment cannot be dated in the future. Enter the date it came in.' using errcode = '22023';
  end if;

  -- To the cent: the payments on an invoice never add up to more than its total. A row recorded earlier
  -- in the same statement is counted too, so a batch can't get past this either.
  select coalesce(sum(p.amount), 0) into v_paid from public.invoice_payments p where p.invoice_id = new.invoice_id;
  v_left := v_invoice.total - v_paid;
  if v_left <= 0 then
    raise exception 'Nothing is left to pay on this invoice.' using errcode = 'P0001';
  elsif new.amount > v_left then
    raise exception 'That is more than is left to pay: $% of this $% invoice is paid, so $% is left.',
      to_char(v_paid, 'FM999999999990.00'), to_char(v_invoice.total, 'FM999999999990.00'), to_char(v_left, 'FM999999999990.00')
      using errcode = 'P0001';
  end if;

  new.reference := nullif(public.trim_blank(new.reference), '');
  new.note := nullif(public.trim_blank(new.note), '');
  return new;
end $_$;


ALTER FUNCTION "public"."guard_invoice_payment"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_invoice_with_payments"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
  v_paid numeric;
  v_last date;
begin
  -- The service role (the overdue job, tests that set up data) is trusted with what it sets, as in guard_invoice
  if auth.uid() is null then return new; end if;
  select count(*), coalesce(sum(p.amount), 0), max(p.paid_on) into v_count, v_paid, v_last
  from public.invoice_payments p where p.invoice_id = new.id;
  if v_count = 0 then return new; end if;

  if new.status is distinct from old.status and new.status in ('Draft', 'Void') then
    raise exception 'This invoice has payments recorded. Delete them first, then %.',
      case when new.status = 'Draft' then 'set it back to Draft' else 'void it' end using errcode = 'P0001';
  end if;
  if v_paid >= coalesce(new.total, 0) then
    if old.status = 'Paid' and new.status is distinct from 'Paid' then
      raise exception 'The payments recorded on this invoice add up to its total. Delete one of them to reopen it.' using errcode = 'P0001';
    end if;
    if new.status = 'Paid' then
      new.paid_at := v_last;
    end if;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."guard_invoice_with_payments"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_record_attachment"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if (select count(*) from public.record_attachments a
      where a.company_id = new.company_id and a.module = new.module and a.record_id = new.record_id) >= 100 then
    raise exception 'A record can have up to 100 files. Delete some before adding more.' using errcode = 'P0001';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."guard_record_attachment"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_company_role"("roles" "text"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(public.current_company_role() = any(roles), false) $$;


ALTER FUNCTION "public"."has_company_role"("roles" "text"[]) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."alerts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "rule_key" "text" NOT NULL,
    "module" "text" NOT NULL,
    "record_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "severity" "text" NOT NULL,
    "min_rank" integer NOT NULL,
    "bucket" "text" NOT NULL,
    "due_on" "date",
    "immediate" boolean DEFAULT false NOT NULL,
    "emailed_at" timestamp with time zone,
    "no_email_reason" "text",
    "bucket_changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "alerts_min_rank_check" CHECK ((("min_rank" >= 1) AND ("min_rank" <= 5))),
    CONSTRAINT "alerts_severity_check" CHECK (("severity" = ANY (ARRAY['critical'::"text", 'warning'::"text", 'info'::"text"])))
);


ALTER TABLE "public"."alerts" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_alerts"("p_today" "date", "p_limit" integer DEFAULT 100) RETURNS SETOF "public"."alerts"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select a.* from public.alerts a
  left join public.alert_member_state s on s.alert_id = a.id and s.user_id = auth.uid()
  where a.resolved_at is null
    and s.dismissed_bucket is distinct from a.bucket
    and (s.snoozed_until is null or s.snoozed_until <= p_today)
  order by case a.severity when 'critical' then 0 when 'warning' then 1 else 2 end, a.due_on nulls last, a.created_at desc, a.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
$$;


ALTER FUNCTION "public"."list_my_alerts"("p_today" "date", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_group_optional"("p_estimate" "uuid", "p_group" "text", "p_optional" boolean) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare n int; e estimate_headers;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = public.current_company_id();
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  update estimate_lines set is_optional = p_optional where estimate_id = p_estimate and group_label = p_group;
  get diagnostics n = row_count; return n;
end $$;


ALTER FUNCTION "public"."mark_group_optional"("p_estimate" "uuid", "p_group" "text", "p_optional" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."material_price_book_skip_orphans"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.company_id is null then return null; end if;
  return new;
end $$;


ALTER FUNCTION "public"."material_price_book_skip_orphans"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_alert_summary"("p_today" "date") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'total', count(*),
    'critical', count(*) filter (where a.severity = 'critical'),
    'warning', count(*) filter (where a.severity = 'warning'),
    'info', count(*) filter (where a.severity = 'info'),
    'last_checked', (select st.last_run_at from public.automation_company_state st where st.company_id = public.user_company_id())
  )
  from public.alerts a
  left join public.alert_member_state s on s.alert_id = a.id and s.user_id = auth.uid()
  where a.resolved_at is null
    and s.dismissed_bucket is distinct from a.bucket
    and (s.snoozed_until is null or s.snoozed_until <= p_today)
$$;


ALTER FUNCTION "public"."my_alert_summary"("p_today" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare n int;
begin
  if cid is distinct from public.current_company_id() then raise exception 'company mismatch'; end if;
  insert into doc_counters(company_id, kind, last_value) values (cid, k, 1)
  on conflict (company_id, kind) do update set last_value = doc_counters.last_value + 1
  returning last_value into n;
  return prefix || '-' || lpad(n::text, 5, '0');
end $$;


ALTER FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_company"() RETURNS TABLE("company_name" "text", "address" "text", "phone" "text", "email" "text", "licence_no" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select c.company_name, c.address, c.phone, c.email, c.licence_no from companies c where c.id = public.current_company_id() $$;


ALTER FUNCTION "public"."portal_company"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_company_name"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select company_name from companies where id = public.current_company_id() $$;


ALTER FUNCTION "public"."portal_company_name"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_share public.proposal_shares%rowtype;
  v_status text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'This link is not valid.' using errcode = 'P0002';
  end if;
  if p_decision is null or p_decision not in ('accepted', 'declined') then
    raise exception 'Choose accept or decline.' using errcode = '22023';
  end if;
  -- Attempts are limited by the server before it calls this, not here: a refusal rolls back,
  -- and would take its own count with it.
  -- Locked, so two answers sent at once can't both land
  select * into v_share from public.proposal_shares s where s.token_hash = p_token_hash for update;
  if not found then
    raise exception 'This link is not valid.' using errcode = 'P0002';
  end if;
  select p.status into v_status from public.proposals p where p.id = v_share.proposal_id for update;
  if v_share.decision is not null then
    raise exception 'This proposal has already been answered.' using errcode = 'P0001';
  end if;
  if public.proposal_share_state(v_share, v_status) <> 'open' then
    raise exception 'This link is no longer open. Contact the company for a new one.' using errcode = 'P0001';
  end if;
  if p_decision = 'accepted' then
    if char_length(v_name) not between 1 and 200 then
      raise exception 'Enter the name of the person signing.' using errcode = '22023';
    end if;
    if p_signature is null or char_length(p_signature) > 300000 or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then
      raise exception 'Draw a signature first.' using errcode = '22023';
    end if;
  elsif char_length(v_name) > 200 or char_length(coalesce(p_reason, '')) > 2000 then
    raise exception 'That is too long.' using errcode = '22023';
  end if;

  update public.proposals set status = case p_decision when 'accepted' then 'Accepted' else 'Declined' end where id = v_share.proposal_id;
  update public.proposal_shares set
    decided_at = now(),
    decision = p_decision,
    signer_name = nullif(v_name, ''),
    signature = case when p_decision = 'accepted' then p_signature end,
    decline_reason = case when p_decision = 'declined' then nullif(btrim(coalesce(p_reason, '')), '') end,
    decided_ip = left(p_ip, 100),
    decided_agent = left(p_agent, 500)
  where id = v_share.id;
  return p_decision;
end $_$;


ALTER FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") RETURNS TABLE("id" "uuid", "description" "text", "quantity" numeric, "unit" "text", "total" numeric, "group_label" "text", "is_optional" boolean, "selected" boolean, "is_adder" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select l.id, l.description, l.quantity, l.unit, l.total, l.group_label, l.is_optional, l.selected, l.is_adder
  from proposal_lines l join proposal_headers h on h.id = l.proposal_id
  where l.proposal_id = p_proposal and h.company_id = public.current_company_id()
    and public.current_company_role() = 'client' and h.customer_id = public.current_customer_id()
    and h.status in ('sent','accepted','declined','expired') order by l.position $$;


ALTER FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_view"("p_token_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_share public.proposal_shares%rowtype;
  v_proposal public.proposals%rowtype;
  v_company public.companies%rowtype;
  v_estimate public.estimates%rowtype;
  v_state text;
  v_view jsonb;
  v_before_tax numeric;
  v_tax numeric;
  v_total numeric;
  v_lines jsonb;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
  if not found then return null; end if;
  select * into v_proposal from public.proposals p where p.id = v_share.proposal_id;
  select * into v_company from public.companies c where c.id = v_share.company_id;
  v_state := public.proposal_share_state(v_share, v_proposal.status);
  if v_state = 'closed' then
    return jsonb_build_object('state', 'closed', 'company', jsonb_build_object('name', v_company.name, 'phone', v_company.phone, 'email', v_company.email));
  end if;
  if v_share.first_viewed_at is null then
    update public.proposal_shares set first_viewed_at = now() where id = v_share.id;
  end if;
  -- The estimate behind the proposal, if it has one, and only from the proposal's own company
  if v_proposal.estimate_id is not null then
    select * into v_estimate from public.estimates e where e.id = v_proposal.estimate_id and e.company_id = v_share.company_id;
  end if;

  v_view := jsonb_build_object(
    'state', v_state,
    'company', jsonb_build_object('name', v_company.name, 'contact', v_company.contact, 'phone', v_company.phone, 'email', v_company.email, 'address', v_company.address, 'tax_number', v_company.tax_number),
    'proposal', jsonb_build_object(
      'title', v_proposal.title,
      'client_name', v_proposal.client_name,
      'client_address', v_estimate.client_address,
      'scope_of_work', v_proposal.scope_of_work,
      'terms', coalesce(nullif(v_proposal.terms, ''), v_company.default_terms),
      'total_amount', v_proposal.total_amount,
      'valid_until', v_proposal.valid_until,
      'created_on', v_proposal.created_at::date),
    'expires_at', v_share.expires_at,
    'decided_at', v_share.decided_at,
    'signer_name', v_share.signer_name);
  -- Typed by hand, with no estimate behind it: the total alone, as before
  if v_estimate.id is null then return v_view; end if;

  select t.before_tax, t.tax, t.total into v_before_tax, v_tax, v_total
  from public.estimate_totals(v_estimate.id, v_estimate.labour_rate, v_estimate.markup_percentage, v_estimate.tax_percentage) t;

  with costed as (
    -- Each line's cost as estimateTotals has it: material rounded to the cent, plus hours at the rate
    select row_number() over (order by i.sort, i.id) as idx, i.description, i.quantity, i.unit,
           round(i.quantity * i.material_unit_cost, 2)::double precision
             + ((i.quantity::double precision * i.labour_hours_per_unit::double precision) * coalesce(v_estimate.labour_rate, 0)::double precision) as cost
    from public.estimate_items i
    where i.estimate_id = v_estimate.id
  ), totalled as (
    -- Added up in line order, as the TypeScript does
    select sum(costed.cost order by costed.idx) as cost, round(v_before_tax * 100)::bigint as target_cents from costed
  ), portioned as (
    -- Nothing to share out when nothing costs anything: every line is zero
    select costed.idx, costed.description, costed.quantity, costed.unit,
           case when totalled.cost > 0 then (costed.cost / totalled.cost) * totalled.target_cents::double precision else 0 end as portion,
           case when totalled.cost > 0 then totalled.target_cents else 0 end as target_cents
    from costed cross join totalled
  ), floored as (
    select portioned.*, floor(portioned.portion)::bigint as share_cents, portioned.portion - floor(portioned.portion) as lost from portioned
  ), ranked as (
    select floored.*,
           row_number() over (order by floored.lost desc, floored.idx) as place,
           floored.target_cents - sum(floored.share_cents) over () as leftover
    from floored
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'description', ranked.description,
           'quantity', ranked.quantity,
           'unit', ranked.unit,
           'amount', round((ranked.share_cents + case when ranked.place <= ranked.leftover then 1 else 0 end) / 100.0, 2))
         order by ranked.idx), '[]'::jsonb)
  into v_lines
  from ranked;

  return v_view || jsonb_build_object(
    'lines', v_lines,
    'totals', jsonb_build_object('subtotal', v_before_tax, 'tax_percentage', coalesce(v_estimate.tax_percentage, 0), 'tax', v_tax, 'total', v_total));
end $_$;


ALTER FUNCTION "public"."portal_view"("p_token_hash" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposal_shares" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "proposal_id" "uuid" NOT NULL,
    "token_hash" "text" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "revoked_at" timestamp with time zone,
    "first_viewed_at" timestamp with time zone,
    "decided_at" timestamp with time zone,
    "decision" "text",
    "signer_name" "text",
    "signature" "text",
    "decline_reason" "text",
    "decided_ip" "text",
    "decided_agent" "text",
    CONSTRAINT "proposal_shares_check" CHECK ((("decided_at" IS NULL) = ("decision" IS NULL))),
    CONSTRAINT "proposal_shares_decided_agent_check" CHECK (("char_length"("decided_agent") <= 500)),
    CONSTRAINT "proposal_shares_decided_ip_check" CHECK (("char_length"("decided_ip") <= 100)),
    CONSTRAINT "proposal_shares_decision_check" CHECK (("decision" = ANY (ARRAY['accepted'::"text", 'declined'::"text"]))),
    CONSTRAINT "proposal_shares_decline_reason_check" CHECK (("char_length"("decline_reason") <= 2000)),
    CONSTRAINT "proposal_shares_signature_check" CHECK (("char_length"("signature") <= 300000)),
    CONSTRAINT "proposal_shares_signer_name_check" CHECK (("char_length"("signer_name") <= 200)),
    CONSTRAINT "proposal_shares_token_hash_check" CHECK (("token_hash" ~ '^[0-9a-f]{64}$'::"text"))
);


ALTER TABLE "public"."proposal_shares" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposal_share_state"("s" "public"."proposal_shares", "p_status" "text") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select case
    when s.decision is not null then s.decision
    when s.revoked_at is not null or s.expires_at <= now() or p_status <> 'Sent' then 'closed'
    else 'open'
  end
$$;


ALTER FUNCTION "public"."proposal_share_state"("s" "public"."proposal_shares", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_company_billing"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    new.subscription_plan := old.subscription_plan;
    new.subscription_status := old.subscription_status;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.current_period_end := old.current_period_end;
    new.trial_ends_at := old.trial_ends_at;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."protect_company_billing"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalc_job_costing"("p_project" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare cid uuid;
begin
  select company_id into cid from projects where id = p_project;
  if cid is null then return; end if;
  insert into job_costing(company_id, project_id) values (cid, p_project) on conflict (project_id) do nothing;
  update job_costing set
    actual_hours    = coalesce((select sum(coalesce(regular_hours,0)+coalesce(overtime_hours,0)) from timecards where project_id = p_project and status = 'approved'),0),
    actual_labour   = coalesce((select sum(total_cost) from timecards where project_id = p_project and status = 'approved'),0),
    actual_material = coalesce((select sum(amount) from project_expenses where project_id = p_project and category = 'material'),0),
    actual_other    = coalesce((select sum(amount) from project_expenses where project_id = p_project and category <> 'material'),0)
  where project_id = p_project;
end $$;


ALTER FUNCTION "public"."recalc_job_costing"("p_project" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalc_proposal"("p" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare h proposal_headers; base numeric; cont numeric; oh numeric; sub numeric; tx numeric;
begin
  select * into h from proposal_headers where id = p and company_id = public.current_company_id();
  if not found then raise exception 'proposal not found'; end if;
  select coalesce(sum(total) filter (where not is_adder and (not is_optional or selected)), 0) into base from proposal_lines where proposal_id = p;
  cont := round(base * h.contingency_pct / 100, 2); oh := round((base + cont) * h.overhead_pct / 100, 2);
  update proposal_lines set total = cont where proposal_id = p and is_adder and group_label = 'Contingency';
  update proposal_lines set total = oh   where proposal_id = p and is_adder and group_label = 'Overhead and profit';
  sub := base + cont + oh; tx := round(sub * (h.tax_pct + h.tax2_pct) / 100, 2);
  update proposal_headers set subtotal = sub, tax = tx, total = sub + tx where id = p;
end $$;


ALTER FUNCTION "public"."recalc_proposal"("p" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."receive_purchase_order"("p_po" "uuid") RETURNS numeric
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare po purchase_orders; amt numeric;
begin
  select * into po from purchase_orders where id = p_po and company_id = public.current_company_id() for update;
  if not found then raise exception 'purchase order not found'; end if;
  if po.status in ('received','cancelled') then raise exception 'purchase order is % already', po.status; end if;
  select coalesce(sum(quantity * unit_cost), 0) into amt from purchase_order_lines where po_id = po.id;
  update purchase_orders set status = 'received', received_at = now() where id = po.id;
  if po.project_id is not null then
    insert into project_expenses(company_id, project_id, category, description, vendor, amount) values (po.company_id, po.project_id, 'material', 'Received ' || po.po_number, po.supplier, round(amt, 2));
  end if;
  return round(amt, 2);
end $$;


ALTER FUNCTION "public"."receive_purchase_order"("p_po" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  update proposal_headers set outcome_reason = p_reason, outcome_notes = p_notes where id = p_proposal and company_id = public.current_company_id();
  if not found then raise exception 'proposal not found'; end if;
end $$;


ALTER FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare e estimate_headers; n int;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = public.current_company_id();
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  with u as (update estimate_lines l set unit_cost = m.unit_cost
             from material_catalog m where l.estimate_id = p_estimate and l.material_id = m.id and l.item_type = 'material' and l.unit_cost is distinct from m.unit_cost
             returning 1) select count(*) into n from u;
  return n;
end $$;


ALTER FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  update estimate_headers set approval_status = 'pending', approval_note = null
   where id = p_estimate and company_id = public.current_company_id() and status = 'draft';
  if not found then raise exception 'estimate not found or locked'; end if;
end $$;


ALTER FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not public.has_company_role(array['owner','admin']) then raise exception 'forbidden: only owners and admins can approve'; end if;
  update estimate_headers set approval_status = case when p_approve then 'approved' else 'rejected' end, approval_note = p_note, approved_by = auth.uid()
   where id = p_estimate and company_id = public.current_company_id() and approval_status = 'pending';
  if not found then raise exception 'estimate is not awaiting approval'; end if;
end $$;


ALTER FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare tc timecards; rate numeric; mult numeric; cls text; r text := public.current_company_role();
begin
  if r is null or r not in ('owner','admin','project_manager','foreman') then raise exception 'forbidden'; end if;
  select * into tc from timecards where id = p_timecard and company_id = public.current_company_id() for update;
  if not found then raise exception 'timecard not found'; end if;
  if tc.status <> 'submitted' then raise exception 'timecard not awaiting review (is %)', tc.status; end if;
  if tc.user_id = auth.uid() and r not in ('owner','admin') then raise exception 'you cannot approve your own timecard'; end if;
  if not p_approve then
    update timecards set status = 'rejected', approved_by = null, approved_at = now() where id = tc.id;   -- approved_by stays null so the worker can fix and resubmit
    return;
  end if;
  select labour_classification into cls from company_users where user_id = tc.user_id and company_id = tc.company_id;
  select hourly_rate + coalesce(burden_rate,0) into rate from labour_rates where company_id = tc.company_id and classification = cls limit 1;
  if rate is null then raise exception 'no labour rate found for this employee - set their classification and add it to labour rates'; end if;
  select overtime_multiplier into mult from companies where id = tc.company_id;
  update timecards set status = 'approved', approved_by = auth.uid(), approved_at = now(), hourly_cost = rate,
     total_cost = round(coalesce(regular_hours,0)*rate + coalesce(overtime_hours,0)*rate*coalesce(mult,1.5), 2)
   where id = tc.id;
  perform public.recalc_job_costing(tc.project_id);
end $$;


ALTER FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
begin
  if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
    raise exception 'You do not have permission to change this proposal.' using errcode = '42501';
  end if;
  update public.proposal_shares set revoked_at = now()
  where proposal_id = p_proposal and company_id = public.user_company_id() and revoked_at is null and decided_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;


ALTER FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."role_rank"("r" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case r
    when 'owner' then 5
    when 'admin' then 4
    when 'project_manager' then 3
    when 'foreman' then 2
    when 'electrician' then 1
    else 0
  end
$$;


ALTER FUNCTION "public"."role_rank"("r" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); e estimate_headers; tid uuid;
begin
  select * into e from estimate_headers where id = p_estimate and company_id = cid; if not found then raise exception 'estimate not found'; end if;
  if coalesce(trim(p_name),'') = '' then raise exception 'template name is required'; end if;
  insert into estimate_templates(company_id, name, description, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions)
  values (cid, trim(p_name), e.title, e.labour_factor, e.contingency_pct, e.overhead_pct, e.tax_pct, e.tax2_pct, e.inclusions, e.exclusions) returning id into tid;
  insert into estimate_template_lines(company_id, template_id, position, item_type, description, unit, quantity, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional)
  select cid, tid, position, item_type, description, unit, quantity, unit_cost, markup, group_label, assembly_id, material_id, labour_hours, is_optional from estimate_lines where estimate_id = p_estimate;
  return tid;
end $$;


ALTER FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seed_starter_library"() RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare cid uuid := public.current_company_id(); a uuid; m record;
  mid_emt uuid; mid_conn uuid; mid_coup uuid; mid_strap uuid; mid_box uuid; mid_ring uuid; mid_rec uuid; mid_plate uuid;
  mid_c12 uuid; mid_c14 uuid; mid_nut uuid; mid_pot uuid; mid_sw uuid; mid_cstrap uuid;
begin
  if cid is null then raise exception 'no company for this user'; end if;
  if exists (select 1 from assemblies where company_id = cid) then return 'Library already has assemblies - nothing added'; end if;
  insert into material_catalog(company_id, sku, description, category, unit, unit_cost, supplier) values
    (cid,'EMT-075','3/4" EMT conduit','Conduit','ft',1.10,'Sample'),
    (cid,'EMT-075-CON','3/4" EMT set-screw connector','Conduit','ea',0.85,'Sample'),
    (cid,'EMT-075-CPL','3/4" EMT set-screw coupling','Conduit','ea',0.80,'Sample'),
    (cid,'STR-075','3/4" one-hole EMT strap','Conduit','ea',0.30,'Sample'),
    (cid,'BOX-4S','4" square box, 2-1/8" deep','Boxes','ea',3.50,'Sample'),
    (cid,'RING-4S1','4" square 1-gang plaster ring','Boxes','ea',1.80,'Sample'),
    (cid,'REC-15','Duplex receptacle 15A','Devices','ea',2.25,'Sample'),
    (cid,'PLT-1G','Device plate, 1-gang','Devices','ea',0.60,'Sample'),
    (cid,'SW-15','Single-pole switch 15A','Devices','ea',2.50,'Sample'),
    (cid,'NMD-12-2','12/2 NMD90 cable','Wire','ft',0.85,'Sample'),
    (cid,'NMD-14-2','14/2 NMD90 cable','Wire','ft',0.55,'Sample'),
    (cid,'WC-YEL','Wire connector','Wire','ea',0.15,'Sample'),
    (cid,'CSTR-NM','NMD cable strap','Wire','ea',0.12,'Sample'),
    (cid,'LED-POT6','6" LED pot light','Lighting','ea',14.00,'Sample');
  select id into mid_emt from material_catalog where company_id=cid and sku='EMT-075';
  select id into mid_conn from material_catalog where company_id=cid and sku='EMT-075-CON';
  select id into mid_coup from material_catalog where company_id=cid and sku='EMT-075-CPL';
  select id into mid_strap from material_catalog where company_id=cid and sku='STR-075';
  select id into mid_box from material_catalog where company_id=cid and sku='BOX-4S';
  select id into mid_ring from material_catalog where company_id=cid and sku='RING-4S1';
  select id into mid_rec from material_catalog where company_id=cid and sku='REC-15';
  select id into mid_plate from material_catalog where company_id=cid and sku='PLT-1G';
  select id into mid_sw from material_catalog where company_id=cid and sku='SW-15';
  select id into mid_c12 from material_catalog where company_id=cid and sku='NMD-12-2';
  select id into mid_c14 from material_catalog where company_id=cid and sku='NMD-14-2';
  select id into mid_nut from material_catalog where company_id=cid and sku='WC-YEL';
  select id into mid_pot from material_catalog where company_id=cid and sku='LED-POT6';
  select id into mid_cstrap from material_catalog where company_id=cid and sku='CSTR-NM';

  -- 1. 100 ft of 3/4" EMT with 4 bends
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'3/4" EMT run with 4 bends','Conduit','per 100 ft','Sample: 100 ft run, 2 connectors, 9 couplings, straps every 3 ft, 4 field bends. Replace labour hours with your own productivity.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_emt,100,5,'ft'),(cid,a,2,'material',mid_conn,2,0,'ea'),(cid,a,3,'material',mid_coup,9,0,'ea'),(cid,a,4,'material',mid_strap,34,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values
    (cid,a,5,'labour','Install conduit and fittings',8.0),(cid,a,6,'labour','4 bends at 0.15 hr',0.6);
  -- 2. Duplex receptacle complete
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'Duplex receptacle 15A, 12/2 NMD90, complete','Devices','each','Sample: device, plate, box, 25 ft of cable, connectors, straps.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_rec,1,0,'ea'),(cid,a,2,'material',mid_plate,1,0,'ea'),(cid,a,3,'material',mid_box,1,0,'ea'),(cid,a,4,'material',mid_ring,1,0,'ea'),
    (cid,a,5,'material',mid_c12,25,10,'ft'),(cid,a,6,'material',mid_nut,3,0,'ea'),(cid,a,7,'material',mid_cstrap,3,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values (cid,a,8,'labour','Rough-in and finish receptacle',0.6);
  -- 3. Single-pole switch complete
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'Single-pole switch 15A, 14/2 NMD90, complete','Devices','each','Sample values.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_sw,1,0,'ea'),(cid,a,2,'material',mid_plate,1,0,'ea'),(cid,a,3,'material',mid_box,1,0,'ea'),(cid,a,4,'material',mid_ring,1,0,'ea'),
    (cid,a,5,'material',mid_c14,20,10,'ft'),(cid,a,6,'material',mid_nut,3,0,'ea'),(cid,a,7,'material',mid_cstrap,3,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values (cid,a,8,'labour','Rough-in and finish switch',0.5);
  -- 4. LED pot light
  insert into assemblies(company_id,name,category,unit_label,notes) values (cid,'6" LED pot light, installed','Lighting','each','Sample values.') returning id into a;
  insert into assembly_items(company_id,assembly_id,position,item_type,material_id,qty_per_unit,waste_pct,unit) values
    (cid,a,1,'material',mid_pot,1,0,'ea'),(cid,a,2,'material',mid_c14,20,10,'ft'),(cid,a,3,'material',mid_nut,3,0,'ea'),(cid,a,4,'material',mid_cstrap,3,0,'ea');
  insert into assembly_items(company_id,assembly_id,position,item_type,description,hours_per_unit) values (cid,a,5,'labour','Cut-in and install pot light',0.5);
  return 'Added 14 sample materials and 4 sample assemblies';
end $$;


ALTER FUNCTION "public"."seed_starter_library"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric DEFAULT 10) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare q sub_quotes; e estimate_headers;
begin
  select * into q from sub_quotes where id = p_quote and company_id = public.current_company_id(); if not found then raise exception 'quote not found'; end if;
  select * into e from estimate_headers where id = q.estimate_id; if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  delete from estimate_lines where estimate_id = q.estimate_id and item_type = 'subcontract' and group_label = 'Sub: ' || q.trade;
  update sub_quotes set status = case when id = q.id then 'selected' else 'rejected' end where estimate_id = q.estimate_id and trade = q.trade;
  insert into estimate_lines(company_id, estimate_id, position, item_type, description, unit, quantity, unit_cost, markup, group_label)
  values (q.company_id, q.estimate_id, coalesce((select max(position) + 1 from estimate_lines where estimate_id = q.estimate_id), 0), 'subcontract', q.trade || ' - ' || q.vendor, 'lot', 1, q.amount, p_markup, 'Sub: ' || q.trade);
end $$;


ALTER FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare e estimate_headers;
begin
  if p_factor is null or p_factor < 0.5 or p_factor > 3 then raise exception 'labour factor must be between 0.5 and 3'; end if;
  select * into e from estimate_headers where id = p_estimate and company_id = public.current_company_id();
  if not found then raise exception 'estimate not found'; end if;
  if e.status <> 'draft' then raise exception 'estimate is % and locked', e.status; end if;
  update estimate_headers set labour_factor = p_factor where id = p_estimate;
  update estimate_lines set quantity = round(labour_hours * p_factor, 2) where estimate_id = p_estimate and item_type = 'labour' and labour_hours is not null;
end $$;


ALTER FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare p proposal_headers;
begin
  select * into p from proposal_headers where id = p_proposal for update;
  if not found then raise exception 'proposal not found'; end if;
  if p_status = 'sent'     and p.status <> 'pending'              then raise exception 'proposal is %, cannot mark sent', p.status; end if;
  if p_status in ('accepted','declined') and p.status not in ('pending','sent') then raise exception 'proposal is % already decided', p.status; end if;
  if p_status not in ('sent','accepted','declined','expired') then raise exception 'invalid status'; end if;
  update proposal_headers set status = p_status,
     sent_at = case when p_status = 'sent' then now() else sent_at end,
     decided_at = case when p_status in ('accepted','declined') then now() else decided_at end
   where id = p.id;
  if p_status = 'accepted' then update estimate_headers set status = 'approved' where id = p.estimate_id;
  elsif p_status = 'declined' then update estimate_headers set status = 'rejected' where id = p.estimate_id; end if;
end $$;


ALTER FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  new.company_id := old.company_id;
  if new.created_by is null and old.created_by is not null and pg_trigger_depth() > 1
     and not exists (select 1 from auth.users u where u.id = old.created_by) then
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.updated_at := now();
  new.created_by := old.created_by;
  return new;
end $$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."snooze_alert"("p_alert" "uuid", "p_until" "date") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not exists (select 1 from public.alerts a where a.id = p_alert) then
    raise exception 'Alert not found' using errcode = 'P0002';
  end if;
  insert into public.alert_member_state as s (alert_id, user_id, snoozed_until)
  values (p_alert, auth.uid(), p_until)
  on conflict (alert_id, user_id) do update set snoozed_until = excluded.snoozed_until, updated_at = now();
end $$;


ALTER FUNCTION "public"."snooze_alert"("p_alert" "uuid", "p_until" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."split_hours"("p_total" numeric, "p_cid" "uuid", OUT "reg" numeric, OUT "ot" numeric) RETURNS "record"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare lim numeric;
begin
  select overtime_after_hours into lim from companies where id = p_cid;
  lim := coalesce(lim, 8);
  reg := least(p_total, lim); ot := greatest(p_total - lim, 0);
end $$;


ALTER FUNCTION "public"."split_hours"("p_total" numeric, "p_cid" "uuid", OUT "reg" numeric, OUT "ot" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_timecard"("p_timecard" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  update timecards set status = 'submitted'
   where id = p_timecard and user_id = auth.uid() and status in ('open','rejected')
     and (coalesce(regular_hours,0) + coalesce(overtime_hours,0)) > 0 and (clock_in is null or clock_out is not null);
  if not found then raise exception 'timecard not found, still clocked in, or has no hours'; end if;
end $$;


ALTER FUNCTION "public"."submit_timecard"("p_timecard" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_invoice_payments"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
  v_gone numeric;
  v_invoice record;
  v_paid numeric;
  v_last date;
begin
  if tg_op = 'INSERT' then
    for v_id in select distinct n.invoice_id from n order by 1 loop
      select i.status, i.total, i.paid_at into v_invoice from public.invoices i where i.id = v_id for update;
      continue when not found;
      select coalesce(sum(p.amount), 0), max(p.paid_on) into v_paid, v_last from public.invoice_payments p where p.invoice_id = v_id;
      if v_paid >= v_invoice.total and (v_invoice.status is distinct from 'Paid' or v_invoice.paid_at is distinct from v_last) then
        update public.invoices set status = 'Paid', paid_at = v_last where id = v_id;
      end if;
    end loop;
    return null;
  end if;

  -- Deleting the invoice or the whole company takes its payments with it: nothing is left to keep in step
  if pg_trigger_depth() > 1 then return null; end if;
  for v_id, v_gone in select o.invoice_id, sum(o.amount) from o group by o.invoice_id order by 1 loop
    select i.status, i.total into v_invoice from public.invoices i where i.id = v_id for update;
    continue when not found;
    select coalesce(sum(p.amount), 0) into v_paid from public.invoice_payments p where p.invoice_id = v_id;
    if v_invoice.status = 'Paid' and v_paid < v_invoice.total and v_paid + v_gone >= v_invoice.total then
      update public.invoices set status = 'Sent', paid_at = null where id = v_id;
    end if;
  end loop;
  return null;
end $$;


ALTER FUNCTION "public"."sync_invoice_payments"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."track_material_cost"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.unit_cost is distinct from old.unit_cost then new.previous_cost := old.unit_cost; new.cost_changed_at := now(); end if;
  return new;
end $$;


ALTER FUNCTION "public"."track_material_cost"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."trg_expense_rollup"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.recalc_job_costing(old.project_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform public.recalc_job_costing(new.project_id); end if;
  return coalesce(new, old);
end $$;


ALTER FUNCTION "public"."trg_expense_rollup"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."user_company_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select cu.company_id
  from public.company_users cu
  where cu.user_id = auth.uid()
  limit 1
$$;


ALTER FUNCTION "public"."user_company_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."user_rank"() RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(public.role_rank(cu.role), 0)
  from public.company_users cu
  where cu.user_id = auth.uid()
  limit 1
$$;


ALTER FUNCTION "public"."user_rank"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."void_approval_on_edit"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare eid uuid := coalesce(new.estimate_id, old.estimate_id);
begin
  update estimate_headers set approval_status = 'not_required' where id = eid and approval_status in ('approved','rejected');
  return coalesce(new, old);
end $$;


ALTER FUNCTION "public"."void_approval_on_edit"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ai_generate_proposal" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."ai_generate_proposal" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."alert_member_state" (
    "alert_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "snoozed_until" "date",
    "dismissed_bucket" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."alert_member_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."assemblies" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "name" "text" NOT NULL,
    "category" "text",
    "unit_label" "text" DEFAULT 'each'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "takeoff_divisor" numeric(12,4) DEFAULT 1 NOT NULL
);


ALTER TABLE "public"."assemblies" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."assembly_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "assembly_id" "uuid" NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "item_type" "text" DEFAULT 'material'::"text" NOT NULL,
    "material_id" "uuid",
    "description" "text",
    "unit" "text",
    "qty_per_unit" numeric(12,4) DEFAULT 0 NOT NULL,
    "waste_pct" numeric(6,2) DEFAULT 0 NOT NULL,
    "unit_cost" numeric(12,4),
    "hours_per_unit" numeric(10,4) DEFAULT 0 NOT NULL,
    CONSTRAINT "assembly_items_item_type_check" CHECK (("item_type" = ANY (ARRAY['material'::"text", 'labour'::"text"])))
);


ALTER TABLE "public"."assembly_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."asset-tracking" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."asset-tracking" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."automation_company_state" (
    "company_id" "uuid" NOT NULL,
    "last_run_date" "date" NOT NULL,
    "last_run_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."automation_company_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."automation_rules" (
    "key" "text" NOT NULL,
    "module" "text" NOT NULL,
    "table_name" "text" NOT NULL,
    "grp" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "min_rank" integer NOT NULL,
    "date_column" "text",
    "statuses" "text"[],
    "offsets" integer[],
    "weekly" boolean DEFAULT false NOT NULL,
    "age_days" integer,
    "where_sql" "text",
    "bucket_sql" "text",
    "detail_sql" "text",
    "msg_soon" "text" NOT NULL,
    "msg_past" "text",
    "severity" "text" NOT NULL,
    "immediate" boolean DEFAULT false NOT NULL,
    "on_write" boolean DEFAULT false NOT NULL,
    CONSTRAINT "automation_rules_grp_check" CHECK (("grp" = ANY (ARRAY['Finance'::"text", 'Compliance'::"text", 'Field'::"text", 'Sales'::"text"]))),
    CONSTRAINT "automation_rules_kind_check" CHECK (("kind" = ANY (ARRAY['date'::"text", 'age'::"text", 'condition'::"text"]))),
    CONSTRAINT "automation_rules_min_rank_check" CHECK ((("min_rank" >= 1) AND ("min_rank" <= 5))),
    CONSTRAINT "automation_rules_severity_check" CHECK (("severity" = ANY (ARRAY['critical'::"text", 'warning'::"text", 'info'::"text"])))
);


ALTER TABLE "public"."automation_rules" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cable-testing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."cable-testing" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."change-orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Draft'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "co_number" integer,
    "project" "text",
    "client_name" "text",
    "estimate_id" bigint,
    "reason" "text",
    "scope" "text",
    "material_cost" numeric DEFAULT 0,
    "labour_hours" numeric DEFAULT 0,
    "labour_rate" numeric DEFAULT 0,
    "markup_pct" numeric DEFAULT 0,
    "tax_pct" numeric DEFAULT 0,
    "price" numeric DEFAULT 0,
    "tax" numeric DEFAULT 0,
    "total" numeric DEFAULT 0,
    "approved_by" "text",
    "approval_signature" "text",
    "approved_at" timestamp with time zone,
    "invoice_id" "uuid"
);


ALTER TABLE "public"."change-orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."commissioning" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."commissioning" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."companies" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_name" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "subscription_plan" "text" DEFAULT 'free'::"text",
    "active" boolean DEFAULT true,
    "overtime_multiplier" numeric(4,2) DEFAULT 1.5 NOT NULL,
    "overtime_after_hours" numeric(4,2) DEFAULT 8 NOT NULL,
    "stripe_customer_id" "text",
    "stripe_subscription_id" "text",
    "subscription_status" "text" DEFAULT 'none'::"text",
    "trial_ends_at" timestamp with time zone DEFAULT ("now"() + '14 days'::interval),
    "current_period_end" timestamp with time zone,
    "default_material_markup" numeric(6,2) DEFAULT 15 NOT NULL,
    "default_labour_markup" numeric(6,2) DEFAULT 25 NOT NULL,
    "target_margin_pct" numeric(5,2) DEFAULT 20 NOT NULL,
    "address" "text",
    "phone" "text",
    "email" "text",
    "licence_no" "text",
    "default_terms" "text" DEFAULT 'Payment due within 30 days of invoice. This proposal is valid for 30 days.'::"text",
    "approval_threshold" numeric(14,2) DEFAULT 0 NOT NULL,
    "approval_below_margin" boolean DEFAULT false NOT NULL,
    "province" "text" DEFAULT 'SK'::"text",
    "contact" "text",
    "default_markup" numeric DEFAULT 15,
    "default_tax" numeric DEFAULT 5,
    "default_labour_rate" numeric DEFAULT 0,
    "main_contact" "text",
    "sales_tax" numeric,
    "labour_rate" numeric,
    "proposal_terms" "text",
    "logo_path" "text",
    "name" "text" NOT NULL,
    CONSTRAINT "companies_logo_path_check" CHECK (("logo_path" ~ (('^'::"text" || ("id")::"text") || '/[A-Za-z0-9][A-Za-z0-9_-]{0,99}\.(png|jpg|jpeg)$'::"text"))),
    CONSTRAINT "companies_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 200)))
);


ALTER TABLE "public"."companies" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."company_users" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "labour_classification" "text",
    "user_id" "uuid",
    "company_id" "uuid",
    "role" "text" DEFAULT 'electrician'::"text",
    "customer_id" "uuid"
);


ALTER TABLE "public"."company_users" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."crew-schedule" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."crew-schedule" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."crm" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "clientName" "text",
    "contactPerson" "text",
    "phone" "text",
    "email" "text",
    "projectSite" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "contact_person" "text",
    "created_by" "uuid",
    "project_site" "text"
);


ALTER TABLE "public"."crm" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "name" "text" NOT NULL,
    "contact_name" "text",
    "email" "text",
    "phone" "text",
    "address" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."customers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily-logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "log_date" "date" DEFAULT CURRENT_DATE,
    "project" "text",
    "crew" "text",
    "crew_count" integer DEFAULT 0,
    "hours" numeric DEFAULT 0,
    "weather" "text",
    "work_done" "text",
    "delays" "text",
    "safety_notes" "text",
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "signed_by" "text",
    "signature" "text",
    "signed_at" timestamp with time zone
);


ALTER TABLE "public"."daily-logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."daily_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."defect-liability" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."defect-liability" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."doc_counters" (
    "company_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "last_value" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."doc_counters" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."documents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."documents" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."drawings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."drawings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employees" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."employees" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."equipment" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."equipment" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."equipment-rentals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."equipment-rentals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."estimate_headers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "customer_id" "uuid",
    "estimate_number" "text",
    "status" "text" DEFAULT 'draft'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "title" "text",
    "scope" "text",
    "tax_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "labour_factor" numeric(5,3) DEFAULT 1 NOT NULL,
    "contingency_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "overhead_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "inclusions" "text",
    "exclusions" "text",
    "tax2_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "approval_status" "text" DEFAULT 'not_required'::"text" NOT NULL,
    "approval_note" "text",
    "approved_by" "uuid",
    CONSTRAINT "chk_labour_factor" CHECK ((("labour_factor" >= 0.5) AND ("labour_factor" <= (3)::numeric)))
);


ALTER TABLE "public"."estimate_headers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."estimate_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "estimate_id" bigint NOT NULL,
    "description" "text",
    "quantity" numeric DEFAULT 1,
    "unit" "text" DEFAULT 'ea'::"text",
    "material_unit_cost" numeric DEFAULT 0,
    "labour_hours_per_unit" numeric DEFAULT 0,
    "sort" integer DEFAULT 0,
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."estimate_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."estimate_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid",
    "estimate_id" "uuid",
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "position" integer DEFAULT 0,
    "item_type" "text" DEFAULT 'material'::"text",
    "unit" "text" DEFAULT 'ea'::"text",
    "quantity" numeric DEFAULT 1,
    "unit_cost" numeric DEFAULT 0,
    "markup" numeric DEFAULT 0,
    "total" numeric DEFAULT 0,
    "group_label" "text",
    "assembly_id" "uuid",
    "material_id" "uuid",
    "labour_hours" numeric,
    "is_optional" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."estimate_lines" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."estimate_template_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "template_id" "uuid" NOT NULL,
    "position" integer DEFAULT 0,
    "item_type" "text" NOT NULL,
    "description" "text",
    "unit" "text",
    "quantity" numeric,
    "unit_cost" numeric,
    "markup" numeric,
    "group_label" "text",
    "assembly_id" "uuid",
    "material_id" "uuid",
    "labour_hours" numeric,
    "is_optional" boolean DEFAULT false
);


ALTER TABLE "public"."estimate_template_lines" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."estimate_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "labour_factor" numeric(5,3) DEFAULT 1 NOT NULL,
    "contingency_pct" numeric(6,3) DEFAULT 0,
    "overhead_pct" numeric(6,3) DEFAULT 0,
    "tax_pct" numeric(6,3) DEFAULT 0,
    "tax2_pct" numeric(6,3) DEFAULT 0,
    "inclusions" "text",
    "exclusions" "text",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."estimate_templates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."estimates" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "conduit_spec" "text",
    "conduit_length" numeric,
    "wire_gauge" "text",
    "wire_count" integer,
    "total_material_cost" numeric,
    "estimated_labor_hours" numeric,
    "client_name" "text",
    "job_number" "text",
    "estimated_labor_cost" numeric,
    "total_bid" numeric,
    "risk_notes" "text",
    "projectName" "text",
    "clientName" "text",
    "markupPercentage" numeric,
    "labourRate" numeric DEFAULT 0,
    "taxPercentage" numeric DEFAULT 5,
    "scope" "text",
    "terms" "text",
    "clientAddress" "text",
    "status" "text" DEFAULT 'Draft'::"text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "title" "text",
    "client_id" "uuid",
    "bid_due" "date",
    "created_by" "uuid",
    "notes" "text",
    "client_address" "text",
    "labour_rate" numeric(14,2),
    "markup_percentage" numeric,
    "tax_percentage" numeric,
    "total_amount" numeric(14,2),
    "project_id" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."estimates" OWNER TO "postgres";


ALTER TABLE "public"."estimates" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."estimates_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."field-logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."field-logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."fleet" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."fleet" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."hiring" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."hiring" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inspections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."inspections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."inventory" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."invoice_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "invoice_id" "uuid" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "paid_on" "date" NOT NULL,
    "method" "text" NOT NULL,
    "reference" "text",
    "note" "text",
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "invoice_payments_amount_check" CHECK ((("amount" > (0)::numeric) AND ("amount" <> 'NaN'::numeric))),
    CONSTRAINT "invoice_payments_method_check" CHECK (("method" = ANY (ARRAY['Cheque'::"text", 'EFT'::"text", 'Credit card'::"text", 'Cash'::"text", 'Other'::"text"]))),
    CONSTRAINT "invoice_payments_note_check" CHECK (("char_length"("note") <= 500)),
    CONSTRAINT "invoice_payments_reference_check" CHECK (("char_length"("reference") <= 100))
);


ALTER TABLE "public"."invoice_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."invoices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Draft'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "invoice_number" integer,
    "project" "text",
    "client_name" "text",
    "client_address" "text",
    "issue_date" "date" DEFAULT CURRENT_DATE,
    "due_date" "date",
    "lines" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "tax_pct" numeric DEFAULT 5,
    "holdback_pct" numeric DEFAULT 0,
    "subtotal" numeric DEFAULT 0,
    "tax" numeric DEFAULT 0,
    "holdback" numeric DEFAULT 0,
    "total" numeric DEFAULT 0,
    "paid_at" timestamp with time zone
);


ALTER TABLE "public"."invoices" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."job-costing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "project" "text",
    "category" "text",
    "vendor" "text",
    "amount" numeric DEFAULT 0,
    "cost_date" "date" DEFAULT CURRENT_DATE
);


ALTER TABLE "public"."job-costing" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."job_costing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid",
    "project_id" "uuid",
    "budget_labour" numeric DEFAULT 0,
    "actual_labour" numeric DEFAULT 0,
    "budget_material" numeric DEFAULT 0,
    "actual_material" numeric DEFAULT 0,
    "budget_other" numeric DEFAULT 0,
    "actual_other" numeric DEFAULT 0,
    "budget_hours" numeric DEFAULT 0,
    "actual_hours" numeric DEFAULT 0
);


ALTER TABLE "public"."job_costing" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."projects" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "organization_id" "uuid",
    "name" character varying(255),
    "client_name" character varying(255),
    "status" character varying(50) DEFAULT 'active'::character varying,
    "created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    "title" "text",
    "description" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "customer_id" "uuid",
    "project_number" "text",
    "project_name" "text",
    "proposal_id" "uuid",
    "contract_value" numeric(14,2) DEFAULT 0 NOT NULL,
    "start_date" "date",
    "notes" "text",
    "end_date" "date",
    "created_by" "uuid",
    "client_id" "uuid",
    "site" "text",
    "approved_changes" numeric(14,2),
    "revised_contract" numeric(14,2),
    "approved_days" numeric,
    "revised_end_date" "date",
    "estimate_id" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."projects" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."job_costing_summary" WITH ("security_invoker"='true') AS
 SELECT "jc"."company_id",
    "jc"."project_id",
    "p"."project_number",
    "p"."project_name",
    "p"."contract_value",
    "jc"."budget_hours",
    "jc"."actual_hours",
    "jc"."budget_labour",
    "jc"."actual_labour",
    "jc"."budget_material",
    "jc"."actual_material",
    "jc"."budget_other",
    "jc"."actual_other",
    (("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other") AS "budget_cost",
    (("jc"."actual_labour" + "jc"."actual_material") + "jc"."actual_other") AS "actual_cost",
    ((("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other") - (("jc"."actual_labour" + "jc"."actual_material") + "jc"."actual_other")) AS "cost_variance",
    ("p"."contract_value" - (("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other")) AS "budget_margin",
        CASE
            WHEN ("p"."contract_value" > (0)::numeric) THEN "round"(((("p"."contract_value" - (("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other")) / "p"."contract_value") * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS "budget_margin_pct",
        CASE
            WHEN ((("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other") > (0)::numeric) THEN "round"((((("jc"."actual_labour" + "jc"."actual_material") + "jc"."actual_other") / (("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other")) * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS "budget_used_pct",
        CASE
            WHEN ("jc"."budget_hours" > (0)::numeric) THEN "round"((("jc"."actual_hours" / "jc"."budget_hours") * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS "hours_used_pct",
    ((("jc"."actual_labour" + "jc"."actual_material") + "jc"."actual_other") > (("jc"."budget_labour" + "jc"."budget_material") + "jc"."budget_other")) AS "over_budget"
   FROM ("public"."job_costing" "jc"
     JOIN "public"."projects" "p" ON (("p"."id" = "jc"."project_id")));


ALTER VIEW "public"."job_costing_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."labour_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "classification" "text",
    "hourly_rate" numeric(12,2) DEFAULT 0 NOT NULL,
    "burden_rate" numeric(12,2) DEFAULT 0
);


ALTER TABLE "public"."labour_rates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."leads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "company" "text",
    "email" "text",
    "phone" "text",
    "tier" "text",
    "billing" "text"
);


ALTER TABLE "public"."leads" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."loto-permits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "project" "text",
    "record_date" "date" DEFAULT CURRENT_DATE,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "signatures" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL
);


ALTER TABLE "public"."loto-permits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."maintenance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."maintenance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."material_catalog" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "sku" "text",
    "category" "text",
    "unit" "text" DEFAULT 'ea'::"text",
    "unit_cost" numeric(12,4) DEFAULT 0,
    "supplier" "text",
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "previous_cost" numeric(12,4),
    "cost_changed_at" timestamp with time zone
);


ALTER TABLE "public"."material_catalog" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."material_price_book" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "item_code" "text" NOT NULL,
    "category" "text" DEFAULT ''::"text" NOT NULL,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "unit" "text" DEFAULT 'ea'::"text" NOT NULL,
    "unit_cost" numeric DEFAULT 0.00 NOT NULL,
    "markup_percentage" numeric DEFAULT 15.00 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "labour_hours" numeric,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    CONSTRAINT "material_price_book_item_code_check" CHECK (((("char_length"("item_code") >= 1) AND ("char_length"("item_code") <= 60)) AND ("item_code" = "btrim"("item_code")))),
    CONSTRAINT "material_price_book_labour_hours_check" CHECK ((("labour_hours" IS NULL) OR ("labour_hours" >= (0)::numeric))),
    CONSTRAINT "material_price_book_unit_cost_check" CHECK (("unit_cost" >= (0)::numeric))
);


ALTER TABLE "public"."material_price_book" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."non-conformance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."non-conformance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."organizations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" character varying(255) NOT NULL,
    "created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE "public"."organizations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payables" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."payables" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."productivity_summary" WITH ("security_invoker"='true') AS
 SELECT "jc"."company_id",
    "count"(*) AS "projects",
    "sum"("jc"."budget_hours") AS "budget_hours",
    "sum"("jc"."actual_hours") AS "actual_hours",
    "round"(("sum"("jc"."actual_hours") / NULLIF("sum"("jc"."budget_hours"), (0)::numeric)), 3) AS "factor"
   FROM ("public"."job_costing" "jc"
     JOIN "public"."projects" "p" ON (("p"."id" = "jc"."project_id")))
  WHERE ((("p"."status")::"text" = 'completed'::"text") AND ("jc"."budget_hours" > (0)::numeric) AND ("jc"."actual_hours" > (0)::numeric))
  GROUP BY "jc"."company_id";


ALTER VIEW "public"."productivity_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."progress-billing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."progress-billing" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."project_change_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "project_id" "uuid" NOT NULL,
    "co_number" "text" NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "labour_cost" numeric(14,2) DEFAULT 0 NOT NULL,
    "labour_hours" numeric(10,2) DEFAULT 0 NOT NULL,
    "material_cost" numeric(14,2) DEFAULT 0 NOT NULL,
    "other_cost" numeric(14,2) DEFAULT 0 NOT NULL,
    "price" numeric(14,2) DEFAULT 0 NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "customer_approved_by" "text",
    "approved_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "project_change_orders_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'submitted'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."project_change_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."project_expenses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "project_id" "uuid" NOT NULL,
    "category" "text" DEFAULT 'material'::"text" NOT NULL,
    "description" "text" NOT NULL,
    "vendor" "text",
    "amount" numeric(14,2) NOT NULL,
    "incurred_on" "date" DEFAULT CURRENT_DATE NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "project_expenses_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "project_expenses_category_check" CHECK (("category" = ANY (ARRAY['material'::"text", 'equipment'::"text", 'subcontract'::"text", 'other'::"text"])))
);


ALTER TABLE "public"."project_expenses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposal_headers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "estimate_id" "uuid",
    "proposal_number" "text",
    "status" "text" DEFAULT 'pending'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "customer_id" "uuid",
    "title" "text",
    "scope" "text",
    "terms" "text",
    "subtotal" numeric(14,2) DEFAULT 0,
    "tax" numeric(14,2) DEFAULT 0,
    "total" numeric(14,2) DEFAULT 0,
    "valid_until" "date",
    "sent_at" timestamp with time zone,
    "decided_at" timestamp with time zone,
    "inclusions" "text",
    "exclusions" "text",
    "tax_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "tax2_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "contingency_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "overhead_pct" numeric(6,3) DEFAULT 0 NOT NULL,
    "outcome_reason" "text",
    "outcome_notes" "text",
    "deposit_percentage" numeric DEFAULT 30.0,
    "deposit_paid" boolean DEFAULT false,
    "deposit_stripe_session_id" "text"
);


ALTER TABLE "public"."proposal_headers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposal_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "proposal_id" "uuid" NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "item_type" "text" NOT NULL,
    "description" "text",
    "unit" "text",
    "quantity" numeric NOT NULL,
    "unit_cost" numeric NOT NULL,
    "markup" numeric DEFAULT 0 NOT NULL,
    "total" numeric NOT NULL,
    "group_label" "text",
    "is_optional" boolean DEFAULT false NOT NULL,
    "selected" boolean DEFAULT false NOT NULL,
    "is_adder" boolean DEFAULT false NOT NULL,
    "material_id" "uuid"
);


ALTER TABLE "public"."proposal_lines" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."proposal_economics" WITH ("security_invoker"='true') AS
 SELECT "company_id",
    "id" AS "proposal_id",
    "proposal_number",
    "status",
    "subtotal",
    "total",
    "outcome_reason",
    "created_at",
    COALESCE(( SELECT "sum"(("l"."quantity" * "l"."unit_cost")) AS "sum"
           FROM "public"."proposal_lines" "l"
          WHERE (("l"."proposal_id" = "h"."id") AND (NOT "l"."is_adder") AND ((NOT "l"."is_optional") OR "l"."selected"))), (0)::numeric) AS "cost",
        CASE
            WHEN ("subtotal" > (0)::numeric) THEN "round"(((("subtotal" - COALESCE(( SELECT "sum"(("l"."quantity" * "l"."unit_cost")) AS "sum"
               FROM "public"."proposal_lines" "l"
              WHERE (("l"."proposal_id" = "h"."id") AND (NOT "l"."is_adder") AND ((NOT "l"."is_optional") OR "l"."selected"))), (0)::numeric)) / "subtotal") * (100)::numeric), 1)
            ELSE NULL::numeric
        END AS "margin_pct"
   FROM "public"."proposal_headers" "h";


ALTER VIEW "public"."proposal_economics" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposal_signatures" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "proposal_id" "uuid" NOT NULL,
    "signer_name" "text" NOT NULL,
    "signer_user_id" "uuid",
    "ip" "text",
    "user_agent" "text",
    "signed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "total_at_signing" numeric(14,2) NOT NULL,
    "document_hash" "text" NOT NULL
);


ALTER TABLE "public"."proposal_signatures" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposals" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "project_id" "uuid",
    "project_name" character varying(255) NOT NULL,
    "client_name" character varying(255),
    "amount" numeric(12,2) NOT NULL,
    "status" character varying(50) DEFAULT 'draft'::character varying,
    "scope_details" "text",
    "created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    "proposalTitle" "text",
    "clientName" "text",
    "totalAmount" numeric,
    "scopeOfWork" "text",
    "terms" "text",
    "clientSignature" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "deposit_percentage" numeric DEFAULT 30.0,
    "deposit_paid" boolean DEFAULT false,
    "deposit_stripe_session_id" "text",
    "title" "text",
    "client_id" "uuid",
    "valid_until" "date",
    "created_by" "uuid",
    "notes" "text",
    "total_amount" numeric(14,2),
    "scope_of_work" "text",
    "estimate_id" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."proposals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."punch-list" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "itemTitle" "text",
    "projectName" "text",
    "assignedTrade" "text",
    "priority" "text",
    "location" "text",
    "dueDate" "date",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."punch-list" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase-orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."purchase-orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_order_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "po_id" "uuid" NOT NULL,
    "material_id" "uuid",
    "description" "text" NOT NULL,
    "unit" "text",
    "quantity" numeric NOT NULL,
    "unit_cost" numeric DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."purchase_order_lines" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "project_id" "uuid",
    "po_number" "text" NOT NULL,
    "supplier" "text" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "received_at" timestamp with time zone,
    CONSTRAINT "purchase_orders_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'sent'::"text", 'received'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."purchase_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchasing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."purchasing" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."quality-control" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."quality-control" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rate_limits" (
    "key" "text" NOT NULL,
    "window_start" timestamp with time zone NOT NULL,
    "hits" integer DEFAULT 1 NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    CONSTRAINT "rate_limits_key_check" CHECK (("char_length"("key") <= 200))
);


ALTER TABLE "public"."rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."receivables" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."receivables" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."record_attachments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "module" "text" NOT NULL,
    "record_id" "uuid" NOT NULL,
    "path" "text" NOT NULL,
    "file_name" "text" NOT NULL,
    "content_type" "text" NOT NULL,
    "size_bytes" integer NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "record_attachments_file_name_check" CHECK (((("char_length"("file_name") >= 1) AND ("char_length"("file_name") <= 200)) AND ("file_name" = "btrim"("file_name")) AND ("file_name" !~ '[[:cntrl:]/\\]'::"text") AND COALESCE(("lower"("substring"("file_name", '\.([^.]+)$'::"text")) = "substring"("path", '\.([a-z]+)$'::"text")), false))),
    CONSTRAINT "record_attachments_module_check" CHECK (("module" = ANY (ARRAY['drawings'::"text", 'documents'::"text", 'site-vault'::"text"]))),
    CONSTRAINT "record_attachments_path_check" CHECK (COALESCE(("path" ~ (((((('^'::"text" || ("company_id")::"text") || '/'::"text") || "module") || '/'::"text") || ("record_id")::"text") || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|jpeg|webp|dwg|dxf|docx|xlsx|txt|csv)$'::"text")), false)),
    CONSTRAINT "record_attachments_size_bytes_check" CHECK ((("size_bytes" > 0) AND ("size_bytes" <= 26214400))),
    CONSTRAINT "record_attachments_type_check" CHECK (COALESCE(("content_type" =
CASE "substring"("path", '\.([a-z]+)$'::"text")
    WHEN 'pdf'::"text" THEN 'application/pdf'::"text"
    WHEN 'png'::"text" THEN 'image/png'::"text"
    WHEN 'jpg'::"text" THEN 'image/jpeg'::"text"
    WHEN 'jpeg'::"text" THEN 'image/jpeg'::"text"
    WHEN 'webp'::"text" THEN 'image/webp'::"text"
    WHEN 'dwg'::"text" THEN 'image/vnd.dwg'::"text"
    WHEN 'dxf'::"text" THEN 'image/vnd.dxf'::"text"
    WHEN 'docx'::"text" THEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'::"text"
    WHEN 'xlsx'::"text" THEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'::"text"
    WHEN 'txt'::"text" THEN 'text/plain'::"text"
    WHEN 'csv'::"text" THEN 'text/csv'::"text"
    ELSE NULL::"text"
END), false))
);


ALTER TABLE "public"."record_attachments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rfi" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."rfi" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rfis" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."rfis" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rfp" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."rfp" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rfq" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."rfq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."safety-logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "project" "text",
    "record_date" "date" DEFAULT CURRENT_DATE,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "signatures" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL
);


ALTER TABLE "public"."safety-logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."site-vault" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."site-vault" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."site_vault" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "title" "text" NOT NULL,
    "status" "text" NOT NULL,
    "notes" "text",
    "document_type" "text",
    "confidentiality" "text",
    "expiry_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "site_vault_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 300)))
);


ALTER TABLE "public"."site_vault" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stripe_events" (
    "id" "text" NOT NULL,
    "type" "text" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "processed_at" timestamp with time zone
);


ALTER TABLE "public"."stripe_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sub-compliance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "companyName" "text",
    "tradeType" "text",
    "wcbAccountNumber" "text",
    "generalLiabilityExpiry" "date",
    "safetyCertVerified" boolean,
    "contactPerson" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."sub-compliance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sub_quotes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "estimate_id" "uuid" NOT NULL,
    "trade" "text" NOT NULL,
    "vendor" "text" NOT NULL,
    "description" "text",
    "amount" numeric(14,2) NOT NULL,
    "valid_until" "date",
    "status" "text" DEFAULT 'received'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "sub_quotes_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "sub_quotes_status_check" CHECK (("status" = ANY (ARRAY['received'::"text", 'selected'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."sub_quotes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."submittals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."submittals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tailgate-logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "project" "text",
    "record_date" "date" DEFAULT CURRENT_DATE,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "signatures" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL
);


ALTER TABLE "public"."tailgate-logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."takeoff_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "sheet_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "label" "text",
    "assembly_id" "uuid",
    "points" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "quantity" numeric(14,3) DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "takeoff_items_kind_check" CHECK (("kind" = ANY (ARRAY['count'::"text", 'length'::"text", 'area'::"text"])))
);


ALTER TABLE "public"."takeoff_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."takeoff_sheets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."current_company_id"() NOT NULL,
    "estimate_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "file_path" "text" NOT NULL,
    "file_type" "text" NOT NULL,
    "page_no" integer DEFAULT 1 NOT NULL,
    "scale_px_per_unit" numeric(14,6),
    "unit" "text" DEFAULT 'ft'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."takeoff_sheets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tasks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "due_date" "date",
    "created_by" "uuid",
    "project_id" "uuid",
    "assigned_to" "text",
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."tasks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."timecards" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'open'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "employee_name" "text",
    "regular_hours" numeric(5,2) DEFAULT 0,
    "overtime_hours" numeric(5,2) DEFAULT 0,
    "project_id" "uuid",
    "user_id" "uuid",
    "work_date" "date" DEFAULT CURRENT_DATE,
    "clock_in" timestamp with time zone,
    "clock_out" timestamp with time zone,
    "hourly_cost" numeric(12,2) DEFAULT 0,
    "total_cost" numeric(14,2) DEFAULT 0,
    "approved_by" "uuid",
    "approved_at" timestamp with time zone,
    "project" "text",
    "task" "text",
    "employee_id" "uuid",
    "worker_user_id" "uuid",
    "created_by" "uuid",
    "reject_reason" "text",
    "labour_cost" numeric(14,2),
    "approved_by_name" "text",
    "exported_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."timecards" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tool-crib" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."tool-crib" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vehicles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."vehicles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vendors" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "vendorName" "text",
    "tradeCategory" "text",
    "contactPerson" "text",
    "phone" "text",
    "email" "text",
    "wcbStatus" "text",
    "insuranceExpiry" "date",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."vendors" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."warehouse-inventory" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."warehouse-inventory" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."warranty" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"()
);


ALTER TABLE "public"."warranty" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."win_loss_summary" WITH ("security_invoker"='true') AS
 SELECT "company_id",
    "count"(*) FILTER (WHERE ("status" = ANY (ARRAY['sent'::"text", 'accepted'::"text", 'declined'::"text", 'expired'::"text"]))) AS "bids",
    "count"(*) FILTER (WHERE ("status" = 'accepted'::"text")) AS "won",
    "count"(*) FILTER (WHERE ("status" = 'declined'::"text")) AS "lost",
    "round"(((100.0 * ("count"(*) FILTER (WHERE ("status" = 'accepted'::"text")))::numeric) / (NULLIF("count"(*) FILTER (WHERE ("status" = ANY (ARRAY['accepted'::"text", 'declined'::"text"]))), 0))::numeric), 1) AS "win_rate_pct",
    COALESCE("sum"("subtotal") FILTER (WHERE ("status" = 'accepted'::"text")), (0)::numeric) AS "won_value",
    COALESCE("sum"("subtotal") FILTER (WHERE ("status" = 'declined'::"text")), (0)::numeric) AS "lost_value",
    "round"("avg"("margin_pct") FILTER (WHERE ("status" = 'accepted'::"text")), 1) AS "avg_margin_won",
    "round"("avg"("margin_pct") FILTER (WHERE ("status" = 'declined'::"text")), 1) AS "avg_margin_lost"
   FROM "public"."proposal_economics"
  GROUP BY "company_id";


ALTER VIEW "public"."win_loss_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."zz_data_api_probe" (
    "id" integer NOT NULL,
    "marker" "text" NOT NULL
);


ALTER TABLE "public"."zz_data_api_probe" OWNER TO "postgres";


ALTER TABLE ONLY "public"."ai_generate_proposal"
    ADD CONSTRAINT "ai_generate_proposal_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."alert_member_state"
    ADD CONSTRAINT "alert_member_state_pkey" PRIMARY KEY ("alert_id", "user_id");



ALTER TABLE ONLY "public"."alerts"
    ADD CONSTRAINT "alerts_company_id_rule_key_record_id_key" UNIQUE ("company_id", "rule_key", "record_id");



ALTER TABLE ONLY "public"."alerts"
    ADD CONSTRAINT "alerts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."assemblies"
    ADD CONSTRAINT "assemblies_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."asset-tracking"
    ADD CONSTRAINT "asset-tracking_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."automation_company_state"
    ADD CONSTRAINT "automation_company_state_pkey" PRIMARY KEY ("company_id");



ALTER TABLE ONLY "public"."automation_rules"
    ADD CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."cable-testing"
    ADD CONSTRAINT "cable-testing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."change-orders"
    ADD CONSTRAINT "change-orders_pkey" PRIMARY KEY ("id");



ALTER TABLE "public"."company_users"
    ADD CONSTRAINT "chk_company_users_role" CHECK (("role" = ANY (ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text", 'electrician'::"text", 'client'::"text"]))) NOT VALID;



ALTER TABLE ONLY "public"."commissioning"
    ADD CONSTRAINT "commissioning_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."companies"
    ADD CONSTRAINT "companies_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."company_users"
    ADD CONSTRAINT "company_users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crew-schedule"
    ADD CONSTRAINT "crew-schedule_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crm"
    ADD CONSTRAINT "crm_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily-logs"
    ADD CONSTRAINT "daily-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_logs"
    ADD CONSTRAINT "daily_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."defect-liability"
    ADD CONSTRAINT "defect-liability_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."doc_counters"
    ADD CONSTRAINT "doc_counters_pkey" PRIMARY KEY ("company_id", "kind");



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."drawings"
    ADD CONSTRAINT "drawings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."equipment-rentals"
    ADD CONSTRAINT "equipment-rentals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."equipment"
    ADD CONSTRAINT "equipment_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."estimate_headers"
    ADD CONSTRAINT "estimate_headers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."estimate_items"
    ADD CONSTRAINT "estimate_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."estimate_lines"
    ADD CONSTRAINT "estimate_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."estimate_template_lines"
    ADD CONSTRAINT "estimate_template_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."estimate_templates"
    ADD CONSTRAINT "estimate_templates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."estimates"
    ADD CONSTRAINT "estimates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."field-logs"
    ADD CONSTRAINT "field-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."fleet"
    ADD CONSTRAINT "fleet_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."hiring"
    ADD CONSTRAINT "hiring_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inspections"
    ADD CONSTRAINT "inspections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inventory"
    ADD CONSTRAINT "inventory_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invoice_payments"
    ADD CONSTRAINT "invoice_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invoices"
    ADD CONSTRAINT "invoices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."job-costing"
    ADD CONSTRAINT "job-costing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."job_costing"
    ADD CONSTRAINT "job_costing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."labour_rates"
    ADD CONSTRAINT "labour_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."leads"
    ADD CONSTRAINT "leads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loto-permits"
    ADD CONSTRAINT "loto-permits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."maintenance"
    ADD CONSTRAINT "maintenance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."material_catalog"
    ADD CONSTRAINT "material_catalog_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."material_price_book"
    ADD CONSTRAINT "material_price_book_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."non-conformance"
    ADD CONSTRAINT "non-conformance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."organizations"
    ADD CONSTRAINT "organizations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payables"
    ADD CONSTRAINT "payables_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."progress-billing"
    ADD CONSTRAINT "progress-billing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."project_change_orders"
    ADD CONSTRAINT "project_change_orders_company_id_co_number_key" UNIQUE ("company_id", "co_number");



ALTER TABLE ONLY "public"."project_change_orders"
    ADD CONSTRAINT "project_change_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."project_expenses"
    ADD CONSTRAINT "project_expenses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "projects_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."proposal_headers"
    ADD CONSTRAINT "proposal_headers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."proposal_lines"
    ADD CONSTRAINT "proposal_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."proposal_shares"
    ADD CONSTRAINT "proposal_shares_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."proposal_shares"
    ADD CONSTRAINT "proposal_shares_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."proposal_signatures"
    ADD CONSTRAINT "proposal_signatures_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."proposal_signatures"
    ADD CONSTRAINT "proposal_signatures_proposal_id_key" UNIQUE ("proposal_id");



ALTER TABLE ONLY "public"."proposals"
    ADD CONSTRAINT "proposals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."punch-list"
    ADD CONSTRAINT "punch-list_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase-orders"
    ADD CONSTRAINT "purchase-orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_order_lines"
    ADD CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_company_id_po_number_key" UNIQUE ("company_id", "po_number");



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchasing"
    ADD CONSTRAINT "purchasing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quality-control"
    ADD CONSTRAINT "quality-control_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rate_limits"
    ADD CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key", "window_start");



ALTER TABLE ONLY "public"."receivables"
    ADD CONSTRAINT "receivables_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."record_attachments"
    ADD CONSTRAINT "record_attachments_path_key" UNIQUE ("path");



ALTER TABLE ONLY "public"."record_attachments"
    ADD CONSTRAINT "record_attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rfi"
    ADD CONSTRAINT "rfi_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rfis"
    ADD CONSTRAINT "rfis_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rfp"
    ADD CONSTRAINT "rfp_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rfq"
    ADD CONSTRAINT "rfq_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."safety-logs"
    ADD CONSTRAINT "safety-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site-vault"
    ADD CONSTRAINT "site-vault_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site_vault"
    ADD CONSTRAINT "site_vault_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stripe_events"
    ADD CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sub-compliance"
    ADD CONSTRAINT "sub-compliance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sub_quotes"
    ADD CONSTRAINT "sub_quotes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."submittals"
    ADD CONSTRAINT "submittals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tailgate-logs"
    ADD CONSTRAINT "tailgate-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."takeoff_items"
    ADD CONSTRAINT "takeoff_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."takeoff_sheets"
    ADD CONSTRAINT "takeoff_sheets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."timecards"
    ADD CONSTRAINT "timecards_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tool-crib"
    ADD CONSTRAINT "tool-crib_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vendors"
    ADD CONSTRAINT "vendors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."warehouse-inventory"
    ADD CONSTRAINT "warehouse-inventory_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."warranty"
    ADD CONSTRAINT "warranty_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."zz_data_api_probe"
    ADD CONSTRAINT "zz_data_api_probe_pkey" PRIMARY KEY ("id");



CREATE INDEX "ai_generate_proposal_company" ON "public"."ai_generate_proposal" USING "btree" ("company_id");



CREATE INDEX "alerts_changed_idx" ON "public"."alerts" USING "btree" ("company_id", "bucket_changed_at") WHERE ("resolved_at" IS NULL);



CREATE INDEX "alerts_open_idx" ON "public"."alerts" USING "btree" ("company_id", "severity") WHERE ("resolved_at" IS NULL);



CREATE INDEX "alerts_resolved_idx" ON "public"."alerts" USING "btree" ("resolved_at") WHERE ("resolved_at" IS NOT NULL);



CREATE INDEX "alerts_unsent_idx" ON "public"."alerts" USING "btree" ("created_at") WHERE ("immediate" AND ("emailed_at" IS NULL) AND ("resolved_at" IS NULL));



CREATE INDEX "asset_tracking_company" ON "public"."asset-tracking" USING "btree" ("company_id");



CREATE INDEX "cable_testing_company" ON "public"."cable-testing" USING "btree" ("company_id");



CREATE INDEX "change_orders_company" ON "public"."change-orders" USING "btree" ("company_id");



CREATE INDEX "commissioning_company" ON "public"."commissioning" USING "btree" ("company_id");



CREATE INDEX "crew_schedule_company" ON "public"."crew-schedule" USING "btree" ("company_id");



CREATE INDEX "crm_company" ON "public"."crm" USING "btree" ("company_id");



CREATE INDEX "daily_logs_company" ON "public"."daily-logs" USING "btree" ("company_id");



CREATE INDEX "defect_liability_company" ON "public"."defect-liability" USING "btree" ("company_id");



CREATE INDEX "documents_company" ON "public"."documents" USING "btree" ("company_id");



CREATE INDEX "drawings_company" ON "public"."drawings" USING "btree" ("company_id");



CREATE INDEX "employees_company" ON "public"."employees" USING "btree" ("company_id");



CREATE INDEX "equipment_company" ON "public"."equipment" USING "btree" ("company_id");



CREATE INDEX "equipment_rentals_company" ON "public"."equipment-rentals" USING "btree" ("company_id");



CREATE INDEX "estimate_items_company" ON "public"."estimate_items" USING "btree" ("company_id");



CREATE INDEX "estimate_items_estimate" ON "public"."estimate_items" USING "btree" ("estimate_id");



CREATE INDEX "estimates_company" ON "public"."estimates" USING "btree" ("company_id");



CREATE INDEX "field_logs_company" ON "public"."field-logs" USING "btree" ("company_id");



CREATE INDEX "fleet_company" ON "public"."fleet" USING "btree" ("company_id");



CREATE INDEX "hiring_company" ON "public"."hiring" USING "btree" ("company_id");



CREATE INDEX "idx_assemblies_company" ON "public"."assemblies" USING "btree" ("company_id");



CREATE INDEX "idx_assembly_items_assembly" ON "public"."assembly_items" USING "btree" ("assembly_id");



CREATE INDEX "idx_company_users_user" ON "public"."company_users" USING "btree" ("user_id");



CREATE INDEX "idx_customers_company_109" ON "public"."customers" USING "btree" ("company_id");



CREATE INDEX "idx_estimate_lines_estimate" ON "public"."estimate_lines" USING "btree" ("estimate_id");



CREATE INDEX "idx_material_catalog_company" ON "public"."material_catalog" USING "btree" ("company_id", "category");



CREATE INDEX "idx_po_project" ON "public"."purchase_orders" USING "btree" ("project_id");



CREATE INDEX "idx_project_expenses_project" ON "public"."project_expenses" USING "btree" ("project_id");



CREATE INDEX "idx_proposal_lines_proposal" ON "public"."proposal_lines" USING "btree" ("proposal_id");



CREATE INDEX "idx_sub_quotes_estimate" ON "public"."sub_quotes" USING "btree" ("estimate_id");



CREATE INDEX "idx_takeoff_items_sheet" ON "public"."takeoff_items" USING "btree" ("sheet_id");



CREATE INDEX "idx_timecards_project" ON "public"."timecards" USING "btree" ("company_id", "project_id", "status");



CREATE INDEX "idx_timecards_user" ON "public"."timecards" USING "btree" ("user_id", "work_date");



CREATE INDEX "inspections_company" ON "public"."inspections" USING "btree" ("company_id");



CREATE INDEX "inventory_company" ON "public"."inventory" USING "btree" ("company_id");



CREATE INDEX "invoice_payments_company_idx" ON "public"."invoice_payments" USING "btree" ("company_id", "paid_on");



CREATE INDEX "invoice_payments_invoice_idx" ON "public"."invoice_payments" USING "btree" ("invoice_id", "paid_on");



CREATE INDEX "invoices_company" ON "public"."invoices" USING "btree" ("company_id");



CREATE INDEX "job_costing_company" ON "public"."job-costing" USING "btree" ("company_id");



CREATE INDEX "loto_permits_company" ON "public"."loto-permits" USING "btree" ("company_id");



CREATE INDEX "maintenance_company" ON "public"."maintenance" USING "btree" ("company_id");



CREATE UNIQUE INDEX "material_price_book_company_code_idx" ON "public"."material_price_book" USING "btree" ("company_id", "item_code");



CREATE INDEX "non_conformance_company" ON "public"."non-conformance" USING "btree" ("company_id");



CREATE INDEX "payables_company" ON "public"."payables" USING "btree" ("company_id");



CREATE INDEX "progress_billing_company" ON "public"."progress-billing" USING "btree" ("company_id");



CREATE INDEX "proposal_shares_proposal_idx" ON "public"."proposal_shares" USING "btree" ("proposal_id", "created_at" DESC);



CREATE INDEX "proposals_company" ON "public"."proposals" USING "btree" ("company_id");



CREATE INDEX "punch_list_company" ON "public"."punch-list" USING "btree" ("company_id");



CREATE INDEX "purchase_orders_company" ON "public"."purchase-orders" USING "btree" ("company_id");



CREATE INDEX "purchasing_company" ON "public"."purchasing" USING "btree" ("company_id");



CREATE INDEX "quality_control_company" ON "public"."quality-control" USING "btree" ("company_id");



CREATE INDEX "rate_limits_expiry_idx" ON "public"."rate_limits" USING "btree" ("expires_at");



CREATE INDEX "receivables_company" ON "public"."receivables" USING "btree" ("company_id");



CREATE INDEX "record_attachments_record_idx" ON "public"."record_attachments" USING "btree" ("company_id", "module", "record_id", "created_at" DESC);



CREATE INDEX "rfi_company" ON "public"."rfi" USING "btree" ("company_id");



CREATE INDEX "rfis_company" ON "public"."rfis" USING "btree" ("company_id");



CREATE INDEX "rfp_company" ON "public"."rfp" USING "btree" ("company_id");



CREATE INDEX "rfq_company" ON "public"."rfq" USING "btree" ("company_id");



CREATE INDEX "safety_logs_company" ON "public"."safety-logs" USING "btree" ("company_id");



CREATE INDEX "site_vault_company" ON "public"."site-vault" USING "btree" ("company_id");



CREATE INDEX "site_vault_company_idx" ON "public"."site_vault" USING "btree" ("company_id", "created_at" DESC);



CREATE INDEX "sub_compliance_company" ON "public"."sub-compliance" USING "btree" ("company_id");



CREATE INDEX "submittals_company" ON "public"."submittals" USING "btree" ("company_id");



CREATE INDEX "tailgate_logs_company" ON "public"."tailgate-logs" USING "btree" ("company_id");



CREATE INDEX "tasks_company" ON "public"."tasks" USING "btree" ("company_id");



CREATE INDEX "tool_crib_company" ON "public"."tool-crib" USING "btree" ("company_id");



CREATE UNIQUE INDEX "uq_company_users_member" ON "public"."company_users" USING "btree" ("company_id", "user_id");



CREATE UNIQUE INDEX "uq_job_costing_project" ON "public"."job_costing" USING "btree" ("project_id");



CREATE UNIQUE INDEX "uq_project_per_proposal" ON "public"."projects" USING "btree" ("proposal_id");



CREATE UNIQUE INDEX "uq_proposal_per_estimate" ON "public"."proposal_headers" USING "btree" ("estimate_id");



CREATE INDEX "vehicles_company" ON "public"."vehicles" USING "btree" ("company_id");



CREATE INDEX "vendors_company" ON "public"."vendors" USING "btree" ("company_id");



CREATE INDEX "warehouse_inventory_company" ON "public"."warehouse-inventory" USING "btree" ("company_id");



CREATE INDEX "warranty_company" ON "public"."warranty" USING "btree" ("company_id");



CREATE OR REPLACE TRIGGER "documents_attachments" AFTER DELETE ON "public"."documents" FOR EACH ROW EXECUTE FUNCTION "public"."delete_record_attachments"('documents');



CREATE OR REPLACE TRIGGER "drawings_attachments" AFTER DELETE ON "public"."drawings" FOR EACH ROW EXECUTE FUNCTION "public"."delete_record_attachments"('drawings');



CREATE OR REPLACE TRIGGER "invoice_payments_guard" BEFORE INSERT OR UPDATE ON "public"."invoice_payments" FOR EACH ROW EXECUTE FUNCTION "public"."guard_invoice_payment"();



CREATE OR REPLACE TRIGGER "invoice_payments_sync_del" AFTER DELETE ON "public"."invoice_payments" REFERENCING OLD TABLE AS "o" FOR EACH STATEMENT EXECUTE FUNCTION "public"."sync_invoice_payments"();



CREATE OR REPLACE TRIGGER "invoice_payments_sync_ins" AFTER INSERT ON "public"."invoice_payments" REFERENCING NEW TABLE AS "n" FOR EACH STATEMENT EXECUTE FUNCTION "public"."sync_invoice_payments"();



CREATE OR REPLACE TRIGGER "invoices_payments" BEFORE UPDATE ON "public"."invoices" FOR EACH ROW EXECUTE FUNCTION "public"."guard_invoice_with_payments"();



CREATE OR REPLACE TRIGGER "material_price_book_orphans" BEFORE INSERT ON "public"."material_price_book" FOR EACH ROW EXECUTE FUNCTION "public"."material_price_book_skip_orphans"();



CREATE OR REPLACE TRIGGER "material_price_book_updated" BEFORE UPDATE ON "public"."material_price_book" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "protect_company_billing" BEFORE UPDATE ON "public"."companies" FOR EACH ROW EXECUTE FUNCTION "public"."protect_company_billing"();



CREATE OR REPLACE TRIGGER "record_attachments_guard" BEFORE INSERT ON "public"."record_attachments" FOR EACH ROW EXECUTE FUNCTION "public"."guard_record_attachment"();



CREATE OR REPLACE TRIGGER "site_vault_attachments" AFTER DELETE ON "public"."site_vault" FOR EACH ROW EXECUTE FUNCTION "public"."delete_record_attachments"('site-vault');



CREATE OR REPLACE TRIGGER "site_vault_updated" BEFORE UPDATE ON "public"."site_vault" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_estimate_line_calc" BEFORE INSERT OR DELETE OR UPDATE ON "public"."estimate_lines" FOR EACH ROW EXECUTE FUNCTION "public"."estimate_line_calc"();



CREATE OR REPLACE TRIGGER "trg_expense_rollup" AFTER INSERT OR DELETE OR UPDATE ON "public"."project_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."trg_expense_rollup"();



CREATE OR REPLACE TRIGGER "trg_material_cost" BEFORE UPDATE ON "public"."material_catalog" FOR EACH ROW EXECUTE FUNCTION "public"."track_material_cost"();



CREATE OR REPLACE TRIGGER "trg_void_approval" AFTER INSERT OR DELETE OR UPDATE ON "public"."estimate_lines" FOR EACH ROW EXECUTE FUNCTION "public"."void_approval_on_edit"();



ALTER TABLE ONLY "public"."ai_generate_proposal"
    ADD CONSTRAINT "ai_generate_proposal_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."alert_member_state"
    ADD CONSTRAINT "alert_member_state_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."alert_member_state"
    ADD CONSTRAINT "alert_member_state_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."alerts"
    ADD CONSTRAINT "alerts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."alerts"
    ADD CONSTRAINT "alerts_rule_key_fkey" FOREIGN KEY ("rule_key") REFERENCES "public"."automation_rules"("key") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assemblies"
    ADD CONSTRAINT "assemblies_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "public"."assemblies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "public"."material_catalog"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."asset-tracking"
    ADD CONSTRAINT "asset-tracking_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."automation_company_state"
    ADD CONSTRAINT "automation_company_state_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cable-testing"
    ADD CONSTRAINT "cable-testing_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."change-orders"
    ADD CONSTRAINT "change-orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."commissioning"
    ADD CONSTRAINT "commissioning_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."company_users"
    ADD CONSTRAINT "company_users_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crew-schedule"
    ADD CONSTRAINT "crew-schedule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crm"
    ADD CONSTRAINT "crm_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."daily-logs"
    ADD CONSTRAINT "daily-logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."daily_logs"
    ADD CONSTRAINT "daily_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."defect-liability"
    ADD CONSTRAINT "defect-liability_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."drawings"
    ADD CONSTRAINT "drawings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."equipment-rentals"
    ADD CONSTRAINT "equipment-rentals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."equipment"
    ADD CONSTRAINT "equipment_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."estimate_items"
    ADD CONSTRAINT "estimate_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."estimate_template_lines"
    ADD CONSTRAINT "estimate_template_lines_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."estimate_templates"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."estimate_templates"
    ADD CONSTRAINT "estimate_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."estimates"
    ADD CONSTRAINT "estimates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."field-logs"
    ADD CONSTRAINT "field-logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."company_users"
    ADD CONSTRAINT "fk_company_users_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."estimate_headers"
    ADD CONSTRAINT "fk_estimate_headers_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."estimate_lines"
    ADD CONSTRAINT "fk_estimate_lines_estimate" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimate_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."job_costing"
    ADD CONSTRAINT "fk_job_costing_project" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."project_expenses"
    ADD CONSTRAINT "fk_project_expenses_project" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "fk_projects_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "fk_projects_proposal" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposal_headers"("id");



ALTER TABLE ONLY "public"."proposal_headers"
    ADD CONSTRAINT "fk_proposal_headers_company" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_headers"
    ADD CONSTRAINT "fk_proposal_headers_customer" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."proposal_headers"
    ADD CONSTRAINT "fk_proposal_headers_estimate" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimate_headers"("id");



ALTER TABLE ONLY "public"."timecards"
    ADD CONSTRAINT "fk_timecards_project" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id");



ALTER TABLE ONLY "public"."fleet"
    ADD CONSTRAINT "fleet_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."hiring"
    ADD CONSTRAINT "hiring_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."inspections"
    ADD CONSTRAINT "inspections_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."inventory"
    ADD CONSTRAINT "inventory_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invoice_payments"
    ADD CONSTRAINT "invoice_payments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invoice_payments"
    ADD CONSTRAINT "invoice_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."invoice_payments"
    ADD CONSTRAINT "invoice_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invoices"
    ADD CONSTRAINT "invoices_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."job-costing"
    ADD CONSTRAINT "job-costing_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."loto-permits"
    ADD CONSTRAINT "loto-permits_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."maintenance"
    ADD CONSTRAINT "maintenance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."material_price_book"
    ADD CONSTRAINT "material_price_book_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."material_price_book"
    ADD CONSTRAINT "material_price_book_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."non-conformance"
    ADD CONSTRAINT "non-conformance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payables"
    ADD CONSTRAINT "payables_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress-billing"
    ADD CONSTRAINT "progress-billing_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."project_change_orders"
    ADD CONSTRAINT "project_change_orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."project_change_orders"
    ADD CONSTRAINT "project_change_orders_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "projects_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "projects_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_lines"
    ADD CONSTRAINT "proposal_lines_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposal_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_shares"
    ADD CONSTRAINT "proposal_shares_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_shares"
    ADD CONSTRAINT "proposal_shares_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."proposal_shares"
    ADD CONSTRAINT "proposal_shares_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_signatures"
    ADD CONSTRAINT "proposal_signatures_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposal_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposals"
    ADD CONSTRAINT "proposals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposals"
    ADD CONSTRAINT "proposals_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."punch-list"
    ADD CONSTRAINT "punch-list_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase-orders"
    ADD CONSTRAINT "purchase-orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_order_lines"
    ADD CONSTRAINT "purchase_order_lines_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."purchasing"
    ADD CONSTRAINT "purchasing_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quality-control"
    ADD CONSTRAINT "quality-control_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."receivables"
    ADD CONSTRAINT "receivables_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."record_attachments"
    ADD CONSTRAINT "record_attachments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."record_attachments"
    ADD CONSTRAINT "record_attachments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."rfi"
    ADD CONSTRAINT "rfi_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."rfis"
    ADD CONSTRAINT "rfis_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."rfp"
    ADD CONSTRAINT "rfp_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."rfq"
    ADD CONSTRAINT "rfq_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."safety-logs"
    ADD CONSTRAINT "safety-logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site-vault"
    ADD CONSTRAINT "site-vault_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_vault"
    ADD CONSTRAINT "site_vault_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_vault"
    ADD CONSTRAINT "site_vault_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sub-compliance"
    ADD CONSTRAINT "sub-compliance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sub_quotes"
    ADD CONSTRAINT "sub_quotes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sub_quotes"
    ADD CONSTRAINT "sub_quotes_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimate_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."submittals"
    ADD CONSTRAINT "submittals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tailgate-logs"
    ADD CONSTRAINT "tailgate-logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."takeoff_items"
    ADD CONSTRAINT "takeoff_items_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "public"."assemblies"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."takeoff_items"
    ADD CONSTRAINT "takeoff_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."takeoff_items"
    ADD CONSTRAINT "takeoff_items_sheet_id_fkey" FOREIGN KEY ("sheet_id") REFERENCES "public"."takeoff_sheets"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."takeoff_sheets"
    ADD CONSTRAINT "takeoff_sheets_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."takeoff_sheets"
    ADD CONSTRAINT "takeoff_sheets_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimate_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."timecards"
    ADD CONSTRAINT "timecards_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tool-crib"
    ADD CONSTRAINT "tool-crib_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vendors"
    ADD CONSTRAINT "vendors_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."warehouse-inventory"
    ADD CONSTRAINT "warehouse-inventory_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."warranty"
    ADD CONSTRAINT "warranty_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



CREATE POLICY "Allow authenticated inserts" ON "public"."crm" FOR INSERT TO "authenticated" WITH CHECK (true);



ALTER TABLE "public"."ai_generate_proposal" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."alert_member_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "alert_member_state_delete" ON "public"."alert_member_state" FOR DELETE TO "authenticated" USING ((("user_id" = "auth"."uid"()) AND "public"."company_can_write"()));



CREATE POLICY "alert_member_state_insert" ON "public"."alert_member_state" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) AND "public"."company_can_write"() AND (EXISTS ( SELECT 1
   FROM "public"."alerts" "a"
  WHERE ("a"."id" = "alert_member_state"."alert_id")))));



CREATE POLICY "alert_member_state_select" ON "public"."alert_member_state" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "alert_member_state_update" ON "public"."alert_member_state" FOR UPDATE TO "authenticated" USING ((("user_id" = "auth"."uid"()) AND "public"."company_can_write"())) WITH CHECK ((("user_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."alerts" "a"
  WHERE ("a"."id" = "alert_member_state"."alert_id")))));



ALTER TABLE "public"."alerts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "alerts_select" ON "public"."alerts" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "min_rank") AND (("rule_key" <> 'timecards.rejected'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."timecards" "t"
  WHERE (("t"."id" = "alerts"."record_id") AND ("t"."user_id" = "auth"."uid"())))))));



ALTER TABLE "public"."assemblies" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."assembly_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."asset-tracking" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."automation_company_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "automation_company_state_select" ON "public"."automation_company_state" FOR SELECT TO "authenticated" USING (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."automation_rules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."cable-testing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."change-orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."commissioning" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."companies" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "company_delete" ON "public"."ai_generate_proposal" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."asset-tracking" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."cable-testing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."change-orders" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."commissioning" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."crew-schedule" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."crm" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."daily-logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."daily_logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."defect-liability" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."documents" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."drawings" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."employees" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."equipment" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."equipment-rentals" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."estimate_items" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."estimates" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."field-logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."fleet" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."hiring" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."inspections" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."inventory" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."invoices" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."job-costing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."loto-permits" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."maintenance" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."non-conformance" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."payables" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."progress-billing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."proposals" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."punch-list" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."purchase-orders" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."purchasing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."quality-control" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."receivables" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfi" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfis" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfp" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfq" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."safety-logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."site-vault" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."sub-compliance" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."submittals" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."tailgate-logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."tasks" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."tool-crib" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."vehicles" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."vendors" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."warehouse-inventory" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."warranty" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."ai_generate_proposal" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."asset-tracking" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."cable-testing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."change-orders" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."commissioning" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."crew-schedule" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."crm" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."daily-logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."daily_logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."defect-liability" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."documents" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."drawings" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."employees" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."equipment" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."equipment-rentals" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."estimate_items" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."estimates" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."field-logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."fleet" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."hiring" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."inspections" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."inventory" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."invoices" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."job-costing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."loto-permits" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."maintenance" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."non-conformance" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."payables" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."progress-billing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."proposals" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."punch-list" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."purchase-orders" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."purchasing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."quality-control" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."receivables" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfi" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfis" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfp" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfq" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."safety-logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."site-vault" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."sub-compliance" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."submittals" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."tailgate-logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."tasks" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."tool-crib" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."vehicles" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."vendors" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."warehouse-inventory" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."warranty" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."ai_generate_proposal" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."asset-tracking" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."cable-testing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."change-orders" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."commissioning" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."crew-schedule" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."crm" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."daily-logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."daily_logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."defect-liability" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."documents" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."drawings" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."employees" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."equipment" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."equipment-rentals" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."estimate_items" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."estimates" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."field-logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."fleet" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."hiring" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."inspections" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."inventory" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."invoices" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."job-costing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."loto-permits" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."maintenance" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."non-conformance" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."payables" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."progress-billing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."proposals" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."punch-list" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."purchase-orders" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."purchasing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."quality-control" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."receivables" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfi" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfis" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfp" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfq" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."safety-logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."site-vault" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."sub-compliance" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."submittals" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."tailgate-logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."tasks" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."tool-crib" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."vehicles" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."vendors" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."warehouse-inventory" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."warranty" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."ai_generate_proposal" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."asset-tracking" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."cable-testing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."change-orders" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."commissioning" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."crew-schedule" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."crm" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."daily-logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."daily_logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."defect-liability" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."documents" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."drawings" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."employees" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."equipment" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."equipment-rentals" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."estimate_items" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."estimates" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."field-logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."fleet" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."hiring" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."inspections" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."inventory" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."invoices" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."job-costing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."loto-permits" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."maintenance" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."non-conformance" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."payables" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."progress-billing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."proposals" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."punch-list" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."purchase-orders" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."purchasing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."quality-control" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."receivables" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfi" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfis" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfp" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfq" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."safety-logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."site-vault" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."sub-compliance" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."submittals" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."tailgate-logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."tasks" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."tool-crib" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."vehicles" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."vendors" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."warehouse-inventory" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."warranty" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



ALTER TABLE "public"."company_users" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."crew-schedule" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."crm" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."daily-logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."daily_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."defect-liability" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "diagnostic read" ON "public"."zz_data_api_probe" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."doc_counters" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."documents" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."drawings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."employees" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."equipment" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."equipment-rentals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimate_headers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimate_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimate_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimate_template_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimate_templates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."field-logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."fleet" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."hiring" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."inspections" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."inventory" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."invoice_payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invoice_payments_delete" ON "public"."invoice_payments" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"()));



CREATE POLICY "invoice_payments_insert" ON "public"."invoice_payments" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."invoices" "i"
  WHERE (("i"."id" = "invoice_payments"."invoice_id") AND ("i"."company_id" = "invoice_payments"."company_id"))))));



CREATE POLICY "invoice_payments_select" ON "public"."invoice_payments" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4)));



ALTER TABLE "public"."invoices" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."job-costing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."job_costing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."labour_rates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."leads" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."loto-permits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."maintenance" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."material_catalog" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."material_price_book" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "material_price_book_delete" ON "public"."material_price_book" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "material_price_book_insert" ON "public"."material_price_book" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "material_price_book_select" ON "public"."material_price_book" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "material_price_book_update" ON "public"."material_price_book" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



CREATE POLICY "material_price_book_write" ON "public"."material_price_book" TO "authenticated" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



ALTER TABLE "public"."non-conformance" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."organizations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payables" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."progress-billing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."project_change_orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."project_expenses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."projects" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."proposal_headers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."proposal_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."proposal_shares" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "proposal_shares_select" ON "public"."proposal_shares" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



ALTER TABLE "public"."proposal_signatures" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."proposals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."punch-list" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchase-orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchase_order_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchase_orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchasing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."quality-control" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."receivables" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."record_attachments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "record_attachments_delete" ON "public"."record_attachments" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "public"."attachment_rank"("module", 'remove'::"text")) AND "public"."company_can_write"()));



CREATE POLICY "record_attachments_insert" ON "public"."record_attachments" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "public"."attachment_rank"("module", 'write'::"text")) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"()) AND "public"."attachment_record_exists"("module", "record_id") AND (EXISTS ( SELECT 1
   FROM "storage"."objects" "o"
  WHERE (("o"."bucket_id" = 'attachments'::"text") AND ("o"."name" = "record_attachments"."path"))))));



CREATE POLICY "record_attachments_select" ON "public"."record_attachments" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "public"."attachment_rank"("module", 'read'::"text"))));



ALTER TABLE "public"."rfi" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rfis" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rfp" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rfq" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."safety-logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site-vault" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_vault" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "site_vault_delete" ON "public"."site_vault" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"()));



CREATE POLICY "site_vault_insert" ON "public"."site_vault" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "site_vault_select" ON "public"."site_vault" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "site_vault_update" ON "public"."site_vault" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."stripe_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sub-compliance" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sub_quotes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."submittals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tailgate-logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."takeoff_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."takeoff_sheets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tasks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tc_delete" ON "public"."timecards" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."current_company_id"()) AND ("public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]) OR (("user_id" = "auth"."uid"()) AND ("approved_by" IS NULL)))));



CREATE POLICY "tc_insert" ON "public"."timecards" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."current_company_id"()) AND ("public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]) OR (("user_id" = "auth"."uid"()) AND ("approved_by" IS NULL)))));



CREATE POLICY "tc_update" ON "public"."timecards" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."current_company_id"()) AND ("public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]) OR (("user_id" = "auth"."uid"()) AND ("approved_by" IS NULL))))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND ("public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]) OR (("user_id" = "auth"."uid"()) AND ("approved_by" IS NULL)))));



ALTER TABLE "public"."timecards" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tool-crib" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "v1_client_customer" ON "public"."customers" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND ("id" = "public"."current_customer_id"())));



CREATE POLICY "v1_client_projects" ON "public"."projects" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND ("customer_id" = "public"."current_customer_id"())));



CREATE POLICY "v1_client_proposals" ON "public"."proposal_headers" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND ("customer_id" = "public"."current_customer_id"()) AND ("status" = ANY (ARRAY['sent'::"text", 'accepted'::"text", 'declined'::"text", 'expired'::"text"]))));



CREATE POLICY "v1_companies_read" ON "public"."companies" FOR SELECT USING (("id" = "public"."current_company_id"()));



CREATE POLICY "v1_companies_update" ON "public"."companies" FOR UPDATE USING ((("id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK (("id" = "public"."current_company_id"()));



CREATE POLICY "v1_expenses_read" ON "public"."project_expenses" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"])));



CREATE POLICY "v1_expenses_write" ON "public"."project_expenses" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"])));



CREATE POLICY "v1_members_manage" ON "public"."company_users" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text"]) AND (("role" <> 'owner'::"text") OR "public"."has_company_role"(ARRAY['owner'::"text"]))));



CREATE POLICY "v1_members_read" ON "public"."company_users" FOR SELECT USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "v1_office" ON "public"."assemblies" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."assembly_items" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."customers" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."estimate_headers" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."estimate_lines" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."estimate_template_lines" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."estimate_templates" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."job_costing" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."labour_rates" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."material_catalog" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."project_change_orders" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."proposal_headers" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."proposal_lines" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."purchase_order_lines" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."purchase_orders" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."sub_quotes" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."takeoff_items" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."takeoff_sheets" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_projects_read" ON "public"."projects" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text", 'electrician'::"text"])));



CREATE POLICY "v1_projects_write" ON "public"."projects" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_sig_read" ON "public"."proposal_signatures" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'client'::"text"])));



CREATE POLICY "v1_tc_read" ON "public"."timecards" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND (("user_id" = "auth"."uid"()) OR "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]))));



ALTER TABLE "public"."vehicles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vendors" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."warehouse-inventory" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."warranty" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."zz_data_api_probe" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."check_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."client_decide_proposal"("p_proposal" "uuid", "p_accept" boolean, "p_signer_name" "text", "p_ip" "text", "p_ua" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."client_decide_proposal"("p_proposal" "uuid", "p_accept" boolean, "p_signer_name" "text", "p_ip" "text", "p_ua" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."client_decide_proposal"("p_proposal" "uuid", "p_accept" boolean, "p_signer_name" "text", "p_ip" "text", "p_ua" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."client_select_options"("p_proposal" "uuid", "p_selected" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."client_select_options"("p_proposal" "uuid", "p_selected" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."client_select_options"("p_proposal" "uuid", "p_selected" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."clock_in"("p_project" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."clock_in"("p_project" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."clock_in"("p_project" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."clock_out"("p_timecard" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."clock_out"("p_timecard" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."clock_out"("p_timecard" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."close_company"("p_confirm_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."close_company"("p_confirm_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."close_company"("p_confirm_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_billing_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_billing_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_billing_ids"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_can_write"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_can_write"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_can_write"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_has_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_has_access"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_has_access"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid", "p_start" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid", "p_start" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid", "p_start" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_proposal_share"("p_proposal" "uuid", "p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_proposal_share"("p_proposal" "uuid", "p_token_hash" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_proposal_share"("p_proposal" "uuid", "p_token_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."current_company_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."current_company_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."current_company_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."current_company_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."current_company_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."current_company_role"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."current_customer_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."current_customer_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."current_customer_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_record_attachments"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_record_attachments"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."dismiss_alert"("p_alert" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_alert" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_alert" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."estimate_line_calc"() TO "anon";
GRANT ALL ON FUNCTION "public"."estimate_line_calc"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."estimate_line_calc"() TO "service_role";



GRANT ALL ON FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."estimate_totals"("p_estimate" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."estimate_totals"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."estimate_totals"("p_estimate" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_invoice_payment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_invoice_payment"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_invoice_with_payments"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_invoice_with_payments"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_record_attachment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_record_attachment"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_company_role"("roles" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_company_role"("roles" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_company_role"("roles" "text"[]) TO "service_role";



GRANT ALL ON TABLE "public"."alerts" TO "service_role";
GRANT SELECT ON TABLE "public"."alerts" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."list_my_alerts"("p_today" "date", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_alerts"("p_today" "date", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_alerts"("p_today" "date", "p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_group_optional"("p_estimate" "uuid", "p_group" "text", "p_optional" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."mark_group_optional"("p_estimate" "uuid", "p_group" "text", "p_optional" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_group_optional"("p_estimate" "uuid", "p_group" "text", "p_optional" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."material_price_book_skip_orphans"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."material_price_book_skip_orphans"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_alert_summary"("p_today" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_today" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_today" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."portal_company"() TO "anon";
GRANT ALL ON FUNCTION "public"."portal_company"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_company"() TO "service_role";



GRANT ALL ON FUNCTION "public"."portal_company_name"() TO "anon";
GRANT ALL ON FUNCTION "public"."portal_company_name"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_company_name"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_view"("p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_view"("p_token_hash" "text") TO "service_role";



GRANT ALL ON TABLE "public"."proposal_shares" TO "service_role";
GRANT SELECT ON TABLE "public"."proposal_shares" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."proposal_share_state"("s" "public"."proposal_shares", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."proposal_share_state"("s" "public"."proposal_shares", "p_status" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."protect_company_billing"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_company_billing"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_company_billing"() TO "service_role";



GRANT ALL ON FUNCTION "public"."recalc_job_costing"("p_project" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."recalc_job_costing"("p_project" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."recalc_job_costing"("p_project" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."recalc_proposal"("p" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."recalc_proposal"("p" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."recalc_proposal"("p" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."receive_purchase_order"("p_po" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("p_po" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("p_po" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."role_rank"("r" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."role_rank"("r" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."role_rank"("r" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."seed_starter_library"() TO "anon";
GRANT ALL ON FUNCTION "public"."seed_starter_library"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."seed_starter_library"() TO "service_role";



GRANT ALL ON FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."snooze_alert"("p_alert" "uuid", "p_until" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."snooze_alert"("p_alert" "uuid", "p_until" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."snooze_alert"("p_alert" "uuid", "p_until" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."split_hours"("p_total" numeric, "p_cid" "uuid", OUT "reg" numeric, OUT "ot" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."split_hours"("p_total" numeric, "p_cid" "uuid", OUT "reg" numeric, OUT "ot" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."split_hours"("p_total" numeric, "p_cid" "uuid", OUT "reg" numeric, OUT "ot" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."submit_timecard"("p_timecard" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."submit_timecard"("p_timecard" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_timecard"("p_timecard" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_invoice_payments"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_invoice_payments"() TO "service_role";



GRANT ALL ON FUNCTION "public"."track_material_cost"() TO "anon";
GRANT ALL ON FUNCTION "public"."track_material_cost"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."track_material_cost"() TO "service_role";



GRANT ALL ON FUNCTION "public"."trg_expense_rollup"() TO "anon";
GRANT ALL ON FUNCTION "public"."trg_expense_rollup"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."trg_expense_rollup"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."user_company_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."user_company_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."user_company_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."user_rank"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."user_rank"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."user_rank"() TO "service_role";



GRANT ALL ON FUNCTION "public"."void_approval_on_edit"() TO "anon";
GRANT ALL ON FUNCTION "public"."void_approval_on_edit"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."void_approval_on_edit"() TO "service_role";



GRANT ALL ON TABLE "public"."ai_generate_proposal" TO "anon";
GRANT ALL ON TABLE "public"."ai_generate_proposal" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_generate_proposal" TO "service_role";



GRANT ALL ON TABLE "public"."alert_member_state" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."alert_member_state" TO "authenticated";



GRANT ALL ON TABLE "public"."assemblies" TO "anon";
GRANT ALL ON TABLE "public"."assemblies" TO "authenticated";
GRANT ALL ON TABLE "public"."assemblies" TO "service_role";



GRANT ALL ON TABLE "public"."assembly_items" TO "anon";
GRANT ALL ON TABLE "public"."assembly_items" TO "authenticated";
GRANT ALL ON TABLE "public"."assembly_items" TO "service_role";



GRANT ALL ON TABLE "public"."asset-tracking" TO "anon";
GRANT ALL ON TABLE "public"."asset-tracking" TO "authenticated";
GRANT ALL ON TABLE "public"."asset-tracking" TO "service_role";



GRANT ALL ON TABLE "public"."automation_company_state" TO "service_role";
GRANT SELECT ON TABLE "public"."automation_company_state" TO "authenticated";



GRANT ALL ON TABLE "public"."automation_rules" TO "service_role";



GRANT ALL ON TABLE "public"."cable-testing" TO "anon";
GRANT ALL ON TABLE "public"."cable-testing" TO "authenticated";
GRANT ALL ON TABLE "public"."cable-testing" TO "service_role";



GRANT ALL ON TABLE "public"."change-orders" TO "anon";
GRANT ALL ON TABLE "public"."change-orders" TO "authenticated";
GRANT ALL ON TABLE "public"."change-orders" TO "service_role";



GRANT ALL ON TABLE "public"."commissioning" TO "anon";
GRANT ALL ON TABLE "public"."commissioning" TO "authenticated";
GRANT ALL ON TABLE "public"."commissioning" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."companies" TO "authenticated";
GRANT ALL ON TABLE "public"."companies" TO "service_role";



GRANT UPDATE("company_name") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("default_material_markup") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("default_labour_markup") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("target_margin_pct") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("address") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("phone") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("email") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("licence_no") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("default_terms") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("approval_threshold") ON TABLE "public"."companies" TO "authenticated";



GRANT UPDATE("approval_below_margin") ON TABLE "public"."companies" TO "authenticated";



GRANT SELECT("logo_path"),UPDATE("logo_path") ON TABLE "public"."companies" TO "authenticated";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."company_users" TO "authenticated";
GRANT ALL ON TABLE "public"."company_users" TO "service_role";



GRANT ALL ON TABLE "public"."crew-schedule" TO "anon";
GRANT ALL ON TABLE "public"."crew-schedule" TO "authenticated";
GRANT ALL ON TABLE "public"."crew-schedule" TO "service_role";



GRANT ALL ON TABLE "public"."crm" TO "anon";
GRANT ALL ON TABLE "public"."crm" TO "authenticated";
GRANT ALL ON TABLE "public"."crm" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."customers" TO "authenticated";
GRANT ALL ON TABLE "public"."customers" TO "service_role";



GRANT ALL ON TABLE "public"."daily-logs" TO "anon";
GRANT ALL ON TABLE "public"."daily-logs" TO "authenticated";
GRANT ALL ON TABLE "public"."daily-logs" TO "service_role";



GRANT ALL ON TABLE "public"."daily_logs" TO "anon";
GRANT ALL ON TABLE "public"."daily_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_logs" TO "service_role";



GRANT ALL ON TABLE "public"."defect-liability" TO "anon";
GRANT ALL ON TABLE "public"."defect-liability" TO "authenticated";
GRANT ALL ON TABLE "public"."defect-liability" TO "service_role";



GRANT ALL ON TABLE "public"."doc_counters" TO "anon";
GRANT ALL ON TABLE "public"."doc_counters" TO "authenticated";
GRANT ALL ON TABLE "public"."doc_counters" TO "service_role";



GRANT ALL ON TABLE "public"."documents" TO "anon";
GRANT ALL ON TABLE "public"."documents" TO "authenticated";
GRANT ALL ON TABLE "public"."documents" TO "service_role";



GRANT ALL ON TABLE "public"."drawings" TO "anon";
GRANT ALL ON TABLE "public"."drawings" TO "authenticated";
GRANT ALL ON TABLE "public"."drawings" TO "service_role";



GRANT ALL ON TABLE "public"."employees" TO "anon";
GRANT ALL ON TABLE "public"."employees" TO "authenticated";
GRANT ALL ON TABLE "public"."employees" TO "service_role";



GRANT ALL ON TABLE "public"."equipment" TO "anon";
GRANT ALL ON TABLE "public"."equipment" TO "authenticated";
GRANT ALL ON TABLE "public"."equipment" TO "service_role";



GRANT ALL ON TABLE "public"."equipment-rentals" TO "anon";
GRANT ALL ON TABLE "public"."equipment-rentals" TO "authenticated";
GRANT ALL ON TABLE "public"."equipment-rentals" TO "service_role";



GRANT ALL ON TABLE "public"."estimate_headers" TO "anon";
GRANT ALL ON TABLE "public"."estimate_headers" TO "authenticated";
GRANT ALL ON TABLE "public"."estimate_headers" TO "service_role";



GRANT ALL ON TABLE "public"."estimate_items" TO "anon";
GRANT ALL ON TABLE "public"."estimate_items" TO "authenticated";
GRANT ALL ON TABLE "public"."estimate_items" TO "service_role";



GRANT ALL ON TABLE "public"."estimate_lines" TO "anon";
GRANT ALL ON TABLE "public"."estimate_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."estimate_lines" TO "service_role";



GRANT ALL ON TABLE "public"."estimate_template_lines" TO "anon";
GRANT ALL ON TABLE "public"."estimate_template_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."estimate_template_lines" TO "service_role";



GRANT ALL ON TABLE "public"."estimate_templates" TO "anon";
GRANT ALL ON TABLE "public"."estimate_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."estimate_templates" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."estimates" TO "authenticated";
GRANT ALL ON TABLE "public"."estimates" TO "service_role";



GRANT ALL ON SEQUENCE "public"."estimates_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."estimates_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."estimates_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."field-logs" TO "anon";
GRANT ALL ON TABLE "public"."field-logs" TO "authenticated";
GRANT ALL ON TABLE "public"."field-logs" TO "service_role";



GRANT ALL ON TABLE "public"."fleet" TO "anon";
GRANT ALL ON TABLE "public"."fleet" TO "authenticated";
GRANT ALL ON TABLE "public"."fleet" TO "service_role";



GRANT ALL ON TABLE "public"."hiring" TO "anon";
GRANT ALL ON TABLE "public"."hiring" TO "authenticated";
GRANT ALL ON TABLE "public"."hiring" TO "service_role";



GRANT ALL ON TABLE "public"."inspections" TO "anon";
GRANT ALL ON TABLE "public"."inspections" TO "authenticated";
GRANT ALL ON TABLE "public"."inspections" TO "service_role";



GRANT ALL ON TABLE "public"."inventory" TO "anon";
GRANT ALL ON TABLE "public"."inventory" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."invoice_payments" TO "service_role";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."invoice_payments" TO "authenticated";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."invoices" TO "authenticated";
GRANT ALL ON TABLE "public"."invoices" TO "service_role";



GRANT ALL ON TABLE "public"."job-costing" TO "anon";
GRANT ALL ON TABLE "public"."job-costing" TO "authenticated";
GRANT ALL ON TABLE "public"."job-costing" TO "service_role";



GRANT ALL ON TABLE "public"."job_costing" TO "anon";
GRANT ALL ON TABLE "public"."job_costing" TO "authenticated";
GRANT ALL ON TABLE "public"."job_costing" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."projects" TO "authenticated";
GRANT ALL ON TABLE "public"."projects" TO "service_role";



GRANT ALL ON TABLE "public"."job_costing_summary" TO "anon";
GRANT ALL ON TABLE "public"."job_costing_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."job_costing_summary" TO "service_role";



GRANT ALL ON TABLE "public"."labour_rates" TO "anon";
GRANT ALL ON TABLE "public"."labour_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."labour_rates" TO "service_role";



GRANT ALL ON TABLE "public"."leads" TO "anon";
GRANT ALL ON TABLE "public"."leads" TO "authenticated";
GRANT ALL ON TABLE "public"."leads" TO "service_role";



GRANT ALL ON TABLE "public"."loto-permits" TO "anon";
GRANT ALL ON TABLE "public"."loto-permits" TO "authenticated";
GRANT ALL ON TABLE "public"."loto-permits" TO "service_role";



GRANT ALL ON TABLE "public"."maintenance" TO "anon";
GRANT ALL ON TABLE "public"."maintenance" TO "authenticated";
GRANT ALL ON TABLE "public"."maintenance" TO "service_role";



GRANT ALL ON TABLE "public"."material_catalog" TO "anon";
GRANT ALL ON TABLE "public"."material_catalog" TO "authenticated";
GRANT ALL ON TABLE "public"."material_catalog" TO "service_role";



GRANT ALL ON TABLE "public"."material_price_book" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."material_price_book" TO "authenticated";



GRANT ALL ON TABLE "public"."non-conformance" TO "anon";
GRANT ALL ON TABLE "public"."non-conformance" TO "authenticated";
GRANT ALL ON TABLE "public"."non-conformance" TO "service_role";



GRANT ALL ON TABLE "public"."organizations" TO "anon";
GRANT ALL ON TABLE "public"."organizations" TO "authenticated";
GRANT ALL ON TABLE "public"."organizations" TO "service_role";



GRANT ALL ON TABLE "public"."payables" TO "anon";
GRANT ALL ON TABLE "public"."payables" TO "authenticated";
GRANT ALL ON TABLE "public"."payables" TO "service_role";



GRANT ALL ON TABLE "public"."productivity_summary" TO "anon";
GRANT ALL ON TABLE "public"."productivity_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."productivity_summary" TO "service_role";



GRANT ALL ON TABLE "public"."progress-billing" TO "anon";
GRANT ALL ON TABLE "public"."progress-billing" TO "authenticated";
GRANT ALL ON TABLE "public"."progress-billing" TO "service_role";



GRANT ALL ON TABLE "public"."project_change_orders" TO "anon";
GRANT ALL ON TABLE "public"."project_change_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."project_change_orders" TO "service_role";



GRANT ALL ON TABLE "public"."project_expenses" TO "anon";
GRANT ALL ON TABLE "public"."project_expenses" TO "authenticated";
GRANT ALL ON TABLE "public"."project_expenses" TO "service_role";



GRANT ALL ON TABLE "public"."proposal_headers" TO "anon";
GRANT ALL ON TABLE "public"."proposal_headers" TO "authenticated";
GRANT ALL ON TABLE "public"."proposal_headers" TO "service_role";



GRANT ALL ON TABLE "public"."proposal_lines" TO "anon";
GRANT ALL ON TABLE "public"."proposal_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."proposal_lines" TO "service_role";



GRANT ALL ON TABLE "public"."proposal_economics" TO "anon";
GRANT ALL ON TABLE "public"."proposal_economics" TO "authenticated";
GRANT ALL ON TABLE "public"."proposal_economics" TO "service_role";



GRANT ALL ON TABLE "public"."proposal_signatures" TO "anon";
GRANT ALL ON TABLE "public"."proposal_signatures" TO "authenticated";
GRANT ALL ON TABLE "public"."proposal_signatures" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."proposals" TO "authenticated";
GRANT ALL ON TABLE "public"."proposals" TO "service_role";



GRANT ALL ON TABLE "public"."punch-list" TO "anon";
GRANT ALL ON TABLE "public"."punch-list" TO "authenticated";
GRANT ALL ON TABLE "public"."punch-list" TO "service_role";



GRANT ALL ON TABLE "public"."purchase-orders" TO "anon";
GRANT ALL ON TABLE "public"."purchase-orders" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase-orders" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_order_lines" TO "anon";
GRANT ALL ON TABLE "public"."purchase_order_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_order_lines" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."purchase_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_orders" TO "service_role";



GRANT ALL ON TABLE "public"."purchasing" TO "anon";
GRANT ALL ON TABLE "public"."purchasing" TO "authenticated";
GRANT ALL ON TABLE "public"."purchasing" TO "service_role";



GRANT ALL ON TABLE "public"."quality-control" TO "anon";
GRANT ALL ON TABLE "public"."quality-control" TO "authenticated";
GRANT ALL ON TABLE "public"."quality-control" TO "service_role";



GRANT ALL ON TABLE "public"."rate_limits" TO "service_role";



GRANT ALL ON TABLE "public"."receivables" TO "anon";
GRANT ALL ON TABLE "public"."receivables" TO "authenticated";
GRANT ALL ON TABLE "public"."receivables" TO "service_role";



GRANT ALL ON TABLE "public"."record_attachments" TO "service_role";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."record_attachments" TO "authenticated";



GRANT ALL ON TABLE "public"."rfi" TO "anon";
GRANT ALL ON TABLE "public"."rfi" TO "authenticated";
GRANT ALL ON TABLE "public"."rfi" TO "service_role";



GRANT ALL ON TABLE "public"."rfis" TO "anon";
GRANT ALL ON TABLE "public"."rfis" TO "authenticated";
GRANT ALL ON TABLE "public"."rfis" TO "service_role";



GRANT ALL ON TABLE "public"."rfp" TO "anon";
GRANT ALL ON TABLE "public"."rfp" TO "authenticated";
GRANT ALL ON TABLE "public"."rfp" TO "service_role";



GRANT ALL ON TABLE "public"."rfq" TO "anon";
GRANT ALL ON TABLE "public"."rfq" TO "authenticated";
GRANT ALL ON TABLE "public"."rfq" TO "service_role";



GRANT ALL ON TABLE "public"."safety-logs" TO "anon";
GRANT ALL ON TABLE "public"."safety-logs" TO "authenticated";
GRANT ALL ON TABLE "public"."safety-logs" TO "service_role";



GRANT ALL ON TABLE "public"."site-vault" TO "anon";
GRANT ALL ON TABLE "public"."site-vault" TO "authenticated";
GRANT ALL ON TABLE "public"."site-vault" TO "service_role";



GRANT ALL ON TABLE "public"."site_vault" TO "authenticated";
GRANT ALL ON TABLE "public"."site_vault" TO "service_role";



GRANT ALL ON TABLE "public"."stripe_events" TO "anon";
GRANT ALL ON TABLE "public"."stripe_events" TO "authenticated";
GRANT ALL ON TABLE "public"."stripe_events" TO "service_role";



GRANT ALL ON TABLE "public"."sub-compliance" TO "anon";
GRANT ALL ON TABLE "public"."sub-compliance" TO "authenticated";
GRANT ALL ON TABLE "public"."sub-compliance" TO "service_role";



GRANT ALL ON TABLE "public"."sub_quotes" TO "anon";
GRANT ALL ON TABLE "public"."sub_quotes" TO "authenticated";
GRANT ALL ON TABLE "public"."sub_quotes" TO "service_role";



GRANT ALL ON TABLE "public"."submittals" TO "anon";
GRANT ALL ON TABLE "public"."submittals" TO "authenticated";
GRANT ALL ON TABLE "public"."submittals" TO "service_role";



GRANT ALL ON TABLE "public"."tailgate-logs" TO "anon";
GRANT ALL ON TABLE "public"."tailgate-logs" TO "authenticated";
GRANT ALL ON TABLE "public"."tailgate-logs" TO "service_role";



GRANT ALL ON TABLE "public"."takeoff_items" TO "anon";
GRANT ALL ON TABLE "public"."takeoff_items" TO "authenticated";
GRANT ALL ON TABLE "public"."takeoff_items" TO "service_role";



GRANT ALL ON TABLE "public"."takeoff_sheets" TO "anon";
GRANT ALL ON TABLE "public"."takeoff_sheets" TO "authenticated";
GRANT ALL ON TABLE "public"."takeoff_sheets" TO "service_role";



GRANT ALL ON TABLE "public"."tasks" TO "anon";
GRANT ALL ON TABLE "public"."tasks" TO "authenticated";
GRANT ALL ON TABLE "public"."tasks" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."timecards" TO "authenticated";
GRANT ALL ON TABLE "public"."timecards" TO "service_role";



GRANT ALL ON TABLE "public"."tool-crib" TO "anon";
GRANT ALL ON TABLE "public"."tool-crib" TO "authenticated";
GRANT ALL ON TABLE "public"."tool-crib" TO "service_role";



GRANT ALL ON TABLE "public"."vehicles" TO "anon";
GRANT ALL ON TABLE "public"."vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicles" TO "service_role";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."vendors" TO "authenticated";
GRANT ALL ON TABLE "public"."vendors" TO "service_role";



GRANT ALL ON TABLE "public"."warehouse-inventory" TO "anon";
GRANT ALL ON TABLE "public"."warehouse-inventory" TO "authenticated";
GRANT ALL ON TABLE "public"."warehouse-inventory" TO "service_role";



GRANT ALL ON TABLE "public"."warranty" TO "anon";
GRANT ALL ON TABLE "public"."warranty" TO "authenticated";
GRANT ALL ON TABLE "public"."warranty" TO "service_role";



GRANT ALL ON TABLE "public"."win_loss_summary" TO "anon";
GRANT ALL ON TABLE "public"."win_loss_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."win_loss_summary" TO "service_role";



GRANT ALL ON TABLE "public"."zz_data_api_probe" TO "anon";
GRANT ALL ON TABLE "public"."zz_data_api_probe" TO "authenticated";
GRANT ALL ON TABLE "public"."zz_data_api_probe" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";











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



CREATE OR REPLACE FUNCTION "public"."accept_invitation"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."accept_invitation"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."alert_bucket"("p_days" integer, "p_offsets" integer[], "p_weekly" boolean) RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_reached integer;
  v_last integer;
  v_weeks integer;
begin
  if p_days is null then return null; end if;
  select min(o) into v_reached from unnest(p_offsets) as o where o >= p_days;
  if v_reached is null then return null; end if;
  select min(o) into v_last from unnest(p_offsets) as o;
  if p_weekly and p_days < v_last then
    v_weeks := (v_last - p_days) / 7;
    if v_weeks >= 1 then return 'w' || v_weeks::text; end if;
  end if;
  return 'd' || case when v_reached > 0 then '+' else '' end || v_reached::text;
end $$;


ALTER FUNCTION "public"."alert_bucket"("p_days" integer, "p_offsets" integer[], "p_weekly" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."alert_local_date"("p_at" timestamp with time zone, "p_zone" "text") RETURNS "date"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case when p_at >= timestamptz '0001-01-02 00:00:00+00' and p_at < timestamptz '9999-01-01 00:00:00+00'
              then (p_at at time zone p_zone)::date end
$$;


ALTER FUNCTION "public"."alert_local_date"("p_at" timestamp with time zone, "p_zone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."alert_message"("p_soon" "text", "p_past" "text", "p_days" integer) RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_n text;
begin
  if p_days is null then return p_soon; end if;
  v_n := abs(p_days)::text || case when abs(p_days) = 1 then ' day' else ' days' end;
  if p_days < 0 then return replace(coalesce(p_past, p_soon), '{n}', v_n); end if;
  if p_days = 0 then return replace(replace(p_soon, ' in {n}', ' today'), '{n}', v_n); end if;
  return replace(p_soon, '{n}', v_n);
end $$;


ALTER FUNCTION "public"."alert_message"("p_soon" "text", "p_past" "text", "p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_alert_rule"("p_key" "text", "p_company" "uuid", "p_today" "date", "p_record" "uuid" DEFAULT NULL::"uuid", "p_resolve_only" boolean DEFAULT false, OUT "raised" integer, OUT "changed" integer, OUT "resolved" integer) RETURNS "record"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_rule public.automation_rules;
  v_days text;
  v_bucket text;
  v_due text;
  v_sql text;
  v_row record;
  v_alert public.alerts;
  v_message text;
  v_severity text;
  v_seen uuid[] := '{}';
  v_old record;
  v_zone text;
  v_is_date boolean;
begin
  raised := 0; changed := 0; resolved := 0;
  select * into strict v_rule from public.automation_rules r where r.key = p_key;
  select public.company_time_zone(c.province) into v_zone from public.companies c where c.id = p_company;

  if v_rule.kind = 'date' then
    v_days := format('(case when isfinite(r.%I) then r.%I - $2 end)', v_rule.date_column, v_rule.date_column);
    v_bucket := format('public.alert_bucket(%s, $5, $6)', v_days);
    v_due := format('r.%I', v_rule.date_column);
  elsif v_rule.kind = 'age' then
    select a.atttypid = 'date'::regtype into v_is_date from pg_attribute a
    where a.attrelid = format('public.%I', v_rule.table_name)::regclass and a.attname = v_rule.date_column;
    v_days := format('($2 - coalesce(%s, public.alert_local_date(r.created_at, $7)))',
      case when v_is_date then format('case when isfinite(r.%I) then r.%I end', v_rule.date_column, v_rule.date_column)
           else format('public.alert_local_date(r.%I, $7)', v_rule.date_column) end);
    v_bucket := format('case when %s >= %s then ''age'' end', v_days, v_rule.age_days);
    v_due := 'null';
  else
    v_days := 'null';
    v_bucket := coalesce(v_rule.bucket_sql, '''open''');
    v_due := 'null';
  end if;

  v_sql := format(
    'select r.id, r.title, (%s)::integer as days, (%s)::text as bucket, (%s)::date as due, (%s)::text as detail, public.alert_local_date(r.created_at, $7) as logged from public.%I r where r.company_id = $1 and ($3::uuid is null or r.id = $3)',
    v_days, v_bucket, v_due, coalesce(v_rule.detail_sql, 'null'), v_rule.table_name);
  if v_rule.statuses is not null then v_sql := v_sql || ' and r.status = any($4)'; end if;
  if v_rule.where_sql is not null then v_sql := v_sql || ' and (' || v_rule.where_sql || ')'; end if;

  for v_row in execute v_sql using p_company, p_today, p_record, v_rule.statuses, v_rule.offsets, v_rule.weekly, v_zone loop
    continue when v_row.bucket is null;
    v_seen := v_seen || v_row.id;
    continue when p_resolve_only;

    v_message := btrim(public.alert_message(v_rule.msg_soon, v_rule.msg_past, v_row.days) || ' ' || coalesce(v_row.detail, ''));
    v_severity := case
      when v_rule.kind <> 'date' or v_row.days < 0 then v_rule.severity
      when v_row.days <= 7 then 'warning'
      else 'info'
    end;

    select * into v_alert from public.alerts a where a.company_id = p_company and a.rule_key = p_key and a.record_id = v_row.id;
    if not found then
      insert into public.alerts (company_id, rule_key, module, record_id, title, message, severity, min_rank, bucket, due_on, immediate, no_email_reason)
      values (p_company, p_key, v_rule.module, v_row.id, v_row.title, v_message, v_severity, v_rule.min_rank, v_row.bucket, v_row.due, v_rule.immediate,
              case when v_rule.immediate and p_record is null and p_today - v_row.logged > 7 then 'old_record' end);
      insert into public.automation_events (company_id, run_date, kind, rule_key, table_name, record_id, to_value)
      values (p_company, p_today, 'alert_raised', p_key, v_rule.table_name, v_row.id, v_row.bucket);
      raised := raised + 1;
    elsif v_alert.resolved_at is not null or v_alert.bucket is distinct from v_row.bucket then
      if v_alert.resolved_at is not null then
        delete from public.alert_member_state s where s.alert_id = v_alert.id;
      end if;
      update public.alerts a set
        title = v_row.title, message = v_message, severity = v_severity, min_rank = v_rule.min_rank, bucket = v_row.bucket, due_on = v_row.due,
        resolved_at = null, bucket_changed_at = now(), updated_at = now()
      where a.id = v_alert.id;
      insert into public.automation_events (company_id, run_date, kind, rule_key, table_name, record_id, from_value, to_value)
      values (p_company, p_today, case when v_alert.resolved_at is not null then 'alert_raised' else 'alert_changed' end,
              p_key, v_rule.table_name, v_row.id, v_alert.bucket, v_row.bucket);
      if v_alert.resolved_at is not null then raised := raised + 1; else changed := changed + 1; end if;
    elsif (v_alert.title, v_alert.message, v_alert.severity, v_alert.min_rank, v_alert.due_on)
          is distinct from (v_row.title, v_message, v_severity, v_rule.min_rank, v_row.due) then
      update public.alerts a set
        title = v_row.title, message = v_message, severity = v_severity, min_rank = v_rule.min_rank, due_on = v_row.due, updated_at = now()
      where a.id = v_alert.id;
    end if;
  end loop;

  for v_old in
    update public.alerts a set resolved_at = now(), updated_at = now()
    where a.company_id = p_company and a.rule_key = p_key and a.resolved_at is null
      and (p_record is null or a.record_id = p_record)
      and a.record_id <> all(v_seen)
    returning a.id, a.record_id, a.bucket
  loop
    delete from public.alert_member_state s where s.alert_id = v_old.id;
    insert into public.automation_events (company_id, run_date, kind, rule_key, table_name, record_id, from_value)
    values (p_company, p_today, 'alert_resolved', p_key, v_rule.table_name, v_old.record_id, v_old.bucket);
    resolved := resolved + 1;
  end loop;
end $_$;


ALTER FUNCTION "public"."apply_alert_rule"("p_key" "text", "p_company" "uuid", "p_today" "date", "p_record" "uuid", "p_resolve_only" boolean, OUT "raised" integer, OUT "changed" integer, OUT "resolved" integer) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."automation_flip"("p_company" "uuid", "p_today" "date", "p_rule" "text", "p_table" "text", "p_next" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_count integer;
begin
  execute format(
    'with x as (select r.id, r.status as prev, (%s)::text as next from public.%I r where r.company_id = $1),
          u as (update public.%I t set status = x.next from x where t.id = x.id and x.next is not null and x.next is distinct from x.prev
                returning t.id, x.prev, x.next)
     insert into public.automation_events (company_id, run_date, kind, rule_key, table_name, record_id, from_value, to_value)
     select $1, $2, ''status_flip'', %L, %L, u.id, u.prev, u.next from u',
    p_next, p_table, p_table, p_rule, p_table)
  using p_company, p_today;
  get diagnostics v_count = row_count;
  return v_count;
end $_$;


ALTER FUNCTION "public"."automation_flip"("p_company" "uuid", "p_today" "date", "p_rule" "text", "p_table" "text", "p_next" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."automation_housekeeping"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."automation_housekeeping"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."automation_status_flips"("p_company" "uuid", "p_today" "date") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_total integer := 0;
begin
  v_total := v_total + public.automation_flip(p_company, p_today, 'flip.invoices', 'invoices', $sql$
    case when not isfinite(r.due_date) then null
         when r.status = 'Sent' and r.due_date < $2 then 'Overdue'
         when r.status = 'Overdue' and (r.due_date is null or r.due_date >= $2) then 'Sent' end $sql$);

  v_total := v_total + public.automation_flip(p_company, p_today, 'flip.receivables', 'receivables', $sql$
    case when r.status <> 'Collected' and isfinite(r.due_date)
         then public.receivable_age_status(least(greatest(r.due_date, date '0001-01-01'), date '9999-12-31') + (current_date - $2)) end $sql$);

  v_total := v_total + public.automation_flip(p_company, p_today, 'flip.warranty', 'warranty', $sql$
    case when r.status = 'Claimed' or r.expiry_date is null then null
         when r.expiry_date < $2 then 'Expired'
         when r.expiry_date <= $2 + 30 then 'Expiring'
         else 'Active' end $sql$);

  v_total := v_total + public.automation_flip(p_company, p_today, 'flip.sub_compliance', 'sub_compliance', $sql$
    case when r.liability_expiry < $2 or r.wcb_clearance_expiry < $2 then 'Non-Compliant'
         when r.liability_expiry <= $2 + 30 or r.wcb_clearance_expiry <= $2 + 14 then 'Expiring'
         when r.liability_expiry is not null and r.wcb_clearance_expiry is not null then 'Compliant' end $sql$);

  v_total := v_total + public.automation_flip(p_company, p_today, 'flip.site_vault', 'site_vault', $sql$
    case when r.expiry_date < $2 then 'Expired'
         when r.status = 'Expired' and r.expiry_date >= $2 then 'Secure' end $sql$);

  v_total := v_total + public.automation_flip(p_company, p_today, 'flip.fleet', 'fleet', $sql$
    case when r.status = 'Operational' and (
           r.next_service_date <= $2 + 14
           or (nullif(btrim(r.next_service_km::text), '')::numeric - nullif(btrim(r.mileage::text), '')::numeric) <= 500
         ) then 'Service Due'
         when r.status = 'Service Due' and (
           r.next_service_date is not null
           or (nullif(btrim(r.next_service_km::text), '') is not null and nullif(btrim(r.mileage::text), '') is not null)
         )
         and not coalesce(r.next_service_date <= $2 + 14, false)
         and not coalesce((nullif(btrim(r.next_service_km::text), '')::numeric - nullif(btrim(r.mileage::text), '')::numeric) <= 500, false)
         then 'Operational' end $sql$);

  return v_total;
end $_$;


ALTER FUNCTION "public"."automation_status_flips"("p_company" "uuid", "p_today" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."change_order_money"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."change_order_money"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_rate_limit"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."check_rate_limit"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."claim_digest_send"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."claim_digest_send"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."clone_starter_catalog"("p_source_company_id" "uuid", "p_target_company_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_source_company_id IS NULL OR p_target_company_id IS NULL OR p_source_company_id = p_target_company_id THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE _asm_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _tpl_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;

  INSERT INTO _asm_map (old_id, new_id)
  SELECT id, gen_random_uuid()
  FROM public.assemblies
  WHERE company_id = p_source_company_id;

  INSERT INTO public.assemblies (
    id, company_id, name, category, unit_label, notes, created_at, updated_at,
    takeoff_divisor, created_by, client_id, data, description, photos, project_id, signatures, status, title
  )
  SELECT
    m.new_id, p_target_company_id, a.name, a.category, a.unit_label, a.notes, now(), now(),
    a.takeoff_divisor, a.created_by, NULL, a.data, a.description, a.photos, NULL, NULL, a.status, a.title
  FROM public.assemblies a
  JOIN _asm_map m ON m.old_id = a.id;

  INSERT INTO public.assembly_items (
    id, company_id, assembly_id, position, item_type, material_id, description, unit, qty_per_unit, waste_pct, unit_cost, hours_per_unit
  )
  SELECT
    gen_random_uuid(), p_target_company_id, m.new_id, ai.position, ai.item_type, ai.material_id,
    ai.description, ai.unit, ai.qty_per_unit, ai.waste_pct, ai.unit_cost, ai.hours_per_unit
  FROM public.assembly_items ai
  JOIN _asm_map m ON m.old_id = ai.assembly_id
  WHERE ai.company_id = p_source_company_id;

  INSERT INTO _tpl_map (old_id, new_id)
  SELECT id, gen_random_uuid()
  FROM public.estimate_templates
  WHERE company_id = p_source_company_id;

  INSERT INTO public.estimate_templates (
    id, company_id, name, description, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions, created_at
  )
  SELECT
    m.new_id, p_target_company_id, t.name, t.description, t.labour_factor, t.contingency_pct,
    t.overhead_pct, t.tax_pct, t.tax2_pct, t.inclusions, t.exclusions, now()
  FROM public.estimate_templates t
  JOIN _tpl_map m ON m.old_id = t.id;

  INSERT INTO public.estimate_template_lines (
    id, company_id, template_id, position, item_type, description, unit, markup, group_label, assembly_id, material_id, labour_hours, is_optional
  )
  SELECT
    gen_random_uuid(), p_target_company_id, tm.new_id, tl.position, tl.item_type, tl.description,
    tl.unit, tl.markup, tl.group_label, am.new_id, tl.material_id, tl.labour_hours, tl.is_optional
  FROM public.estimate_template_lines tl
  JOIN _tpl_map tm ON tm.old_id = tl.template_id
  LEFT JOIN _asm_map am ON am.old_id = tl.assembly_id
  WHERE tl.company_id = p_source_company_id;
END;
$$;


ALTER FUNCTION "public"."clone_starter_catalog"("p_source_company_id" "uuid", "p_target_company_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clone_starter_catalog"("p_target_company_id" "uuid", "p_assembly_source_company_id" "uuid" DEFAULT '01fceba0-b908-405c-a240-8afaaeb1fe77'::"uuid", "p_template_source_company_id" "uuid" DEFAULT 'f5c500b5-b051-4d3c-8b52-7b7887c3d348'::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_target_company_id IS NULL THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE _asm_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _tpl_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;

  IF p_assembly_source_company_id IS NOT NULL AND p_assembly_source_company_id <> p_target_company_id THEN
    INSERT INTO _asm_map (old_id, new_id)
    SELECT a.id, gen_random_uuid()
    FROM public.assemblies a
    WHERE a.company_id = p_assembly_source_company_id
      AND EXISTS (SELECT 1 FROM public.assembly_items ai WHERE ai.assembly_id = a.id);

    INSERT INTO public.assemblies (
      id, company_id, name, category, unit_label, notes, created_at, updated_at,
      takeoff_divisor, created_by, client_id, data, description, photos, project_id, signatures, status, title
    )
    SELECT
      m.new_id, p_target_company_id, a.name, a.category, a.unit_label, a.notes, now(), now(),
      a.takeoff_divisor, a.created_by, NULL, a.data, a.description, a.photos, NULL, NULL, a.status, a.title
    FROM public.assemblies a
    JOIN _asm_map m ON m.old_id = a.id;

    INSERT INTO public.assembly_items (
      id, company_id, assembly_id, position, item_type, material_id, description, unit, qty_per_unit, waste_pct, unit_cost, hours_per_unit
    )
    SELECT
      gen_random_uuid(), p_target_company_id, m.new_id, ai.position, ai.item_type, ai.material_id,
      ai.description, ai.unit, ai.qty_per_unit, ai.waste_pct, ai.unit_cost, ai.hours_per_unit
    FROM public.assembly_items ai
    JOIN _asm_map m ON m.old_id = ai.assembly_id
    WHERE ai.company_id = p_assembly_source_company_id;
  END IF;

  IF p_template_source_company_id IS NOT NULL AND p_template_source_company_id <> p_target_company_id THEN
    INSERT INTO _tpl_map (old_id, new_id)
    SELECT id, gen_random_uuid()
    FROM public.estimate_templates
    WHERE company_id = p_template_source_company_id;

    INSERT INTO public.estimate_templates (
      id, company_id, name, description, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions, created_at
    )
    SELECT
      m.new_id, p_target_company_id, t.name, t.description, t.labour_factor, t.contingency_pct,
      t.overhead_pct, t.tax_pct, t.tax2_pct, t.inclusions, t.exclusions, now()
    FROM public.estimate_templates t
    JOIN _tpl_map m ON m.old_id = t.id;

    INSERT INTO public.estimate_template_lines (
      id, company_id, template_id, position, item_type, description, unit, markup, group_label, assembly_id, material_id, labour_hours, is_optional
    )
    SELECT
      gen_random_uuid(), p_target_company_id, tm.new_id, tl.position, tl.item_type, tl.description,
      tl.unit, tl.markup, tl.group_label, am.new_id, tl.material_id, tl.labour_hours, tl.is_optional
    FROM public.estimate_template_lines tl
    JOIN _tpl_map tm ON tm.old_id = tl.template_id
    LEFT JOIN _asm_map am ON am.old_id = tl.assembly_id
    WHERE tl.company_id = p_template_source_company_id;
  END IF;
END;
$$;


ALTER FUNCTION "public"."clone_starter_catalog"("p_target_company_id" "uuid", "p_assembly_source_company_id" "uuid", "p_template_source_company_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."close_company"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."close_company"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."company_billing_ids"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."company_billing_ids"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."company_is_active"("p_company" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.companies c
    where c.id = p_company
      and (c.subscription_status in ('active', 'past_due')
           or (c.subscription_status = 'trialing' and c.trial_ends_at > now()))
  )
$$;


ALTER FUNCTION "public"."company_is_active"("p_company" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."company_rates"() RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_company record;
begin
  select *
  into v_company
  from public.companies
  where id = '8a3e9a10-2dfe-4753-98f1-373ab4b25511'::uuid
  limit 1;

  return jsonb_build_object(
    'default_material_markup', coalesce(v_company.default_material_markup, 15.00),
    'default_labour_markup', coalesce(v_company.default_labour_markup, 25.00),
    'default_holdback_pct', coalesce(v_company.default_holdback_pct, 0),
    'target_margin_pct', coalesce(v_company.target_margin_pct, 20.00),
    'default_markup', coalesce(v_company.default_markup, '15'),
    'default_tax', coalesce(v_company.default_tax, '5'),
    'default_labour_rate', coalesce(v_company.default_labour_rate, '0'),
    'overtime_multiplier', coalesce(v_company.overtime_multiplier, 1.50),
    'overtime_after_hours', coalesce(v_company.overtime_after_hours, 8.00)
  );
end;
$$;


ALTER FUNCTION "public"."company_rates"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."company_rates"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."company_rates"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."company_time_zone"("p_province" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case p_province
    when 'AB' then 'America/Edmonton'
    when 'BC' then 'America/Vancouver'
    when 'SK' then 'America/Regina'
    when 'MB' then 'America/Winnipeg'
    when 'ON' then 'America/Toronto'
    when 'QC' then 'America/Toronto'
    when 'NB' then 'America/Moncton'
    when 'NS' then 'America/Halifax'
    when 'PE' then 'America/Halifax'
    when 'NL' then 'America/St_Johns'
    when 'YT' then 'America/Whitehorse'
    when 'NT' then 'America/Yellowknife'
    when 'NU' then 'America/Iqaluit'
    else 'America/Toronto'
  end
$$;


ALTER FUNCTION "public"."company_time_zone"("p_province" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_ai_message"() RETURNS TABLE("allowed" boolean, "used" integer, "daily_limit" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_company uuid := public.user_company_id();
  v_limit integer;
  v_used integer;
begin
  if v_company is null then
    return query select false, 0, 0;
    return;
  end if;

  select
    case
      when c.subscription_status in ('active', 'past_due') then 400
      when c.subscription_status = 'trialing'
        and c.trial_ends_at > now() then 40
      else 0
    end
  into v_limit
  from public.companies c
  where c.id = v_company;

  if v_limit is null then
    return query select false, 0, 0;
    return;
  end if;

  insert into public.ai_usage (
    company_id,
    day,
    messages
  )
  values (
    v_company,
    current_date,
    0
  )
  on conflict (company_id, day) do nothing;

  update public.ai_usage
  set messages = messages + 1
  where company_id = v_company
    and day = current_date
    and messages < v_limit
  returning messages into v_used;

  if v_used is null then
    select messages
    into v_used
    from public.ai_usage
    where company_id = v_company
      and day = current_date;
  end if;

  return query
  select
    coalesce(v_used, 0) > 0
      and coalesce(v_used, 0) <= v_limit,
    coalesce(v_used, 0),
    v_limit;
end
$$;


ALTER FUNCTION "public"."consume_ai_message"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_ai_message"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."consume_ai_message"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_user_rate_limit"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."consume_user_rate_limit"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."create_company"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."create_company"("p_ids" "uuid"[]) OWNER TO "postgres";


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

  -- Seed starter catalog (assemblies with items + estimate templates)
  PERFORM public.clone_starter_catalog(
    v_company,
    '01fceba0-b908-405c-a240-8afaaeb1fe77'::uuid,
    'f5c500b5-b051-4d3c-8b52-7b7887c3d348'::uuid
  );

  return v_company;
end
$_$;


ALTER FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_draw_from_project"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."create_draw_from_project"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."create_invoice_from_draw"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."create_invoice_from_draw"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_invoice_from_project"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."create_invoice_from_project"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_proposal_from_estimate"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."create_proposal_from_estimate"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text" DEFAULT NULL::"text", "p_valid_days" integer DEFAULT 30) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_proposal_header_share"("p_proposal" "uuid", "p_token_hash" "text") RETURNS timestamp with time zone
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
      declare
        v_proposal jsonb;
        v_company_id uuid;
        v_expires timestamptz;
      begin
        if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
          raise exception 'You do not have permission to share this proposal.' using errcode = '42501';
        end if;
        if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
          raise exception 'Invalid link.' using errcode = '22023';
        end if;

        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = public.user_company_id() for update'
          into v_proposal using p_proposal;
        if v_proposal is null then
          raise exception 'Proposal not found' using errcode = 'P0002';
        end if;
        if lower(coalesce(v_proposal->>'status', '')) <> 'pending' then
          raise exception 'Set the proposal to Sent before sharing it with the client.' using errcode = 'P0001';
        end if;

        v_company_id := (v_proposal->>'company_id')::uuid;
        v_expires := coalesce(((v_proposal->>'valid_until')::date + 1)::timestamptz, now() + interval '30 days');
        if v_expires <= now() then
          raise exception 'The prices on this proposal have expired. Change "Prices valid until" before sharing it.' using errcode = 'P0001';
        end if;

        update public.proposal_shares
        set revoked_at = now()
        where proposal_header_id = p_proposal and revoked_at is null and decided_at is null;
        insert into public.proposal_shares(company_id, proposal_id, proposal_header_id, token_hash, created_by, expires_at)
        values (v_company_id, null, p_proposal, p_token_hash, auth.uid(), v_expires);
        return v_expires;
      end
      $_$;


ALTER FUNCTION "public"."create_proposal_header_share"("p_proposal" "uuid", "p_token_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_proposal_share"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."create_proposal_share"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."dashboard_figures"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."dashboard_figures"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."decide_timecards"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."decide_timecards"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."decide_timecards"("p_ids" "uuid"[], "p_action" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
    declare
      v_target text;
      v_from text[];
      v_card record;
      v_done integer := 0;
      v_skipped jsonb := '[]'::jsonb;
    begin
      case p_action
        when 'approve' then v_target := 'Approved'; v_from := array['Submitted', 'Rejected'];
        when 'reject' then v_target := 'Rejected'; v_from := array['Submitted', 'Approved'];
        when 'unapprove' then v_target := 'Submitted'; v_from := array['Approved'];
        when 'reopen' then v_target := 'Approved'; v_from := array['Exported'];
        else raise exception 'Unknown action.' using errcode = '22023';
      end case;
      if coalesce(array_length(p_ids, 1), 0) > 500 then
        raise exception 'Up to 500 timecards at a time.' using errcode = '22023';
      end if;

      for v_card in
        select t.id, t.employee_name from public.timecards t where t.id = any(p_ids) and t.status = any(v_from)
      loop
        begin
          update public.timecards t
          set status = v_target, reject_reason = case when v_target = 'Rejected' then p_reason else t.reject_reason end
          where t.id = v_card.id;
          if found then
            v_done := v_done + 1;
          end if;
        exception when sqlstate 'P0001' or sqlstate '22023' then
          v_skipped := v_skipped || jsonb_build_object('id', v_card.id, 'worker', v_card.employee_name, 'reason', sqlerrm);
        end;
      end loop;
      return jsonb_build_object('done', v_done, 'skipped', v_skipped);
    end
    $$;


ALTER FUNCTION "public"."decide_timecards"("p_ids" "uuid"[], "p_action" "text", "p_reason" "text") OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."dismiss_alert"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."dismiss_alert"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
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
          from public.estimate_headers h
          left join public.estimate_lines l on l.estimate_id = h.id
          where h.id = p_estimate group by h.id
        ),
        y as (select *, round(lt*c/100,2) cont from x),
        z as (select *, round((lt+cont)*o/100,2) oh from y),
        w as (select *, (lt+cont+oh) sub from z)
        select cost, lt, cont, oh, sub, round(sub*t/100,2), round(sub*(1+t/100),2), opt from w
      $$;


ALTER FUNCTION "public"."estimate_totals"("p_estimate" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."export_timecards"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."export_timecards"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."export_timecards"("p_from" "date", "p_to" "date", "p_again" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_company uuid := public.user_company_id();
      v_rows jsonb;
    begin
      if coalesce(public.user_rank(), 0) < 3 then
        raise exception 'Only a project manager or above can export payroll.' using errcode = '42501';
      end if;
      if p_again then
        select coalesce(jsonb_agg(to_jsonb(t) order by t.employee_name, t.work_date), '[]'::jsonb) into v_rows
        from public.timecards t where t.company_id = v_company and t.status = 'Exported' and t.work_date between p_from and p_to;
      else
        if not public.company_can_write() then
          raise exception 'Your trial or subscription has ended.' using errcode = '42501';
        end if;
        with moved as (
          update public.timecards t set status = 'Exported'
          where t.company_id = v_company and t.status = 'Approved' and t.work_date between p_from and p_to
          returning t.*
        )
        select coalesce(jsonb_agg(to_jsonb(m) order by m.employee_name, m.work_date), '[]'::jsonb) into v_rows from moved m;
      end if;
      return v_rows;
    end
    $$;


ALTER FUNCTION "public"."export_timecards"("p_from" "date", "p_to" "date", "p_again" boolean) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."guard_timecard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_uid uuid := auth.uid();
      v_rank integer := coalesce(public.user_rank(), 0);
      v_system boolean := auth.uid() is null;  -- the server's service role or a migration, not a person
      v_old_status text;
      v_was_final boolean;
      v_self boolean;
      v_name text;
      v_mult numeric;
      v_rate numeric;
      v_total numeric;
      v_elsewhere numeric;
      -- Everything the system itself may change on an approved card
      v_fixed text[] := array['status', 'reject_reason', 'hourly_cost', 'labour_cost', 'approved_by', 'approved_by_name', 'approved_at', 'exported_at', 'updated_at', 'created_by'];
    begin
      if tg_op = 'DELETE' then
        if not v_system and old.status in ('Approved', 'Exported') then
          raise exception 'This timecard is approved. Un-approve it before deleting it.' using errcode = 'P0001';
        end if;
        return old;
      end if;

      if tg_op = 'UPDATE' then
        new.updated_at := now();
        new.company_id := old.company_id;
        -- The author is fixed, unless the login it points at has been deleted
        if new.created_by is not null or old.created_by is null
           or exists (select 1 from auth.users u where u.id = old.created_by) then
          new.created_by := old.created_by;
        end if;
      elsif not v_system and new.company_id is distinct from public.user_company_id() then
        raise exception 'That timecard belongs to another company.' using errcode = '42501';
      end if;

      if tg_op = 'INSERT' and new.status is null then
        new.status := 'Submitted';
      end if;
      if new.status not in ('Submitted', 'Approved', 'Rejected', 'Exported') then
        raise exception 'That is not a timecard status.' using errcode = '22023';
      end if;

      v_old_status := case when tg_op = 'INSERT' then 'Submitted' else old.status end;
      v_was_final := tg_op = 'UPDATE' and old.status in ('Approved', 'Exported');

      -- Approved and exported cards change only by moving their status
      if not v_system and v_was_final and (to_jsonb(new) - v_fixed) is distinct from (to_jsonb(old) - v_fixed) then
        raise exception 'This timecard is approved and locked. Un-approve it to make changes.' using errcode = 'P0001';
      end if;

      -- Who the card is for. An electrician's card is always their own.
      if not v_system and v_rank < 2 then
        if tg_op = 'INSERT' then
          new.worker_user_id := v_uid;
          new.employee_id := null;
        else
          new.worker_user_id := old.worker_user_id;
          new.employee_id := old.employee_id;
          new.employee_name := old.employee_name;
        end if;
      elsif not v_was_final then
        -- Moving a card to a different person takes it off the old one, whichever side was picked
        if tg_op = 'UPDATE' and new.employee_id is distinct from old.employee_id
           and new.worker_user_id is not distinct from old.worker_user_id then
          new.worker_user_id := null;
        elsif tg_op = 'UPDATE' and new.worker_user_id is distinct from old.worker_user_id
           and new.employee_id is not distinct from old.employee_id and new.worker_user_id is not null then
          new.employee_id := null;
        end if;
        if new.worker_user_id is null and new.employee_id is not null then
          select cu.user_id into new.worker_user_id
          from public.employees e
          join public.company_users cu
            on cu.company_id = e.company_id
           and public.role_rank(cu.role) >= 1
           and lower(nullif(btrim(to_jsonb(cu) ->> 'email'), '')) = lower(nullif(btrim(to_jsonb(e) ->> 'email'), ''))
          where e.id = new.employee_id and e.company_id = new.company_id
          limit 1;
        elsif new.worker_user_id is not null and (tg_op = 'INSERT' or new.worker_user_id is distinct from old.worker_user_id)
          and not exists (
            select 1 from public.company_users cu
            where cu.user_id = new.worker_user_id and cu.company_id = new.company_id and public.role_rank(cu.role) >= 1
          ) then
          raise exception 'Pick the worker from the list.' using errcode = '22023';
        end if;
      end if;

      -- A picked worker's card carries their real name, so the board and the payroll file can't
      -- credit the hours to someone else. Only a card with nobody picked keeps a typed name.
      if not v_was_final and (tg_op = 'INSERT' or v_rank >= 2 or v_system) then
        if new.worker_user_id is not null then
          v_name := public.timecard_member_name(new.company_id, new.worker_user_id);
        elsif new.employee_id is not null then
          v_name := public.timecard_employee_name(new.company_id, new.employee_id);
        end if;
        new.employee_name := coalesce(v_name, new.employee_name);
      end if;

      -- A foreman can't write himself off a card that is his, in one update or in two
      if not v_system and v_rank = 2 and tg_op = 'UPDATE' and not v_was_final
         and (new.worker_user_id is distinct from old.worker_user_id
              or new.employee_id is distinct from old.employee_id
              or (new.worker_user_id is null and new.employee_id is null and new.employee_name is distinct from old.employee_name))
         and public.timecard_is_own(v_uid, old.company_id, old.worker_user_id, old.employee_id, old.employee_name) then
        raise exception 'This is your own timecard. Ask a project manager to change who it is for.' using errcode = 'P0001';
      end if;

      -- A date is what puts a card on the weekly board and in a payroll file
      if new.work_date is null then
        if tg_op = 'INSERT' then
          new.work_date := current_date;
        elsif old.work_date is null then
          new.work_date := old.created_at::date;
        else
          raise exception 'Pick a date for this timecard.' using errcode = '22023';
        end if;
      end if;

      -- Hours: checked when they could have changed and whenever a card is approved
      if tg_op = 'INSERT' or new.status in ('Approved', 'Exported') and not v_was_final
         or new.regular_hours is distinct from old.regular_hours or new.overtime_hours is distinct from old.overtime_hours then
        new.regular_hours := round(coalesce(new.regular_hours, 0), 2);
        new.overtime_hours := round(coalesce(new.overtime_hours, 0), 2);
        v_total := new.regular_hours + new.overtime_hours;
        if new.regular_hours < 0 or new.overtime_hours < 0 then
          raise exception 'Hours cannot be negative.' using errcode = '22023';
        elsif v_total <= 0 then
          raise exception 'Enter the hours worked.' using errcode = '22023';
        elsif v_total > 24 then
          raise exception 'A timecard cannot be more than 24 hours in one day.' using errcode = '22023';
        end if;
      end if;

      -- Status moves
      if not v_system and new.status is distinct from v_old_status then
        if new.status = 'Exported' then
          if v_old_status <> 'Approved' or v_rank < 3 then
            raise exception 'Only a project manager or above can export approved timecards.' using errcode = 'P0001';
          end if;
        elsif v_old_status = 'Exported' then
          if new.status <> 'Approved' or v_rank < 3 then
            raise exception 'Only a project manager or above can reopen an exported timecard, and it goes back to Approved.' using errcode = 'P0001';
          end if;
        elsif new.status in ('Approved', 'Rejected') or v_old_status = 'Approved' then
          if v_rank < 2 then
            raise exception 'Only a foreman or above can approve or reject timecards.' using errcode = 'P0001';
          end if;
          if v_rank < 3 then
            -- A card with no worker picked counts as its author's own
            v_self := (new.worker_user_id is null and new.employee_id is null and new.created_by = v_uid)
              or public.timecard_is_own(v_uid, new.company_id, new.worker_user_id, new.employee_id, new.employee_name);
            if coalesce(v_self, false) then
              raise exception 'You cannot approve your own timecard. Ask a project manager.' using errcode = 'P0001';
            end if;
          end if;
        end if;
      end if;

      -- The same limit across one person's cards for the day, so a repeated entry can't double
      -- their hours. A rejected card doesn't count. A typed name isn't a person we can identify.
      if not v_system and not v_was_final and new.status <> 'Rejected'
         and (new.worker_user_id is not null or new.employee_id is not null)
         and (tg_op = 'INSERT' or old.status = 'Rejected' or new.status = 'Approved'
              or new.work_date is distinct from old.work_date
              or new.worker_user_id is distinct from old.worker_user_id
              or new.employee_id is distinct from old.employee_id
              or new.regular_hours is distinct from old.regular_hours
              or new.overtime_hours is distinct from old.overtime_hours) then
        perform pg_advisory_xact_lock(hashtextextended(new.company_id::text || new.work_date::text, 0));
        select coalesce(sum(coalesce(t.regular_hours, 0) + coalesce(t.overtime_hours, 0)), 0) into v_elsewhere
        from public.timecards t
        where t.company_id = new.company_id and t.work_date = new.work_date and t.status <> 'Rejected' and t.id <> new.id
          and (t.worker_user_id = new.worker_user_id or t.employee_id = new.employee_id);
        if v_elsewhere + coalesce(new.regular_hours, 0) + coalesce(new.overtime_hours, 0) > 24 then
          raise exception '% already has % hours on %. One person cannot have more than 24 hours in one day.',
            new.employee_name, trim_scale(v_elsewhere), new.work_date using errcode = '22023';
        end if;
      end if;

      -- The login and the employee record have to be one person, or nobody knows whose rate this
      -- is. Same email is the only proof: a name is whatever someone typed on their own login.
      if not v_system and new.status = 'Approved' and not v_was_final
         and new.worker_user_id is not null and new.employee_id is not null
         and not exists (
           select 1 from public.employees e
           where e.id = new.employee_id and e.company_id = new.company_id
             and lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = lower(public.timecard_login_email(new.company_id, new.worker_user_id))
         ) then
        raise exception 'The worker and the employee record on this timecard are different people. Pick the worker again.' using errcode = 'P0001';
      end if;

      -- What approval records. A client can't set any of this.
      if new.status in ('Approved', 'Exported') then
        if v_was_final then
          new.hourly_cost := old.hourly_cost;
          new.labour_cost := old.labour_cost;
          new.approved_by := old.approved_by;
          new.approved_by_name := old.approved_by_name;
          new.approved_at := old.approved_at;
        else
          select c.overtime_multiplier into v_mult from public.companies c where c.id = new.company_id;
          v_rate := public.timecard_rate(new.company_id, new.employee_id, new.worker_user_id, new.employee_name);
          new.hourly_cost := round(v_rate, 2);
          new.labour_cost := round(new.regular_hours * v_rate + new.overtime_hours * v_rate * coalesce(v_mult, 1.5), 2);
          new.approved_by := v_uid;
          new.approved_by_name := public.timecard_member_name(new.company_id, v_uid);
          new.approved_at := now();
        end if;
        new.exported_at := case when new.status = 'Approved' then null
                                when tg_op = 'UPDATE' and old.status = 'Exported' then old.exported_at
                                else now() end;
        new.reject_reason := null;
      else
        new.hourly_cost := null;
        new.labour_cost := null;
        new.approved_by := null;
        new.approved_by_name := null;
        new.approved_at := null;
        new.exported_at := null;
        new.reject_reason := case when new.status = 'Rejected' then left(nullif(btrim(new.reject_reason), ''), 500) end;
      end if;

      -- The job and the employee record have to be this company's (Production has no
      -- guard_record_links trigger to check them).
      if new.project_id is not null and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id)
         and not exists (select 1 from public.projects p where p.id = new.project_id and p.company_id = new.company_id) then
        raise exception 'The project you picked could not be found in your company.' using errcode = '22023';
      end if;
      if new.employee_id is not null and (tg_op = 'INSERT' or new.employee_id is distinct from old.employee_id)
         and not exists (select 1 from public.employees e where e.id = new.employee_id and e.company_id = new.company_id) then
        raise exception 'The employee you picked could not be found in your company.' using errcode = '22023';
      end if;

      -- Production's legacy owner column (its alerts policy reads it) always follows the worker,
      -- so nobody can point a card's alerts at someone else
      new := jsonb_populate_record(new, jsonb_build_object('user_id', new.worker_user_id));

      return new;
    end
    $$;


ALTER FUNCTION "public"."guard_timecard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_company_role"("roles" "text"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(public.current_company_role() = any(roles), false) $$;


ALTER FUNCTION "public"."has_company_role"("roles" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_finite_number"("p_val" numeric) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select p_val is not null
     and p_val <> 'NaN'::numeric
     and p_val <> 'Infinity'::numeric
     and p_val <> '-Infinity'::numeric;
$$;


ALTER FUNCTION "public"."is_finite_number"("p_val" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."job_cost_rollup"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."job_cost_rollup"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."job_cost_rollup"("p_project" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
    $$;


ALTER FUNCTION "public"."job_cost_rollup"("p_project" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_alerts"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."list_my_alerts"("p_ids" "uuid"[]) OWNER TO "postgres";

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
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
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


CREATE OR REPLACE FUNCTION "public"."my_alert_summary"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."my_alert_summary"("p_ids" "uuid"[]) OWNER TO "postgres";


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
      end $$;


ALTER FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_approvals_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Approvals are permanent records; revoke instead' using errcode = 'P0001';
  end if;
  if old.revoked_at is not null
     or new.revoked_at is null
     or (new.id, new.enrollment_id, new.campaign_id, new.prospect_id, new.step_number, new.approved_by, new.approved_at, new.approved_content_hash)
        is distinct from (old.id, old.enrollment_id, old.campaign_id, old.prospect_id, old.step_number, old.approved_by, old.approved_at, old.approved_content_hash) then
    raise exception 'Approvals are permanent records; they can only be revoked once' using errcode = 'P0001';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."outreach_approvals_guard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_approve_first_contact"("p_enrollment_id" "uuid", "p_content_hash" "text", "p_approved_by" "text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  e public.outreach_enrollments%rowtype;
  p public.outreach_prospects%rowtype;
  c public.outreach_campaigns%rowtype;
  v_id uuid;
begin
  if coalesce(btrim(p_approved_by), '') = '' then raise exception 'An approver is required' using errcode = '22023'; end if;
  if p_content_hash is null or p_content_hash !~ '^[0-9a-f]{64}$' then raise exception 'Content hash is not valid' using errcode = '22023'; end if;
  select * into e from public.outreach_enrollments where id = p_enrollment_id for update;
  if not found then raise exception 'Enrollment not found' using errcode = 'P0002'; end if;
  if e.status <> 'pending_approval' then raise exception 'This enrollment is not waiting for approval' using errcode = 'P0001'; end if;
  select * into c from public.outreach_campaigns where id = e.campaign_id;
  if c.status = 'archived' then raise exception 'This campaign is archived' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.outreach_sequence_steps where campaign_id = e.campaign_id and step_number = 1) then
    raise exception 'This campaign has no first step to approve' using errcode = 'P0001';
  end if;
  select * into p from public.outreach_prospects where id = e.prospect_id;
  if p.do_not_contact or p.verification_status in ('invalid', 'disqualified') or public.outreach_suppression_reason(p.email) is not null then
    raise exception 'This contact is suppressed or not eligible for outreach' using errcode = 'P0001';
  end if;
  if p.verification_status <> 'verified' then
    raise exception 'Verify where this contact came from before approving first contact' using errcode = 'P0001';
  end if;
  insert into public.outreach_approvals (enrollment_id, campaign_id, prospect_id, step_number, approved_by, approved_content_hash)
  values (e.id, e.campaign_id, e.prospect_id, 1, btrim(p_approved_by), p_content_hash)
  returning id into v_id;
  update public.outreach_enrollments set status = 'active', next_step_due_at = now() where id = e.id;
  perform public.outreach_audit(p_approved_by, 'approval.granted', 'allowed', null, e.campaign_id, e.prospect_id, e.id, null,
    jsonb_build_object('approval_id', v_id, 'content_hash', p_content_hash));
  return v_id;
end $_$;


ALTER FUNCTION "public"."outreach_approve_first_contact"("p_enrollment_id" "uuid", "p_content_hash" "text", "p_approved_by" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_audit"("p_actor" "text", "p_action" "text", "p_outcome" "text", "p_reason" "text", "p_campaign_id" "uuid", "p_prospect_id" "uuid", "p_enrollment_id" "uuid", "p_message_id" "uuid", "p_detail" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  insert into public.outreach_audit_logs (actor, action, outcome, reason, campaign_id, prospect_id, enrollment_id, message_id, detail)
  values (coalesce(nullif(btrim(p_actor), ''), 'system'), p_action, p_outcome, p_reason, p_campaign_id, p_prospect_id, p_enrollment_id, p_message_id, coalesce(p_detail, '{}'::jsonb));
$$;


ALTER FUNCTION "public"."outreach_audit"("p_actor" "text", "p_action" "text", "p_outcome" "text", "p_reason" "text", "p_campaign_id" "uuid", "p_prospect_id" "uuid", "p_enrollment_id" "uuid", "p_message_id" "uuid", "p_detail" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_audit_append_only"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  raise exception 'Outreach audit records cannot be changed or deleted' using errcode = 'P0001';
end $$;


ALTER FUNCTION "public"."outreach_audit_append_only"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_campaigns_archived"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if old.status = 'archived' and new.status <> 'archived' then
    raise exception 'An archived campaign cannot be reopened. Create a new campaign instead.' using errcode = 'P0001';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."outreach_campaigns_archived"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_claim_step"("p_enrollment_id" "uuid", "p_step_number" integer, "p_to_email" "text", "p_subject" "text", "p_content_hash" "text", "p_dry_run" boolean, "p_actor" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  e public.outreach_enrollments%rowtype;
  c public.outreach_campaigns%rowtype;
  p public.outreach_prospects%rowtype;
  m public.outreach_messages%rowtype;
  v_approval uuid;
  v_hash text;
  v_reason text;
  v_key text;
  v_detail jsonb := jsonb_build_object('step_number', p_step_number, 'content_hash', p_content_hash, 'dry_run', p_dry_run);
begin
  select * into e from public.outreach_enrollments where id = p_enrollment_id for update;
  if not found then
    perform public.outreach_audit(p_actor, 'send.attempt', 'blocked', 'enrollment_not_found', null, null, p_enrollment_id, null, v_detail);
    return jsonb_build_object('outcome', 'blocked', 'reason', 'enrollment_not_found');
  end if;

  -- Gate order matters: the checks that stop a sequence for good run before anything else
  select * into p from public.outreach_prospects where id = e.prospect_id;
  select * into c from public.outreach_campaigns where id = e.campaign_id;
  v_reason := case
    when e.status <> 'active' then 'enrollment_' || e.status
    when p.do_not_contact then 'dnc'
    when p.verification_status in ('invalid', 'disqualified') then p.verification_status
    when public.outreach_suppression_reason(p.email) is not null then 'suppressed'
  end;
  if v_reason in ('dnc', 'invalid', 'disqualified', 'suppressed') then
    perform public.outreach_stop_enrollments(array[p.id], v_reason, p_actor, v_detail);
  end if;
  if v_reason is null then
    v_reason := case
      when c.status <> 'active' then 'campaign_' || c.status
      when p.verification_status <> 'verified' then 'unverified'
      when lower(btrim(p_to_email)) is distinct from p.email then 'recipient_mismatch'
      when p_step_number is distinct from e.current_step + 1 then 'out_of_order'
      when not exists (select 1 from public.outreach_sequence_steps where campaign_id = c.id and step_number = p_step_number) then 'no_such_step'
      when e.next_step_due_at is null or e.next_step_due_at > now() then 'not_due'
      when p_content_hash is null or p_content_hash !~ '^[0-9a-f]{64}$' then 'invalid_content_hash'
    end;
  end if;

  if v_reason is null and p_step_number = 1 then
    select id, approved_content_hash into v_approval, v_hash from public.outreach_approvals
     where enrollment_id = e.id and step_number = 1 and revoked_at is null;
    if v_approval is null then v_reason := 'approval_required';
    elsif v_hash <> p_content_hash then v_reason := 'approval_content_changed';
    end if;
  end if;

  if v_reason is not null then
    perform public.outreach_audit(p_actor, 'send.attempt', 'blocked', v_reason, e.campaign_id, e.prospect_id, e.id, null, v_detail);
    return jsonb_build_object('outcome', 'blocked', 'reason', v_reason);
  end if;

  v_key := e.campaign_id::text || ':' || e.prospect_id::text || ':' || p_step_number::text;
  select * into m from public.outreach_messages where idempotency_key = v_key for update;
  if found and (m.status <> 'failed' or p_dry_run) then
    perform public.outreach_audit(p_actor, 'send.attempt', 'blocked', 'duplicate', e.campaign_id, e.prospect_id, e.id, m.id, v_detail);
    return jsonb_build_object('outcome', 'duplicate', 'reason', 'already_' || m.status, 'message_id', m.id);
  end if;

  if p_dry_run then
    perform public.outreach_audit(p_actor, 'send.attempt', 'dry_run', 'outreach_disabled', e.campaign_id, e.prospect_id, e.id, null, v_detail);
    return jsonb_build_object('outcome', 'dry_run', 'reason', 'outreach_disabled');
  end if;

  if found then
    -- A failed send may be retried, a bounded number of times, under the same key
    if m.attempts >= 3 then
      perform public.outreach_audit(p_actor, 'send.attempt', 'blocked', 'max_attempts', e.campaign_id, e.prospect_id, e.id, m.id, v_detail);
      return jsonb_build_object('outcome', 'blocked', 'reason', 'max_attempts', 'message_id', m.id);
    end if;
    -- Resend retains idempotency keys for 24 hours. After this margin, automatic retry could send
    -- a duplicate if the provider accepted an earlier request but our result write was lost.
    if m.created_at < now() - interval '23 hours' then
      perform public.outreach_audit(p_actor, 'send.attempt', 'blocked', 'idempotency_window_expired', e.campaign_id, e.prospect_id, e.id, m.id, v_detail);
      return jsonb_build_object('outcome', 'blocked', 'reason', 'idempotency_window_expired', 'message_id', m.id);
    end if;
    update public.outreach_messages set status = 'queued', attempts = m.attempts + 1, error = null, subject = p_subject, content_hash = p_content_hash
     where id = m.id returning * into m;
  else
    insert into public.outreach_messages (enrollment_id, campaign_id, prospect_id, step_number, idempotency_key, approval_id, to_email, subject, content_hash)
    values (e.id, e.campaign_id, e.prospect_id, p_step_number, v_key, v_approval, p.email, p_subject, p_content_hash)
    returning * into m;
  end if;
  perform public.outreach_audit(p_actor, 'send.attempt', 'allowed', null, e.campaign_id, e.prospect_id, e.id, m.id, v_detail);
  return jsonb_build_object('outcome', 'claimed', 'message_id', m.id);
end $_$;


ALTER FUNCTION "public"."outreach_claim_step"("p_enrollment_id" "uuid", "p_step_number" integer, "p_to_email" "text", "p_subject" "text", "p_content_hash" "text", "p_dry_run" boolean, "p_actor" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_create_campaign"("p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_created_by" "text", "p_steps" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_campaign_id uuid;
begin
  perform public.outreach_validate_steps(p_steps);
  insert into public.outreach_campaigns (name, sender_name, mailing_address, created_by)
  values (p_name, p_sender_name, p_mailing_address, p_created_by)
  returning id into v_campaign_id;
  insert into public.outreach_sequence_steps (campaign_id, step_number, delay_days, subject, body_text)
  select v_campaign_id, s.step_number, s.delay_days, s.subject, s.body_text
    from jsonb_to_recordset(p_steps) as s(step_number integer, delay_days integer, subject text, body_text text);
  perform public.outreach_audit(p_created_by, 'campaign.created', 'info', null, v_campaign_id, null, null, null,
    jsonb_build_object('steps', jsonb_array_length(p_steps)));
  return v_campaign_id;
end $$;


ALTER FUNCTION "public"."outreach_create_campaign"("p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_created_by" "text", "p_steps" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_enrollment_created"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  perform public.outreach_audit(new.created_by, 'enrollment.created', 'info', null, new.campaign_id, new.prospect_id, new.id, null, '{}'::jsonb);
  return new;
end $$;


ALTER FUNCTION "public"."outreach_enrollment_created"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_enrollment_eligible"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  p public.outreach_prospects%rowtype;
begin
  -- Lock the prospect so two concurrent requests cannot enroll them in parallel campaigns.
  select * into p from public.outreach_prospects where id = new.prospect_id for update;
  if not found then raise exception 'Contact not found' using errcode = 'P0002'; end if;
  if p.do_not_contact or p.verification_status in ('invalid', 'disqualified') or public.outreach_suppression_reason(p.email) is not null then
    raise exception 'This contact is suppressed or not eligible for outreach' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.outreach_enrollments e where e.prospect_id = new.prospect_id and e.status in ('pending_approval', 'active', 'paused')) then
    raise exception 'This contact already has an unfinished campaign sequence' using errcode = '23505';
  end if;
  if new.status <> 'pending_approval' or new.current_step <> 0 then
    raise exception 'New enrollments start waiting for approval' using errcode = 'P0001';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."outreach_enrollment_eligible"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_enrollments_terminal"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if old.status in ('completed', 'stopped') then
    raise exception 'This sequence has finished and cannot be restarted' using errcode = 'P0001';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."outreach_enrollments_terminal"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_halt"("p_email" "text", "p_reason" "text", "p_actor" "text", "p_detail" "jsonb" DEFAULT '{}'::"jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  v_email text := lower(btrim(p_email));
  v_ids uuid[];
  n integer;
begin
  if p_reason not in ('reply', 'unsubscribe', 'hard_bounce', 'complaint', 'dnc', 'invalid', 'disqualified') then
    raise exception 'Unknown stop reason' using errcode = '22023';
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email is not valid' using errcode = '22023'; end if;

  -- Counted first: the suppression trigger below may do the stopping itself
  select coalesce(array_agg(id), '{}') into v_ids from public.outreach_prospects where email = v_email;
  select count(*) into n from public.outreach_enrollments where prospect_id = any(v_ids) and status in ('pending_approval', 'active', 'paused');

  if p_reason = 'dnc' then update public.outreach_prospects set do_not_contact = true where email = v_email; end if;
  if p_reason in ('invalid', 'disqualified') then update public.outreach_prospects set verification_status = p_reason where email = v_email; end if;
  -- Everything but a reply or a disqualification is an opt-out or a dead address: suppress it globally
  if p_reason in ('unsubscribe', 'hard_bounce', 'complaint', 'dnc', 'invalid') then
    insert into public.outreach_suppressions (email, reason, source) values (v_email, p_reason, coalesce(nullif(btrim(p_actor), ''), 'system'))
    on conflict (email) where email is not null do nothing;
  end if;

  -- Covers a reply, a disqualification, and an address that was already suppressed (so no trigger fired)
  perform public.outreach_stop_enrollments(v_ids, p_reason, p_actor, p_detail);
  perform public.outreach_audit(p_actor, 'halt', 'info', p_reason, null, v_ids[1], null, null, coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('stopped', n));
  return n;
end $_$;


ALTER FUNCTION "public"."outreach_halt"("p_email" "text", "p_reason" "text", "p_actor" "text", "p_detail" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_prospect_created"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  perform public.outreach_audit(new.collected_by, 'prospect.created', 'info', null, null, new.id, null, null,
    jsonb_build_object('source_type', new.source_type, 'source_url', new.source_url, 'email_origin', new.email_origin,
      'consent_basis', new.consent_basis, 'collected_at', new.collected_at, 'publication_checked', new.publication_checked));
  return new;
end $$;


ALTER FUNCTION "public"."outreach_prospect_created"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_record_result"("p_message_id" "uuid", "p_sent" boolean, "p_provider_message_id" "text", "p_error" "text", "p_actor" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  m public.outreach_messages%rowtype;
  v_next integer;
begin
  select * into m from public.outreach_messages where id = p_message_id for update;
  if not found then raise exception 'Message not found' using errcode = 'P0002'; end if;
  if m.status <> 'queued' then return; end if;  -- already recorded: nothing to do
  if not p_sent then
    update public.outreach_messages set status = 'failed', error = left(coalesce(p_error, 'Unknown error'), 500) where id = m.id;
    perform public.outreach_audit(p_actor, 'send.result', 'failed', left(p_error, 200), m.campaign_id, m.prospect_id, m.enrollment_id, m.id);
    return;
  end if;
  update public.outreach_messages set status = 'sent', sent_at = now(), provider_message_id = p_provider_message_id where id = m.id;
  select min(step_number) into v_next from public.outreach_sequence_steps where campaign_id = m.campaign_id and step_number > m.step_number;
  -- The enrollment may have been stopped while the provider was sending: it stays stopped
  if v_next is null then
    update public.outreach_enrollments set current_step = m.step_number, status = 'completed', stop_reason = 'completed', stopped_at = now(), next_step_due_at = null
     where id = m.enrollment_id and status = 'active';
    if found then
      perform public.outreach_audit(p_actor, 'sequence.completed', 'info', 'completed', m.campaign_id, m.prospect_id, m.enrollment_id, m.id);
    end if;
  else
    update public.outreach_enrollments
       set current_step = m.step_number,
           next_step_due_at = now() + make_interval(days => (select delay_days from public.outreach_sequence_steps where campaign_id = m.campaign_id and step_number = v_next))
     where id = m.enrollment_id and status = 'active';
  end if;
  perform public.outreach_audit(p_actor, 'send.result', 'sent', null, m.campaign_id, m.prospect_id, m.enrollment_id, m.id,
    jsonb_build_object('provider_message_id', p_provider_message_id));
end $$;


ALTER FUNCTION "public"."outreach_record_result"("p_message_id" "uuid", "p_sent" boolean, "p_provider_message_id" "text", "p_error" "text", "p_actor" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_revoke_approval"("p_enrollment_id" "uuid", "p_revoked_by" "text") RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  e public.outreach_enrollments%rowtype;
  v_id uuid;
begin
  if coalesce(btrim(p_revoked_by), '') = '' then raise exception 'Who is revoking is required' using errcode = '22023'; end if;
  select * into e from public.outreach_enrollments where id = p_enrollment_id for update;
  if not found then raise exception 'Enrollment not found' using errcode = 'P0002'; end if;
  -- Once step 1 is claimed, the provider may already be accepting it. The claim and revoke both lock
  -- this enrollment, so this check closes the race between approval withdrawal and the actual send.
  if e.current_step > 0 or exists (
    select 1 from public.outreach_messages
     where enrollment_id = e.id and step_number = 1 and status in ('queued', 'sent')
  ) then
    raise exception 'The first email has already been claimed; its approval can no longer be revoked' using errcode = 'P0001';
  end if;
  update public.outreach_approvals set revoked_at = now(), revoked_by = btrim(p_revoked_by)
   where enrollment_id = e.id and revoked_at is null returning id into v_id;
  if v_id is null then return false; end if;
  if e.status = 'active' and e.current_step = 0 then
    update public.outreach_enrollments set status = 'pending_approval', next_step_due_at = null where id = e.id;
  end if;
  perform public.outreach_audit(p_revoked_by, 'approval.revoked', 'info', null, e.campaign_id, e.prospect_id, e.id, null, jsonb_build_object('approval_id', v_id));
  return true;
end $$;


ALTER FUNCTION "public"."outreach_revoke_approval"("p_enrollment_id" "uuid", "p_revoked_by" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_set_campaign_status"("p_campaign_id" "uuid", "p_status" "text", "p_actor" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_previous text;
begin
  select status into v_previous from public.outreach_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'Campaign not found' using errcode = 'P0002'; end if;
  update public.outreach_campaigns set status = p_status where id = p_campaign_id;
  perform public.outreach_audit(p_actor, 'campaign.status', 'info', null, p_campaign_id, null, null, null,
    jsonb_build_object('from', v_previous, 'to', p_status));
end $$;


ALTER FUNCTION "public"."outreach_set_campaign_status"("p_campaign_id" "uuid", "p_status" "text", "p_actor" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_set_verification"("p_prospect_id" "uuid", "p_status" "text", "p_actor" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
begin
  if p_status not in ('verified', 'unverified') then raise exception 'Verification status is not allowed' using errcode = '22023'; end if;
  update public.outreach_prospects set verification_status = p_status
   where id = p_prospect_id and verification_status in ('unverified', 'verified') returning id into v_id;
  if v_id is null then raise exception 'Contact not found or already invalid/disqualified' using errcode = 'P0001'; end if;
  perform public.outreach_audit(p_actor, 'prospect.' || p_status, 'info', null, null, v_id, null, null, '{}'::jsonb);
end $$;


ALTER FUNCTION "public"."outreach_set_verification"("p_prospect_id" "uuid", "p_status" "text", "p_actor" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_stop_enrollments"("p_prospect_ids" "uuid"[], "p_reason" "text", "p_actor" "text", "p_detail" "jsonb" DEFAULT '{}'::"jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  r record;
  n integer := 0;
begin
  for r in
    update public.outreach_enrollments
       set status = 'stopped', stop_reason = p_reason, stopped_at = now(), next_step_due_at = null
     where prospect_id = any(p_prospect_ids) and status in ('pending_approval', 'active', 'paused')
    returning id, campaign_id, prospect_id
  loop
    n := n + 1;
    perform public.outreach_audit(p_actor, 'sequence.stopped', 'info', p_reason, r.campaign_id, r.prospect_id, r.id, null, p_detail);
  end loop;
  return n;
end $$;


ALTER FUNCTION "public"."outreach_stop_enrollments"("p_prospect_ids" "uuid"[], "p_reason" "text", "p_actor" "text", "p_detail" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_suppression_halt"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_ids uuid[];
begin
  perform public.outreach_audit(new.source, 'suppression.created', 'info', new.reason, null, null, null, null,
    jsonb_build_object('suppression_id', new.id, 'scope', case when new.email is null then 'domain' else 'email' end));
  select coalesce(array_agg(p.id), '{}') into v_ids from public.outreach_prospects p
   where (new.email is not null and p.email = new.email) or (new.domain is not null and p.email_domain = new.domain);
  perform public.outreach_stop_enrollments(v_ids, case new.reason when 'manual' then 'suppressed' else new.reason end, new.source,
    jsonb_build_object('suppression_id', new.id));
  return null;
end $$;


ALTER FUNCTION "public"."outreach_suppression_halt"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_suppression_reason"("p_email" "text") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select s.reason from public.outreach_suppressions s
  where s.email = lower(btrim(p_email)) or s.domain = split_part(lower(btrim(p_email)), '@', 2)
  order by s.created_at limit 1;
$$;


ALTER FUNCTION "public"."outreach_suppression_reason"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_touch"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;


ALTER FUNCTION "public"."outreach_touch"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_update_draft_campaign"("p_campaign_id" "uuid", "p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_steps" "jsonb", "p_actor" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_status text;
begin
  select status into v_status from public.outreach_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'Campaign not found' using errcode = 'P0002'; end if;
  if v_status <> 'draft' then raise exception 'Campaigns can only be edited while they are drafts' using errcode = 'P0001'; end if;
  perform public.outreach_validate_steps(p_steps);
  update public.outreach_campaigns
     set name = p_name, sender_name = p_sender_name, mailing_address = p_mailing_address
   where id = p_campaign_id;
  delete from public.outreach_sequence_steps where campaign_id = p_campaign_id;
  insert into public.outreach_sequence_steps (campaign_id, step_number, delay_days, subject, body_text)
  select p_campaign_id, s.step_number, s.delay_days, s.subject, s.body_text
    from jsonb_to_recordset(p_steps) as s(step_number integer, delay_days integer, subject text, body_text text);
  perform public.outreach_audit(p_actor, 'campaign.updated', 'info', null, p_campaign_id, null, null, null,
    jsonb_build_object('steps', jsonb_array_length(p_steps)));
end $$;


ALTER FUNCTION "public"."outreach_update_draft_campaign"("p_campaign_id" "uuid", "p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_steps" "jsonb", "p_actor" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."outreach_validate_steps"("p_steps" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
  v_rows integer;
  v_min integer;
  v_max integer;
  v_distinct integer;
  v_first_valid integer;
begin
  if p_steps is null or jsonb_typeof(p_steps) is distinct from 'array' then
    raise exception 'Steps must be a JSON array' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_steps);
  if v_count < 1 or v_count > 5 then
    raise exception 'A sequence needs between one and five steps' using errcode = '22023';
  end if;
  select count(*), min(s.step_number), max(s.step_number), count(distinct s.step_number),
         count(*) filter (where s.step_number = 1 and s.delay_days = 0)
    into v_rows, v_min, v_max, v_distinct, v_first_valid
    from jsonb_to_recordset(p_steps) as s(step_number integer, delay_days integer, subject text, body_text text);
  if v_rows <> v_count or v_min <> 1 or v_max <> v_count or v_distinct <> v_count or v_first_valid <> 1 then
    raise exception 'Steps must be numbered 1 to N with step 1 due immediately' using errcode = '22023';
  end if;
end $$;


ALTER FUNCTION "public"."outreach_validate_steps"("p_steps" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pending_invitations"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."pending_invitations"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."portal_decide"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."portal_decide"("p_ids" "uuid"[]) OWNER TO "postgres";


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
        select * into v_share from public.proposal_shares s where s.token_hash = p_token_hash for update;
        if not found then raise exception 'This link is not valid.' using errcode = 'P0002'; end if;
        if v_share.proposal_header_id is null then
          return public.portal_decide_legacy(p_token_hash, p_decision, p_name, p_signature, p_reason, p_ip, p_agent);
        end if;

        execute 'select lower(p.status) from public.proposal_headers p where p.id = $1 and p.company_id = $2 for update'
          into v_status using v_share.proposal_header_id, v_share.company_id;
        if v_status is null then raise exception 'This link is not valid.' using errcode = 'P0002'; end if;
        if v_share.decision is not null then
          raise exception 'This proposal has already been answered.' using errcode = 'P0001';
        end if;
        if public.proposal_share_state(v_share, case v_status when 'pending' then 'Sent' else initcap(v_status) end) <> 'open' then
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

        execute 'update public.proposal_headers set status = $1 where id = $2 and company_id = $3'
          using case p_decision when 'accepted' then 'accepted' else 'declined' end,
            v_share.proposal_header_id, v_share.company_id;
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
      end
      $_$;


ALTER FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_decide_legacy"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") RETURNS "text"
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


ALTER FUNCTION "public"."portal_decide_legacy"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_notice"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."portal_notice"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_notice"("p_token_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
      declare
        v_share public.proposal_shares%rowtype;
        v_proposal jsonb;
        v_company jsonb;
        v_customer jsonb;
        v_address text;
      begin
        select s.* into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
        if not found or v_share.decision is null then return null; end if;
        if v_share.proposal_header_id is null then
          return public.portal_notice_legacy(p_token_hash);
        end if;
        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = $2'
          into v_proposal using v_share.proposal_header_id, v_share.company_id;
        execute 'select to_jsonb(c) from public.companies c where c.id = $1'
          into v_company using v_share.company_id;
        if to_regclass('public.customers') is not null and nullif(v_proposal->>'customer_id', '') is not null then
          execute 'select to_jsonb(c) from public.customers c where c.id = $1 and c.company_id = $2'
            into v_customer using (v_proposal->>'customer_id')::uuid, v_share.company_id;
        end if;
        v_address := coalesce(nullif(btrim(v_company->>'email'), ''), (
          select u.email from public.company_users u
          where u.company_id = v_share.company_id and u.role = 'owner' and nullif(btrim(u.email), '') is not null
          order by u.created_at, u.user_id limit 1));
        if v_address is not null and exists (
          select 1 from public.email_unsubscribes e where e.email = lower(v_address) and e.scope = 'alerts'
        ) then v_address := null; end if;
        return jsonb_build_object(
          'to', v_address,
          'company', v_company->>'name',
          'proposal_id', v_share.proposal_header_id,
          'title', v_proposal->>'title',
          'client_name', coalesce(v_proposal->>'client_name', v_customer->>'name'),
          'total_amount', nullif(v_proposal->>'total', '')::numeric,
          'decision', v_share.decision,
          'signer_name', v_share.signer_name,
          'decline_reason', v_share.decline_reason);
      end
      $_$;


ALTER FUNCTION "public"."portal_notice"("p_token_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_notice_legacy"("p_token_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
      declare
        v_share public.proposal_shares%rowtype;
        v_proposal jsonb;
        v_company jsonb;
        v_customer jsonb;
        v_address text;
      begin
        select s.* into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
        if not found or v_share.decision is null then return null; end if;
        if v_share.proposal_header_id is null then
          return public.portal_notice_legacy(p_token_hash);
        end if;
        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = $2'
          into v_proposal using v_share.proposal_header_id, v_share.company_id;
        execute 'select to_jsonb(c) from public.companies c where c.id = $1'
          into v_company using v_share.company_id;
        if to_regclass('public.customers') is not null and nullif(v_proposal->>'customer_id', '') is not null then
          execute 'select to_jsonb(c) from public.customers c where c.id = $1 and c.company_id = $2'
            into v_customer using (v_proposal->>'customer_id')::uuid, v_share.company_id;
        end if;
        v_address := coalesce(nullif(btrim(v_company->>'email'), ''), (
          select u.email from public.company_users u
          where u.company_id = v_share.company_id and u.role = 'owner' and nullif(btrim(u.email), '') is not null
          order by u.created_at, u.user_id limit 1));
        if v_address is not null and exists (
          select 1 from public.email_unsubscribes e where e.email = lower(v_address) and e.scope = 'alerts'
        ) then v_address := null; end if;
        return jsonb_build_object(
          'to', v_address,
          'company', v_company->>'name',
          'proposal_id', v_share.proposal_header_id,
          'title', v_proposal->>'title',
          'client_name', coalesce(v_proposal->>'client_name', v_customer->>'name'),
          'total_amount', nullif(v_proposal->>'total', '')::numeric,
          'decision', v_share.decision,
          'signer_name', v_share.signer_name,
          'decline_reason', v_share.decline_reason);
      end
      $_$;


ALTER FUNCTION "public"."portal_notice_legacy"("p_token_hash" "text") OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."portal_view"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."portal_view"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_view"("p_token_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
      declare
        v_share public.proposal_shares%rowtype;
        v_proposal jsonb;
        v_customer jsonb;
        v_company jsonb;
        v_status text;
        v_state text;
        v_lines jsonb;
        v_client_name text;
        v_client_address text;
      begin
        if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
        select s.* into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
        if not found then return null; end if;

        if v_share.proposal_header_id is null then
          return public.portal_view_legacy(p_token_hash);
        end if;

        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = $2'
          into v_proposal using v_share.proposal_header_id, v_share.company_id;
        if v_proposal is null then return null; end if;
        execute 'select to_jsonb(c) from public.companies c where c.id = $1'
          into v_company using v_share.company_id;
        if v_company is null then return null; end if;

        if to_regclass('public.customers') is not null and nullif(v_proposal->>'customer_id', '') is not null then
          execute 'select to_jsonb(c) from public.customers c where c.id = $1 and c.company_id = $2'
            into v_customer using (v_proposal->>'customer_id')::uuid, v_share.company_id;
        end if;
        v_client_name := coalesce(v_proposal->>'client_name', v_customer->>'name');
        v_client_address := coalesce(v_proposal->>'client_address', v_customer->>'address');
        v_status := case lower(coalesce(v_proposal->>'status', ''))
          when 'pending' then 'Sent'
          when 'accepted' then 'Accepted'
          when 'declined' then 'Declined'
          else coalesce(v_proposal->>'status', '')
        end;
        v_state := public.proposal_share_state(v_share, v_status);

        if v_state = 'closed' then
          return jsonb_build_object('state', 'closed', 'company', jsonb_build_object(
            'name', v_company->>'name', 'phone', v_company->>'phone', 'email', v_company->>'email'));
        end if;
        if v_share.first_viewed_at is null then
          update public.proposal_shares set first_viewed_at = now() where id = v_share.id;
        end if;

        select coalesce(jsonb_agg(jsonb_build_object(
          'description', l.description,
          'quantity', l.quantity,
          'unit', l.unit,
          'amount', l.total
        ) order by l.position), '[]'::jsonb)
        into v_lines
        from public.proposal_lines l
        where l.proposal_id = v_share.proposal_header_id
          and l.company_id = v_share.company_id
          and (
            not coalesce((to_jsonb(l)->>'is_optional')::boolean, false)
            or coalesce((to_jsonb(l)->>'selected')::boolean, false)
          );

        return jsonb_build_object(
          'state', v_state,
          'company', jsonb_build_object(
            'name', v_company->>'name',
            'contact', v_company->>'contact',
            'phone', v_company->>'phone',
            'email', v_company->>'email',
            'address', v_company->>'address',
            'tax_number', v_company->>'tax_number'),
          'proposal', jsonb_build_object(
            'title', v_proposal->>'title',
            'client_name', v_client_name,
            'client_address', v_client_address,
            'scope_of_work', coalesce(v_proposal->>'scope', v_proposal->>'scope_of_work'),
            'terms', coalesce(nullif(v_proposal->>'terms', ''), v_company->>'default_terms'),
            'total_amount', nullif(v_proposal->>'total', '')::numeric,
            'valid_until', v_proposal->>'valid_until',
            'created_on', coalesce(v_proposal->>'created_at', now()::text)::timestamptz::date),
          'lines', v_lines,
          'totals', jsonb_build_object(
            'subtotal', nullif(v_proposal->>'subtotal', '')::numeric,
            'tax_percentage', coalesce(nullif(v_proposal->>'tax_pct', '')::numeric, 0)
              + coalesce(nullif(v_proposal->>'tax2_pct', '')::numeric, 0),
            'tax', nullif(v_proposal->>'tax', '')::numeric,
            'total', nullif(v_proposal->>'total', '')::numeric),
          'expires_at', v_share.expires_at,
          'decided_at', v_share.decided_at,
          'signer_name', v_share.signer_name);
      end
      $_$;


ALTER FUNCTION "public"."portal_view"("p_token_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."portal_view_legacy"("p_token_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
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
          'company', jsonb_build_object('name',v_company.name,'contact',v_company.contact,'phone',v_company.phone,'email',v_company.email,'address',v_company.address,'tax_number',null::text),
          'proposal', jsonb_build_object('title',v_proposal.title,'client_name',v_proposal.client_name,'client_address',null,'scope_of_work',v_proposal.scope_of_work,'terms',coalesce(nullif(v_proposal.terms,''),v_company.default_terms),'total_amount',v_proposal.total_amount,'valid_until',v_proposal.valid_until,'created_on',v_proposal.created_at::date),
          'expires_at', v_share.expires_at,
          'decided_at', v_share.decided_at,
          'signer_name', v_share.signer_name
        );
        return v_view;
      end $_$;


ALTER FUNCTION "public"."portal_view_legacy"("p_token_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."project_money"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_rows jsonb;
begin
  if coalesce(public.user_rank(), 0) < 3 then
    raise exception 'Only a project manager or above can see contract amounts.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'project_id', p.id,
        'contract_value', coalesce(p.contract_value, 0),
        'approved_changes', coalesce(p.approved_changes, 0),
        'revised_contract', coalesce(p.revised_contract, p.contract_value, 0)
      )
    ),
    '[]'::jsonb
  )
  into v_rows
  from public.projects p
  where p.company_id = public.user_company_id()
    and p.id = any(coalesce(p_ids, array[]::uuid[]));

  return v_rows;
end;
$$;


ALTER FUNCTION "public"."project_money"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposal_shares" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "proposal_id" "uuid",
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
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "proposal_header_id" "uuid",
    CONSTRAINT "proposal_shares_check" CHECK ((("decided_at" IS NULL) = ("decision" IS NULL))),
    CONSTRAINT "proposal_shares_decided_agent_check" CHECK (("char_length"("decided_agent") <= 500)),
    CONSTRAINT "proposal_shares_decided_ip_check" CHECK (("char_length"("decided_ip") <= 100)),
    CONSTRAINT "proposal_shares_decision_check" CHECK (("decision" = ANY (ARRAY['accepted'::"text", 'declined'::"text"]))),
    CONSTRAINT "proposal_shares_decline_reason_check" CHECK (("char_length"("decline_reason") <= 2000)),
    CONSTRAINT "proposal_shares_one_proposal_target" CHECK ((("proposal_id" IS NOT NULL) <> ("proposal_header_id" IS NOT NULL))),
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
declare
  cid uuid;
begin
  select company_id into cid from public.projects where id = p_project;
  if cid is null then
    return;
  end if;

  insert into public.job_costing(company_id, project_id)
  values (cid, p_project)
  on conflict (project_id) do nothing;

  update public.job_costing set
    actual_hours    = coalesce((select sum(coalesce(regular_hours, 0) + coalesce(overtime_hours, 0)) from public.timecards where project_id = p_project and status = 'approved'), 0),
    actual_labour   = coalesce((select sum(total_cost) from public.timecards where project_id = p_project and status = 'approved'), 0),
    actual_material = coalesce((select sum(amount) from public.project_expenses where project_id = p_project and category = 'material'), 0),
    actual_other    = coalesce((select sum(amount) from public.project_expenses where project_id = p_project and category <> 'material'), 0)
  where project_id = p_project;
end;
$$;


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


CREATE OR REPLACE FUNCTION "public"."receivable_age_status"("p_due" "date") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select case
    when p_due is null or p_due = 'infinity'::date then 'Current'
    when p_due = '-infinity'::date then '90+ Days'
    when current_date - p_due < 30 then 'Current'
    when current_date - p_due < 60 then '30 Days'
    when current_date - p_due < 90 then '60 Days'
    else '90+ Days'
  end
$$;


ALTER FUNCTION "public"."receivable_age_status"("p_due" "date") OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."reconcile_job_costs"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."reconcile_job_costs"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reconcile_job_costs"("p_company" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_id uuid;
  v_changed integer := 0;
BEGIN
  IF p_company IS NULL THEN
    RAISE EXCEPTION 'A company is required' USING errcode = '22023';
  END IF;

  FOR v_id IN
    SELECT p.id
    FROM public.projects p
    WHERE p.company_id = p_company
    ORDER BY p.id
  LOOP
    IF public.recalc_job_cost(v_id) THEN
      v_changed := v_changed + 1;
    END IF;
  END LOOP;

  RETURN v_changed;
END;
$$;


ALTER FUNCTION "public"."reconcile_job_costs"("p_company" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  update proposal_headers set outcome_reason = p_reason, outcome_notes = p_notes where id = p_proposal and company_id = public.current_company_id();
  if not found then raise exception 'proposal not found'; end if;
end $$;


ALTER FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."release_digest_send"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."release_digest_send"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."remove_member"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."remove_member"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reopen_safety_record"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."reopen_safety_record"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."revoke_proposal_header_share"("p_proposal" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
      declare
        v_count integer;
      begin
        if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
          raise exception 'You do not have permission to change this proposal.' using errcode = '42501';
        end if;
        update public.proposal_shares
        set revoked_at = now()
        where proposal_header_id = p_proposal
          and company_id = public.user_company_id()
          and revoked_at is null
          and decided_at is null;
        get diagnostics v_count = row_count;
        return v_count;
      end
      $$;


ALTER FUNCTION "public"."revoke_proposal_header_share"("p_proposal" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revoke_proposal_share"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."revoke_proposal_share"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."run_company_automation"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."run_company_automation"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."run_company_automation"("p_company" "uuid", "p_today" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_flips integer := 0;
  v_rule record;
  v_result record;
  v_raised integer := 0;
  v_changed integer := 0;
  v_resolved integer := 0;
BEGIN
  IF p_company IS NULL OR p_today IS NULL THEN
    RAISE EXCEPTION 'A company and a date are required' USING errcode = '22023';
  END IF;

  IF NOT public.company_is_active(p_company) THEN
    RETURN jsonb_build_object(
      'skipped', true,
      'flips', 0,
      'raised', 0,
      'changed', 0,
      'resolved', 0
    );
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('automation:' || p_company::text, 0));

  v_flips := public.automation_status_flips(p_company, p_today);

  FOR v_rule IN
    SELECT r.key
    FROM public.automation_rules r
    ORDER BY r.key
  LOOP
    SELECT * INTO v_result
    FROM public.apply_alert_rule(v_rule.key, p_company, p_today);

    v_raised := v_raised + COALESCE(v_result.raised, 0);
    v_changed := v_changed + COALESCE(v_result.changed, 0);
    v_resolved := v_resolved + COALESCE(v_result.resolved, 0);
  END LOOP;

  INSERT INTO public.automation_company_state AS s (company_id, last_run_date, last_run_at)
  VALUES (p_company, p_today, now())
  ON CONFLICT (company_id) DO UPDATE
    SET last_run_date = EXCLUDED.last_run_date,
        last_run_at = EXCLUDED.last_run_at;

  RETURN jsonb_build_object(
    'skipped', false,
    'flips', v_flips,
    'raised', v_raised,
    'changed', v_changed,
    'resolved', v_resolved
  );
END;
$$;


ALTER FUNCTION "public"."run_company_automation"("p_company" "uuid", "p_today" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_assembly"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."save_assembly"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_assembly"("p_id" "uuid", "p_name" "text", "p_category" "text", "p_lines" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
begin
  if jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'An assembly needs between 1 and 200 lines'
      using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.assemblies (name, category)
    values (btrim(p_name), coalesce(btrim(p_category), ''))
    returning id into v_id;
  else
    update public.assemblies
    set
      name = btrim(p_name),
      category = coalesce(btrim(p_category), '')
    where id = p_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Assembly not found'
        using errcode = 'P0002';
    end if;

    delete from public.assembly_lines
    where assembly_id = v_id;
  end if;

  insert into public.assembly_lines (
    assembly_id,
    sort,
    description,
    quantity,
    unit,
    material_unit_cost,
    labour_hours_per_unit
  )
  select
    v_id,
    (t.ord - 1)::integer,
    -- Identical to the canonical body: bad values reach the CHECK constraints
    -- and are refused, never silently clamped.
    coalesce(t.x ->> 'description', ''),
    coalesce((t.x ->> 'quantity')::numeric, 0),
    coalesce(t.x ->> 'unit', 'ea'),
    coalesce((t.x ->> 'material_unit_cost')::numeric, 0),
    coalesce((t.x ->> 'labour_hours_per_unit')::numeric, 0)
  from jsonb_array_elements(p_lines)
       with ordinality as t(x, ord);

  return v_id;
end
$$;


ALTER FUNCTION "public"."save_assembly"("p_id" "uuid", "p_name" "text", "p_category" "text", "p_lines" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_estimate"("p_estimate" "uuid", "p_header" "jsonb", "p_lines" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
      declare
        v_estimate public.estimate_headers%rowtype;
        v_assignments text;
      begin
        if jsonb_typeof(p_header) is distinct from 'object' then
          raise exception 'Estimate details must be an object' using errcode = '22023';
        end if;
        if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 2000 then
          raise exception 'An estimate can have up to 1000 lines' using errcode = '22023';
        end if;

        select h.* into v_estimate
        from public.estimate_headers h
        where h.id = p_estimate
        for update;
        if not found then
          raise exception 'Estimate not found' using errcode = 'P0002';
        end if;
        if v_estimate.status <> 'draft' then
          raise exception 'Only a draft estimate can be changed' using errcode = 'P0001';
        end if;

        select string_agg(format('%1$I = (jsonb_populate_record(null::public.estimate_headers, $1)).%1$I', c.column_name), ', ')
        into v_assignments
        from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = 'estimate_headers'
          and c.column_name = any(array[
            'title', 'scope', 'terms', 'client_name', 'client_address', 'bid_due',
            'labour_rate', 'markup_percentage', 'tax_pct', 'tax2_pct',
            'contingency_pct', 'overhead_pct', 'inclusions', 'exclusions'
          ])
          and p_header ? c.column_name;

        if v_assignments is not null then
          execute format('update public.estimate_headers set %s where id = $2', v_assignments)
          using p_header, p_estimate;
        end if;

        delete from public.estimate_lines l where l.estimate_id = p_estimate;
        insert into public.estimate_lines(
          company_id, estimate_id, position, item_type, description, unit, quantity,
          unit_cost, markup, total, group_label, is_optional, material_id
        )
        select
          v_estimate.company_id,
          p_estimate,
          l.position,
          l.item_type,
          l.description,
          l.unit,
          l.quantity,
          l.unit_cost,
          l.markup,
          l.total,
          l.group_label,
          l.is_optional,
          l.material_id
        from jsonb_to_recordset(p_lines) as l(
          position integer,
          item_type text,
          description text,
          unit text,
          quantity numeric,
          unit_cost numeric,
          markup numeric,
          total numeric,
          group_label text,
          is_optional boolean,
          material_id uuid
        );
      end
      $_$;


ALTER FUNCTION "public"."save_estimate"("p_estimate" "uuid", "p_header" "jsonb", "p_lines" "jsonb") OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."save_estimate_items"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."save_estimate_items"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_invoice"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."save_invoice"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."set_job_budget"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."set_job_budget"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_job_closed"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."set_job_closed"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."set_member_role"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."set_member_role"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare p public.proposal_headers;
begin
  select * into p from public.proposal_headers where id = p_proposal for update;
  if not found then raise exception 'proposal not found'; end if;
  if p_status = 'sent'     and p.status <> 'pending'              then raise exception 'proposal is %, cannot mark sent', p.status; end if;
  if p_status in ('accepted','declined') and p.status not in ('pending','sent') then raise exception 'proposal is % already decided', p.status; end if;
  if p_status not in ('sent','accepted','declined','expired') then raise exception 'invalid status'; end if;
  update public.proposal_headers set status = p_status,
     sent_at = case when p_status = 'sent' then now() else sent_at end,
     decided_at = case when p_status in ('accepted','declined') then now() else decided_at end
   where id = p.id;
  if p_status = 'accepted' then update public.estimate_headers set status = 'approved' where id = p.estimate_id;
  elsif p_status = 'declined' then update public.estimate_headers set status = 'rejected' where id = p.estimate_id; end if;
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


CREATE OR REPLACE FUNCTION "public"."set_updated_at_timestamp"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.created_by IS DISTINCT FROM NEW.created_by AND NEW.created_by IS NULL THEN
    NEW.updated_at = OLD.updated_at;
  ELSE
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_updated_at_timestamp"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sign_safety_record"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."sign_safety_record"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."snooze_alert"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."snooze_alert"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."timecard_employee_name"("p_company" "uuid", "p_employee" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
      select coalesce(nullif(btrim(to_jsonb(e) ->> 'title'), ''), nullif(btrim(to_jsonb(e) ->> 'name'), ''))
      from public.employees e
      where e.id = p_employee and e.company_id = p_company
    $$;


ALTER FUNCTION "public"."timecard_employee_name"("p_company" "uuid", "p_employee" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_is_own"("p_uid" "uuid", "p_company" "uuid", "p_worker" "uuid", "p_employee" "uuid", "p_name" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_my_name text;
      v_my_email text := lower(public.timecard_login_email(p_company, p_uid));
    begin
      if p_worker = p_uid then
        return true;
      end if;
      select lower(btrim(coalesce(nullif(btrim(to_jsonb(cu) ->> 'full_name'), ''), nullif(btrim(to_jsonb(cu) ->> 'name'), ''))))
        into v_my_name
      from public.company_users cu
      where cu.user_id = p_uid and cu.company_id = p_company
      limit 1;
      return coalesce(lower(btrim(p_name)) = v_my_name, false)
        or exists (
          select 1
          from public.employees e
          where e.id = p_employee
            and e.company_id = p_company
            and (
              lower(btrim(to_jsonb(e) ->> 'title')) = v_my_name
              or lower(btrim(to_jsonb(e) ->> 'name')) = v_my_name
              or lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = v_my_email
            )
        );
    end
    $$;


ALTER FUNCTION "public"."timecard_is_own"("p_uid" "uuid", "p_company" "uuid", "p_worker" "uuid", "p_employee" "uuid", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_job_cost_refresh"("p_project" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_company uuid;
      v_hours numeric;
      v_labour numeric;
    begin
      select p.company_id into v_company from public.projects p where p.id = p_project;
      if v_company is null then
        return;
      end if;
      select coalesce(sum(coalesce(t.regular_hours, 0) + coalesce(t.overtime_hours, 0)), 0),
             coalesce(sum(coalesce(t.labour_cost, 0)), 0)
        into v_hours, v_labour
      from public.timecards t
      where t.project_id = p_project
        and t.company_id = v_company
        and t.status in ('Approved', 'Exported');
      if v_hours <> 0 or v_labour <> 0 then
        insert into public.job_costing (company_id, project_id) values (v_company, p_project)
        on conflict (project_id) do nothing;
      end if;
      update public.job_costing j
      set actual_hours = v_hours, actual_labour = v_labour
      where j.project_id = p_project
        and (j.actual_hours is distinct from v_hours or j.actual_labour is distinct from v_labour);
    end
    $$;


ALTER FUNCTION "public"."timecard_job_cost_refresh"("p_project" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_legacy_job_cost"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    begin
      if tg_op <> 'INSERT' and old.project_id is not null then
        perform public.timecard_job_cost_refresh(old.project_id);
      end if;
      if tg_op <> 'DELETE' and new.project_id is not null
         and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id) then
        perform public.timecard_job_cost_refresh(new.project_id);
      end if;
      return null;
    end
    $$;


ALTER FUNCTION "public"."timecard_legacy_job_cost"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_login_email"("p_company" "uuid", "p_user" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_email text;
    begin
      select nullif(btrim(to_jsonb(cu) ->> 'email'), '') into v_email
      from public.company_users cu
      where cu.user_id = p_user and cu.company_id = p_company
      limit 1;
      if v_email is null then
        select u.email into v_email from auth.users u where u.id = p_user;
      end if;
      return v_email;
    end
    $$;


ALTER FUNCTION "public"."timecard_login_email"("p_company" "uuid", "p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_member_name"("p_company" "uuid", "p_user" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_name text;
    begin
      if p_user is null then
        return null;
      end if;
      select coalesce(
               nullif(btrim(to_jsonb(cu) ->> 'full_name'), ''),
               nullif(btrim(to_jsonb(cu) ->> 'name'), ''),
               nullif(btrim(to_jsonb(cu) ->> 'email'), '')
             ) into v_name
      from public.company_users cu
      where cu.user_id = p_user and cu.company_id = p_company
      limit 1;
      if v_name is null then
        select nullif(btrim(u.email), '') into v_name from auth.users u where u.id = p_user;
      end if;
      return v_name;
    end
    $$;


ALTER FUNCTION "public"."timecard_member_name"("p_company" "uuid", "p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_pay"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."timecard_pay"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_rate"("p_company" "uuid", "p_employee" "uuid", "p_user" "uuid", "p_name" "text") RETURNS numeric
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    declare
      v_rate numeric;
      v_matches integer;
      v_email text;
      v_class text;
    begin
      if p_employee is not null then
        select nullif(to_jsonb(e) ->> 'hourly_cost', '')::numeric into v_rate
        from public.employees e
        where e.id = p_employee and e.company_id = p_company;
      elsif p_user is not null then
        v_email := lower(public.timecard_login_email(p_company, p_user));
        select nullif(to_jsonb(e) ->> 'hourly_cost', '')::numeric into v_rate
        from public.employees e
        where e.company_id = p_company
          and v_email is not null
          and lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = v_email
          and nullif(to_jsonb(e) ->> 'hourly_cost', '') is not null
        order by e.created_at, e.id
        limit 1;
      else
        select count(*), max(nullif(to_jsonb(e) ->> 'hourly_cost', '')::numeric) into v_matches, v_rate
        from public.employees e
        where e.company_id = p_company
          and lower(btrim(coalesce(nullif(btrim(to_jsonb(e) ->> 'title'), ''), to_jsonb(e) ->> 'name'))) = lower(btrim(p_name));
        if v_matches <> 1 then
          v_rate := null;
        end if;
      end if;

      if (v_rate is null or v_rate <= 0) and p_user is not null and to_regclass('public.labour_rates') is not null then
        select nullif(btrim(to_jsonb(cu) ->> 'labour_classification'), '') into v_class
        from public.company_users cu
        where cu.user_id = p_user and cu.company_id = p_company
        limit 1;
        if v_class is not null then
          select lr.hourly_rate + coalesce(lr.burden_rate, 0) into v_rate
          from public.labour_rates lr
          where lr.company_id = p_company and lower(btrim(lr.classification)) = lower(v_class)
            and lr.hourly_rate > 0
          order by lr.id
          limit 1;
        end if;
      end if;

      if v_rate is null or v_rate <= 0 then
        select nullif(to_jsonb(c) ->> 'default_labour_rate', '')::numeric into v_rate
        from public.companies c
        where c.id = p_company;
      end if;
      return coalesce(v_rate, 0);
    end
    $$;


ALTER FUNCTION "public"."timecard_rate"("p_company" "uuid", "p_employee" "uuid", "p_user" "uuid", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."timecard_workers"() RETURNS TABLE("employee_id" "uuid", "user_id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_company uuid := public.user_company_id();
  v_rank integer := coalesce(public.user_rank(), 0);
begin
  if v_company is null or v_rank < 1 then
    return;
  end if;

  return query
  with members as (
    select
      cu.user_id as uid,
      coalesce(
        nullif(btrim(to_jsonb(cu) ->> 'full_name'), ''),
        nullif(btrim(to_jsonb(cu) ->> 'name'), ''),
        nullif(btrim(to_jsonb(cu) ->> 'email'), ''),
        nullif(btrim(u.email), ''),
        'Crew member'
      ) as label,
      lower(coalesce(nullif(btrim(to_jsonb(cu) ->> 'email'), ''), nullif(btrim(u.email), ''))) as email_key
    from public.company_users cu
    left join auth.users u on u.id = cu.user_id
    where cu.company_id = v_company
      and cu.user_id is not null
      and public.role_rank(cu.role) >= 1
      and (to_jsonb(cu) ->> 'customer_id') is null
      and (v_rank >= 2 or cu.user_id = auth.uid())
  ),
  joined_members as (
    select
      (
        select e.id
        from public.employees e
        where e.company_id = v_company
          and lower(coalesce(to_jsonb(e) ->> 'status', 'Active')) <> 'terminated'
          and m.email_key is not null
          and lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = m.email_key
        order by e.created_at, e.id
        limit 1
      ) as eid,
      m.uid,
      m.label
    from members m
  )
  select jm.eid, jm.uid, jm.label
  from joined_members jm

  union all

  select
    e.id,
    null::uuid,
    coalesce(
      nullif(btrim(to_jsonb(e) ->> 'title'), ''),
      nullif(btrim(to_jsonb(e) ->> 'name'), ''),
      'Crew member'
    )
  from public.employees e
  where v_rank >= 2
    and e.company_id = v_company
    and lower(coalesce(to_jsonb(e) ->> 'status', 'Active')) <> 'terminated'
    and not exists (
      select 1
      from joined_members jm
      where jm.eid = e.id
    )

  order by 3;
end
$$;


ALTER FUNCTION "public"."timecard_workers"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."timecard_workers"() IS 'Lists workers visible to the authenticated user across canonical and legacy Production schemas.';



CREATE OR REPLACE FUNCTION "public"."timecard_workers"("p_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pid,
        'project_id', pid,
        'change_order_id', pid,
        'amount', 0,
        'total', 0,
        'contract_value', 0,
        'billed_amount', 0,
        'cost_amount', 0,
        'profit_amount', 0
      )
    ),
    '[]'::jsonb
  )
  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;
$$;


ALTER FUNCTION "public"."timecard_workers"("p_ids" "uuid"[]) OWNER TO "postgres";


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


CREATE OR REPLACE FUNCTION "public"."trim_blank"("p_val" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select nullif(btrim(p_val), '');
$$;


ALTER FUNCTION "public"."trim_blank"("p_val" "text") OWNER TO "postgres";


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
declare
  eid uuid := coalesce(new.estimate_id, old.estimate_id);
begin
  update public.estimate_headers
  set approval_status = 'not_required'
  where id = eid
    and approval_status in ('approved', 'rejected');
  return coalesce(new, old);
end
$$;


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


CREATE TABLE IF NOT EXISTS "public"."ai_usage" (
    "company_id" "uuid" NOT NULL,
    "day" "date" DEFAULT CURRENT_DATE NOT NULL,
    "messages" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "ai_usage_messages_check" CHECK (("messages" >= 0))
);


ALTER TABLE "public"."ai_usage" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."alert_member_state" (
    "alert_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "snoozed_until" "date",
    "dismissed_bucket" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text"
);


ALTER TABLE "public"."alert_member_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."assemblies" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "name" "text" NOT NULL,
    "category" "text" DEFAULT ''::"text" NOT NULL,
    "unit_label" "text" DEFAULT 'each'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "takeoff_divisor" numeric(12,4) DEFAULT 1 NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    CONSTRAINT "assemblies_category_check" CHECK (("char_length"("category") <= 60)),
    CONSTRAINT "assemblies_name_check" CHECK (((("char_length"("name") >= 1) AND ("char_length"("name") <= 120)) AND ("name" = "btrim"("name"))))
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


CREATE TABLE IF NOT EXISTS "public"."assembly_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "assembly_id" "uuid" NOT NULL,
    "sort" integer DEFAULT 0 NOT NULL,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "quantity" numeric(14,3) DEFAULT 1 NOT NULL,
    "unit" "text" DEFAULT 'ea'::"text" NOT NULL,
    "material_unit_cost" numeric(14,2) DEFAULT 0 NOT NULL,
    "labour_hours_per_unit" numeric(12,3) DEFAULT 0 NOT NULL,
    CONSTRAINT "assembly_lines_description_check" CHECK (("char_length"("description") <= 500)),
    CONSTRAINT "assembly_lines_labour_hours_per_unit_check" CHECK (("labour_hours_per_unit" >= (0)::numeric)),
    CONSTRAINT "assembly_lines_material_unit_cost_check" CHECK (("material_unit_cost" >= (0)::numeric)),
    CONSTRAINT "assembly_lines_quantity_check" CHECK (("quantity" >= (0)::numeric)),
    CONSTRAINT "assembly_lines_unit_check" CHECK (("char_length"("unit") <= 20)),
    CONSTRAINT "assembly_lines_unit_length_check" CHECK (("char_length"("unit") <= 20))
);


ALTER TABLE "public"."assembly_lines" OWNER TO "postgres";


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
    "last_run_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."automation_company_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."automation_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "run_date" "date" NOT NULL,
    "kind" "text" NOT NULL,
    "rule_key" "text" NOT NULL,
    "table_name" "text" NOT NULL,
    "record_id" "uuid",
    "from_value" "text",
    "to_value" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."automation_events" OWNER TO "postgres";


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


CREATE TABLE IF NOT EXISTS "public"."automation_runs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_id" "uuid",
    "companies_failed" integer,
    "companies_ok" integer,
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "job" "text",
    "name" "text",
    "notes" "text",
    "out_of_time" boolean,
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "run_date" "text",
    "duration_ms" integer,
    "summary" "jsonb"
);


ALTER TABLE "public"."automation_runs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cable_testing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "cable_tag" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "reading" "text",
    "signatures" "jsonb",
    "test_voltage" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."cable_testing" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."change_orders" (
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
    "invoice_id" "uuid",
    "budget_cost" numeric,
    "client_id" "uuid",
    "cost_impact" "text",
    "created_by" "uuid",
    "data" "jsonb",
    "days_impact" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "project_name" "text",
    "signatures" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."change_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."commissioning" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "equipment_tag" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "system_type" "text"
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
    "subscription_status" "text" DEFAULT 'trialing'::"text",
    "trial_ends_at" timestamp with time zone DEFAULT ("now"() + '7 days'::interval),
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
    "client_id" "uuid",
    "company_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "full_name" "text",
    "last_run_date" "date",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "role" "text",
    "signatures" "jsonb",
    "status" "text",
    "step" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "user_id" "uuid",
    "tax_number" "text",
    "default_holdback_pct" numeric(5,2) DEFAULT 0,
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
    "customer_id" "uuid",
    "client_id" "uuid",
    "companies" "text",
    "company" "text",
    "created_by" "uuid",
    "current_period_end" "text",
    "data" "jsonb",
    "email" "text",
    "full_name" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "province" "text",
    "signatures" "jsonb",
    "subscription_status" "text",
    "trial_ends_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "chk_company_users_role" CHECK (("role" = ANY (ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text", 'electrician'::"text", 'client'::"text"])))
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


CREATE TABLE IF NOT EXISTS "public"."crew_schedule" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "title" "text" NOT NULL,
    "status" "text" NOT NULL,
    "notes" "text",
    "project_id" "uuid",
    "shift" "text",
    "location" "text",
    "start_date" "date",
    "end_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "photos" "jsonb",
    "signatures" "jsonb",
    CONSTRAINT "crew_schedule_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 300)))
);


ALTER TABLE "public"."crew_schedule" OWNER TO "postgres";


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
    "project_site" "text",
    "ame" "text",
    "client_id" "uuid",
    "client_name" "text",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "project_id" "uuid",
    "log_date" "date",
    "crew_lead" "text",
    "crew_count" numeric,
    "weather" "text",
    "work_done" "text",
    "delays" "text",
    "photos" "jsonb" DEFAULT '[]'::"jsonb",
    "signatures" "jsonb" DEFAULT '[]'::"jsonb",
    "signed_at" timestamp with time zone,
    "reopen_log" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "hours" numeric,
    "safety_notes" "text",
    "data" "jsonb"
);


ALTER TABLE "public"."daily_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."defect_liability" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "facility" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "severity" "text",
    "signatures" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."defect_liability" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."digest_sends" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_id" "uuid",
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "sent_at" timestamp with time zone,
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "user_id" "uuid"
);


ALTER TABLE "public"."digest_sends" OWNER TO "postgres";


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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "category" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "version" "text"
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "drawing_number" "text",
    "issued_date" "date",
    "photos" "jsonb",
    "project_id" "uuid",
    "revision" "text",
    "signatures" "jsonb"
);


ALTER TABLE "public"."drawings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."email_unsubscribes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_id" "uuid",
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "email" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "scope" "text",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."email_unsubscribes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employees" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "email" "text",
    "hourly_cost" numeric,
    "phone" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "ticket_expiry" "text",
    "trade" "text"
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "asset_tag" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "location" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "serial_number" "text",
    "signatures" "jsonb"
);


ALTER TABLE "public"."equipment" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."equipment_rentals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "client_id" "uuid",
    "created_by" "uuid",
    "daily_rate" "text",
    "data" "jsonb",
    "off_rent_date" "date",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "supplier" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."equipment_rentals" OWNER TO "postgres";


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
    "client_name" "text",
    "client_address" "text",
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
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
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "ame" "text",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "photos" "jsonb",
    "project_name" "text",
    "signatures" "jsonb"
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



CREATE TABLE IF NOT EXISTS "public"."field_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "project_id" "uuid",
    "client_id" "uuid",
    "location" "text",
    "author" "text",
    "created_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "data" "jsonb",
    "photos" "jsonb",
    "signatures" "jsonb"
);


ALTER TABLE "public"."field_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."fleet" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "mileage" "text",
    "next_service_date" "date",
    "next_service_km" "text",
    "photos" "jsonb",
    "plate" "text",
    "project_id" "uuid",
    "signatures" "jsonb",
    "unit_number" "text"
);


ALTER TABLE "public"."fleet" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."growth_ledger" (
    "ledger_key" "text" NOT NULL,
    "event_type" "text" NOT NULL,
    "email" "text" NOT NULL,
    "stage" "text" NOT NULL,
    "first_seen_at" timestamp with time zone NOT NULL,
    "last_updated_at" timestamp with time zone NOT NULL,
    "hits" integer DEFAULT 1 NOT NULL
);


ALTER TABLE "public"."growth_ledger" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."growth_outreach_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "idempotency_key" "text" NOT NULL,
    "event_type" "text" NOT NULL,
    "email_sha256" "text" NOT NULL,
    "source" "text" NOT NULL,
    "source_reference" "text" NOT NULL,
    "consent_recorded_at" timestamp with time zone,
    "consent_source" "text",
    "consent_evidence_sha256" "text",
    "stage" "text" NOT NULL,
    "status" "text" DEFAULT 'pending_review'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "growth_outreach_events_consent_evidence_sha256_check" CHECK ((("consent_evidence_sha256" IS NULL) OR ("consent_evidence_sha256" ~ '^[0-9a-f]{64}$'::"text"))),
    CONSTRAINT "growth_outreach_events_consent_source_check" CHECK ((("consent_source" IS NULL) OR (("char_length"("consent_source") >= 1) AND ("char_length"("consent_source") <= 120)))),
    CONSTRAINT "growth_outreach_events_email_sha256_check" CHECK (("email_sha256" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "growth_outreach_events_event_type_check" CHECK ((("char_length"("event_type") >= 1) AND ("char_length"("event_type") <= 80))),
    CONSTRAINT "growth_outreach_events_idempotency_key_check" CHECK ((("char_length"("idempotency_key") >= 1) AND ("char_length"("idempotency_key") <= 128))),
    CONSTRAINT "growth_outreach_events_source_check" CHECK (("source" = ANY (ARRAY['seo_calculator'::"text", 'comparison_page'::"text", 'outbound_list'::"text", 'referral'::"text", 'reply'::"text", 'billing'::"text"]))),
    CONSTRAINT "growth_outreach_events_source_reference_check" CHECK ((("char_length"("source_reference") >= 1) AND ("char_length"("source_reference") <= 300))),
    CONSTRAINT "growth_outreach_events_stage_check" CHECK (("stage" = ANY (ARRAY['captured'::"text", 'qualified'::"text", 'sequence_active'::"text", 'replied'::"text", 'trial_started'::"text", 'converted'::"text", 'unsubscribed'::"text"]))),
    CONSTRAINT "growth_outreach_events_status_check" CHECK (("status" = ANY (ARRAY['pending_review'::"text", 'suppressed'::"text", 'not_eligible'::"text"])))
);


ALTER TABLE "public"."growth_outreach_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."hiring" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "email" "text",
    "phone" "text",
    "photos" "jsonb",
    "position" "text",
    "project_id" "uuid",
    "signatures" "jsonb"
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "inspection_date" "date",
    "inspector" "text",
    "permit_number" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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


CREATE TABLE IF NOT EXISTS "public"."invitations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "accepted_at" timestamp with time zone,
    "client_id" "uuid",
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "email" "text",
    "expires_at" timestamp with time zone,
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "role" "text",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."invitations" OWNER TO "postgres";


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
    "client_id" "uuid",
    "client_name" "text",
    "data" "jsonb",
    "description" "text",
    "invoice" "text",
    "invoice_number" "text",
    "invoices" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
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
    "paid_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "gst" "text",
    "holdback_amount" numeric,
    "holdback_release_date" "date",
    "invoice_payments" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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


CREATE TABLE IF NOT EXISTS "public"."job_cost_entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "amount" "text",
    "category" "text",
    "client_id" "uuid",
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "entry_date" "date",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."job_cost_entries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."job_costing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "project_id" "uuid",
    "budget_labour" numeric DEFAULT 0,
    "actual_labour" numeric DEFAULT 0,
    "budget_material" numeric DEFAULT 0,
    "actual_material" numeric DEFAULT 0,
    "budget_other" numeric DEFAULT 0,
    "actual_other" numeric DEFAULT 0,
    "budget_hours" numeric DEFAULT 0,
    "actual_hours" numeric DEFAULT 0,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "title" "text",
    "status" "text",
    "notes" "text",
    "budget" numeric(14,2),
    "actual_cost" numeric(14,2),
    "budget_labour_hours" numeric,
    "co_revenue" numeric(14,2),
    "co_cost" numeric(14,2),
    "co_labour_hours" numeric,
    "actual_labour_hours" numeric,
    "committed" numeric(14,2),
    "billed_amount" numeric(14,2),
    "paid_amount" numeric(14,2),
    "margin" numeric(14,2),
    "margin_pct" numeric,
    "cost_used_pct" numeric,
    "rolled_up_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "photos" "jsonb",
    "signatures" "jsonb",
    CONSTRAINT "job_costing_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 300)))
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
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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
    "billing" "text",
    "client_id" "uuid",
    "company_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."leads" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."loto_permits" (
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
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "authorized_person" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "equipment_isolated" "text",
    "isolation_points" "text",
    "lock_number" "text",
    "project_id" "uuid",
    "release_notes" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "verification_method" "text"
);


ALTER TABLE "public"."loto_permits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."maintenance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "asset" "text",
    "client_id" "uuid",
    "cost" "text",
    "created_by" "uuid",
    "data" "jsonb",
    "due_date" "date",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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
    "client_id" "uuid",
    "data" "jsonb",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    CONSTRAINT "material_price_book_item_code_check" CHECK (((("char_length"("item_code") >= 1) AND ("char_length"("item_code") <= 60)) AND ("item_code" = "btrim"("item_code")))),
    CONSTRAINT "material_price_book_labour_hours_check" CHECK ((("labour_hours" IS NULL) OR ("labour_hours" >= (0)::numeric))),
    CONSTRAINT "material_price_book_unit_cost_check" CHECK (("unit_cost" >= (0)::numeric))
);


ALTER TABLE "public"."material_price_book" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."non_conformance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "disposition" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "raised_by" "text",
    "signatures" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."non_conformance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."organizations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" character varying(255) NOT NULL,
    "created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE "public"."organizations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_approvals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "enrollment_id" "uuid" NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "prospect_id" "uuid" NOT NULL,
    "step_number" integer DEFAULT 1 NOT NULL,
    "approved_by" "text" NOT NULL,
    "approved_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "approved_content_hash" "text" NOT NULL,
    "revoked_at" timestamp with time zone,
    "revoked_by" "text",
    CONSTRAINT "outreach_approvals_approved_by_check" CHECK ((("char_length"("approved_by") >= 3) AND ("char_length"("approved_by") <= 320))),
    CONSTRAINT "outreach_approvals_approved_content_hash_check" CHECK (("approved_content_hash" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "outreach_approvals_check" CHECK ((("revoked_at" IS NULL) = ("revoked_by" IS NULL))),
    CONSTRAINT "outreach_approvals_revoked_by_check" CHECK ((("revoked_by" IS NULL) OR (("char_length"("revoked_by") >= 3) AND ("char_length"("revoked_by") <= 320)))),
    CONSTRAINT "outreach_approvals_step_number_check" CHECK (("step_number" = 1))
);


ALTER TABLE "public"."outreach_approvals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_audit_logs" (
    "id" bigint NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "actor" "text" NOT NULL,
    "action" "text" NOT NULL,
    "outcome" "text" NOT NULL,
    "reason" "text",
    "campaign_id" "uuid",
    "prospect_id" "uuid",
    "enrollment_id" "uuid",
    "message_id" "uuid",
    "detail" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "outreach_audit_logs_action_check" CHECK ((("char_length"("action") >= 1) AND ("char_length"("action") <= 80))),
    CONSTRAINT "outreach_audit_logs_actor_check" CHECK ((("char_length"("actor") >= 1) AND ("char_length"("actor") <= 320))),
    CONSTRAINT "outreach_audit_logs_outcome_check" CHECK (("outcome" = ANY (ARRAY['allowed'::"text", 'blocked'::"text", 'dry_run'::"text", 'sent'::"text", 'failed'::"text", 'info'::"text"]))),
    CONSTRAINT "outreach_audit_logs_reason_check" CHECK ((("reason" IS NULL) OR ("char_length"("reason") <= 200)))
);


ALTER TABLE "public"."outreach_audit_logs" OWNER TO "postgres";


ALTER TABLE "public"."outreach_audit_logs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."outreach_audit_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."outreach_campaigns" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "sender_name" "text" NOT NULL,
    "mailing_address" "text" NOT NULL,
    "created_by" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "outreach_campaigns_created_by_check" CHECK ((("char_length"("created_by") >= 3) AND ("char_length"("created_by") <= 320))),
    CONSTRAINT "outreach_campaigns_mailing_address_check" CHECK ((("char_length"("btrim"("mailing_address")) >= 10) AND ("char_length"("btrim"("mailing_address")) <= 300))),
    CONSTRAINT "outreach_campaigns_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 120))),
    CONSTRAINT "outreach_campaigns_sender_name_check" CHECK ((("char_length"("btrim"("sender_name")) >= 1) AND ("char_length"("btrim"("sender_name")) <= 120))),
    CONSTRAINT "outreach_campaigns_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'active'::"text", 'paused'::"text", 'archived'::"text"])))
);


ALTER TABLE "public"."outreach_campaigns" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_enrollments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "prospect_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending_approval'::"text" NOT NULL,
    "current_step" integer DEFAULT 0 NOT NULL,
    "next_step_due_at" timestamp with time zone,
    "stop_reason" "text",
    "stopped_at" timestamp with time zone,
    "created_by" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "outreach_enrollments_check" CHECK ((("stop_reason" IS NULL) = ("stopped_at" IS NULL))),
    CONSTRAINT "outreach_enrollments_check1" CHECK ((("status" = ANY (ARRAY['completed'::"text", 'stopped'::"text"])) = (("stop_reason" IS NOT NULL) AND ("stopped_at" IS NOT NULL)))),
    CONSTRAINT "outreach_enrollments_check2" CHECK ((("status" <> 'completed'::"text") OR ("stop_reason" = 'completed'::"text"))),
    CONSTRAINT "outreach_enrollments_created_by_check" CHECK ((("char_length"("created_by") >= 3) AND ("char_length"("created_by") <= 320))),
    CONSTRAINT "outreach_enrollments_current_step_check" CHECK ((("current_step" >= 0) AND ("current_step" <= 5))),
    CONSTRAINT "outreach_enrollments_status_check" CHECK (("status" = ANY (ARRAY['pending_approval'::"text", 'active'::"text", 'paused'::"text", 'completed'::"text", 'stopped'::"text"]))),
    CONSTRAINT "outreach_enrollments_stop_reason_check" CHECK (("stop_reason" = ANY (ARRAY['reply'::"text", 'unsubscribe'::"text", 'hard_bounce'::"text", 'complaint'::"text", 'dnc'::"text", 'disqualified'::"text", 'invalid'::"text", 'suppressed'::"text", 'manual'::"text", 'completed'::"text"])))
);


ALTER TABLE "public"."outreach_enrollments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "enrollment_id" "uuid" NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "prospect_id" "uuid" NOT NULL,
    "step_number" integer NOT NULL,
    "idempotency_key" "text" NOT NULL,
    "approval_id" "uuid",
    "to_email" "text" NOT NULL,
    "subject" "text" NOT NULL,
    "content_hash" "text" NOT NULL,
    "status" "text" DEFAULT 'queued'::"text" NOT NULL,
    "attempts" integer DEFAULT 1 NOT NULL,
    "provider_message_id" "text",
    "error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "sent_at" timestamp with time zone,
    CONSTRAINT "outreach_messages_attempts_check" CHECK ((("attempts" >= 1) AND ("attempts" <= 3))),
    CONSTRAINT "outreach_messages_check" CHECK (("idempotency_key" = ((((("campaign_id")::"text" || ':'::"text") || ("prospect_id")::"text") || ':'::"text") || ("step_number")::"text"))),
    CONSTRAINT "outreach_messages_check1" CHECK ((("step_number" > 1) OR ("approval_id" IS NOT NULL))),
    CONSTRAINT "outreach_messages_check2" CHECK ((("status" = 'sent'::"text") = ("sent_at" IS NOT NULL))),
    CONSTRAINT "outreach_messages_content_hash_check" CHECK (("content_hash" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "outreach_messages_error_check" CHECK ((("error" IS NULL) OR ("char_length"("error") <= 500))),
    CONSTRAINT "outreach_messages_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'sent'::"text", 'failed'::"text"]))),
    CONSTRAINT "outreach_messages_step_number_check" CHECK ((("step_number" >= 1) AND ("step_number" <= 5)))
);


ALTER TABLE "public"."outreach_messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_prospects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "email_domain" "text" GENERATED ALWAYS AS ("split_part"("email", '@'::"text", 2)) STORED,
    "contact_name" "text",
    "company_name" "text" NOT NULL,
    "trade" "text" DEFAULT 'other'::"text" NOT NULL,
    "province" "text",
    "source_type" "text" NOT NULL,
    "source_url" "text",
    "source_label" "text",
    "email_origin" "text" NOT NULL,
    "consent_basis" "text" NOT NULL,
    "publication_checked" boolean DEFAULT false NOT NULL,
    "collected_at" timestamp with time zone NOT NULL,
    "collected_by" "text" NOT NULL,
    "evidence_note" "text",
    "verification_status" "text" DEFAULT 'unverified'::"text" NOT NULL,
    "do_not_contact" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "outreach_prospects_check" CHECK ((("source_type" <> ALL (ARRAY['business_website'::"text", 'public_directory'::"text", 'trade_association'::"text"])) OR ("source_url" IS NOT NULL))),
    CONSTRAINT "outreach_prospects_check1" CHECK ((("consent_basis" <> 'implied_conspicuous_publication'::"text") OR (("email_origin" = 'published_on_source'::"text") AND "publication_checked"))),
    CONSTRAINT "outreach_prospects_check2" CHECK (("collected_at" <= ("created_at" + '00:05:00'::interval))),
    CONSTRAINT "outreach_prospects_collected_by_check" CHECK ((("char_length"("collected_by") >= 3) AND ("char_length"("collected_by") <= 320))),
    CONSTRAINT "outreach_prospects_company_name_check" CHECK ((("char_length"("btrim"("company_name")) >= 1) AND ("char_length"("btrim"("company_name")) <= 200))),
    CONSTRAINT "outreach_prospects_consent_basis_check" CHECK (("consent_basis" = ANY (ARRAY['implied_conspicuous_publication'::"text", 'implied_existing_relationship'::"text", 'express'::"text"]))),
    CONSTRAINT "outreach_prospects_contact_name_check" CHECK ((("contact_name" IS NULL) OR ("char_length"("contact_name") <= 120))),
    CONSTRAINT "outreach_prospects_email_check" CHECK ((("email" = "lower"("btrim"("email"))) AND ("char_length"("email") <= 320) AND ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"text"))),
    CONSTRAINT "outreach_prospects_email_origin_check" CHECK (("email_origin" = ANY (ARRAY['published_on_source'::"text", 'provided_by_contact'::"text"]))),
    CONSTRAINT "outreach_prospects_evidence_note_check" CHECK ((("evidence_note" IS NULL) OR ("char_length"("evidence_note") <= 1000))),
    CONSTRAINT "outreach_prospects_province_check" CHECK ((("province" IS NULL) OR ("province" ~ '^[A-Z]{2}$'::"text"))),
    CONSTRAINT "outreach_prospects_source_label_check" CHECK ((("source_label" IS NULL) OR ("char_length"("source_label") <= 120))),
    CONSTRAINT "outreach_prospects_source_type_check" CHECK (("source_type" = ANY (ARRAY['business_website'::"text", 'public_directory'::"text", 'trade_association'::"text", 'referral'::"text", 'inbound_request'::"text", 'event'::"text", 'existing_relationship'::"text"]))),
    CONSTRAINT "outreach_prospects_source_url_check" CHECK ((("source_url" IS NULL) OR (("char_length"("source_url") <= 2000) AND ("source_url" ~ '^https://'::"text")))),
    CONSTRAINT "outreach_prospects_trade_check" CHECK (("trade" = ANY (ARRAY['electrical'::"text", 'plumbing'::"text", 'hvac'::"text", 'general'::"text", 'other'::"text"]))),
    CONSTRAINT "outreach_prospects_verification_status_check" CHECK (("verification_status" = ANY (ARRAY['unverified'::"text", 'verified'::"text", 'invalid'::"text", 'disqualified'::"text"])))
);


ALTER TABLE "public"."outreach_prospects" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_sequence_steps" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "step_number" integer NOT NULL,
    "delay_days" integer DEFAULT 0 NOT NULL,
    "subject" "text" NOT NULL,
    "body_text" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "outreach_sequence_steps_body_text_check" CHECK ((("char_length"("btrim"("body_text")) >= 1) AND ("char_length"("btrim"("body_text")) <= 5000))),
    CONSTRAINT "outreach_sequence_steps_check" CHECK ((("step_number" > 1) OR ("delay_days" = 0))),
    CONSTRAINT "outreach_sequence_steps_delay_days_check" CHECK ((("delay_days" >= 0) AND ("delay_days" <= 60))),
    CONSTRAINT "outreach_sequence_steps_step_number_check" CHECK ((("step_number" >= 1) AND ("step_number" <= 5))),
    CONSTRAINT "outreach_sequence_steps_subject_check" CHECK ((("char_length"("btrim"("subject")) >= 1) AND ("char_length"("btrim"("subject")) <= 200)))
);


ALTER TABLE "public"."outreach_sequence_steps" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outreach_suppressions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text",
    "domain" "text",
    "reason" "text" NOT NULL,
    "source" "text" NOT NULL,
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "outreach_suppressions_check" CHECK ((("email" IS NULL) <> ("domain" IS NULL))),
    CONSTRAINT "outreach_suppressions_domain_check" CHECK ((("domain" IS NULL) OR (("domain" = "lower"("btrim"("domain"))) AND ("domain" ~ '^[a-z0-9.-]+\.[a-z]{2,}$'::"text")))),
    CONSTRAINT "outreach_suppressions_email_check" CHECK ((("email" IS NULL) OR (("email" = "lower"("btrim"("email"))) AND ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"text")))),
    CONSTRAINT "outreach_suppressions_note_check" CHECK ((("note" IS NULL) OR ("char_length"("note") <= 500))),
    CONSTRAINT "outreach_suppressions_reason_check" CHECK (("reason" = ANY (ARRAY['unsubscribe'::"text", 'hard_bounce'::"text", 'complaint'::"text", 'dnc'::"text", 'invalid'::"text", 'manual'::"text"]))),
    CONSTRAINT "outreach_suppressions_source_check" CHECK ((("char_length"("source") >= 1) AND ("char_length"("source") <= 320)))
);


ALTER TABLE "public"."outreach_suppressions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payables" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "due_date" "date",
    "photos" "jsonb",
    "project_id" "uuid",
    "purchase_order_id" "uuid",
    "signatures" "jsonb",
    "vendor" "text"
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


CREATE TABLE IF NOT EXISTS "public"."progress_billing" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "amount_billed" "text",
    "billing_period" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "holdback_percent" "text",
    "holdback_release_date" "date",
    "invoice_id" "uuid",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."progress_billing" OWNER TO "postgres";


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
    "deposit_stripe_session_id" "text",
    "client_name" "text",
    "client_address" "text"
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
    "project_name" character varying(255),
    "client_name" character varying(255),
    "amount" numeric(12,2),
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
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "data" "jsonb",
    "description" "text",
    "itle" "text",
    "name" "text",
    "photos" "jsonb",
    "proposal_title" "text",
    "signatures" "jsonb"
);


ALTER TABLE "public"."proposals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."punch_list" (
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "assigned_trade" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "due_date" "date",
    "itle" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "project_name" "text",
    "signatures" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."punch_list" OWNER TO "postgres";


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
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "photos" "jsonb",
    "project_name" "text",
    "required_date" "date",
    "signatures" "jsonb",
    "title" "text",
    "vendor" "text",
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


CREATE TABLE IF NOT EXISTS "public"."quality_control" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "check_date" "date",
    "checked_by" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."quality_control" OWNER TO "postgres";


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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount" "text",
    "client_id" "uuid",
    "client_name" "text",
    "created_by" "uuid",
    "data" "jsonb",
    "due_date" "date",
    "invoice_id" "uuid",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "assignee" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "due_date" "date",
    "photos" "jsonb",
    "project_id" "uuid",
    "rfi_number" "text",
    "signatures" "jsonb"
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "closing_date" "date",
    "created_by" "uuid",
    "data" "jsonb",
    "estimated_value" numeric,
    "owner_name" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "deadline" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "quoted_amount" numeric,
    "signatures" "jsonb",
    "vendor" "text"
);


ALTER TABLE "public"."rfq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."safety_inspections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_id" "uuid",
    "company_id" "uuid",
    "corrective_actions" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "findings" "text",
    "inspection_type" "text",
    "location" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "record_date" "date",
    "result" "text",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."safety_inspections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."safety_logs" (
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
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "incident_date" "date",
    "incident_type" "text",
    "project_id" "uuid",
    "severity" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."safety_logs" OWNER TO "postgres";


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
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    CONSTRAINT "site_vault_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 300)))
);


ALTER TABLE "public"."site_vault" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stripe_events" (
    "id" "text" NOT NULL,
    "type" "text" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "processed_at" timestamp with time zone,
    "client_id" "uuid",
    "company_id" "uuid",
    "created_by" "uuid",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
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


CREATE TABLE IF NOT EXISTS "public"."sub_compliance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "title" "text" NOT NULL,
    "status" "text" NOT NULL,
    "notes" "text",
    "trade_type" "text",
    "wcb_account_number" "text",
    "liability_expiry" "date",
    "wcb_clearance_expiry" "date",
    "safety_cert_verified" boolean,
    "contact_person" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ame" "text",
    "client_id" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    CONSTRAINT "sub_compliance_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 300)))
);


ALTER TABLE "public"."sub_compliance" OWNER TO "postgres";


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
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "spec_section" "text",
    "submittal_number" "text"
);


ALTER TABLE "public"."submittals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tailgate_logs" (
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
    "photos" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "project_id" "uuid",
    "client_id" "uuid",
    "topic" "text",
    "hazards" "text",
    "attendees" "text",
    "supervisor_signoff" "text",
    "created_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "attendees_count" numeric,
    "meeting_date" "date",
    "supervisor" "text",
    "supervisor_name" "text",
    "location" "text",
    "tailgate_date" "date",
    "signed_by" "text",
    "signed_at" timestamp with time zone,
    "controls" "text"
);


ALTER TABLE "public"."tailgate_logs" OWNER TO "postgres";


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
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "client_id" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "signatures" "jsonb"
);


ALTER TABLE "public"."tasks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."timecards" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text" NOT NULL,
    "status" "text" NOT NULL,
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."user_company_id"(),
    "employee_name" "text" NOT NULL,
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
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "reject_reason" "text",
    "labour_cost" numeric(14,2),
    "approved_by_name" "text",
    "exported_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "client_id" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "signatures" "jsonb"
);


ALTER TABLE "public"."timecards" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tool_crib" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "assigned_to" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "due_back" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "tool_number" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."tool_crib" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."trial_emails" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_id" "uuid",
    "company_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "data" "jsonb",
    "description" "text",
    "name" "text",
    "notes" "text",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "status" "text",
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "step" "text",
    "recipient" "text"
);


ALTER TABLE "public"."trial_emails" OWNER TO "postgres";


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
    "title" "text" NOT NULL,
    "status" "text" NOT NULL,
    "description" "text",
    "notes" "text",
    "vendorName" "text",
    "tradeCategory" "text",
    "contactPerson" "text",
    "phone" "text",
    "email" "text",
    "wcbStatus" "text",
    "insuranceExpiry" "date",
    "company_id" "uuid" DEFAULT "public"."user_company_id"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "trade_category" "text",
    "contact_person" "text",
    "insurance_expiry" "date",
    "wcb_clearance_expiry" "date",
    "ame" "text",
    "client_id" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb",
    "vendor_name" "text",
    CONSTRAINT "vendors_title_check" CHECK ((("char_length"("title") >= 1) AND ("char_length"("title") <= 300)))
);


ALTER TABLE "public"."vendors" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."warehouse_inventory" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "bin" "text",
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "photos" "jsonb",
    "project_id" "uuid",
    "quantity" "text",
    "reorder_point" "text",
    "signatures" "jsonb",
    "sku" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."warehouse_inventory" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."warranty" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" "text",
    "title" "text",
    "status" "text" DEFAULT 'Active'::"text",
    "description" "text",
    "notes" "text",
    "company_id" "uuid" DEFAULT "public"."current_company_id"(),
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "client_id" "uuid",
    "created_by" "uuid",
    "data" "jsonb",
    "equipment_tag" "text",
    "expiry_date" "date",
    "photos" "jsonb",
    "project_id" "uuid",
    "signatures" "jsonb"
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



ALTER TABLE ONLY "public"."ai_usage"
    ADD CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("company_id", "day");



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



ALTER TABLE ONLY "public"."assembly_lines"
    ADD CONSTRAINT "assembly_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."asset-tracking"
    ADD CONSTRAINT "asset-tracking_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."automation_company_state"
    ADD CONSTRAINT "automation_company_state_pkey" PRIMARY KEY ("company_id");



ALTER TABLE ONLY "public"."automation_events"
    ADD CONSTRAINT "automation_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."automation_rules"
    ADD CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."automation_runs"
    ADD CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cable_testing"
    ADD CONSTRAINT "cable-testing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."change_orders"
    ADD CONSTRAINT "change-orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."commissioning"
    ADD CONSTRAINT "commissioning_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."companies"
    ADD CONSTRAINT "companies_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."company_users"
    ADD CONSTRAINT "company_users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crew-schedule"
    ADD CONSTRAINT "crew-schedule_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crew_schedule"
    ADD CONSTRAINT "crew_schedule_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crm"
    ADD CONSTRAINT "crm_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily-logs"
    ADD CONSTRAINT "daily-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_logs"
    ADD CONSTRAINT "daily_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."defect_liability"
    ADD CONSTRAINT "defect-liability_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."digest_sends"
    ADD CONSTRAINT "digest_sends_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."doc_counters"
    ADD CONSTRAINT "doc_counters_pkey" PRIMARY KEY ("company_id", "kind");



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."drawings"
    ADD CONSTRAINT "drawings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."email_unsubscribes"
    ADD CONSTRAINT "email_unsubscribes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."equipment_rentals"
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



ALTER TABLE ONLY "public"."field_logs"
    ADD CONSTRAINT "field-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."fleet"
    ADD CONSTRAINT "fleet_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."growth_ledger"
    ADD CONSTRAINT "growth_ledger_pkey" PRIMARY KEY ("ledger_key");



ALTER TABLE ONLY "public"."growth_outreach_events"
    ADD CONSTRAINT "growth_outreach_events_company_id_idempotency_key_key" UNIQUE ("company_id", "idempotency_key");



ALTER TABLE ONLY "public"."growth_outreach_events"
    ADD CONSTRAINT "growth_outreach_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."hiring"
    ADD CONSTRAINT "hiring_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inspections"
    ADD CONSTRAINT "inspections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inventory"
    ADD CONSTRAINT "inventory_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invitations"
    ADD CONSTRAINT "invitations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invoice_payments"
    ADD CONSTRAINT "invoice_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invoices"
    ADD CONSTRAINT "invoices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."job-costing"
    ADD CONSTRAINT "job-costing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."job_cost_entries"
    ADD CONSTRAINT "job_cost_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."job_costing"
    ADD CONSTRAINT "job_costing_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."labour_rates"
    ADD CONSTRAINT "labour_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."leads"
    ADD CONSTRAINT "leads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loto_permits"
    ADD CONSTRAINT "loto-permits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."maintenance"
    ADD CONSTRAINT "maintenance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."material_catalog"
    ADD CONSTRAINT "material_catalog_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."material_price_book"
    ADD CONSTRAINT "material_price_book_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."non_conformance"
    ADD CONSTRAINT "non-conformance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."organizations"
    ADD CONSTRAINT "organizations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_approvals"
    ADD CONSTRAINT "outreach_approvals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_audit_logs"
    ADD CONSTRAINT "outreach_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_campaigns"
    ADD CONSTRAINT "outreach_campaigns_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_enrollments"
    ADD CONSTRAINT "outreach_enrollments_campaign_id_prospect_id_key" UNIQUE ("campaign_id", "prospect_id");



ALTER TABLE ONLY "public"."outreach_enrollments"
    ADD CONSTRAINT "outreach_enrollments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_messages"
    ADD CONSTRAINT "outreach_messages_idempotency_key_key" UNIQUE ("idempotency_key");



ALTER TABLE ONLY "public"."outreach_messages"
    ADD CONSTRAINT "outreach_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_prospects"
    ADD CONSTRAINT "outreach_prospects_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."outreach_prospects"
    ADD CONSTRAINT "outreach_prospects_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_sequence_steps"
    ADD CONSTRAINT "outreach_sequence_steps_campaign_id_step_number_key" UNIQUE ("campaign_id", "step_number");



ALTER TABLE ONLY "public"."outreach_sequence_steps"
    ADD CONSTRAINT "outreach_sequence_steps_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outreach_suppressions"
    ADD CONSTRAINT "outreach_suppressions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payables"
    ADD CONSTRAINT "payables_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."progress_billing"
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



ALTER TABLE ONLY "public"."punch_list"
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



ALTER TABLE ONLY "public"."quality_control"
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



ALTER TABLE ONLY "public"."safety_logs"
    ADD CONSTRAINT "safety-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."safety_inspections"
    ADD CONSTRAINT "safety_inspections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site-vault"
    ADD CONSTRAINT "site-vault_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site_vault"
    ADD CONSTRAINT "site_vault_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stripe_events"
    ADD CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sub-compliance"
    ADD CONSTRAINT "sub-compliance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sub_compliance"
    ADD CONSTRAINT "sub_compliance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sub_quotes"
    ADD CONSTRAINT "sub_quotes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."submittals"
    ADD CONSTRAINT "submittals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tailgate_logs"
    ADD CONSTRAINT "tailgate-logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."takeoff_items"
    ADD CONSTRAINT "takeoff_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."takeoff_sheets"
    ADD CONSTRAINT "takeoff_sheets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."timecards"
    ADD CONSTRAINT "timecards_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tool_crib"
    ADD CONSTRAINT "tool-crib_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."trial_emails"
    ADD CONSTRAINT "trial_emails_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vendors"
    ADD CONSTRAINT "vendors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."warehouse_inventory"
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



CREATE UNIQUE INDEX "assemblies_company_name_idx" ON "public"."assemblies" USING "btree" ("company_id", "lower"("name"));



CREATE INDEX "assembly_lines_assembly_idx" ON "public"."assembly_lines" USING "btree" ("assembly_id", "sort");



CREATE INDEX "asset_tracking_company" ON "public"."asset-tracking" USING "btree" ("company_id");



CREATE INDEX "automation_events_company_date_idx" ON "public"."automation_events" USING "btree" ("company_id", "run_date" DESC, "created_at" DESC);



CREATE INDEX "cable_testing_company" ON "public"."cable_testing" USING "btree" ("company_id");



CREATE INDEX "change_orders_company" ON "public"."change_orders" USING "btree" ("company_id");



CREATE INDEX "commissioning_company" ON "public"."commissioning" USING "btree" ("company_id");



CREATE INDEX "crew_schedule_company" ON "public"."crew-schedule" USING "btree" ("company_id");



CREATE INDEX "crew_schedule_company_dates_idx" ON "public"."crew_schedule" USING "btree" ("company_id", "start_date", "end_date");



CREATE INDEX "crew_schedule_company_idx" ON "public"."crew_schedule" USING "btree" ("company_id", "created_at" DESC);



CREATE INDEX "crm_company" ON "public"."crm" USING "btree" ("company_id");



CREATE INDEX "daily_logs_company" ON "public"."daily-logs" USING "btree" ("company_id");



CREATE INDEX "defect_liability_company" ON "public"."defect_liability" USING "btree" ("company_id");



CREATE INDEX "documents_company" ON "public"."documents" USING "btree" ("company_id");



CREATE INDEX "drawings_company" ON "public"."drawings" USING "btree" ("company_id");



CREATE INDEX "employees_company" ON "public"."employees" USING "btree" ("company_id");



CREATE INDEX "equipment_company" ON "public"."equipment" USING "btree" ("company_id");



CREATE INDEX "equipment_rentals_company" ON "public"."equipment_rentals" USING "btree" ("company_id");



CREATE INDEX "estimate_items_company" ON "public"."estimate_items" USING "btree" ("company_id");



CREATE INDEX "estimate_items_estimate" ON "public"."estimate_items" USING "btree" ("estimate_id");



CREATE INDEX "estimates_company" ON "public"."estimates" USING "btree" ("company_id");



CREATE INDEX "field_logs_company" ON "public"."field_logs" USING "btree" ("company_id");



CREATE INDEX "fleet_company" ON "public"."fleet" USING "btree" ("company_id");



CREATE INDEX "growth_outreach_events_company_idx" ON "public"."growth_outreach_events" USING "btree" ("company_id", "created_at" DESC);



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



CREATE INDEX "job_costing_company_idx" ON "public"."job_costing" USING "btree" ("company_id", "created_at" DESC);



CREATE INDEX "loto_permits_company" ON "public"."loto_permits" USING "btree" ("company_id");



CREATE INDEX "maintenance_company" ON "public"."maintenance" USING "btree" ("company_id");



CREATE UNIQUE INDEX "material_price_book_company_code_idx" ON "public"."material_price_book" USING "btree" ("company_id", "item_code");



CREATE INDEX "non_conformance_company" ON "public"."non_conformance" USING "btree" ("company_id");



CREATE UNIQUE INDEX "outreach_approvals_live_key" ON "public"."outreach_approvals" USING "btree" ("enrollment_id", "step_number") WHERE ("revoked_at" IS NULL);



CREATE INDEX "outreach_audit_logs_prospect_idx" ON "public"."outreach_audit_logs" USING "btree" ("prospect_id", "occurred_at" DESC);



CREATE INDEX "outreach_audit_logs_time_idx" ON "public"."outreach_audit_logs" USING "btree" ("occurred_at" DESC);



CREATE INDEX "outreach_enrollments_due_idx" ON "public"."outreach_enrollments" USING "btree" ("next_step_due_at") WHERE ("status" = 'active'::"text");



CREATE INDEX "outreach_enrollments_prospect_idx" ON "public"."outreach_enrollments" USING "btree" ("prospect_id");



CREATE INDEX "outreach_messages_enrollment_idx" ON "public"."outreach_messages" USING "btree" ("enrollment_id");



CREATE INDEX "outreach_messages_provider_idx" ON "public"."outreach_messages" USING "btree" ("provider_message_id") WHERE ("provider_message_id" IS NOT NULL);



CREATE UNIQUE INDEX "outreach_suppressions_domain_key" ON "public"."outreach_suppressions" USING "btree" ("domain") WHERE ("domain" IS NOT NULL);



CREATE UNIQUE INDEX "outreach_suppressions_email_key" ON "public"."outreach_suppressions" USING "btree" ("email") WHERE ("email" IS NOT NULL);



CREATE INDEX "payables_company" ON "public"."payables" USING "btree" ("company_id");



CREATE INDEX "progress_billing_company" ON "public"."progress_billing" USING "btree" ("company_id");



CREATE INDEX "proposal_shares_header_idx" ON "public"."proposal_shares" USING "btree" ("proposal_header_id", "created_at" DESC) WHERE ("proposal_header_id" IS NOT NULL);



CREATE INDEX "proposal_shares_proposal_idx" ON "public"."proposal_shares" USING "btree" ("proposal_id", "created_at" DESC);



CREATE INDEX "proposals_company" ON "public"."proposals" USING "btree" ("company_id");



CREATE INDEX "punch_list_company" ON "public"."punch_list" USING "btree" ("company_id");



CREATE INDEX "purchase_orders_company" ON "public"."purchase-orders" USING "btree" ("company_id");



CREATE INDEX "purchasing_company" ON "public"."purchasing" USING "btree" ("company_id");



CREATE INDEX "quality_control_company" ON "public"."quality_control" USING "btree" ("company_id");



CREATE INDEX "rate_limits_expiry_idx" ON "public"."rate_limits" USING "btree" ("expires_at");



CREATE INDEX "receivables_company" ON "public"."receivables" USING "btree" ("company_id");



CREATE INDEX "record_attachments_record_idx" ON "public"."record_attachments" USING "btree" ("company_id", "module", "record_id", "created_at" DESC);



CREATE INDEX "rfi_company" ON "public"."rfi" USING "btree" ("company_id");



CREATE INDEX "rfis_company" ON "public"."rfis" USING "btree" ("company_id");



CREATE INDEX "rfp_company" ON "public"."rfp" USING "btree" ("company_id");



CREATE INDEX "rfq_company" ON "public"."rfq" USING "btree" ("company_id");



CREATE INDEX "safety_logs_company" ON "public"."safety_logs" USING "btree" ("company_id");



CREATE INDEX "site_vault_company" ON "public"."site-vault" USING "btree" ("company_id");



CREATE INDEX "site_vault_company_idx" ON "public"."site_vault" USING "btree" ("company_id", "created_at" DESC);



CREATE INDEX "sub_compliance_company" ON "public"."sub-compliance" USING "btree" ("company_id");



CREATE INDEX "sub_compliance_company_idx" ON "public"."sub_compliance" USING "btree" ("company_id", "created_at" DESC);



CREATE INDEX "submittals_company" ON "public"."submittals" USING "btree" ("company_id");



CREATE INDEX "tailgate_logs_company" ON "public"."tailgate_logs" USING "btree" ("company_id");



CREATE INDEX "tasks_company" ON "public"."tasks" USING "btree" ("company_id");



CREATE INDEX "timecards_company_date_idx" ON "public"."timecards" USING "btree" ("company_id", "work_date");



CREATE INDEX "timecards_worker_idx" ON "public"."timecards" USING "btree" ("worker_user_id") WHERE ("worker_user_id" IS NOT NULL);



CREATE INDEX "tool_crib_company" ON "public"."tool_crib" USING "btree" ("company_id");



CREATE UNIQUE INDEX "trial_emails_company_id_step_key" ON "public"."trial_emails" USING "btree" ("company_id", "step");



CREATE UNIQUE INDEX "uq_company_users_member" ON "public"."company_users" USING "btree" ("company_id", "user_id");



CREATE UNIQUE INDEX "uq_job_costing_project" ON "public"."job_costing" USING "btree" ("project_id");



CREATE UNIQUE INDEX "uq_project_per_proposal" ON "public"."projects" USING "btree" ("proposal_id");



CREATE UNIQUE INDEX "uq_proposal_per_estimate" ON "public"."proposal_headers" USING "btree" ("estimate_id");



CREATE INDEX "vehicles_company" ON "public"."vehicles" USING "btree" ("company_id");



CREATE INDEX "vendors_company" ON "public"."vendors" USING "btree" ("company_id");



CREATE INDEX "vendors_company_idx" ON "public"."vendors" USING "btree" ("company_id", "created_at" DESC);



CREATE INDEX "warehouse_inventory_company" ON "public"."warehouse_inventory" USING "btree" ("company_id");



CREATE INDEX "warranty_company" ON "public"."warranty" USING "btree" ("company_id");



CREATE OR REPLACE TRIGGER "assemblies_updated" BEFORE UPDATE ON "public"."assemblies" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "crew_schedule_updated" BEFORE UPDATE ON "public"."crew_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "documents_attachments" AFTER DELETE ON "public"."documents" FOR EACH ROW EXECUTE FUNCTION "public"."delete_record_attachments"('documents');



CREATE OR REPLACE TRIGGER "drawings_attachments" AFTER DELETE ON "public"."drawings" FOR EACH ROW EXECUTE FUNCTION "public"."delete_record_attachments"('drawings');



CREATE OR REPLACE TRIGGER "invoice_payments_guard" BEFORE INSERT OR UPDATE ON "public"."invoice_payments" FOR EACH ROW EXECUTE FUNCTION "public"."guard_invoice_payment"();



CREATE OR REPLACE TRIGGER "invoice_payments_sync_del" AFTER DELETE ON "public"."invoice_payments" REFERENCING OLD TABLE AS "o" FOR EACH STATEMENT EXECUTE FUNCTION "public"."sync_invoice_payments"();



CREATE OR REPLACE TRIGGER "invoice_payments_sync_ins" AFTER INSERT ON "public"."invoice_payments" REFERENCING NEW TABLE AS "n" FOR EACH STATEMENT EXECUTE FUNCTION "public"."sync_invoice_payments"();



CREATE OR REPLACE TRIGGER "invoices_payments" BEFORE UPDATE ON "public"."invoices" FOR EACH ROW EXECUTE FUNCTION "public"."guard_invoice_with_payments"();



CREATE OR REPLACE TRIGGER "job_costing_updated" BEFORE UPDATE ON "public"."job_costing" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "material_price_book_orphans" BEFORE INSERT ON "public"."material_price_book" FOR EACH ROW EXECUTE FUNCTION "public"."material_price_book_skip_orphans"();



CREATE OR REPLACE TRIGGER "material_price_book_updated" BEFORE UPDATE ON "public"."material_price_book" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "outreach_approvals_guard" BEFORE DELETE OR UPDATE ON "public"."outreach_approvals" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_approvals_guard"();



CREATE OR REPLACE TRIGGER "outreach_audit_logs_append_only" BEFORE DELETE OR UPDATE ON "public"."outreach_audit_logs" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_audit_append_only"();



CREATE OR REPLACE TRIGGER "outreach_campaigns_archived" BEFORE UPDATE ON "public"."outreach_campaigns" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_campaigns_archived"();



CREATE OR REPLACE TRIGGER "outreach_campaigns_updated_at" BEFORE UPDATE ON "public"."outreach_campaigns" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_touch"();



CREATE OR REPLACE TRIGGER "outreach_enrollments_created" AFTER INSERT ON "public"."outreach_enrollments" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_enrollment_created"();



CREATE OR REPLACE TRIGGER "outreach_enrollments_eligible" BEFORE INSERT ON "public"."outreach_enrollments" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_enrollment_eligible"();



CREATE OR REPLACE TRIGGER "outreach_enrollments_terminal" BEFORE UPDATE ON "public"."outreach_enrollments" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_enrollments_terminal"();



CREATE OR REPLACE TRIGGER "outreach_enrollments_updated_at" BEFORE UPDATE ON "public"."outreach_enrollments" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_touch"();



CREATE OR REPLACE TRIGGER "outreach_prospects_created" AFTER INSERT ON "public"."outreach_prospects" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_prospect_created"();



CREATE OR REPLACE TRIGGER "outreach_prospects_updated_at" BEFORE UPDATE ON "public"."outreach_prospects" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_touch"();



CREATE OR REPLACE TRIGGER "outreach_sequence_steps_updated_at" BEFORE UPDATE ON "public"."outreach_sequence_steps" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_touch"();



CREATE OR REPLACE TRIGGER "outreach_suppressions_halt" AFTER INSERT ON "public"."outreach_suppressions" FOR EACH ROW EXECUTE FUNCTION "public"."outreach_suppression_halt"();



CREATE OR REPLACE TRIGGER "protect_company_billing" BEFORE UPDATE ON "public"."companies" FOR EACH ROW EXECUTE FUNCTION "public"."protect_company_billing"();



CREATE OR REPLACE TRIGGER "record_attachments_guard" BEFORE INSERT ON "public"."record_attachments" FOR EACH ROW EXECUTE FUNCTION "public"."guard_record_attachment"();



CREATE OR REPLACE TRIGGER "site_vault_attachments" AFTER DELETE ON "public"."site_vault" FOR EACH ROW EXECUTE FUNCTION "public"."delete_record_attachments"('site-vault');



CREATE OR REPLACE TRIGGER "site_vault_updated" BEFORE UPDATE ON "public"."site_vault" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "sub_compliance_updated" BEFORE UPDATE ON "public"."sub_compliance" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "timecards_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."timecards" FOR EACH ROW EXECUTE FUNCTION "public"."guard_timecard"();



CREATE OR REPLACE TRIGGER "timecards_legacy_job_cost" AFTER INSERT OR DELETE OR UPDATE ON "public"."timecards" FOR EACH ROW EXECUTE FUNCTION "public"."timecard_legacy_job_cost"();



CREATE OR REPLACE TRIGGER "trg_cable_testing_updated_at" BEFORE UPDATE ON "public"."cable_testing" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_change_orders_updated_at" BEFORE UPDATE ON "public"."change_orders" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_commissioning_updated_at" BEFORE UPDATE ON "public"."commissioning" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_crew_schedule_updated_at" BEFORE UPDATE ON "public"."crew_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_crm_updated_at" BEFORE UPDATE ON "public"."crm" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_daily_logs_updated_at" BEFORE UPDATE ON "public"."daily_logs" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_defect_liability_updated_at" BEFORE UPDATE ON "public"."defect_liability" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_documents_updated_at" BEFORE UPDATE ON "public"."documents" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_drawings_updated_at" BEFORE UPDATE ON "public"."drawings" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_employees_updated_at" BEFORE UPDATE ON "public"."employees" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_equipment_rentals_updated_at" BEFORE UPDATE ON "public"."equipment_rentals" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_equipment_updated_at" BEFORE UPDATE ON "public"."equipment" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_estimates_updated_at" BEFORE UPDATE ON "public"."estimates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_expense_rollup" AFTER INSERT OR DELETE OR UPDATE ON "public"."project_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."trg_expense_rollup"();



CREATE OR REPLACE TRIGGER "trg_field_logs_updated_at" BEFORE UPDATE ON "public"."field_logs" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_fleet_updated_at" BEFORE UPDATE ON "public"."fleet" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_hiring_updated_at" BEFORE UPDATE ON "public"."hiring" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_inspections_updated_at" BEFORE UPDATE ON "public"."inspections" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_invoices_updated_at" BEFORE UPDATE ON "public"."invoices" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_job_costing_updated_at" BEFORE UPDATE ON "public"."job_costing" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_loto_permits_updated_at" BEFORE UPDATE ON "public"."loto_permits" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_maintenance_updated_at" BEFORE UPDATE ON "public"."maintenance" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_material_cost" BEFORE UPDATE ON "public"."material_catalog" FOR EACH ROW EXECUTE FUNCTION "public"."track_material_cost"();



CREATE OR REPLACE TRIGGER "trg_non_conformance_updated_at" BEFORE UPDATE ON "public"."non_conformance" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_payables_updated_at" BEFORE UPDATE ON "public"."payables" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_progress_billing_updated_at" BEFORE UPDATE ON "public"."progress_billing" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_projects_updated_at" BEFORE UPDATE ON "public"."projects" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_proposals_updated_at" BEFORE UPDATE ON "public"."proposals" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_punch_list_updated_at" BEFORE UPDATE ON "public"."punch_list" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_purchase_orders_updated_at" BEFORE UPDATE ON "public"."purchase_orders" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_quality_control_updated_at" BEFORE UPDATE ON "public"."quality_control" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_receivables_updated_at" BEFORE UPDATE ON "public"."receivables" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_rfis_updated_at" BEFORE UPDATE ON "public"."rfis" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_rfp_updated_at" BEFORE UPDATE ON "public"."rfp" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_rfq_updated_at" BEFORE UPDATE ON "public"."rfq" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_safety_inspections_updated_at" BEFORE UPDATE ON "public"."safety_inspections" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_safety_logs_updated_at" BEFORE UPDATE ON "public"."safety_logs" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_site_vault_updated_at" BEFORE UPDATE ON "public"."site_vault" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_sub_compliance_updated_at" BEFORE UPDATE ON "public"."sub_compliance" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_submittals_updated_at" BEFORE UPDATE ON "public"."submittals" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_tailgate_logs_updated_at" BEFORE UPDATE ON "public"."tailgate_logs" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_tasks_updated_at" BEFORE UPDATE ON "public"."tasks" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_timecards_updated_at" BEFORE UPDATE ON "public"."timecards" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_tool_crib_updated_at" BEFORE UPDATE ON "public"."tool_crib" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_vendors_updated_at" BEFORE UPDATE ON "public"."vendors" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_void_approval" AFTER INSERT OR DELETE OR UPDATE ON "public"."estimate_lines" FOR EACH ROW EXECUTE FUNCTION "public"."void_approval_on_edit"();



CREATE OR REPLACE TRIGGER "trg_warehouse_inventory_updated_at" BEFORE UPDATE ON "public"."warehouse_inventory" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "trg_warranty_updated_at" BEFORE UPDATE ON "public"."warranty" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at_timestamp"();



CREATE OR REPLACE TRIGGER "vendors_updated" BEFORE UPDATE ON "public"."vendors" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."ai_generate_proposal"
    ADD CONSTRAINT "ai_generate_proposal_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."ai_usage"
    ADD CONSTRAINT "ai_usage_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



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



ALTER TABLE ONLY "public"."assemblies"
    ADD CONSTRAINT "assemblies_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "public"."assemblies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assembly_items"
    ADD CONSTRAINT "assembly_items_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "public"."material_catalog"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."assembly_lines"
    ADD CONSTRAINT "assembly_lines_assembly_id_fkey" FOREIGN KEY ("assembly_id") REFERENCES "public"."assemblies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assembly_lines"
    ADD CONSTRAINT "assembly_lines_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."asset-tracking"
    ADD CONSTRAINT "asset-tracking_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."automation_company_state"
    ADD CONSTRAINT "automation_company_state_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."automation_events"
    ADD CONSTRAINT "automation_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cable_testing"
    ADD CONSTRAINT "cable-testing_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."change_orders"
    ADD CONSTRAINT "change-orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."commissioning"
    ADD CONSTRAINT "commissioning_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."company_users"
    ADD CONSTRAINT "company_users_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crew-schedule"
    ADD CONSTRAINT "crew-schedule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crew_schedule"
    ADD CONSTRAINT "crew_schedule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crew_schedule"
    ADD CONSTRAINT "crew_schedule_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."crm"
    ADD CONSTRAINT "crm_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."daily-logs"
    ADD CONSTRAINT "daily-logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."daily_logs"
    ADD CONSTRAINT "daily_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."defect_liability"
    ADD CONSTRAINT "defect-liability_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."drawings"
    ADD CONSTRAINT "drawings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."equipment_rentals"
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



ALTER TABLE ONLY "public"."field_logs"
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



ALTER TABLE ONLY "public"."growth_outreach_events"
    ADD CONSTRAINT "growth_outreach_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."growth_outreach_events"
    ADD CONSTRAINT "growth_outreach_events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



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



ALTER TABLE ONLY "public"."job_costing"
    ADD CONSTRAINT "job_costing_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."job_costing"
    ADD CONSTRAINT "job_costing_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loto_permits"
    ADD CONSTRAINT "loto-permits_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."maintenance"
    ADD CONSTRAINT "maintenance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."material_price_book"
    ADD CONSTRAINT "material_price_book_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."material_price_book"
    ADD CONSTRAINT "material_price_book_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."non_conformance"
    ADD CONSTRAINT "non-conformance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."outreach_approvals"
    ADD CONSTRAINT "outreach_approvals_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."outreach_campaigns"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_approvals"
    ADD CONSTRAINT "outreach_approvals_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "public"."outreach_enrollments"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_approvals"
    ADD CONSTRAINT "outreach_approvals_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "public"."outreach_prospects"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_enrollments"
    ADD CONSTRAINT "outreach_enrollments_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."outreach_campaigns"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_enrollments"
    ADD CONSTRAINT "outreach_enrollments_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "public"."outreach_prospects"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_messages"
    ADD CONSTRAINT "outreach_messages_approval_id_fkey" FOREIGN KEY ("approval_id") REFERENCES "public"."outreach_approvals"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_messages"
    ADD CONSTRAINT "outreach_messages_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."outreach_campaigns"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_messages"
    ADD CONSTRAINT "outreach_messages_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "public"."outreach_enrollments"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_messages"
    ADD CONSTRAINT "outreach_messages_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "public"."outreach_prospects"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."outreach_sequence_steps"
    ADD CONSTRAINT "outreach_sequence_steps_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."outreach_campaigns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payables"
    ADD CONSTRAINT "payables_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."progress_billing"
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
    ADD CONSTRAINT "proposal_shares_proposal_header_id_fkey" FOREIGN KEY ("proposal_header_id") REFERENCES "public"."proposal_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_shares"
    ADD CONSTRAINT "proposal_shares_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposal_signatures"
    ADD CONSTRAINT "proposal_signatures_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposal_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposals"
    ADD CONSTRAINT "proposals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."proposals"
    ADD CONSTRAINT "proposals_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."punch_list"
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



ALTER TABLE ONLY "public"."quality_control"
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



ALTER TABLE ONLY "public"."safety_logs"
    ADD CONSTRAINT "safety-logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site-vault"
    ADD CONSTRAINT "site-vault_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_vault"
    ADD CONSTRAINT "site_vault_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_vault"
    ADD CONSTRAINT "site_vault_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sub-compliance"
    ADD CONSTRAINT "sub-compliance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sub_compliance"
    ADD CONSTRAINT "sub_compliance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sub_compliance"
    ADD CONSTRAINT "sub_compliance_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sub_quotes"
    ADD CONSTRAINT "sub_quotes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sub_quotes"
    ADD CONSTRAINT "sub_quotes_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "public"."estimate_headers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."submittals"
    ADD CONSTRAINT "submittals_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tailgate_logs"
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



ALTER TABLE ONLY "public"."tool_crib"
    ADD CONSTRAINT "tool-crib_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."trial_emails"
    ADD CONSTRAINT "trial_emails_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vendors"
    ADD CONSTRAINT "vendors_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vendors"
    ADD CONSTRAINT "vendors_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."warehouse_inventory"
    ADD CONSTRAINT "warehouse-inventory_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."warranty"
    ADD CONSTRAINT "warranty_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE;



CREATE POLICY "Allow authenticated inserts" ON "public"."crm" FOR INSERT TO "authenticated" WITH CHECK (true);



ALTER TABLE "public"."ai_generate_proposal" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ai_usage" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "ai_usage_select" ON "public"."ai_usage" FOR SELECT TO "authenticated" USING (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."alert_member_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "alert_member_state_all_auth" ON "public"."alert_member_state" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "alert_member_state_delete" ON "public"."alert_member_state" FOR DELETE TO "authenticated" USING ((("user_id" = "auth"."uid"()) AND "public"."company_can_write"()));



CREATE POLICY "alert_member_state_insert" ON "public"."alert_member_state" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) AND "public"."company_can_write"() AND (EXISTS ( SELECT 1
   FROM "public"."alerts" "a"
  WHERE ("a"."id" = "alert_member_state"."alert_id")))));



CREATE POLICY "alert_member_state_select" ON "public"."alert_member_state" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "alert_member_state_update" ON "public"."alert_member_state" FOR UPDATE TO "authenticated" USING ((("user_id" = "auth"."uid"()) AND "public"."company_can_write"())) WITH CHECK ((("user_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."alerts" "a"
  WHERE ("a"."id" = "alert_member_state"."alert_id")))));



ALTER TABLE "public"."alerts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "alerts_all_auth" ON "public"."alerts" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "alerts_select" ON "public"."alerts" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "min_rank") AND (("rule_key" <> 'timecards.rejected'::"text") OR (EXISTS ( SELECT 1
   FROM "public"."timecards" "t"
  WHERE (("t"."id" = "alerts"."record_id") AND ("t"."user_id" = "auth"."uid"())))))));



ALTER TABLE "public"."assemblies" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "assemblies_all_auth" ON "public"."assemblies" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "assemblies_delete" ON "public"."assemblies" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "assemblies_insert" ON "public"."assemblies" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "assemblies_select" ON "public"."assemblies" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "assemblies_update" ON "public"."assemblies" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."assembly_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "assembly_items_company" ON "public"."assembly_items" TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3))) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."assembly_lines" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "assembly_lines_delete" ON "public"."assembly_lines" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "assembly_lines_insert" ON "public"."assembly_lines" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND (EXISTS ( SELECT 1
   FROM "public"."assemblies" "a"
  WHERE (("a"."id" = "assembly_lines"."assembly_id") AND ("a"."company_id" = "assembly_lines"."company_id"))))));



CREATE POLICY "assembly_lines_select" ON "public"."assembly_lines" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND (EXISTS ( SELECT 1
   FROM "public"."assemblies" "a"
  WHERE (("a"."id" = "assembly_lines"."assembly_id") AND ("a"."company_id" = "assembly_lines"."company_id"))))));



CREATE POLICY "assembly_lines_update" ON "public"."assembly_lines" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND (EXISTS ( SELECT 1
   FROM "public"."assemblies" "a"
  WHERE (("a"."id" = "assembly_lines"."assembly_id") AND ("a"."company_id" = "assembly_lines"."company_id"))))));



ALTER TABLE "public"."asset-tracking" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."automation_company_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "automation_company_state_all_auth" ON "public"."automation_company_state" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "automation_company_state_select" ON "public"."automation_company_state" FOR SELECT TO "authenticated" USING (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."automation_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."automation_rules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."automation_runs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "automation_runs_all_auth" ON "public"."automation_runs" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."cable_testing" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cable_testing_all_auth" ON "public"."cable_testing" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."change_orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "change_orders_all_auth" ON "public"."change_orders" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."commissioning" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "commissioning_all_auth" ON "public"."commissioning" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."companies" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "companies_all_auth" ON "public"."companies" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "company_delete" ON "public"."ai_generate_proposal" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."asset-tracking" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."cable_testing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."change_orders" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."commissioning" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."crew-schedule" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."crm" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."daily-logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."daily_logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."defect_liability" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."documents" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."drawings" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."employees" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."equipment" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."equipment_rentals" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."estimate_items" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."field_logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."fleet" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."hiring" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."inspections" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."inventory" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."invoices" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."job-costing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."loto_permits" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."maintenance" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."non_conformance" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."payables" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."progress_billing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."punch_list" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."purchase-orders" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."purchasing" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."quality_control" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."receivables" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfi" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfis" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfp" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."rfq" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."safety_logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."site-vault" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."sub-compliance" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."submittals" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."tailgate_logs" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."tasks" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."tool_crib" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."vehicles" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."warehouse_inventory" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_delete" ON "public"."warranty" FOR DELETE TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."ai_generate_proposal" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."asset-tracking" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."cable_testing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."change_orders" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."commissioning" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."crew-schedule" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."crm" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."daily-logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."daily_logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."defect_liability" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."documents" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."drawings" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."employees" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."equipment" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."equipment_rentals" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."estimate_items" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."field_logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."fleet" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."hiring" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."inspections" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."inventory" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."invoices" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."job-costing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."loto_permits" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."maintenance" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."non_conformance" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."payables" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."progress_billing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."punch_list" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."purchase-orders" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."purchasing" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."quality_control" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."receivables" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfi" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfis" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfp" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."rfq" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."safety_logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."site-vault" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."sub-compliance" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."submittals" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."tailgate_logs" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."tasks" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."tool_crib" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."vehicles" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."warehouse_inventory" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_insert" ON "public"."warranty" FOR INSERT TO "authenticated" WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."ai_generate_proposal" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."asset-tracking" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."cable_testing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."change_orders" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."commissioning" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."crew-schedule" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."crm" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."daily-logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."daily_logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."defect_liability" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."documents" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."drawings" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."employees" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."equipment" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."equipment_rentals" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."estimate_items" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."field_logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."fleet" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."hiring" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."inspections" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."inventory" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."invoices" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."job-costing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."loto_permits" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."maintenance" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."non_conformance" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."payables" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."progress_billing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."punch_list" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."purchase-orders" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."purchasing" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."quality_control" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."receivables" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfi" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfis" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfp" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."rfq" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."safety_logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."site-vault" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."sub-compliance" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."submittals" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."tailgate_logs" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."tasks" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."tool_crib" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."vehicles" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."warehouse_inventory" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_select" ON "public"."warranty" FOR SELECT TO "authenticated" USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."ai_generate_proposal" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."asset-tracking" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."cable_testing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."change_orders" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."commissioning" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."crew-schedule" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."crm" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."daily-logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."daily_logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."defect_liability" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."documents" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."drawings" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."employees" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."equipment" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."equipment_rentals" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."estimate_items" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."field_logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."fleet" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."hiring" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."inspections" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."inventory" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."invoices" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."job-costing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."loto_permits" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."maintenance" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."non_conformance" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."payables" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."progress_billing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."punch_list" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."purchase-orders" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."purchasing" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."quality_control" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."receivables" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfi" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfis" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfp" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."rfq" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."safety_logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."site-vault" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."sub-compliance" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."submittals" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."tailgate_logs" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."tasks" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."tool_crib" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."vehicles" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."warehouse_inventory" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



CREATE POLICY "company_update" ON "public"."warranty" FOR UPDATE TO "authenticated" USING (("company_id" = "public"."current_company_id"())) WITH CHECK (("company_id" = "public"."current_company_id"()));



ALTER TABLE "public"."company_users" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "company_users_all_auth" ON "public"."company_users" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."crew-schedule" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."crew_schedule" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "crew_schedule_all_auth" ON "public"."crew_schedule" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "crew_schedule_delete" ON "public"."crew_schedule" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "crew_schedule_insert" ON "public"."crew_schedule" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 2) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "crew_schedule_select" ON "public"."crew_schedule" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 1)));



CREATE POLICY "crew_schedule_update" ON "public"."crew_schedule" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 2) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."crm" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "crm_all_auth" ON "public"."crm" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."daily-logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."daily_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "daily_logs_all_auth" ON "public"."daily_logs" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."defect_liability" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "defect_liability_all_auth" ON "public"."defect_liability" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "diagnostic read" ON "public"."zz_data_api_probe" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."digest_sends" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "digest_sends_all_auth" ON "public"."digest_sends" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."doc_counters" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."documents" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "documents_all_auth" ON "public"."documents" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."drawings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "drawings_all_auth" ON "public"."drawings" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."email_unsubscribes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "email_unsubscribes_all_auth" ON "public"."email_unsubscribes" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."employees" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employees_all_auth" ON "public"."employees" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."equipment" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "equipment_all_auth" ON "public"."equipment" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."equipment_rentals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "equipment_rentals_all_auth" ON "public"."equipment_rentals" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."estimate_headers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "estimate_headers_delete" ON "public"."estimate_headers" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "estimate_headers_insert" ON "public"."estimate_headers" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "estimate_headers_select" ON "public"."estimate_headers" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "estimate_headers_update" ON "public"."estimate_headers" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."estimate_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "estimate_items_all_auth" ON "public"."estimate_items" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."estimate_lines" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "estimate_lines_delete" ON "public"."estimate_lines" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "estimate_lines_insert" ON "public"."estimate_lines" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "estimate_lines_select" ON "public"."estimate_lines" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "estimate_lines_update" ON "public"."estimate_lines" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."estimate_template_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimate_templates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."estimates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "estimates_delete" ON "public"."estimates" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "estimates_insert" ON "public"."estimates" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "estimates_select" ON "public"."estimates" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "estimates_update" ON "public"."estimates" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."field_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "field_logs_all_auth" ON "public"."field_logs" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."fleet" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "fleet_all_auth" ON "public"."fleet" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."growth_ledger" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."growth_outreach_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "growth_outreach_events_insert" ON "public"."growth_outreach_events" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "growth_outreach_events_select" ON "public"."growth_outreach_events" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



ALTER TABLE "public"."hiring" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "hiring_all_auth" ON "public"."hiring" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."inspections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inspections_all_auth" ON "public"."inspections" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."inventory" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."invitations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invitations_all_auth" ON "public"."invitations" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."invoice_payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invoice_payments_all_auth" ON "public"."invoice_payments" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "invoice_payments_delete" ON "public"."invoice_payments" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"()));



CREATE POLICY "invoice_payments_insert" ON "public"."invoice_payments" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."invoices" "i"
  WHERE (("i"."id" = "invoice_payments"."invoice_id") AND ("i"."company_id" = "invoice_payments"."company_id"))))));



CREATE POLICY "invoice_payments_select" ON "public"."invoice_payments" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4)));



ALTER TABLE "public"."invoices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invoices_all_auth" ON "public"."invoices" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."job-costing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."job_cost_entries" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "job_cost_entries_all_auth" ON "public"."job_cost_entries" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."job_costing" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "job_costing_all_auth" ON "public"."job_costing" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "job_costing_delete" ON "public"."job_costing" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"()));



CREATE POLICY "job_costing_insert" ON "public"."job_costing" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"()) AND (("project_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."projects" "p"
  WHERE (("p"."id" = "job_costing"."project_id") AND ("p"."company_id" = "public"."user_company_id"())))))));



CREATE POLICY "job_costing_select" ON "public"."job_costing" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "job_costing_update" ON "public"."job_costing" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND (("project_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."projects" "p"
  WHERE (("p"."id" = "job_costing"."project_id") AND ("p"."company_id" = "public"."user_company_id"())))))));



ALTER TABLE "public"."labour_rates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."leads" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "leads_all_auth" ON "public"."leads" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."loto_permits" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loto_permits_all_auth" ON "public"."loto_permits" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."maintenance" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "maintenance_all_auth" ON "public"."maintenance" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."material_catalog" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."material_price_book" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "material_price_book_all_auth" ON "public"."material_price_book" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "material_price_book_delete" ON "public"."material_price_book" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "material_price_book_insert" ON "public"."material_price_book" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "material_price_book_select" ON "public"."material_price_book" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "material_price_book_update" ON "public"."material_price_book" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



CREATE POLICY "material_price_book_write" ON "public"."material_price_book" TO "authenticated" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



ALTER TABLE "public"."non_conformance" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "non_conformance_all_auth" ON "public"."non_conformance" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."organizations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_approvals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_campaigns" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_enrollments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_prospects" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_sequence_steps" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."outreach_suppressions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payables" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payables_all_auth" ON "public"."payables" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."progress_billing" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "progress_billing_all_auth" ON "public"."progress_billing" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."project_change_orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."project_expenses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."projects" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "projects_all_auth" ON "public"."projects" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."proposal_headers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "proposal_headers_client_select" ON "public"."proposal_headers" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND ("customer_id" = "public"."current_customer_id"()) AND ("status" = ANY (ARRAY['sent'::"text", 'accepted'::"text", 'declined'::"text", 'expired'::"text"]))));



CREATE POLICY "proposal_headers_delete" ON "public"."proposal_headers" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "proposal_headers_insert" ON "public"."proposal_headers" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "proposal_headers_office_select" ON "public"."proposal_headers" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "proposal_headers_update" ON "public"."proposal_headers" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."proposal_lines" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "proposal_lines_client_select" ON "public"."proposal_lines" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND (EXISTS ( SELECT 1
   FROM "public"."proposal_headers" "ph"
  WHERE (("ph"."id" = "proposal_lines"."proposal_id") AND ("ph"."company_id" = "proposal_lines"."company_id") AND ("ph"."customer_id" = "public"."current_customer_id"()) AND ("ph"."status" = ANY (ARRAY['sent'::"text", 'accepted'::"text", 'declined'::"text", 'expired'::"text"])))))));



CREATE POLICY "proposal_lines_delete" ON "public"."proposal_lines" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "proposal_lines_insert" ON "public"."proposal_lines" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "proposal_lines_office_select" ON "public"."proposal_lines" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "proposal_lines_update" ON "public"."proposal_lines" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."proposal_shares" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "proposal_shares_select" ON "public"."proposal_shares" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



ALTER TABLE "public"."proposal_signatures" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."proposals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "proposals_delete" ON "public"."proposals" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "proposals_insert" ON "public"."proposals" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "proposals_select" ON "public"."proposals" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "proposals_update" ON "public"."proposals" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



ALTER TABLE "public"."punch_list" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "punch_list_all_auth" ON "public"."punch_list" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."purchase-orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchase_order_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."purchase_orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "purchase_orders_all_auth" ON "public"."purchase_orders" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."purchasing" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."quality_control" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quality_control_all_auth" ON "public"."quality_control" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."receivables" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "receivables_all_auth" ON "public"."receivables" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."record_attachments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "record_attachments_all_auth" ON "public"."record_attachments" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "record_attachments_delete" ON "public"."record_attachments" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "public"."attachment_rank"("module", 'remove'::"text")) AND "public"."company_can_write"()));



CREATE POLICY "record_attachments_insert" ON "public"."record_attachments" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "public"."attachment_rank"("module", 'write'::"text")) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"()) AND "public"."attachment_record_exists"("module", "record_id") AND (EXISTS ( SELECT 1
   FROM "storage"."objects" "o"
  WHERE (("o"."bucket_id" = 'attachments'::"text") AND ("o"."name" = "record_attachments"."path"))))));



CREATE POLICY "record_attachments_select" ON "public"."record_attachments" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= "public"."attachment_rank"("module", 'read'::"text"))));



ALTER TABLE "public"."rfi" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rfis" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "rfis_all_auth" ON "public"."rfis" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."rfp" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "rfp_all_auth" ON "public"."rfp" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."rfq" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "rfq_all_auth" ON "public"."rfq" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."safety_inspections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "safety_inspections_all_auth" ON "public"."safety_inspections" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."safety_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "safety_logs_all_auth" ON "public"."safety_logs" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."site-vault" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_vault" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "site_vault_all_auth" ON "public"."site_vault" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "site_vault_delete" ON "public"."site_vault" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 4) AND "public"."company_can_write"()));



CREATE POLICY "site_vault_insert" ON "public"."site_vault" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "site_vault_select" ON "public"."site_vault" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3)));



CREATE POLICY "site_vault_update" ON "public"."site_vault" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."stripe_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stripe_events_all_auth" ON "public"."stripe_events" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."sub-compliance" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sub_compliance" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sub_compliance_all_auth" ON "public"."sub_compliance" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "sub_compliance_delete" ON "public"."sub_compliance" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "sub_compliance_insert" ON "public"."sub_compliance" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "sub_compliance_select" ON "public"."sub_compliance" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 2)));



CREATE POLICY "sub_compliance_update" ON "public"."sub_compliance" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."sub_quotes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."submittals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "submittals_all_auth" ON "public"."submittals" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."tailgate_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tailgate_logs_all_auth" ON "public"."tailgate_logs" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."takeoff_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."takeoff_sheets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tasks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tasks_all_auth" ON "public"."tasks" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."timecards" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "timecards_all_auth" ON "public"."timecards" TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND (("public"."user_rank"() >= 2) OR ("worker_user_id" = "auth"."uid"())))) WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 1) AND "public"."company_can_write"() AND (("public"."user_rank"() >= 2) OR ("worker_user_id" = "auth"."uid"()))));



CREATE POLICY "timecards_delete" ON "public"."timecards" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND "public"."company_can_write"() AND (("public"."user_rank"() >= 2) OR (("created_by" = "auth"."uid"()) AND ("worker_user_id" = "auth"."uid"())))));



CREATE POLICY "timecards_insert" ON "public"."timecards" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 1) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "timecards_select" ON "public"."timecards" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND (("public"."user_rank"() >= 2) OR ("worker_user_id" = "auth"."uid"()))));



CREATE POLICY "timecards_update" ON "public"."timecards" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND "public"."company_can_write"() AND (("public"."user_rank"() >= 2) OR ("worker_user_id" = "auth"."uid"())))) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."tool_crib" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tool_crib_all_auth" ON "public"."tool_crib" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."trial_emails" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "trial_emails_all_auth" ON "public"."trial_emails" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "v1_client_customer" ON "public"."customers" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND ("id" = "public"."current_customer_id"())));



CREATE POLICY "v1_client_projects" ON "public"."projects" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['client'::"text"]) AND ("customer_id" = "public"."current_customer_id"())));



CREATE POLICY "v1_companies_read" ON "public"."companies" FOR SELECT USING (("id" = "public"."current_company_id"()));



CREATE POLICY "v1_companies_update" ON "public"."companies" FOR UPDATE USING ((("id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK (("id" = "public"."current_company_id"()));



CREATE POLICY "v1_expenses_read" ON "public"."project_expenses" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"])));



CREATE POLICY "v1_expenses_write" ON "public"."project_expenses" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text"])));



CREATE POLICY "v1_members_manage" ON "public"."company_users" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text"]) AND (("role" <> 'owner'::"text") OR "public"."has_company_role"(ARRAY['owner'::"text"]))));



CREATE POLICY "v1_members_read" ON "public"."company_users" FOR SELECT USING (("company_id" = "public"."current_company_id"()));



CREATE POLICY "v1_office" ON "public"."customers" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."estimate_template_lines" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."estimate_templates" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."labour_rates" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."material_catalog" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."project_change_orders" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."purchase_order_lines" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."purchase_orders" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."sub_quotes" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."takeoff_items" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_office" ON "public"."takeoff_sheets" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_projects_read" ON "public"."projects" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'foreman'::"text", 'electrician'::"text"])));



CREATE POLICY "v1_projects_write" ON "public"."projects" USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"]))) WITH CHECK ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text"])));



CREATE POLICY "v1_sig_read" ON "public"."proposal_signatures" FOR SELECT USING ((("company_id" = "public"."current_company_id"()) AND "public"."has_company_role"(ARRAY['owner'::"text", 'admin'::"text", 'project_manager'::"text", 'client'::"text"])));



ALTER TABLE "public"."vehicles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vendors" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vendors_all_auth" ON "public"."vendors" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "vendors_delete" ON "public"."vendors" FOR DELETE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"()));



CREATE POLICY "vendors_insert" ON "public"."vendors" FOR INSERT TO "authenticated" WITH CHECK ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "vendors_select" ON "public"."vendors" FOR SELECT TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 2)));



CREATE POLICY "vendors_update" ON "public"."vendors" FOR UPDATE TO "authenticated" USING ((("company_id" = "public"."user_company_id"()) AND ("public"."user_rank"() >= 3) AND "public"."company_can_write"())) WITH CHECK (("company_id" = "public"."user_company_id"()));



ALTER TABLE "public"."warehouse_inventory" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "warehouse_inventory_all_auth" ON "public"."warehouse_inventory" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."warranty" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "warranty_all_auth" ON "public"."warranty" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."zz_data_api_probe" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."accept_invitation"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."accept_invitation"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."accept_invitation"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_assembly_to_estimate"("p_estimate" "uuid", "p_assembly" "uuid", "p_quantity" numeric, "p_labour_class" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_manual_timecard"("p_project" "uuid", "p_work_date" "date", "p_hours" numeric, "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."alert_bucket"("p_days" integer, "p_offsets" integer[], "p_weekly" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."alert_bucket"("p_days" integer, "p_offsets" integer[], "p_weekly" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."alert_bucket"("p_days" integer, "p_offsets" integer[], "p_weekly" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."alert_local_date"("p_at" timestamp with time zone, "p_zone" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."alert_local_date"("p_at" timestamp with time zone, "p_zone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."alert_local_date"("p_at" timestamp with time zone, "p_zone" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."alert_message"("p_soon" "text", "p_past" "text", "p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."alert_message"("p_soon" "text", "p_past" "text", "p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."alert_message"("p_soon" "text", "p_past" "text", "p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_alert_rule"("p_key" "text", "p_company" "uuid", "p_today" "date", "p_record" "uuid", "p_resolve_only" boolean, OUT "raised" integer, OUT "changed" integer, OUT "resolved" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_alert_rule"("p_key" "text", "p_company" "uuid", "p_today" "date", "p_record" "uuid", "p_resolve_only" boolean, OUT "raised" integer, OUT "changed" integer, OUT "resolved" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_path_allowed"("p_name" "text", "p_action" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_rank"("p_module" "text", "p_action" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_record_exists"("p_module" "text", "p_record" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."automation_flip"("p_company" "uuid", "p_today" "date", "p_rule" "text", "p_table" "text", "p_next" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."automation_flip"("p_company" "uuid", "p_today" "date", "p_rule" "text", "p_table" "text", "p_next" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."automation_housekeeping"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."automation_housekeeping"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."automation_housekeeping"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."automation_status_flips"("p_company" "uuid", "p_today" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."automation_status_flips"("p_company" "uuid", "p_today" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."change_order_money"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."change_order_money"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_order_money"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."check_rate_limit"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."check_rate_limit"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_rate_limit"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."check_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_rate_limit"("p_key" "text", "p_limit" integer, "p_window_seconds" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."claim_digest_send"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."claim_digest_send"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_digest_send"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."client_decide_proposal"("p_proposal" "uuid", "p_accept" boolean, "p_signer_name" "text", "p_ip" "text", "p_ua" "text") FROM PUBLIC;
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



GRANT ALL ON FUNCTION "public"."clone_starter_catalog"("p_source_company_id" "uuid", "p_target_company_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."clone_starter_catalog"("p_source_company_id" "uuid", "p_target_company_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."clone_starter_catalog"("p_source_company_id" "uuid", "p_target_company_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."clone_starter_catalog"("p_target_company_id" "uuid", "p_assembly_source_company_id" "uuid", "p_template_source_company_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."clone_starter_catalog"("p_target_company_id" "uuid", "p_assembly_source_company_id" "uuid", "p_template_source_company_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."clone_starter_catalog"("p_target_company_id" "uuid", "p_assembly_source_company_id" "uuid", "p_template_source_company_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."close_company"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."close_company"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."close_company"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."close_company"("p_confirm_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."close_company"("p_confirm_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."close_company"("p_confirm_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_billing_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_billing_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_billing_ids"() TO "service_role";



GRANT ALL ON FUNCTION "public"."company_billing_ids"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."company_billing_ids"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_billing_ids"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_can_write"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_can_write"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_can_write"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_has_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_has_access"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_has_access"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."company_is_active"("p_company" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."company_is_active"("p_company" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."company_rates"() TO "anon";
GRANT ALL ON FUNCTION "public"."company_rates"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_rates"() TO "service_role";



GRANT ALL ON FUNCTION "public"."company_rates"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."company_rates"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_rates"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."company_time_zone"("p_province" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."company_time_zone"("p_province" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."company_time_zone"("p_province" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_ai_message"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_ai_message"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_ai_message"() TO "service_role";



GRANT ALL ON FUNCTION "public"."consume_ai_message"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."consume_ai_message"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_ai_message"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_user_rate_limit"("p_bucket" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_change_order"("p_project" "uuid", "p_title" "text", "p_description" "text", "p_labour_cost" numeric, "p_labour_hours" numeric, "p_material_cost" numeric, "p_other_cost" numeric, "p_price" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_company"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."create_company"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_company"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_company"("p_name" "text", "p_province" "text", "p_full_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_draw_from_project"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."create_draw_from_project"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_draw_from_project"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_estimate_for_customer"("p_customer" "uuid", "p_title" "text", "p_scope" "text", "p_tax_pct" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_estimate_from_template"("p_customer" "uuid", "p_template" "uuid", "p_title" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_invoice_from_draw"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."create_invoice_from_draw"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_invoice_from_draw"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_invoice_from_project"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."create_invoice_from_project"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_invoice_from_project"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_project_from_proposal"("p_proposal" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_proposal_from_estimate"("p_estimate" "uuid", "p_terms" "text", "p_valid_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_proposal_header_share"("p_proposal" "uuid", "p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_proposal_header_share"("p_proposal" "uuid", "p_token_hash" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_proposal_header_share"("p_proposal" "uuid", "p_token_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_proposal_share"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_proposal_share"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_proposal_share"("p_ids" "uuid"[]) TO "service_role";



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



GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."dashboard_figures"("p_today" "date", "p_zone" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decide_change_order"("p_co" "uuid", "p_approve" boolean, "p_customer_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."decide_timecards"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."decide_timecards"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."decide_timecards"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."decide_timecards"("p_ids" "uuid"[], "p_action" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."decide_timecards"("p_ids" "uuid"[], "p_action" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decide_timecards"("p_ids" "uuid"[], "p_action" "text", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_record_attachments"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_record_attachments"() TO "service_role";



GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."dismiss_alert"("p_alert" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_alert" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."dismiss_alert"("p_alert" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."duplicate_estimate"("p_estimate" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."estimate_needs_approval"("p_estimate" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."estimate_totals"("p_estimate" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."estimate_totals"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."estimate_totals"("p_estimate" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."export_timecards"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."export_timecards"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."export_timecards"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."export_timecards"("p_from" "date", "p_to" "date", "p_again" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."export_timecards"("p_from" "date", "p_to" "date", "p_again" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."export_timecards"("p_from" "date", "p_to" "date", "p_again" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_purchase_orders"("p_project" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_invoice_payment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_invoice_payment"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_invoice_with_payments"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_invoice_with_payments"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_record_attachment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_record_attachment"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_timecard"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_timecard"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_company_role"("roles" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_company_role"("roles" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_company_role"("roles" "text"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."is_finite_number"("p_val" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."is_finite_number"("p_val" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_finite_number"("p_val" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."job_cost_rollup"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."job_cost_rollup"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."job_cost_rollup"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."job_cost_rollup"("p_project" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."job_cost_rollup"("p_project" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."job_cost_rollup"("p_project" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."list_my_alerts"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."list_my_alerts"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_alerts"("p_ids" "uuid"[]) TO "service_role";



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



GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_alert_summary"("p_today" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_today" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_alert_summary"("p_today" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."next_number"("cid" "uuid", "k" "text", "prefix" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_approvals_guard"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_approvals_guard"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_approve_first_contact"("p_enrollment_id" "uuid", "p_content_hash" "text", "p_approved_by" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_approve_first_contact"("p_enrollment_id" "uuid", "p_content_hash" "text", "p_approved_by" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_audit"("p_actor" "text", "p_action" "text", "p_outcome" "text", "p_reason" "text", "p_campaign_id" "uuid", "p_prospect_id" "uuid", "p_enrollment_id" "uuid", "p_message_id" "uuid", "p_detail" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_audit"("p_actor" "text", "p_action" "text", "p_outcome" "text", "p_reason" "text", "p_campaign_id" "uuid", "p_prospect_id" "uuid", "p_enrollment_id" "uuid", "p_message_id" "uuid", "p_detail" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_audit_append_only"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_audit_append_only"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_campaigns_archived"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_campaigns_archived"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_claim_step"("p_enrollment_id" "uuid", "p_step_number" integer, "p_to_email" "text", "p_subject" "text", "p_content_hash" "text", "p_dry_run" boolean, "p_actor" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_claim_step"("p_enrollment_id" "uuid", "p_step_number" integer, "p_to_email" "text", "p_subject" "text", "p_content_hash" "text", "p_dry_run" boolean, "p_actor" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_create_campaign"("p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_created_by" "text", "p_steps" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_create_campaign"("p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_created_by" "text", "p_steps" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_enrollment_created"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_enrollment_created"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_enrollment_eligible"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_enrollment_eligible"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_enrollments_terminal"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_enrollments_terminal"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_halt"("p_email" "text", "p_reason" "text", "p_actor" "text", "p_detail" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_halt"("p_email" "text", "p_reason" "text", "p_actor" "text", "p_detail" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_prospect_created"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_prospect_created"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_record_result"("p_message_id" "uuid", "p_sent" boolean, "p_provider_message_id" "text", "p_error" "text", "p_actor" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_record_result"("p_message_id" "uuid", "p_sent" boolean, "p_provider_message_id" "text", "p_error" "text", "p_actor" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_revoke_approval"("p_enrollment_id" "uuid", "p_revoked_by" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_revoke_approval"("p_enrollment_id" "uuid", "p_revoked_by" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_set_campaign_status"("p_campaign_id" "uuid", "p_status" "text", "p_actor" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_set_campaign_status"("p_campaign_id" "uuid", "p_status" "text", "p_actor" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_set_verification"("p_prospect_id" "uuid", "p_status" "text", "p_actor" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_set_verification"("p_prospect_id" "uuid", "p_status" "text", "p_actor" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_stop_enrollments"("p_prospect_ids" "uuid"[], "p_reason" "text", "p_actor" "text", "p_detail" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_stop_enrollments"("p_prospect_ids" "uuid"[], "p_reason" "text", "p_actor" "text", "p_detail" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_suppression_halt"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_suppression_halt"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_suppression_reason"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_suppression_reason"("p_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_touch"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_touch"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_update_draft_campaign"("p_campaign_id" "uuid", "p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_steps" "jsonb", "p_actor" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_update_draft_campaign"("p_campaign_id" "uuid", "p_name" "text", "p_sender_name" "text", "p_mailing_address" "text", "p_steps" "jsonb", "p_actor" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."outreach_validate_steps"("p_steps" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."outreach_validate_steps"("p_steps" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."pending_invitations"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."pending_invitations"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."pending_invitations"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_company"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_company"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_company"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_company_name"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_company_name"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_company_name"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_decide"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_decide"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_decide"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_decide"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_decide_legacy"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_decide_legacy"("p_token_hash" "text", "p_decision" "text", "p_name" "text", "p_signature" "text", "p_reason" "text", "p_ip" "text", "p_agent" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_notice"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_notice"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_notice"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_notice"("p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_notice"("p_token_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_notice_legacy"("p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_notice_legacy"("p_token_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_proposal_lines"("p_proposal" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_view"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_view"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."portal_view"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_view"("p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_view"("p_token_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."portal_view_legacy"("p_token_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."portal_view_legacy"("p_token_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."project_money"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."project_money"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."project_money"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON TABLE "public"."proposal_shares" TO "service_role";
GRANT SELECT ON TABLE "public"."proposal_shares" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."proposal_share_state"("s" "public"."proposal_shares", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."proposal_share_state"("s" "public"."proposal_shares", "p_status" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."protect_company_billing"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_company_billing"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_company_billing"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."recalc_job_costing"("p_project" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recalc_job_costing"("p_project" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."recalc_proposal"("p" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recalc_proposal"("p" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."recalc_proposal"("p" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."receivable_age_status"("p_due" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."receivable_age_status"("p_due" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."receive_purchase_order"("p_po" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("p_po" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."receive_purchase_order"("p_po" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."reconcile_job_costs"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."reconcile_job_costs"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."reconcile_job_costs"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."reconcile_job_costs"("p_company" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reconcile_job_costs"("p_company" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_outcome"("p_proposal" "uuid", "p_reason" "text", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."release_digest_send"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."release_digest_send"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."release_digest_send"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."remove_member"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."remove_member"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_member"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."reopen_safety_record"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."reopen_safety_record"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."reopen_safety_record"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reprice_estimate"("p_estimate" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."request_estimate_approval"("p_estimate" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."review_estimate_approval"("p_estimate" "uuid", "p_approve" boolean, "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."review_timecard"("p_timecard" "uuid", "p_approve" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."revoke_proposal_header_share"("p_proposal" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revoke_proposal_header_share"("p_proposal" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_proposal_header_share"("p_proposal" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."revoke_proposal_share"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revoke_proposal_share"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_proposal_share"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_proposal_share"("p_proposal" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."role_rank"("r" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."role_rank"("r" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."role_rank"("r" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."run_company_automation"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."run_company_automation"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."run_company_automation"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."run_company_automation"("p_company" "uuid", "p_today" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."run_company_automation"("p_company" "uuid", "p_today" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."save_assembly"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."save_assembly"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_assembly"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_assembly"("p_id" "uuid", "p_name" "text", "p_category" "text", "p_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_assembly"("p_id" "uuid", "p_name" "text", "p_category" "text", "p_lines" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_assembly"("p_id" "uuid", "p_name" "text", "p_category" "text", "p_lines" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_estimate"("p_estimate" "uuid", "p_header" "jsonb", "p_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_estimate"("p_estimate" "uuid", "p_header" "jsonb", "p_lines" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_estimate"("p_estimate" "uuid", "p_header" "jsonb", "p_lines" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_estimate_as_template"("p_estimate" "uuid", "p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_estimate_items"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_estimate_items"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_estimate_items"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."save_invoice"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."save_invoice"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_invoice"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."seed_starter_library"() TO "anon";
GRANT ALL ON FUNCTION "public"."seed_starter_library"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."seed_starter_library"() TO "service_role";



GRANT ALL ON FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."select_sub_quote"("p_quote" "uuid", "p_markup" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_job_budget"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."set_job_budget"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_job_budget"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_job_closed"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."set_job_closed"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_job_closed"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_labour_factor"("p_estimate" "uuid", "p_factor" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_member_role"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."set_member_role"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_member_role"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_proposal_status"("p_proposal" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_updated_at_timestamp"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_updated_at_timestamp"() TO "service_role";



GRANT ALL ON FUNCTION "public"."sign_safety_record"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."sign_safety_record"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sign_safety_record"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."snooze_alert"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."snooze_alert"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."snooze_alert"("p_ids" "uuid"[]) TO "service_role";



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



REVOKE ALL ON FUNCTION "public"."timecard_employee_name"("p_company" "uuid", "p_employee" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_employee_name"("p_company" "uuid", "p_employee" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_is_own"("p_uid" "uuid", "p_company" "uuid", "p_worker" "uuid", "p_employee" "uuid", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_is_own"("p_uid" "uuid", "p_company" "uuid", "p_worker" "uuid", "p_employee" "uuid", "p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_job_cost_refresh"("p_project" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_job_cost_refresh"("p_project" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_legacy_job_cost"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_legacy_job_cost"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_login_email"("p_company" "uuid", "p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_login_email"("p_company" "uuid", "p_user" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_member_name"("p_company" "uuid", "p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_member_name"("p_company" "uuid", "p_user" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."timecard_pay"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."timecard_pay"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."timecard_pay"("p_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_rate"("p_company" "uuid", "p_employee" "uuid", "p_user" "uuid", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_rate"("p_company" "uuid", "p_employee" "uuid", "p_user" "uuid", "p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_workers"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_workers"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."timecard_workers"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."timecard_workers"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."timecard_workers"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."timecard_workers"("p_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."track_material_cost"() TO "anon";
GRANT ALL ON FUNCTION "public"."track_material_cost"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."track_material_cost"() TO "service_role";



GRANT ALL ON FUNCTION "public"."trg_expense_rollup"() TO "anon";
GRANT ALL ON FUNCTION "public"."trg_expense_rollup"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."trg_expense_rollup"() TO "service_role";



GRANT ALL ON FUNCTION "public"."trim_blank"("p_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."trim_blank"("p_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trim_blank"("p_val" "text") TO "service_role";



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



GRANT ALL ON TABLE "public"."ai_usage" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_usage" TO "service_role";



GRANT ALL ON TABLE "public"."alert_member_state" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."alert_member_state" TO "authenticated";



GRANT ALL ON TABLE "public"."assemblies" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."assemblies" TO "authenticated";



GRANT ALL ON TABLE "public"."assembly_items" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."assembly_items" TO "authenticated";



GRANT ALL ON TABLE "public"."assembly_lines" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."assembly_lines" TO "authenticated";



GRANT ALL ON TABLE "public"."asset-tracking" TO "anon";
GRANT ALL ON TABLE "public"."asset-tracking" TO "authenticated";
GRANT ALL ON TABLE "public"."asset-tracking" TO "service_role";



GRANT ALL ON TABLE "public"."automation_company_state" TO "service_role";
GRANT SELECT ON TABLE "public"."automation_company_state" TO "authenticated";



GRANT ALL ON TABLE "public"."automation_events" TO "service_role";



GRANT ALL ON TABLE "public"."automation_rules" TO "service_role";



GRANT ALL ON TABLE "public"."automation_runs" TO "anon";
GRANT ALL ON TABLE "public"."automation_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."automation_runs" TO "service_role";



GRANT ALL ON TABLE "public"."cable_testing" TO "anon";
GRANT ALL ON TABLE "public"."cable_testing" TO "authenticated";
GRANT ALL ON TABLE "public"."cable_testing" TO "service_role";



GRANT ALL ON TABLE "public"."change_orders" TO "anon";
GRANT ALL ON TABLE "public"."change_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."change_orders" TO "service_role";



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



GRANT ALL ON TABLE "public"."crew_schedule" TO "authenticated";
GRANT ALL ON TABLE "public"."crew_schedule" TO "service_role";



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



GRANT ALL ON TABLE "public"."defect_liability" TO "anon";
GRANT ALL ON TABLE "public"."defect_liability" TO "authenticated";
GRANT ALL ON TABLE "public"."defect_liability" TO "service_role";



GRANT ALL ON TABLE "public"."digest_sends" TO "anon";
GRANT ALL ON TABLE "public"."digest_sends" TO "authenticated";
GRANT ALL ON TABLE "public"."digest_sends" TO "service_role";



GRANT ALL ON TABLE "public"."doc_counters" TO "anon";
GRANT ALL ON TABLE "public"."doc_counters" TO "authenticated";
GRANT ALL ON TABLE "public"."doc_counters" TO "service_role";



GRANT ALL ON TABLE "public"."documents" TO "anon";
GRANT ALL ON TABLE "public"."documents" TO "authenticated";
GRANT ALL ON TABLE "public"."documents" TO "service_role";



GRANT ALL ON TABLE "public"."drawings" TO "anon";
GRANT ALL ON TABLE "public"."drawings" TO "authenticated";
GRANT ALL ON TABLE "public"."drawings" TO "service_role";



GRANT ALL ON TABLE "public"."email_unsubscribes" TO "anon";
GRANT ALL ON TABLE "public"."email_unsubscribes" TO "authenticated";
GRANT ALL ON TABLE "public"."email_unsubscribes" TO "service_role";



GRANT ALL ON TABLE "public"."employees" TO "anon";
GRANT ALL ON TABLE "public"."employees" TO "authenticated";
GRANT ALL ON TABLE "public"."employees" TO "service_role";



GRANT ALL ON TABLE "public"."equipment" TO "anon";
GRANT ALL ON TABLE "public"."equipment" TO "authenticated";
GRANT ALL ON TABLE "public"."equipment" TO "service_role";



GRANT ALL ON TABLE "public"."equipment_rentals" TO "anon";
GRANT ALL ON TABLE "public"."equipment_rentals" TO "authenticated";
GRANT ALL ON TABLE "public"."equipment_rentals" TO "service_role";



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



GRANT ALL ON TABLE "public"."field_logs" TO "anon";
GRANT ALL ON TABLE "public"."field_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."field_logs" TO "service_role";



GRANT ALL ON TABLE "public"."fleet" TO "anon";
GRANT ALL ON TABLE "public"."fleet" TO "authenticated";
GRANT ALL ON TABLE "public"."fleet" TO "service_role";



GRANT ALL ON TABLE "public"."growth_ledger" TO "service_role";



GRANT ALL ON TABLE "public"."growth_outreach_events" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."growth_outreach_events" TO "authenticated";



GRANT ALL ON TABLE "public"."hiring" TO "anon";
GRANT ALL ON TABLE "public"."hiring" TO "authenticated";
GRANT ALL ON TABLE "public"."hiring" TO "service_role";



GRANT ALL ON TABLE "public"."inspections" TO "anon";
GRANT ALL ON TABLE "public"."inspections" TO "authenticated";
GRANT ALL ON TABLE "public"."inspections" TO "service_role";



GRANT ALL ON TABLE "public"."inventory" TO "anon";
GRANT ALL ON TABLE "public"."inventory" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory" TO "service_role";



GRANT ALL ON TABLE "public"."invitations" TO "anon";
GRANT ALL ON TABLE "public"."invitations" TO "authenticated";
GRANT ALL ON TABLE "public"."invitations" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."invoice_payments" TO "service_role";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."invoice_payments" TO "authenticated";



GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."invoices" TO "authenticated";
GRANT ALL ON TABLE "public"."invoices" TO "service_role";



GRANT ALL ON TABLE "public"."job-costing" TO "anon";
GRANT ALL ON TABLE "public"."job-costing" TO "authenticated";
GRANT ALL ON TABLE "public"."job-costing" TO "service_role";



GRANT ALL ON TABLE "public"."job_cost_entries" TO "anon";
GRANT ALL ON TABLE "public"."job_cost_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."job_cost_entries" TO "service_role";



GRANT ALL ON TABLE "public"."job_costing" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."job_costing" TO "authenticated";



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



GRANT ALL ON TABLE "public"."loto_permits" TO "anon";
GRANT ALL ON TABLE "public"."loto_permits" TO "authenticated";
GRANT ALL ON TABLE "public"."loto_permits" TO "service_role";



GRANT ALL ON TABLE "public"."maintenance" TO "anon";
GRANT ALL ON TABLE "public"."maintenance" TO "authenticated";
GRANT ALL ON TABLE "public"."maintenance" TO "service_role";



GRANT ALL ON TABLE "public"."material_catalog" TO "anon";
GRANT ALL ON TABLE "public"."material_catalog" TO "authenticated";
GRANT ALL ON TABLE "public"."material_catalog" TO "service_role";



GRANT ALL ON TABLE "public"."material_price_book" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."material_price_book" TO "authenticated";



GRANT ALL ON TABLE "public"."non_conformance" TO "anon";
GRANT ALL ON TABLE "public"."non_conformance" TO "authenticated";
GRANT ALL ON TABLE "public"."non_conformance" TO "service_role";



GRANT ALL ON TABLE "public"."organizations" TO "anon";
GRANT ALL ON TABLE "public"."organizations" TO "authenticated";
GRANT ALL ON TABLE "public"."organizations" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."outreach_approvals" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."outreach_audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."outreach_audit_logs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."outreach_audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."outreach_audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."outreach_campaigns" TO "service_role";



GRANT ALL ON TABLE "public"."outreach_enrollments" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."outreach_messages" TO "service_role";



GRANT ALL ON TABLE "public"."outreach_prospects" TO "service_role";



GRANT ALL ON TABLE "public"."outreach_sequence_steps" TO "service_role";



GRANT ALL ON TABLE "public"."outreach_suppressions" TO "service_role";



GRANT ALL ON TABLE "public"."payables" TO "anon";
GRANT ALL ON TABLE "public"."payables" TO "authenticated";
GRANT ALL ON TABLE "public"."payables" TO "service_role";



GRANT ALL ON TABLE "public"."productivity_summary" TO "anon";
GRANT ALL ON TABLE "public"."productivity_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."productivity_summary" TO "service_role";



GRANT ALL ON TABLE "public"."progress_billing" TO "anon";
GRANT ALL ON TABLE "public"."progress_billing" TO "authenticated";
GRANT ALL ON TABLE "public"."progress_billing" TO "service_role";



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



GRANT ALL ON TABLE "public"."punch_list" TO "anon";
GRANT ALL ON TABLE "public"."punch_list" TO "authenticated";
GRANT ALL ON TABLE "public"."punch_list" TO "service_role";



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



GRANT ALL ON TABLE "public"."quality_control" TO "anon";
GRANT ALL ON TABLE "public"."quality_control" TO "authenticated";
GRANT ALL ON TABLE "public"."quality_control" TO "service_role";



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



GRANT ALL ON TABLE "public"."safety_inspections" TO "anon";
GRANT ALL ON TABLE "public"."safety_inspections" TO "authenticated";
GRANT ALL ON TABLE "public"."safety_inspections" TO "service_role";



GRANT ALL ON TABLE "public"."safety_logs" TO "anon";
GRANT ALL ON TABLE "public"."safety_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."safety_logs" TO "service_role";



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



GRANT ALL ON TABLE "public"."sub_compliance" TO "authenticated";
GRANT ALL ON TABLE "public"."sub_compliance" TO "service_role";



GRANT ALL ON TABLE "public"."sub_quotes" TO "anon";
GRANT ALL ON TABLE "public"."sub_quotes" TO "authenticated";
GRANT ALL ON TABLE "public"."sub_quotes" TO "service_role";



GRANT ALL ON TABLE "public"."submittals" TO "anon";
GRANT ALL ON TABLE "public"."submittals" TO "authenticated";
GRANT ALL ON TABLE "public"."submittals" TO "service_role";



GRANT ALL ON TABLE "public"."tailgate_logs" TO "anon";
GRANT ALL ON TABLE "public"."tailgate_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."tailgate_logs" TO "service_role";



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



GRANT SELECT("id") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("name") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("title") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("status") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("description") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("notes") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("company_id") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("employee_name") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("regular_hours") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("overtime_hours") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("project_id") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("user_id") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("work_date") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("clock_in") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("clock_out") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("approved_by") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("approved_at") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("project") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("task") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("employee_id") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("worker_user_id") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("created_by") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("reject_reason") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("approved_by_name") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("exported_at") ON TABLE "public"."timecards" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."timecards" TO "authenticated";



GRANT ALL ON TABLE "public"."tool_crib" TO "anon";
GRANT ALL ON TABLE "public"."tool_crib" TO "authenticated";
GRANT ALL ON TABLE "public"."tool_crib" TO "service_role";



GRANT ALL ON TABLE "public"."trial_emails" TO "anon";
GRANT ALL ON TABLE "public"."trial_emails" TO "authenticated";
GRANT ALL ON TABLE "public"."trial_emails" TO "service_role";



GRANT ALL ON TABLE "public"."vehicles" TO "anon";
GRANT ALL ON TABLE "public"."vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."vendors" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."vendors" TO "authenticated";



GRANT ALL ON TABLE "public"."warehouse_inventory" TO "anon";
GRANT ALL ON TABLE "public"."warehouse_inventory" TO "authenticated";
GRANT ALL ON TABLE "public"."warehouse_inventory" TO "service_role";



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








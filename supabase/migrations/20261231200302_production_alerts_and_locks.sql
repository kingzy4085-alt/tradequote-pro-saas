begin;
-- Part B: missing alert rules, on-save alerts and safety record locks.
--
-- Production has only 6 of the 45 alert rules, no <table>_alerts trigger, and no lock on tailgate_logs or
-- safety_inspections (read-only check of 2026-12-31). The functions the locks use are already there.
-- This file only adds. It changes and deletes no existing row: the 6 live rules stay as they are.
-- Safe to run more than once, and on a fresh database, where the same things already exist.
-- It does not touch job costing or any identifier column.

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. One untitled record must not stop a company's whole daily run ---------------------------------
-- alerts.title cannot be null, but title can be on most Production tables. The only change from
-- 20261104000210_automation.sql is the title in the select. Grants are kept by "create or replace".
create or replace function public.apply_alert_rule(
  p_key text, p_company uuid, p_today date, p_record uuid default null, p_resolve_only boolean default false,
  out raised integer, out changed integer, out resolved integer
) language plpgsql security definer set search_path = '' as $$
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
    -- A date column is already a local date. A timestamp has to be turned into one.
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
    'select r.id, coalesce(nullif(btrim(r.title), ''''), ''Untitled'') as title, (%s)::integer as days, (%s)::text as bucket, (%s)::date as due, (%s)::text as detail, public.alert_local_date(r.created_at, $7) as logged from public.%I r where r.company_id = $1 and ($3::uuid is null or r.id = $3)',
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
      -- A save is news, whatever the record's age. The daily run finding an old record is not:
      -- that's the first run after an upgrade, and it shows in the app but owes nobody an email.
      insert into public.alerts (company_id, rule_key, module, record_id, title, message, severity, min_rank, bucket, due_on, immediate, no_email_reason)
      values (p_company, p_key, v_rule.module, v_row.id, v_row.title, v_message, v_severity, v_rule.min_rank, v_row.bucket, v_row.due, v_rule.immediate,
              case when v_rule.immediate and p_record is null and p_today - v_row.logged > 7 then 'old_record' end);
      insert into public.automation_events (company_id, run_date, kind, rule_key, table_name, record_id, to_value)
      values (p_company, p_today, 'alert_raised', p_key, v_rule.table_name, v_row.id, v_row.bucket);
      raised := raised + 1;
    elsif v_alert.resolved_at is not null or v_alert.bucket is distinct from v_row.bucket then
      -- Coming back from resolved starts fresh for everyone. A new bucket only ends dismissals, by not matching them.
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
      -- "In 3 days" becoming "in 2 days", or a renamed record. Nothing anyone needs telling about.
      update public.alerts a set
        title = v_row.title, message = v_message, severity = v_severity, min_rank = v_rule.min_rank, due_on = v_row.due, updated_at = now()
      where a.id = v_alert.id;
    end if;
  end loop;

  -- Whatever no longer qualifies clears itself, deleted records included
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
end $$;

-- 2. On-save alerts, exactly as in 20261104000210_automation.sql -----------------------------------
create or replace function public.alerts_on_record_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
  v_company uuid := case when tg_op = 'DELETE' then old.company_id else new.company_id end;
  v_rule record;
begin
  -- Cascading from a company being deleted: its alerts are going too
  if not exists (select 1 from public.companies c where c.id = v_company) then return null; end if;
  for v_rule in
    select r.key, r.on_write from public.automation_rules r
    where r.table_name = tg_table_name and (r.on_write or tg_op <> 'INSERT')
  loop
    perform public.apply_alert_rule(v_rule.key, v_company, current_date, v_id, not v_rule.on_write);
  end loop;
  return null;
exception when others then
  raise warning 'Alerts were not updated for % %: %', tg_table_name, v_id, sqlerrm;
  return null;
end $$;
revoke execute on function public.alerts_on_record_change() from public, anon, authenticated;

-- 3. The missing rules -----------------------------------------------------------------------------
-- A rule that is already there is left alone. Each new one is tried out against a company that does not
-- exist, which reads nothing and writes nothing; if its table or a column is missing, that rule is
-- skipped with a warning. (Do not carry over the original's "delete from automation_rules".)
do $rules$
declare
  v_rule public.automation_rules;
begin
  for v_rule in
    select r.* from (values
      ('invoices.due', 'Finance', 'invoices', 'invoices', 'date', 'due_date', '{"Sent","Overdue"}'::text[], null::text, '{3,0,-1,-30,-60,-90}'::integer[], false, null::integer, null::text, null::text, 'Payment due in {n}', 'Payment overdue by {n}', 'critical', 4, false, false),
      ('receivables.overdue', 'Finance', 'receivables', 'receivables', 'date', 'due_date', '{"Current","30 Days","60 Days","90+ Days"}'::text[], null::text, '{-30,-60,-90}'::integer[], false, null::integer, null::text, null::text, 'Due in {n}', 'Still unpaid {n} past due', 'critical', 4, false, false),
      ('payables.due', 'Finance', 'payables', 'payables', 'date', 'due_date', '{"To Approve","Approved"}'::text[], null::text, '{7,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Bill due in {n}', 'Bill overdue by {n}', 'critical', 4, false, false),
      ('purchase_orders.required', 'Finance', 'purchase-orders', 'purchase_orders', 'date', 'required_date', '{"Issued","Partially Received"}'::text[], null::text, '{7,2,-1}'::integer[], false, null::integer, null::text, null::text, 'Material required on site in {n}', 'Material late by {n}', 'warning', 3, false, false),
      ('progress_billing.holdback', 'Finance', 'progress-billing', 'progress_billing', 'date', 'holdback_release_date', null::text[], 'r.holdback_percent is null or r.holdback_percent > 0', '{7,0}'::integer[], false, null::integer, null::text, null::text, 'Holdback release date in {n}', 'Holdback release date passed {n} ago', 'warning', 3, false, false),
      ('invoices.holdback', 'Finance', 'invoices', 'invoices', 'date', 'holdback_release_date', '{"Sent","Overdue","Paid"}'::text[], 'r.holdback_amount > 0 and not exists (select 1 from public.progress_billing d where d.invoice_id = r.id and d.holdback_release_date is not null and (d.holdback_percent is null or d.holdback_percent > 0))', '{7,0}'::integer[], false, null::integer, null::text, null::text, 'Holdback release date in {n}', 'Holdback release date passed {n} ago', 'warning', 4, false, false),
      ('sub_compliance.liability', 'Compliance', 'sub-compliance', 'sub_compliance', 'date', 'liability_expiry', null::text[], null::text, '{30,14,7,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Liability insurance expires in {n}', 'Liability insurance expired {n} ago', 'critical', 2, false, false),
      ('sub_compliance.wcb', 'Compliance', 'sub-compliance', 'sub_compliance', 'date', 'wcb_clearance_expiry', null::text[], null::text, '{14,7,0,-1}'::integer[], false, null::integer, null::text, null::text, 'WCB clearance expires in {n}', 'WCB clearance expired {n} ago', 'critical', 2, false, false),
      ('sub_compliance.missing', 'Compliance', 'sub-compliance', 'sub_compliance', 'condition', null::text, null::text[], 'r.liability_expiry is null or r.wcb_clearance_expiry is null', null::integer[], false, null::integer, null::text, null::text, 'Insurance or WCB expiry date is missing', null::text, 'warning', 2, false, false),
      ('sub_compliance.safety_cert', 'Compliance', 'sub-compliance', 'sub_compliance', 'condition', null::text, null::text[], 'r.safety_cert_verified = false', null::integer[], false, null::integer, null::text, null::text, 'COR or safety certificate not verified', null::text, 'info', 2, false, false),
      ('vendors.insurance', 'Compliance', 'vendors', 'vendors', 'date', 'insurance_expiry', '{"Preferred","Approved"}'::text[], null::text, '{30,14,0}'::integer[], false, null::integer, null::text, null::text, 'Insurance expires in {n}', 'Insurance expired {n} ago', 'critical', 2, false, false),
      ('employees.ticket', 'Compliance', 'employees', 'employees', 'date', 'ticket_expiry', '{"Active"}'::text[], null::text, '{60,30,7,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Tickets expire in {n}', 'Tickets expired {n} ago', 'critical', 4, false, false),
      ('warranty.expiry', 'Compliance', 'warranty', 'warranty', 'date', 'expiry_date', '{"Active","Expiring"}'::text[], null::text, '{60,30,7}'::integer[], false, null::integer, null::text, null::text, 'Warranty ends in {n}', 'Warranty ended {n} ago', 'warning', 2, false, false),
      ('warehouse.low_stock', 'Compliance', 'warehouse-inventory', 'warehouse_inventory', 'condition', null::text, '{"Low","Out of Stock"}'::text[], null::text, null::integer[], false, null::integer, 'r.status', 'case when r.status = ''Out of Stock'' then ''Out of stock. Reorder now.'' else ''Stock is at or below the reorder point.'' end', '', null::text, 'warning', 2, false, true),
      ('equipment_rentals.off_rent', 'Field', 'equipment-rentals', 'equipment_rentals', 'date', 'off_rent_date', '{"On Rent"}'::text[], null::text, '{2,0,-1}'::integer[], true, null::integer, null::text, 'case when isfinite(r.off_rent_date) and r.daily_rate is not null and $2 > r.off_rent_date then ''Accrued since then: $'' || to_char(($2 - r.off_rent_date) * r.daily_rate, ''FM999,999,990.00'') || ''.'' end', 'Off-rent date in {n}', 'Past its off-rent date by {n}.', 'warning', 1, false, false),
      ('equipment_rentals.no_date', 'Field', 'equipment-rentals', 'equipment_rentals', 'age', 'created_at', '{"On Rent"}'::text[], 'r.off_rent_date is null', null::integer[], false, 31, null::text, null::text, 'On rent for {n} with no off-rent date', null::text, 'info', 1, false, false),
      ('tool_crib.due_back', 'Field', 'tool-crib', 'tool_crib', 'date', 'due_back', '{"Checked Out"}'::text[], null::text, '{0,-1}'::integer[], true, null::integer, null::text, null::text, 'Due back in {n}', 'Tool late by {n}', 'warning', 1, false, false),
      ('inspections.scheduled', 'Field', 'inspections', 'inspections', 'date', 'inspection_date', '{"Scheduled"}'::text[], null::text, '{2,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Inspection in {n}', 'Inspection was {n} ago. Record the result.', 'warning', 1, false, false),
      ('inspections.failed_followup', 'Field', 'inspections', 'inspections', 'age', 'inspection_date', '{"Failed","Re-inspect"}'::text[], 'not exists (select 1 from public.inspections n where n.company_id = r.company_id and n.id <> r.id and (n.project_id = r.project_id or n.title = r.title) and coalesce(n.inspection_date, n.created_at::date) > coalesce(r.inspection_date, r.created_at::date))', null::integer[], false, 7, null::text, null::text, 'No re-inspection booked {n} after the result', null::text, 'warning', 1, false, false),
      ('inspections.failed', 'Field', 'inspections', 'inspections', 'condition', null::text, '{"Failed"}'::text[], null::text, null::integer[], false, null::integer, null::text, null::text, 'Inspection failed', null::text, 'critical', 2, true, true),
      ('rfis.due', 'Field', 'rfis', 'rfis', 'date', 'due_date', '{"Open"}'::text[], null::text, '{2,0,-1}'::integer[], true, null::integer, null::text, null::text, 'Answer due in {n}', 'Answer overdue by {n}', 'warning', 1, false, false),
      ('rfis.no_date', 'Field', 'rfis', 'rfis', 'age', 'created_at', '{"Open"}'::text[], 'r.due_date is null', null::integer[], false, 8, null::text, null::text, 'Open for {n} with no response date', null::text, 'info', 1, false, false),
      ('submittals.pending', 'Field', 'submittals', 'submittals', 'age', 'created_at', '{"Pending Review"}'::text[], null::text, null::integer[], false, 14, null::text, null::text, 'Waiting on review for {n}', null::text, 'warning', 1, false, false),
      ('punch_list.due', 'Field', 'punch-list', 'punch_list', 'date', 'due_date', '{"Open","In Progress","Ready for Review"}'::text[], null::text, '{2,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Punch item due in {n}', 'Punch item overdue by {n}', 'warning', 1, false, false),
      ('punch_list.blocker', 'Field', 'punch-list', 'punch_list', 'date', 'due_date', '{"Open","In Progress","Ready for Review"}'::text[], 'r.priority = ''Critical / Inspection Blocker'' and r.due_date > $2 + 2', '{7}'::integer[], false, null::integer, null::text, null::text, 'Inspection blocker due in {n}', null::text, 'warning', 1, false, false),
      ('tasks.due', 'Field', 'tasks', 'tasks', 'date', 'due_date', '{"To Do","In Progress"}'::text[], null::text, '{0,-1}'::integer[], false, null::integer, null::text, null::text, 'Task due in {n}', 'Task overdue by {n}', 'warning', 1, false, false),
      ('safety_logs.open', 'Field', 'safety-logs', 'safety_logs', 'age', 'created_at', '{"Open","Under Investigation"}'::text[], null::text, null::integer[], false, 8, null::text, null::text, 'Incident still open after {n}', null::text, 'warning', 1, false, false),
      ('safety_logs.incident', 'Field', 'safety-logs', 'safety_logs', 'condition', null::text, null::text[], '(r.severity in (''High'', ''Critical'') or r.incident_type in (''Medical Aid'', ''Lost Time'')) and (r.status in (''Open'', ''Under Investigation'') or (r.updated_at = r.created_at and $2 - public.alert_local_date(r.created_at, $7) <= 7))', null::integer[], false, null::integer, null::text, 'concat_ws('', '', r.severity, r.incident_type) || '' incident reported.'' || case when r.status = ''Resolved'' then '' Logged as already resolved.'' else '''' end', '', null::text, 'critical', 2, true, true),
      ('safety_logs.wcb_reminder', 'Field', 'safety-logs', 'safety_logs', 'age', 'created_at', null::text[], 'r.incident_type in (''Medical Aid'', ''Lost Time'') and (r.status in (''Open'', ''Under Investigation'') or $2 - public.alert_local_date(r.created_at, $7) <= 7)', null::integer[], false, 1, null::text, null::text, 'Check this has been reported to your province''s WCB. Logged {n} ago.', null::text, 'critical', 2, false, false),
      ('safety_inspections.unsafe', 'Field', 'safety-inspections', 'safety_inspections', 'condition', null::text, null::text[], 'r.result = ''Unsafe: Work Stopped''', null::integer[], false, null::integer, null::text, null::text, 'Safety inspection found it unsafe. Work stopped.', null::text, 'critical', 2, true, true),
      ('loto_permits.open', 'Field', 'loto-permits', 'loto_permits', 'age', 'created_at', '{"Draft","Locked Out","Verified Zero Energy"}'::text[], null::text, null::integer[], false, 8, null::text, null::text, 'Permit not released after {n}', null::text, 'warning', 1, false, false),
      ('tailgate_logs.sign_off', 'Field', 'tailgate-logs', 'tailgate_logs', 'age', 'created_at', '{"Needs Sign-off"}'::text[], null::text, null::integer[], false, 2, null::text, null::text, 'Waiting on sign-off for {n}', null::text, 'warning', 1, false, false),
      ('daily_logs.draft', 'Field', 'daily-logs', 'daily_logs', 'age', 'created_at', '{"Draft"}'::text[], null::text, null::integer[], false, 3, null::text, null::text, 'Still a draft after {n}', null::text, 'info', 1, false, false),
      ('timecards.submitted', 'Field', 'timecards', 'timecards', 'age', 'created_at', '{"Submitted"}'::text[], null::text, null::integer[], false, 4, null::text, null::text, 'Waiting on approval for {n}', null::text, 'warning', 3, false, false),
      ('timecards.rejected', 'Field', 'timecards', 'timecards', 'condition', null::text, '{"Rejected"}'::text[], null::text, null::integer[], false, null::integer, null::text, 'case when btrim(coalesce(r.reject_reason, '''')) <> '''' then ''Reason: '' || r.reject_reason end', 'Timecard sent back. Fix it and save to resubmit.', null::text, 'warning', 1, false, true),
      ('proposals.valid', 'Sales', 'proposals', 'proposals', 'date', 'valid_until', '{"Sent"}'::text[], null::text, '{7,0}'::integer[], false, null::integer, null::text, null::text, 'Prices lapse in {n}', 'Prices lapsed {n} ago', 'warning', 3, false, false),
      ('proposals.follow_up', 'Sales', 'proposals', 'proposals', 'age', 'updated_at', '{"Sent"}'::text[], null::text, null::integer[], false, 14, null::text, null::text, 'No change in {n}. Time to follow up.', null::text, 'info', 3, false, false),
      ('estimates.bid_due', 'Sales', 'estimates', 'estimates', 'date', 'bid_due', '{"Draft","Submitted"}'::text[], null::text, '{3,1}'::integer[], false, null::integer, null::text, null::text, 'Bid due in {n}', 'Bid date passed {n} ago', 'warning', 3, false, false),
      ('rfq.deadline', 'Sales', 'rfq', 'rfq', 'date', 'deadline', '{"Sent"}'::text[], null::text, '{2,0}'::integer[], false, null::integer, null::text, null::text, 'Quote due in {n}', 'Quote late by {n}', 'warning', 2, false, false),
      ('rfp.closing', 'Sales', 'rfp', 'rfp', 'date', 'closing_date', '{"Reviewing","Bidding"}'::text[], null::text, '{7,2}'::integer[], false, null::integer, null::text, null::text, 'Closes in {n}', 'Closed {n} ago', 'warning', 3, false, false),
      ('projects.overrun', 'Sales', 'projects', 'projects', 'date', 'revised_end_date', '{"Active"}'::text[], null::text, '{-1}'::integer[], true, null::integer, null::text, null::text, 'Ends in {n}', 'Past its end date by {n}', 'warning', 1, false, false),
      ('proposals.answered', 'Sales', 'proposals', 'proposals', 'condition', null::text, null::text[], 'exists (select 1 from public.proposal_shares s where s.proposal_id = r.id and s.company_id = r.company_id and s.decided_at is not null and $2 - public.alert_local_date(s.decided_at, $7) between 0 and 6)', null::integer[], false, null::integer, '(select s.id::text from public.proposal_shares s where s.proposal_id = r.id and s.company_id = r.company_id and s.decided_at is not null order by s.decided_at desc, s.id limit 1)', '(select case s.decision when ''accepted'' then ''Accepted'' || coalesce('' and signed by '' || s.signer_name, '''') || ''.'' else ''Declined.'' || coalesce('' Reason: '' || left(s.decline_reason, 200), '''') end from public.proposal_shares s where s.proposal_id = r.id and s.company_id = r.company_id and s.decided_at is not null order by s.decided_at desc, s.id limit 1)', 'The client answered through the shared link.', null::text, 'info', 3, false, false),
      ('fleet.service_date', 'Field', 'fleet', 'fleet', 'date', 'next_service_date', '{"Operational","Service Due"}'::text[], null::text, '{14,7,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Service due in {n}', 'Service date passed {n} ago', 'warning', 1, false, false),
      ('fleet.service_km', 'Field', 'fleet', 'fleet', 'condition', null::text, '{"Operational","Service Due"}'::text[], 'r.mileage is not null and r.next_service_km is not null and r.next_service_km - r.mileage <= 500', null::integer[], false, null::integer, null::text, 'case when r.next_service_km < r.mileage then to_char(r.mileage - r.next_service_km, ''FM999,999,990'') || '' km past the service point.'' else to_char(r.next_service_km - r.mileage, ''FM999,999,990'') || '' km to the service point.'' end', 'Service due by kilometres', null::text, 'warning', 1, false, true),
      ('maintenance.due', 'Field', 'maintenance', 'maintenance', 'date', 'due_date', '{"Scheduled","In Progress"}'::text[], null::text, '{7,0,-1}'::integer[], false, null::integer, null::text, null::text, 'Service due in {n}', 'Service overdue by {n}', 'warning', 1, false, false)
    ) as x(key, grp, module, table_name, kind, date_column, statuses, where_sql, offsets, weekly, age_days, bucket_sql, detail_sql, msg_soon, msg_past, severity, min_rank, immediate, on_write)
    cross join lateral jsonb_populate_record(null::public.automation_rules, to_jsonb(x)) r
    where not exists (select 1 from public.automation_rules a where a.key = x.key)
  loop
    begin
      insert into public.automation_rules values (v_rule.*);
      perform public.apply_alert_rule(v_rule.key, gen_random_uuid(), current_date, null, true);
    exception when undefined_table or undefined_column or undefined_function or datatype_mismatch or cannot_coerce or invalid_text_representation then
      raise warning 'Alert rule % was skipped: %', v_rule.key, sqlerrm;
    end;
  end loop;
end $rules$;

-- 4. A <table>_alerts trigger on every table that has a rule ---------------------------------------
-- The trigger function needs uuid ids. A table without them is skipped, because there it would stop saves.
do $alerts$
declare
  r record;
begin
  for r in
    select a.table_name as tbl, bool_or(a.on_write) as on_write
    from public.automation_rules a
    where (select count(*) from pg_attribute c
           where c.attrelid = to_regclass(format('public.%I', a.table_name))
             and c.attname in ('id', 'company_id') and c.atttypid = 'uuid'::regtype and not c.attisdropped) = 2
    group by a.table_name
    order by a.table_name
  loop
    execute format('drop trigger if exists %I on public.%I', r.tbl || '_alerts', r.tbl);
    execute format('create trigger %I after %s on public.%I for each row execute function public.alerts_on_record_change()',
      r.tbl || '_alerts', case when r.on_write then 'insert or update or delete' else 'update or delete' end, r.tbl);
  end loop;
end $alerts$;

-- 5. Locks on tailgate meetings and safety inspections, as in 20261104000120_safety_records.sql ----
-- The live guard and reopen functions agree with each other, so neither is replaced here.
do $locks$
declare
  r record;
begin
  for r in select * from (values ('tailgate_logs', 'tailgate-logs'), ('safety_inspections', 'safety-inspections')) as t(tbl, module) loop
    execute format('drop trigger if exists %I on public.%I', r.tbl || '_guard', r.tbl);
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public.guard_safety_record(%L)',
      r.tbl || '_guard', r.tbl, r.module);
    execute format('drop trigger if exists %I on public.%I', r.tbl || '_updated_creator', r.tbl);
    execute format('create trigger %I before update on public.%I for each row execute function public.safety_clear_deleted_creator()',
      r.tbl || '_updated_creator', r.tbl);
  end loop;
end $locks$;

-- 6. Photos follow the lock: none added to or removed from a signed record -------------------------
-- The first two are from 20261104000120_safety_records.sql, the last two from 20261104000050_hardening.sql.
-- The last two are needed as well: the live job_photos ones allow any path in the company's folder.
drop policy if exists safety_photos_insert on storage.objects;
create policy safety_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and public.company_can_write() and public.safety_photo_open(name));
drop policy if exists safety_photos_delete on storage.objects;
create policy safety_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and public.company_can_write() and public.safety_photo_open(name)
         and (public.user_rank() >= 2 or owner_id = auth.uid()::text));
drop policy if exists job_photos_insert on storage.objects;
create policy job_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and public.company_can_write() and public.job_photo_log_open(name));
drop policy if exists job_photos_delete on storage.objects;
create policy job_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'job-photos' and public.company_can_write() and public.job_photo_log_open(name)
         and (public.user_rank() >= 2 or owner_id = auth.uid()::text));

-- 7. The daily email remembers when it was sent, so it does not repeat yesterday's alerts ----------
-- Defaults only. The one existing row is not filled in.
alter table public.digest_sends alter column sent_at set default now(), alter column status set default 'sent';

-- 8. Who can run what, as in the original files ----------------------------------------------------
-- automation_housekeeping deletes old history for any date it is given, and Production lets anon run it.
revoke execute on function public.company_time_zone(text), public.alert_local_date(timestamptz, text), public.warehouse_stock_status(),
  public.alert_bucket(integer, integer[], boolean), public.alert_message(text, text, integer), public.refuse_infinite_dates(),
  public.automation_housekeeping(date), public.claim_digest_send(uuid, uuid, date), public.release_digest_send(uuid, uuid, date)
  from public, anon, authenticated;
grant execute on function public.alert_bucket(integer, integer[], boolean),
  public.automation_housekeeping(date), public.claim_digest_send(uuid, uuid, date), public.release_digest_send(uuid, uuid, date)
  to service_role;
revoke execute on function public.safety_record_rules(text), public.safety_slot_index(jsonb, text),
  public.safety_record_locked(text, jsonb), public.safety_clean_text(text), public.guard_safety_record(), public.safety_clear_deleted_creator(),
  public.sign_safety_record(text, uuid, text, text, text), public.reopen_safety_record(text, uuid, text, text),
  public.safety_photo_open(text) from public, anon;
revoke execute on function public.safety_clear_deleted_creator() from authenticated, service_role;
grant execute on function public.safety_record_rules(text), public.safety_slot_index(jsonb, text),
  public.safety_record_locked(text, jsonb), public.safety_clean_text(text),
  public.sign_safety_record(text, uuid, text, text, text), public.reopen_safety_record(text, uuid, text, text),
  public.safety_photo_open(text) to authenticated;
commit;

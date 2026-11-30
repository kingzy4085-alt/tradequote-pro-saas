begin;
create or replace function public.list_my_alerts(p_today date, p_limit integer default 100)
returns setof public.alerts language sql stable security invoker set search_path = '' as $$
  select a.* from public.alerts a
  left join public.alert_member_state s on s.alert_id = a.id and s.user_id = auth.uid()
  where a.resolved_at is null
    and s.dismissed_bucket is distinct from a.bucket
    and (s.snoozed_until is null or s.snoozed_until <= p_today)
  order by case a.severity when 'critical' then 0 when 'warning' then 1 else 2 end, a.due_on nulls last, a.created_at desc, a.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
$$;

create or replace function public.my_alert_summary(p_today date)
returns jsonb language sql stable security invoker set search_path = '' as $$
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

create or replace function public.snooze_alert(p_alert uuid, p_until date)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.alerts a where a.id = p_alert) then
    raise exception 'Alert not found' using errcode = 'P0002';
  end if;
  insert into public.alert_member_state as s (alert_id, user_id, snoozed_until)
  values (p_alert, auth.uid(), p_until)
  on conflict (alert_id, user_id) do update set snoozed_until = excluded.snoozed_until, updated_at = now();
end $$;

create or replace function public.dismiss_alert(p_alert uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_bucket text;
begin
  select a.bucket into v_bucket from public.alerts a where a.id = p_alert;
  if not found then raise exception 'Alert not found' using errcode = 'P0002'; end if;
  insert into public.alert_member_state as s (alert_id, user_id, dismissed_bucket)
  values (p_alert, auth.uid(), v_bucket)
  on conflict (alert_id, user_id) do update set dismissed_bucket = excluded.dismissed_bucket, updated_at = now();
end $$;

-- Who can run what ------------------------------------------------------------------
revoke execute on function public.refuse_infinite_dates(), public.company_time_zone(text), public.alert_local_date(timestamptz, text),
  public.warehouse_stock_status(), public.alert_bucket(integer, integer[], boolean), public.alert_message(text, text, integer),
  public.apply_alert_rule(text, uuid, date, uuid, boolean), public.alerts_on_record_change(), public.automation_flip(uuid, date, text, text, text),
  public.automation_status_flips(uuid, date), public.company_is_active(uuid), public.run_company_automation(uuid, date),
  public.automation_housekeeping(date), public.claim_digest_send(uuid, uuid, date), public.release_digest_send(uuid, uuid, date)
  from public, anon, authenticated;
grant execute on function public.alert_bucket(integer, integer[], boolean), public.company_is_active(uuid), public.run_company_automation(uuid, date),
  public.automation_housekeeping(date), public.claim_digest_send(uuid, uuid, date), public.release_digest_send(uuid, uuid, date)
  to service_role;
revoke execute on function public.list_my_alerts(date, integer), public.my_alert_summary(date), public.snooze_alert(uuid, date), public.dismiss_alert(uuid)
  from public, anon;
grant execute on function public.list_my_alerts(date, integer), public.my_alert_summary(date), public.snooze_alert(uuid, date), public.dismiss_alert(uuid)
  to authenticated;

notify pgrst, 'reload schema';

commit;

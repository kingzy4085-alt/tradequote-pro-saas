begin;
create table if not exists public.automation_rules (
  key text primary key,
  module text not null,
  table_name text not null,
  grp text not null check (grp in ('Finance', 'Compliance', 'Field', 'Sales')),
  kind text not null check (kind in ('date', 'age', 'condition')),
  min_rank integer not null check (min_rank between 1 and 5),
  date_column text,
  statuses text[],
  offsets integer[],
  weekly boolean not null default false,
  age_days integer,
  where_sql text,
  bucket_sql text,
  detail_sql text,
  msg_soon text not null,
  msg_past text,
  severity text not null check (severity in ('critical', 'warning', 'info')),
  immediate boolean not null default false,
  on_write boolean not null default false
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  rule_key text not null references public.automation_rules(key) on delete cascade,
  module text not null,
  record_id uuid not null,
  title text not null,
  message text not null,
  severity text not null check (severity in ('critical', 'warning', 'info')),
  min_rank integer not null check (min_rank between 1 and 5),
  bucket text not null,
  due_on date,
  immediate boolean not null default false,
  emailed_at timestamptz,
  -- Set when no email is owed: the daily run found a record that was already old, so it is not news
  no_email_reason text,
  bucket_changed_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, rule_key, record_id)
);
alter table public.alerts add column if not exists no_email_reason text;
create index if not exists alerts_open_idx on public.alerts(company_id, severity) where resolved_at is null;
create index if not exists alerts_changed_idx on public.alerts(company_id, bucket_changed_at) where resolved_at is null;
create index if not exists alerts_unsent_idx on public.alerts(created_at) where immediate and emailed_at is null and resolved_at is null;
create index if not exists alerts_resolved_idx on public.alerts(resolved_at) where resolved_at is not null;

-- Snoozing or dismissing is one person's choice. It never hides an alert from anyone else.
create table if not exists public.alert_member_state (
  alert_id uuid not null references public.alerts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  snoozed_until date,
  -- Hidden until the alert moves to another bucket: 30 days overdue comes back at 60
  dismissed_bucket text,
  updated_at timestamptz not null default now(),
  primary key (alert_id, user_id)
);
create table if not exists public.automation_company_state (
  company_id uuid primary key references public.companies(id) on delete cascade,
  last_run_date date not null,
  last_run_at timestamptz not null default now()
);
alter table public.automation_rules enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_member_state enable row level security;
alter table public.automation_company_state enable row level security;
revoke all on public.automation_rules, public.alerts, public.alert_member_state, public.automation_company_state from anon, authenticated;
grant select on public.alerts, public.automation_company_state to authenticated;
grant select, insert, update, delete on public.alert_member_state to authenticated;
drop policy if exists alerts_select on public.alerts;
create policy alerts_select on public.alerts for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= min_rank
         -- It's for rank 1 so an electrician can be told, but only about their own card
         and (rule_key <> 'timecards.rejected' or exists (select 1 from public.timecards t where t.id = record_id and t.user_id = auth.uid())));

drop policy if exists automation_company_state_select on public.automation_company_state;
create policy automation_company_state_select on public.automation_company_state for select to authenticated
  using (company_id = public.user_company_id());

drop policy if exists alert_member_state_select on public.alert_member_state;
create policy alert_member_state_select on public.alert_member_state for select to authenticated
  using (user_id = auth.uid());
drop policy if exists alert_member_state_insert on public.alert_member_state;
create policy alert_member_state_insert on public.alert_member_state for insert to authenticated
  with check (user_id = auth.uid() and public.company_can_write() and exists (select 1 from public.alerts a where a.id = alert_id));
drop policy if exists alert_member_state_update on public.alert_member_state;
create policy alert_member_state_update on public.alert_member_state for update to authenticated
  using (user_id = auth.uid() and public.company_can_write())
  with check (user_id = auth.uid() and exists (select 1 from public.alerts a where a.id = alert_id));
drop policy if exists alert_member_state_delete on public.alert_member_state;
create policy alert_member_state_delete on public.alert_member_state for delete to authenticated
  using (user_id = auth.uid() and public.company_can_write());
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
revoke execute on function public.list_my_alerts(date, integer), public.my_alert_summary(date), public.snooze_alert(uuid, date), public.dismiss_alert(uuid) from public, anon;
grant execute on function public.list_my_alerts(date, integer), public.my_alert_summary(date), public.snooze_alert(uuid, date), public.dismiss_alert(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;


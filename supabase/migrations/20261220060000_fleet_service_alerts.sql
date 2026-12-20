do $$ begin if to_regclass('public.automation_rules') is not null then -- Fleet service alerts, and maintenance
-- work already started counts as overdue too. Matches 'fleet.service_date', 'fleet.service_km' and
-- 'maintenance.due' in AUTOMATION_RULES, lib/alerts.ts. tests/automation.test.ts keeps them equal.
-- Safe to run more than once.
insert into public.automation_rules (key, module, table_name, grp, kind, min_rank, date_column, statuses, offsets, weekly, age_days, where_sql, bucket_sql, detail_sql, msg_soon, msg_past, severity, immediate, on_write) values
  ('fleet.service_date', 'fleet', 'fleet', 'Field', 'date', 1, 'next_service_date', array['Operational','Service Due'], array[14,7,0,-1], false, null,
   null, null, null,
   'Service due in {n}', 'Service date passed {n} ago', 'warning', false, false),
  ('fleet.service_km', 'fleet', 'fleet', 'Field', 'condition', 1, null, array['Operational','Service Due'], null, false, null,
   $q$r.mileage is not null and r.next_service_km is not null and r.next_service_km - r.mileage <= 500$q$,
   null,
   $q$case when r.next_service_km < r.mileage then to_char(r.mileage - r.next_service_km, 'FM999,999,990') || ' km past the service point.' else to_char(r.next_service_km - r.mileage, 'FM999,999,990') || ' km to the service point.' end$q$,
   'Service due by kilometres', null, 'warning', false, true),
  ('maintenance.due', 'maintenance', 'maintenance', 'Field', 'date', 1, 'due_date', array['Scheduled','In Progress'], array[7,0,-1], false, null,
   null, null, null,
   'Service due in {n}', 'Service overdue by {n}', 'warning', false, false)
on conflict (key) do update set module = excluded.module, table_name = excluded.table_name, grp = excluded.grp, kind = excluded.kind, min_rank = excluded.min_rank, date_column = excluded.date_column, statuses = excluded.statuses, offsets = excluded.offsets, weekly = excluded.weekly, age_days = excluded.age_days, where_sql = excluded.where_sql, bucket_sql = excluded.bucket_sql, detail_sql = excluded.detail_sql, msg_soon = excluded.msg_soon, msg_past = excluded.msg_past, severity = excluded.severity, immediate = excluded.immediate, on_write = excluded.on_write;
 end if; end $$;

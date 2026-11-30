alter table public.automation_runs
  add column if not exists run_date text,
  add column if not exists duration_ms integer,
  add column if not exists summary jsonb;

alter table public.automation_runs
  alter column companies_ok type integer using (
    case when companies_ok ~ '^\d+$' then companies_ok::integer else 0 end
  ),
  alter column companies_failed type integer using (
    case when companies_failed ~ '^\d+$' then companies_failed::integer else 0 end
  ),
  alter column out_of_time type boolean using (
    case when lower(coalesce(out_of_time, '')) in ('true', 't', '1', 'yes') then true else false end
  );

notify pgrst, 'reload schema';

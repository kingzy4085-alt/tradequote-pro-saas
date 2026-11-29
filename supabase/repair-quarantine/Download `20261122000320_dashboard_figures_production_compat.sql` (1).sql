begin;

create or replace function public.dashboard_figures(p_today date, p_zone text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $dashboard_figures$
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
$dashboard_figures$;

revoke execute on function public.dashboard_figures(date, text) from public, anon;
grant execute on function public.dashboard_figures(date, text) to authenticated;
notify pgrst, 'reload schema';
commit;

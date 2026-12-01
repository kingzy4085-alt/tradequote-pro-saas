-- Restore timecard_workers() across canonical and legacy Production shapes.
-- Optional columns are read through to_jsonb so absent columns do not cause
-- function creation or execution failures.
--
-- Who is listed: the company's logins with a crew role (role_rank >= 1, so clients and
-- portal customers are never offered as workers) and, for foremen and up, active employee
-- records that are not the same person as a listed login. A login and an employee record
-- are one person only when they share an email (the timecard trigger checks the same
-- thing on approval); a name match is never trusted. Electricians see only themselves.
-- Safe to replay.

create or replace function public.timecard_workers()
returns table (
  employee_id uuid,
  user_id uuid,
  name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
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

revoke all on function public.timecard_workers() from public;
revoke all on function public.timecard_workers() from anon;
grant execute on function public.timecard_workers() to authenticated;
grant execute on function public.timecard_workers() to service_role;

comment on function public.timecard_workers() is
  'Lists workers visible to the authenticated user across canonical and legacy Production schemas.';

notify pgrst, 'reload schema';

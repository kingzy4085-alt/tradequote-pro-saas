begin;

-- Restore the canonical role hierarchy used by RLS and application RPCs.
create or replace function public.role_rank(r text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case r
    when 'owner' then 5
    when 'admin' then 4
    when 'project_manager' then 3
    when 'foreman' then 2
    when 'electrician' then 1
    else 0
  end
$$;

-- Production does not yet enforce one company_users row per user.
-- Keep LIMIT 1 until membership uniqueness is addressed separately.
create or replace function public.user_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cu.company_id
  from public.company_users cu
  where cu.user_id = auth.uid()
  limit 1
$$;

create or replace function public.user_rank()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.role_rank(cu.role), 0)
  from public.company_users cu
  where cu.user_id = auth.uid()
  limit 1
$$;

create or replace function public.company_can_write()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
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

revoke execute on function public.role_rank(text) from public, anon;
revoke execute on function public.user_company_id() from public, anon;
revoke execute on function public.user_rank() from public, anon;
revoke execute on function public.company_can_write() from public, anon;

grant execute on function public.role_rank(text) to authenticated;
grant execute on function public.user_company_id() to authenticated;
grant execute on function public.user_rank() to authenticated;
grant execute on function public.company_can_write() to authenticated;

notify pgrst, 'reload schema';

commit;

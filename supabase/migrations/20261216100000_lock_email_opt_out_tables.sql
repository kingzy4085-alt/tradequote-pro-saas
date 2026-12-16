-- The two tables that stop us emailing people who opted out are server-only.
--
-- Production had a policy, email_unsubscribes_all_auth, that let every signed-in user of any company read and
-- change the whole opt-out list. 20261101000200_trial_emails.sql never intended that: it revokes both client
-- roles. This restores that rule and states the same one for outreach_suppressions.
-- The service role keeps its access: the unsubscribe link, trial emails and outreach all use it.

drop policy if exists email_unsubscribes_all_auth on public.email_unsubscribes;
alter table public.email_unsubscribes enable row level security;
revoke all on table public.email_unsubscribes from public, anon, authenticated;
grant select, insert, update, delete on table public.email_unsubscribes to service_role;

-- Exists in production only; the canonical schema does not create it
do $$
begin
  if to_regclass('public.outreach_suppressions') is not null then
    execute 'alter table public.outreach_suppressions enable row level security';
    execute 'revoke all on table public.outreach_suppressions from public, anon, authenticated';
    execute 'grant select, insert, update, delete on table public.outreach_suppressions to service_role';
  end if;
end
$$;

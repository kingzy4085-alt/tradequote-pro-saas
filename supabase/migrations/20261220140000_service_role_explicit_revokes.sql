-- Explicit revokes for the six service-role-only tables (Lane AU, NOT APPLIED by this PR).
--
-- Why: automation_events, automation_rules, automation_runs, digest_sends, stripe_events and
-- trial_emails are written and read only by server code holding the service-role key (automation
-- cron, digest sender, Stripe webhook, trial-email sender). No browser client, signed in or not,
-- has any business touching them directly through PostgREST.
--
-- The creating migrations already said so (20261101000000_saas_core.sql revokes stripe_events,
-- 20261101000200_trial_emails.sql revokes trial_emails, 20261104000210_automation.sql revokes the
-- four automation/digest tables), but a production RLS scan (Lane AL, PR #131) found these six
-- relying on RLS-with-no-policy plus whatever default privileges happen to grant, with no explicit
-- revoke standing in production. Production has drifted from the migrations before (see
-- 20261216100000_lock_email_opt_out_tables.sql), so this migration re-asserts the rule in one
-- place, at a timestamp after every parked lane migration, instead of trusting creation-time state.
--
-- Scope, deliberately narrow:
--   * Revokes ALL table privileges from anon and authenticated only.
--   * service_role is untouched: no grant, no revoke. Its existing access (default privileges /
--     bypassrls) is exactly what the server paths above depend on.
--   * No policies are created, dropped or changed; RLS stays enabled with no client policy, so
--     even a future stray grant would still return no rows to client roles.
--   * No data, columns or constraints change. Backward compatible: old code never used these
--     tables as anon/authenticated, so revoking cannot break a legitimate client path.
--   * Idempotent: safe to run twice, and safe on a database where a table is missing (skipped,
--     then reported by the assertion below only if it exists in a bad state).
--
-- Apply/rollback procedure and the approval gate: docs/service-role-revokes.md.

do $$
declare
  t text;
begin
  foreach t in array array[
    'automation_events',
    'automation_rules',
    'automation_runs',
    'digest_sends',
    'stripe_events',
    'trial_emails'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on table public.%I from anon, authenticated', t);
    end if;
  end loop;
end
$$;

-- Fail the migration loudly rather than land in a half-locked state: every one of the six tables
-- that exists must end with RLS enabled and zero table/column privileges for the client roles.
do $$
declare
  bad text;
begin
  select string_agg(distinct x, ', ') into bad
  from (
    select c.relname || ' (row level security disabled)' as x
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('automation_events', 'automation_rules', 'automation_runs',
                        'digest_sends', 'stripe_events', 'trial_emails')
      and not c.relrowsecurity
    union all
    select table_name || ' (' || grantee || ' still holds ' || privilege_type || ')'
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name in ('automation_events', 'automation_rules', 'automation_runs',
                         'digest_sends', 'stripe_events', 'trial_emails')
      and grantee in ('anon', 'authenticated')
    union all
    select table_name || '.' || column_name || ' (' || grantee || ' still holds column ' || privilege_type || ')'
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in ('automation_events', 'automation_rules', 'automation_runs',
                         'digest_sends', 'stripe_events', 'trial_emails')
      and grantee in ('anon', 'authenticated')
  ) s;
  if bad is not null then
    raise exception 'service-role explicit revokes incomplete: %', bad;
  end if;
end
$$;

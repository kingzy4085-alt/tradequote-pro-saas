-- PUBLIC / default-privilege hardening. WRITTEN, NOT APPLIED by merging this file.
-- Apply only after Kyle's explicit per-migration approval and a backup, in queue order
-- (see docs/public-privilege-hardening.md). Safe to run more than once.
--
-- Why this is safe for current code, on the evidence in this repo at acb856d:
--   * No migration grants anything to PUBLIC or to anon (54 migrations audited), and a
--     fresh PGlite run of every migration ends with no PUBLIC ACL on any table, view,
--     sequence or function, and no anon privilege on any of them either.
--   * Every table is reached either by authenticated under RLS policies (all 220 fresh-run
--     policies are TO authenticated) or by service_role only. App code matches: signed-in
--     work uses the anon key + session cookie (role authenticated, lib/supabase/server.ts),
--     the browser client is used only in signed-in areas and auth screens, and signed-out
--     paths go through the server's service-role client -- the proposal portal
--     (lib/portal-server.ts: portal_view / portal_decide / portal_notice are service_role
--     only, visitors never reach the database), Stripe webhook, leads, cron/automation.
--   * So a PUBLIC grant, if production drift has created one, is never load-bearing: it
--     only widens access to anon (and to every future role). RLS does not save it --
--     TRUNCATE / REFERENCES / TRIGGER table privileges are not row-security checked.
--
-- What this does:
--   1. Revokes ALL table/view/sequence privileges (and column privileges) FROM PUBLIC on
--      every relation in schema public that the migration role owns or is a member of.
--   2. Revokes EXECUTE FROM PUBLIC on a function only where the intended callers are
--      already named -- an explicit authenticated and/or service_role grant exists, so
--      PUBLIC is redundant widening -- or where the function returns trigger/event_trigger
--      and can never be a legitimate RPC. A function whose ONLY grant is PUBLIC is left
--      exactly as found and named in a NOTICE: nothing in this repo creates one, so if
--      production has one it is unknown code and a human decides before anyone revokes it
--      (the pre-apply check in the docs lists them; do not apply until that list is empty
--      or each entry is explained).
--   3. Revokes anon/authenticated on sequences owned by service-role-only tables (the one
--      fresh-run example is regional_vendor_price_runs_id_seq: its table is service-only
--      per 20261217090000, but the identity sequence kept the default anon/authenticated
--      grant, so a visitor could nextval/currval it).
--   4. Default privileges for future objects created by the migration role in schema
--      public, so the next table does not silently inherit client access:
--        tables/sequences: no PUBLIC, no anon, no authenticated (service_role kept);
--        functions:        no PUBLIC, no anon (authenticated/service_role kept, matching
--                          the established RPC pattern of revoking public, anon and
--                          relying on the named roles).
--      Future migrations must therefore GRANT explicitly what authenticated needs --
--      including sequence USAGE for identity columns authenticated inserts into. That is
--      deliberate fail-closed: a forgotten grant fails loudly in tests instead of
--      silently exposing a table.
--
-- What this does NOT do: no policy changes, no RLS changes, service_role untouched,
-- no existing anon/authenticated table or function grant removed (except the
-- service-table sequences in 3), nothing outside schema public.

do $hardening$
declare
  r record;
  v_unknown text;
begin
  -- 1. Relations: tables, partitioned tables, views, materialized views, sequences.
  for r in
    select c.oid, c.relname, c.relkind
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p', 'v', 'm', 'S')
       and pg_has_role(current_user, c.relowner, 'member')
  loop
    execute format('revoke all on %s public.%I from public',
      case when r.relkind = 'S' then 'sequence' else 'table' end, r.relname);
  end loop;

  -- 1b. Column-level PUBLIC grants survive a table-level revoke, so clear those too.
  for r in
    select c.relname, a.attname
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p', 'v', 'm')
       and a.attnum > 0 and not a.attisdropped
       and a.attacl is not null
       and exists (select 1 from aclexplode(a.attacl) x where x.grantee = 0)
       and pg_has_role(current_user, c.relowner, 'member')
  loop
    execute format('revoke all (%I) on table public.%I from public', r.attname, r.relname);
  end loop;

  -- 2. Functions: revoke PUBLIC execute only where intended callers are already named,
  --    or the function can never be called as an RPC (trigger/event_trigger return).
  for r in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      join pg_type t on t.oid = p.prorettype
     where n.nspname = 'public'
       and pg_has_role(current_user, p.proowner, 'member')
       and (p.proacl is null
            or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0))
       and (
         t.typname in ('trigger', 'event_trigger')
         or exists (
           select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
            join pg_roles g on g.oid = x.grantee
           where g.rolname in ('authenticated', 'service_role')
             and x.privilege_type = 'EXECUTE')
       )
  loop
    execute format('revoke execute on function public.%I(%s) from public', r.proname, r.args);
  end loop;

  -- 2b. Name any PUBLIC-only function left untouched, so it cannot pass unnoticed.
  select string_agg(p.proname::text || '(' || pg_get_function_identity_arguments(p.oid) || ')', ', ')
    into v_unknown
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
   where n.nspname = 'public'
     and t.typname not in ('trigger', 'event_trigger')
     and (p.proacl is null
          or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0))
     and not exists (
       select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
        join pg_roles g on g.oid = x.grantee
       where g.rolname in ('authenticated', 'service_role')
         and x.privilege_type = 'EXECUTE');
  if v_unknown is not null then
    raise notice 'public_privilege_hardening: PUBLIC-only function(s) left untouched, decide manually: %', v_unknown;
  end if;

  -- 3. Sequences owned by service-role-only tables: no client role at all.
  for r in
    select distinct s.relname
      from pg_class s
      join pg_namespace n on n.oid = s.relnamespace
      join pg_depend d on d.objid = s.oid and d.classid = 'pg_class'::regclass
      join pg_class tbl on tbl.oid = d.refobjid
     where n.nspname = 'public'
       and s.relkind = 'S'
       and tbl.relname in (
         'stripe_events', 'trial_emails', 'automation_rules', 'automation_events',
         'automation_runs', 'digest_sends', 'email_unsubscribes', 'outreach_suppressions',
         'regional_vendor_prices', 'regional_vendor_price_runs', 'growth_events',
         'outreach_send_log', 'leads', 'rate_limits', 'company_counters')
       and pg_has_role(current_user, s.relowner, 'member')
  loop
    execute format('revoke all on sequence public.%I from public, anon, authenticated', r.relname);
  end loop;

  -- 3b. The proposal portal functions are called only by the server, with the service role
  --     (lib/portal-server.ts). Reset their execute grants to exactly what 20261112000010 set,
  --     so the assertions below hold wherever the grants have drifted.
  for r in
    select p.oid::regprocedure as fn
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('portal_view', 'portal_decide', 'portal_notice')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.fn);
    execute format('grant execute on function %s to service_role', r.fn);
  end loop;
end
$hardening$;

-- 4. Default privileges for objects the migration role creates from now on in schema
--    public. Written for the current role explicitly so the intent survives being run
--    from the SQL editor or the CLI, whichever Kyle approves.
do $defaults$
begin
  execute format('alter default privileges for role %I in schema public revoke all on tables from public, anon, authenticated', current_user);
  execute format('alter default privileges for role %I in schema public revoke all on sequences from public, anon, authenticated', current_user);
  execute format('alter default privileges for role %I in schema public revoke all on functions from public, anon', current_user);
  -- Postgres' built-in PUBLIC EXECUTE on new functions is a *global* default and
  -- schema-specific default privileges are only additive to it, so the schema revoke
  -- above alone does not stop a future function being born PUBLIC-executable
  -- (verified in PGlite). The global revoke for the migration role does.
  execute format('alter default privileges for role %I revoke execute on functions from public', current_user);
  -- If dashboard-created objects come from supabase_admin and we may act for it, harden
  -- that role too; if we may not, say so instead of failing the whole migration.
  if exists (select 1 from pg_roles where rolname = 'supabase_admin')
     and pg_has_role(current_user, 'supabase_admin', 'member') then
    execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on functions from public, anon';
    execute 'alter default privileges for role supabase_admin revoke execute on functions from public';
  elsif exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise notice 'public_privilege_hardening: cannot set default privileges for supabase_admin as %; check its defaults separately', current_user;
  end if;
end
$defaults$;

-- Fail loud if anything above did not take. A failure here rolls the migration back
-- rather than leaving a half-hardened database that looks done.
do $assert$
declare
  v_bad text;
begin
  select string_agg(c.relname::text, ', ') into v_bad
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')
     and pg_has_role(current_user, c.relowner, 'member')
     and c.relacl is not null
     and exists (select 1 from aclexplode(c.relacl) x where x.grantee = 0);
  if v_bad is not null then
    raise exception 'public_privilege_hardening: PUBLIC still holds privileges on: %', v_bad;
  end if;

  select string_agg(c.relname::text || '.' || a.attname::text, ', ') into v_bad
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped
     and pg_has_role(current_user, c.relowner, 'member')
     and a.attacl is not null
     and exists (select 1 from aclexplode(a.attacl) x where x.grantee = 0);
  if v_bad is not null then
    raise exception 'public_privilege_hardening: PUBLIC still holds column privileges on: %', v_bad;
  end if;

  select string_agg(p.proname::text || '(' || pg_get_function_identity_arguments(p.oid) || ')', ', ')
    into v_bad
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
   where n.nspname = 'public'
     and pg_has_role(current_user, p.proowner, 'member')
     and (p.proacl is null
          or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0))
     and (
       t.typname in ('trigger', 'event_trigger')
       or exists (
         select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
          join pg_roles g on g.oid = x.grantee
         where g.rolname in ('authenticated', 'service_role')
           and x.privilege_type = 'EXECUTE'));
  if v_bad is not null then
    raise exception 'public_privilege_hardening: PUBLIC still executes named-caller/trigger function(s): %', v_bad;
  end if;

  -- The service role must still reach the six service-role tables (when they exist),
  -- and the signed-out portal must still work through it -- and only through it.
  select string_agg(t, ', ') into v_bad
    from unnest(array['stripe_events', 'trial_emails', 'automation_rules',
                      'automation_events', 'automation_runs', 'digest_sends']) as t
   where to_regclass('public.' || t) is not null
     and not has_table_privilege('service_role', 'public.' || t, 'select');
  if v_bad is not null then
    raise exception 'public_privilege_hardening: service_role lost select on: % (was it already missing before this migration?)', v_bad;
  end if;

  select string_agg(f, ', ') into v_bad
    from unnest(array['portal_view(text)', 'portal_decide(text,text,text,text,text,text,text)',
                      'portal_notice(text)']) as f
   where to_regprocedure('public.' || f) is not null
     and (not has_function_privilege('service_role', 'public.' || f, 'execute')
          or has_function_privilege('anon', 'public.' || f, 'execute'));
  if v_bad is not null then
    raise exception 'public_privilege_hardening: portal function(s) not service_role-only: %', v_bad;
  end if;

  -- Default privileges for the migration role must now be fail-closed as designed.
  select string_agg(distinct d.defaclobjtype::text || ':' || coalesce(g.rolname::text, 'PUBLIC'), ', ')
    into v_bad
    from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) x
    left join pg_roles g on g.oid = x.grantee
   where n.nspname = 'public'
     and d.defaclrole = (select oid from pg_roles where rolname = current_user)
     and ((d.defaclobjtype in ('r', 'S') and (x.grantee = 0 or g.rolname in ('anon', 'authenticated')))
          or (d.defaclobjtype = 'f' and (x.grantee = 0 or g.rolname = 'anon')));
  if v_bad is not null then
    raise exception 'public_privilege_hardening: default privileges still grant client access: %', v_bad;
  end if;

  if exists (
    select 1 from pg_default_acl d
     where d.defaclnamespace = 0 and d.defaclobjtype = 'f'
       and d.defaclrole = (select oid from pg_roles where rolname = current_user)
       and exists (select 1 from aclexplode(d.defaclacl) x where x.grantee = 0))
     or not exists (
    select 1 from pg_default_acl d
     where d.defaclnamespace = 0 and d.defaclobjtype = 'f'
       and d.defaclrole = (select oid from pg_roles where rolname = current_user)) then
    raise exception 'public_privilege_hardening: global function default still grants PUBLIC execute';
  end if;
end
$assert$;

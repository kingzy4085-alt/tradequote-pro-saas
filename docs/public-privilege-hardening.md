# PUBLIC / default-privilege hardening — decision and apply runbook

Migration: `supabase/migrations/20261220170000_public_privilege_hardening.sql`
Status: **written, NOT APPLIED.** Merging the PR applies nothing. Apply only with
Kyle's explicit approval for this migration, after a backup, in the queue order below.

## The decision, up front

PUBLIC is never load-bearing in this app, so the migration revokes it everywhere it
can be redundant, and makes future objects fail closed instead of silently inheriting
client access. The one thing it deliberately does **not** touch is a function whose
only grant is PUBLIC: nothing in this repo creates one, so if production has one it is
unknown code — the migration names it in a NOTICE and leaves it for a human decision.
Do not apply until the pre-apply check for PUBLIC-only functions (check 3) is empty or
every entry is explained.

Why PUBLIC matters even with RLS on: a PUBLIC table grant reaches `anon` (the public
anon key) and every future role. RLS policies still gate SELECT/INSERT/UPDATE/DELETE
rows, but TRUNCATE, REFERENCES and TRIGGER privileges are **not** row-security
checked — a PUBLIC grant that includes TRUNCATE lets a visitor empty a table that RLS
appears to protect.

## Evidence (repo at acb856d, release/v1)

- 54 migrations audited: **zero** `GRANT … TO PUBLIC`, **zero** grants to `anon`,
  **zero** `ALTER DEFAULT PRIVILEGES`. Function revokes consistently read
  `revoke execute … from public, anon` (+ explicit grant where a named role needs it).
- Fresh PGlite run of all 54 migrations on the Supabase-shaped stub
  (`tests/helpers/db.ts`, whose default privileges mirror a real Supabase project:
  new tables/sequences/functions start granted to anon, authenticated, service_role):
  73 tables + `growth_scoreboard` view + 1 sequence, 122 functions, 220 policies.
  End state: **no PUBLIC ACL on any relation or function, no anon privilege on any of
  them, every policy TO authenticated**, RLS enabled on every table.
- Function callers are always named: 53 functions authenticated+service_role,
  66 service_role-only (incl. 33 trigger functions), 2 authenticated+service_role
  trigger functions, 1 owner-only trigger function. 78 are SECURITY DEFINER — which is
  exactly why a stray PUBLIC/anon EXECUTE grant would be dangerous, and why the
  default-privilege change removes anon/PUBLIC from future functions.
- App code paths checked: signed-in work runs as `authenticated` (anon key + session
  cookie, `lib/supabase/server.ts`); the browser client (`lib/supabase/browser.ts`) is
  used only in signed-in areas and auth screens; every signed-out path goes through
  the server's service-role client — proposal portal (`lib/portal-server.ts`), Stripe
  webhook, leads (`app/api/leads/route.ts`), cron/automation (`lib/automation.ts`),
  rate limiting (`lib/rate-limit.ts`).
- **Portal RPCs stay exactly as they are — they never needed anon.** `portal_view`,
  `portal_decide`, `portal_notice` are SECURITY DEFINER, revoked from
  public/anon/authenticated, granted to service_role only
  (`20261113000115_restore_client_portal.sql`, `20261112000040_portal_notice.sql`,
  re-asserted in `20261113000120_portal_lines.sql` / `20261124070000_…`). The visitor's
  browser talks to the app server; the server calls them as service_role after its own
  rate limits. `create_proposal_share` / `revoke_proposal_share` are authenticated-only.
  The migration's assertion block fails loud if a portal function is ever not
  service_role-only at apply time.
- One real fresh-state finding: `regional_vendor_price_runs_id_seq` (identity sequence
  of a service-role-only table, `20261217090000_regional_vendor_prices.sql`) kept the
  default anon+authenticated sequence grant — the migration revoked the table, not its
  sequence. A visitor could `nextval`/`currval` it. The migration revokes client roles
  on sequences owned by service-role-only tables generally, not just this one.

## Inventory

| Object(s) | Current grant evidence | Proposed change | Risk |
|---|---|---|---|
| 6 service-role tables: `stripe_events`, `trial_emails`, `automation_rules`, `automation_events`, `automation_runs`, `digest_sends` | Revoked from anon/authenticated at creation (`20261101000000` §stripe_events, `20261101000200`, `20261104000210`); PUBLIC never mentioned — Lane AU's PR #137 re-asserts anon/authenticated, deliberately not PUBLIC. Fresh run: service_role only. | `REVOKE ALL … FROM PUBLIC` (drift insurance; no-op if prod matches repo). Assertion: service_role keeps SELECT. | None known. If prod drift granted PUBLIC, removing it only closes visitor access; server paths use service_role. |
| Other service-role-only tables/view: `email_unsubscribes`, `outreach_suppressions` (may not exist), `regional_vendor_prices`, `regional_vendor_price_runs`, `growth_events`, `growth_scoreboard`, `outreach_send_log`, `leads`, `rate_limits`, `company_counters` | Same pattern; several already revoke PUBLIC explicitly (`20261216100000`, `20261217090000`, `20261217120000`, `20261217130000`). | Same PUBLIC revoke via the catalog loop; missing objects skipped. | None known. |
| Tenant tables (~58, e.g. `projects`, `proposals`, `invoices`, `companies` column grants) | Authenticated explicit grants (table or column) + RLS policies TO authenticated; anon revoked. PUBLIC never granted. | `REVOKE ALL … FROM PUBLIC` incl. column-level PUBLIC grants. Authenticated grants untouched. | None: authenticated does not need PUBLIC — it holds its own grants. A PUBLIC policy in prod drift would still apply to authenticated via its explicit privilege; anon loses the privilege gate. |
| Sequences (fresh: only `regional_vendor_price_runs_id_seq`) | Default privileges grant anon/authenticated/service_role on creation; table revokes don't cover sequences. | PUBLIC revoked on all public-schema sequences; anon+authenticated also revoked on sequences owned by service-role-only tables. | Service_role keeps its grant. Authenticated never inserts into those tables. |
| Functions with named callers (121 of 122 fresh) | Explicit authenticated and/or service_role EXECUTE; PUBLIC already revoked by their migrations. | If drift re-granted PUBLIC, revoke it — redundant widening to anon. | None: named callers keep EXECUTE. |
| Trigger/event-trigger functions (36 fresh) | Never legitimate RPCs; mostly service_role-only or owner-only. | Revoke PUBLIC EXECUTE if present. Trigger firing does not need caller EXECUTE (existing migrations already revoke these from authenticated). | None known. |
| PUBLIC-only functions (0 fresh) | Nothing in repo creates one. | **Left untouched**, named in a NOTICE. Pre-apply check 3 must be empty/explained before applying. | Revoking blind could break unknown code; leaving it is a known, listed exposure until decided. This is the loud flag, by design. |
| Default privileges, migration role, schema public | No migration sets them; Supabase defaults grant anon+authenticated+service_role on new tables/sequences/functions, and Postgres grants PUBLIC EXECUTE on new functions. Every existing migration compensates by revoking — one forgotten revoke = silent exposure. | Tables/sequences: revoke PUBLIC, anon, authenticated defaults (service_role kept). Functions: revoke PUBLIC, anon defaults (authenticated/service_role kept, matching the established RPC pattern) — including the **global** (no-schema) `REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` for the migration role, because Postgres' built-in PUBLIC EXECUTE on new functions is a global default and schema-specific default privileges are only additive to it; the schema revoke alone leaves future functions born PUBLIC-executable (verified in PGlite, and the reason this migration has both). The global revoke affects only objects the migration role creates, in any schema. Also attempted for `supabase_admin` if the applying role may act for it; NOTICE if not. | Future migrations must GRANT authenticated explicitly (incl. sequence USAGE for identity columns it inserts into). Forgotten grant = loud test failure, not silent exposure. Queued migrations 120000–160000 are unaffected: defaults never apply retroactively, and this runs after them. |
| Policies, RLS, service_role, non-public schemas | — | Untouched. No policy DDL in the migration (test-guarded). | — |

Load-bearing PUBLIC check: none found. If pre-apply check 1–3 shows PUBLIC grants in
production that this inventory doesn't predict, stop and decide with that list in hand
rather than applying — the migration is designed to be safe against drift, not against
unknown intentional grants.

## Pre-apply read-only checks (Supabase SQL editor)

Run all five, save the output with the backup. Checks 1–2 may return rows (drift this
migration removes); check 3 must be empty or explained; check 4 shows whose defaults
need hardening; check 5 must match the expected shape before applying.

```sql
-- 1. PUBLIC (and anon) privileges on tables/views/sequences + columns
select c.relname, c.relkind, c.relacl::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r','p','v','m','S')
   and c.relacl is not null
   and exists (select 1 from aclexplode(c.relacl) x
                left join pg_roles g on g.oid = x.grantee
               where x.grantee = 0 or g.rolname = 'anon');
select c.relname, a.attname, a.attacl::text
  from pg_attribute a join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and a.attacl is not null
   and exists (select 1 from aclexplode(a.attacl) x where x.grantee = 0);

-- 2. PUBLIC/anon EXECUTE on functions (expected: none; drift rows are removed
--    only where a named caller also holds EXECUTE)
select p.proname, pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef, p.proacl::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (p.proacl is null
        or exists (select 1 from aclexplode(p.proacl) x
                    left join pg_roles g on g.oid = x.grantee
                   where (x.grantee = 0 or g.rolname = 'anon')
                     and x.privilege_type = 'EXECUTE'));

-- 3. PUBLIC-only functions: MUST be empty, or each row explained and decided,
--    before applying. The migration leaves these untouched on purpose.
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.proacl::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  join pg_type t on t.oid = p.prorettype
 where n.nspname = 'public' and t.typname not in ('trigger','event_trigger')
   and (p.proacl is null
        or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0))
   and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    join pg_roles g on g.oid = x.grantee
                   where g.rolname in ('authenticated','service_role')
                     and x.privilege_type = 'EXECUTE');

-- 4. Default privileges per role (who creates objects, and what they inherit),
--    plus object owners outside the migration role
select pg_get_userbyid(d.defaclrole) as role, n.nspname, d.defaclobjtype, d.defaclacl::text
  from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
 order by 1, 2, 3;
select pg_get_userbyid(c.relowner) as owner, count(*) as relations
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r','p','v','m','S') group by 1;

-- 5. Expected shape: service tables service_role-only, portal service_role-only,
--    no policy TO public/anon
select t, has_table_privilege('service_role', 'public.' || t, 'select') as svc,
       has_table_privilege('anon', 'public.' || t, 'select') as anon,
       has_table_privilege('authenticated', 'public.' || t, 'select') as auth
  from unnest(array['stripe_events','trial_emails','automation_rules',
                    'automation_events','automation_runs','digest_sends']) as t
 where to_regclass('public.' || t) is not null;
select f, has_function_privilege('service_role', 'public.' || f, 'execute') as svc,
       has_function_privilege('anon', 'public.' || f, 'execute') as anon
  from unnest(array['portal_view(text)','portal_decide(text,text,text,text,text,text,text)',
                    'portal_notice(text)']) as f
 where to_regprocedure('public.' || f) is not null;
select tablename, policyname, roles, cmd from pg_policies
 where schemaname = 'public' and not (roles @> array['authenticated']::name[]);
```

## Apply order and approval gate

Queue (all written-not-applied, timestamp order): `…120000` outreach (#101),
`…130100–130500` parked (#115), `…140000` service-role revokes (#137),
`…150000` storage orphan, `…160000` digest claims, then this `…170000` last — it
assumes the earlier revokes exist and hardens defaults only for objects created after
it, so it must not jump the queue.

Gate: Kyle's explicit approval for this migration + a fresh backup + pre-apply check
output saved. Merging applies nothing. After applying: re-run checks 1–3 and 5
(expect 1–3 empty, 5 unchanged), then signed-in production proof (portal share link
signed-out, a tenant module, cron/automation health) before any checklist moves.

## Rollback

Default privileges roll back to the Supabase-shaped defaults:

```sql
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges grant execute on functions to public;  -- restores the Postgres built-in
-- repeat with "for role supabase_admin" if that role was hardened
```

Existing-object PUBLIC grants are **not** restored by a blanket re-grant: the
migration only removed grants the repo never intended, so rollback means re-granting
exactly what the saved pre-apply check output shows was there, object by object —
never `grant all … to public` across the schema. The service-table sequence revoke
rolls back with `grant all on sequence public.regional_vendor_price_runs_id_seq to
anon, authenticated;` if ever genuinely needed.

## For future migrations (after this applies)

New table/sequence: grant authenticated exactly what it needs (and sequence USAGE for
identity columns), keep the revoke-from-public,anon habit as belt-and-braces, enable
RLS with TO-authenticated policies. New function: authenticated/service_role EXECUTE
arrives by default; revoke from authenticated explicitly for service-only functions,
as current migrations already do.

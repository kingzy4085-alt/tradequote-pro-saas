# Service-role-only tables: explicit revokes (Lane AU)

**Status: file + rehearsal only. NOT APPLIED to production. Applying needs Kyle's explicit
approval (gate below) — merging this PR does not apply anything.**

Migration: `supabase/migrations/20261220140000_service_role_explicit_revokes.sql`
Rehearsal: `tests/service-role-revokes.test.ts`

## What and why

Six tables are only ever touched by server code holding the service-role key:

| Table | Server path |
| --- | --- |
| `automation_events` | automation cron |
| `automation_rules` | automation cron |
| `automation_runs` | automation cron |
| `digest_sends` | digest email sender |
| `stripe_events` | Stripe webhook |
| `trial_emails` | trial email sender |

Lane AL's production RLS scan (PR #131) found all six with RLS enabled and no client policy —
so no rows leak today — but with **no explicit revoke standing in production**, leaving them
dependent on RLS-with-no-policy plus whatever Supabase default privileges grant. That is one
stray policy or grant away from exposure (production has drifted this way before:
`20261216100000_lock_email_opt_out_tables.sql`).

Honest nuance: the creating migrations *did* revoke these tables
(`20261101000000_saas_core.sql` → `stripe_events`, `20261101000200_trial_emails.sql` →
`trial_emails`, `20261104000210_automation.sql` → the four automation/digest tables). So this
migration is a re-assertion against production drift, not a first-time lock. It is harmless if
production turns out to already match the migrations: revoking a privilege nobody holds is a
no-op.

## What the migration does (and does not do)

- For each of the six tables that exists: `enable row level security` and
  `revoke all on table … from anon, authenticated`.
- Then asserts, and fails the whole migration if not true: RLS enabled on all six, and zero
  table/column privileges for `anon`/`authenticated` in
  `information_schema.role_table_grants` / `column_privileges`.
- **`service_role` is untouched** — no grant, no revoke. Server paths keep exactly the access
  they have now.
- No policies created/dropped/changed, no data or schema change. Backward compatible: no
  legitimate client path ever used these tables as `anon`/`authenticated`.
- Idempotent and missing-table-safe (a missing table is skipped, not an error).
- Timestamp `20261220140000` sorts after the parked Lane N migrations
  (`20261220130100`–`20261220130500`, PR #115) and outreach (`20261220120000`, PR #101), so it
  applies after them whenever those land, and collides with neither.

Out of scope, noted for the apply step: privileges held by `PUBLIC` are not revoked here
(the brief was anon/authenticated only). The pre-apply check below looks for them; if any exist,
stop and get a decision before applying, because `PUBLIC` privileges reach both client roles.

## Rehearsal (PGlite, no production connection)

`tests/service-role-revokes.test.ts` boots embedded Postgres with Supabase's default privileges
(every new table starts open to `anon`/`authenticated`/`service_role`) and proves:

1. **Fresh** — all migrations in filename order, this one included: all six tables exist, RLS
   on, no client policies, `anon` and `authenticated` get `permission denied` on
   select/delete/truncate for every table, and `service_role` still selects all six and inserts
   into `stripe_events`/`automation_runs`.
2. **Prod-like drift, twice** — the six tables are re-granted `all` to `anon, authenticated`
   (the weak state: signed-in reads succeed, RLS returns zero rows), then the migration SQL is
   executed twice. After each run the client roles are privilege-denied again and the
   service-role read/write path is unaffected.

Run: `npx vitest run tests/service-role-revokes.test.ts` and `npm run db:check`.

## Apply gate — Kyle approval required

Do **not** apply until Kyle explicitly approves applying this migration to production.
Merging the PR, the rehearsal passing, and general build approval are not that approval.

### Pre-apply checks (read-only, production)

```sql
-- 1. Current grants on the six tables. Expect to see what Lane AL saw; flag any PUBLIC grant.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('automation_events','automation_rules','automation_runs',
                     'digest_sends','stripe_events','trial_emails')
order by 1, 2, 3;

-- 2. Confirm service_role really holds its access before relying on "untouched".
select table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'service_role'
  and table_name in ('automation_events','automation_rules','automation_runs',
                     'digest_sends','stripe_events','trial_emails')
order by 1, 2;

-- 3. RLS state and any client policies that should not exist.
select relname, relrowsecurity from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('automation_events','automation_rules','automation_runs',
                  'digest_sends','stripe_events','trial_emails');
select tablename, policyname, roles from pg_policies
where schemaname = 'public'
  and tablename in ('automation_events','automation_rules','automation_runs',
                    'digest_sends','stripe_events','trial_emails');
```

If check 2 shows `service_role` missing privileges a server path needs, stop: that is a
separate fix needing its own approval, not something to smuggle into this migration.

### Apply

1. Confirm the parked migrations' state (PR #115 / #101) so ordering on the real database is
   known; this file sorts after both either way.
2. Apply through the normal Supabase migration path (`supabase db push` against the linked
   production project, or paste the file into the SQL editor in one transaction) — one run.
   The built-in assertion raises and rolls back if any table ends half-locked.
3. Re-run pre-apply checks 1–3: expect zero `anon`/`authenticated` rows in check 1,
   `service_role` rows unchanged in check 2, RLS `true` and no client policies in check 3.
4. Smoke the server paths that use these tables: Stripe webhook test event lands in
   `stripe_events`, next automation cron run writes `automation_runs`, trial/digest senders
   log without permission errors. Watch Sentry/logs for `permission denied` on the six tables.

### Rollback

Only if a legitimate client path turns out to depend on these tables (none is known). This
restores the pre-migration grant shape; it does not restore any data because none changed:

```sql
grant select, insert, update, delete on table
  public.automation_events, public.automation_rules, public.automation_runs,
  public.digest_sends, public.stripe_events, public.trial_emails
to anon, authenticated;
-- RLS stays enabled with no client policy, so this alone still returns zero rows to clients;
-- a policy would also have to be re-created to truly reopen them. Prefer fixing the caller to
-- use the service role instead of rolling back.
```

Record the apply (date, who, check output) in the PR / checkpoint comment after the fact.

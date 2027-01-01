# Column-level grants: the inventory and the trap

Five tables in this schema do **not** give signed-in users (`authenticated`)
table-wide `SELECT`. Their table-wide select was revoked and re-granted
column by column, so money/pay/billing columns stay hidden from lower ranks
(row security cannot hide a column, and every signed-in user is the same
database role — the rank-gated `security definer` functions below serve the
hidden columns instead).

The trap, stated in the migrations themselves ("A column added to this table
later needs granting"): **a new column added to one of these tables gets no
privilege at all.** Nothing fails at migration time. The first signed-in
query that names the column fails at runtime with
`permission denied for column <name>` (Postgres SQLSTATE `42501`, surfaced
by PostgREST as a `42501` error), even though the column exists, RLS would
allow the row, and `service_role` code reads it fine. Lane BC hit exactly
this designing `20261220180000_subscription_cancel_at_period_end.sql`
(PR #141, written, not applied): its two new `companies` columns needed an
explicit `grant select` or the UI could never read them.

Audit basis: all 54 files in `supabase/migrations/` on `release/v1`
(`acb856d`), searched for column-list `grant`/`revoke`, table-wide revokes
followed by named re-grants, dynamic `format('grant select (%s) …')` grants,
and "column added later" comments. `tests/column-grants.test.ts` re-parses
the migrations and fails if a column-grant table is missing from this
inventory. This doc describes the migration files, not a live production
read — production may have drifted (it has before); verify with the
read-only SQL at the bottom before applying anything.

## Inventory

All grants below are to `authenticated` only. `anon` has no privilege on
any of these tables (`revoke all … from anon` in
`20261101000000_saas_core.sql` / `20261104000000_registry_sync.sql`, never
re-granted). No migration grants anything on these tables to `public`.

| Table | Column-level privileges (role: `authenticated`) | Columns deliberately NOT select-granted | Served instead by | Source migration(s) |
|---|---|---|---|---|
| `public.companies` | `select` on every column that existed when the dynamic grant ran, except the four at right; later `select (tax_number)`, `select (logo_path)`, `select (proposal_reminders)`. `update` on named columns only: `name, province, contact, phone, email, address, default_markup, default_tax, default_labour_rate, default_terms, overtime_multiplier, default_holdback_pct`, plus later `update (tax_number)`, `update (logo_path)`, `update (proposal_reminders)`. No `insert`/`delete` privilege at all. | `default_labour_rate`, `default_markup`, `stripe_customer_id`, `stripe_subscription_id` (note: the first two are update-granted but not select-granted — settable, not directly readable) | `company_rates()` (rank ≥ 3) for the rate/markup; `company_billing_ids()` (rank ≥ 4) for the Stripe ids | `20261101000000_saas_core.sql` (revoke all, table select, named update list); `20261104000000_registry_sync.sql` (named update list repeated); `20261104000320_review_fixes.sql` (revoke table select, dynamic column re-grant); `20261112000030_company_tax_number.sql`; `20261113000140_company_logo_and_closure.sql`; `20270101010000_proposal_follow_ups.sql` |
| `public.timecards` | `select` on every column that existed when the dynamic grant ran, except the two at right. `insert`, `update`, `delete` remain **table-wide** (granted in `20261101000000_saas_core.sql`, repeated in `20261104000000_registry_sync.sql`, never narrowed). | `hourly_cost`, `labour_cost` | `timecard_pay()` and `export_timecards()` | `20261104000100_timecards.sql` (revoke table select, dynamic column re-grant) |
| `public.projects` | `select` on every column that existed when the dynamic grant ran, except the three at right. `insert`, `update`, `delete` remain **table-wide** (same sources as `timecards`). | `contract_value`, `approved_changes`, `revised_contract` | `project_money()` (rank ≥ 3) | `20261104000310_contract_rules.sql` (revoke table select, dynamic column re-grant) |
| `public.change_orders` | `select` on every column that existed when the dynamic grant ran, except the eight at right. `insert`, `update`, `delete` remain **table-wide** (same sources as `timecards`). | `material_cost`, `labour_rate`, `markup_pct`, `budget_cost`, `cost_impact`, `price`, `tax`, `total` | `change_order_money()` (rank ≥ 3) | `20261104000320_review_fixes.sql` (revoke table select, dynamic column re-grant) |
| `public.proposal_follow_ups` | `select` on every column except the one at right; `update (paused_at)` only. No `insert`/`delete` privilege. Plain named lists, from the start: a column added later needs its own grant. | `link_seed` | Nothing: only the scheduled job reads it, as `service_role` | `20270101010000_proposal_follow_ups.sql` (creates the table, revoke all, named lists) |

Reading the "every column that existed when the dynamic grant ran" wording:
the re-grants are `do $$ … select string_agg(quote_ident(column_name)) from
information_schema.columns where table_name = … and column_name not in
(<exclusions>) … execute format('grant select (%s) on …')`. So the granted
set is a snapshot of the schema **at apply time**, minus the exclusions —
not a list anyone wrote down, and not something that extends itself. Any
column created after that moment is ungranted until a migration grants it.
Columns added before the dynamic grant (e.g. `change_orders.signature` and
`billed_in_old_app` in `20261104000110_billing.sql`, before
`20261104000320_review_fixes.sql`) were swept into the snapshot
automatically; columns added after it were not. The two post-grant
`companies` columns that did it right are `tax_number`
(`20261112000030_company_tax_number.sql`) and `logo_path`
(`20261113000140_company_logo_and_closure.sql`) — each grants `select` and
`update` in the same migration that adds the column, with a comment citing
`20261104000320_review_fixes.sql`. Copy that pattern.
`proposal_reminders` (`20270101010000_proposal_follow_ups.sql`) follows it.

### Conditional adds after the grant era — verify, don't assume

Three later migrations conditionally add columns to inventoried tables with
**no grant**: `20261122000200_restore_companies_name.sql`
(`companies.name`, `add column if not exists`),
`20261123065522_production_schema_reconcile.sql` (several `timecards` /
`projects` columns, `if not exists`), and
`20261128120000_add_missing_updated_at.sql` (`updated_at` on
`change_orders`, `projects`, `timecards`, only if missing). These are
harmless **only if** the column already existed with its grant intact,
which is the restore/reconcile intent. If any of those columns was
genuinely created by that migration in production, `authenticated` has no
`select` on it today. This lane did not read production, so that is
unverified either way — the read-only SQL below settles it. Do not "fix"
it blind: first see which columns actually lack grants, then decide per
column whether signed-in users should read it.

## Queued (written, not applied) migrations vs this inventory

Queue as known from PR bodies on 2026-12-20; none of these is in
`supabase/migrations/` on `release/v1` yet, and none has been applied.
"Unknown" means the PR body does not say — check the migration file itself
before applying, per the checklist below.

| Queued migration | PR | Touches an inventoried table? | Grants included? |
|---|---|---|---|
| `20261220120000_outreach_canonical.sql` | #101 | No — `outreach_leads` / `outreach_settings` / `outreach_suppressions` / `outreach_send_log` per PR body | n/a (not an inventoried table) |
| `20261220130100_fleet_service_alerts_verify.sql` | #115 | No — `automation_rules` seed/verify per PR body | n/a |
| `20261220130200_ai_usage_refund.sql` | #115 | No — new `ai_usage_refunds` ledger + function, service-role only per PR body | n/a |
| `20261220130300_holdback_release_lines.sql` | #115 | Unknown from PR body — billing functions / invoice line type; check whether it adds columns to `projects` or `change_orders` before applying | Unknown |
| `20261220130400_change_order_history.sql` | #115 | Adjacent — new append-only history + trigger on `change_orders` sign-off per PR body; body does not say it adds columns to `change_orders` itself | Unknown — if the history table is new it needs its own grants/RLS; if it adds columns to `change_orders`, each needs a grant decision |
| `20261220130500_portal_local_date.sql` | #115 | No — `portal_view` function shape per PR body | n/a |
| `20261220140000_service_role_explicit_revokes.sql` | #137 | No — `automation_events`, `automation_rules`, `automation_runs`, `digest_sends`, `stripe_events`, `trial_emails` per PR body | n/a (revokes only) |
| `20261220150000_storage_orphan_sweep.sql` | #147 | Reads `companies.logo_path` (already select-granted) per PR body; read-only report functions, service-role execute | n/a — no new column |
| `20261220160000_digest_claim_safety.sql` | #145 | No — `operator_alert_claims`, `digest_sends`, `alerts` per PR body | n/a |
| `20261220170000_public_privilege_hardening.sql` | #140 | Potentially all — revokes `public` on tables/views/sequences **and column grants** per PR body; it must not revoke the `authenticated` column grants in this inventory | Verify at apply time with the read-only SQL below, before and after |
| `20261220180000_subscription_cancel_at_period_end.sql` | #141 | **Yes — `public.companies`**: adds `cancel_at_period_end` and `canceled_at` | **Yes** — PR #141 body: "`grant select` on the two columns only (required or the UI could never read them); **no update grant**, so signed-in users cannot forge cancellation state. Only writer will be the webhook as `service_role`." This is the model to copy. |

## Author checklist: adding a column to an inventoried table

1. **Decide who reads it, by rank.** If every signed-in member may read it,
   `grant select (<column>) on public.<table> to authenticated;` in the
   same migration as the `add column`. If only some ranks may read it,
   grant nothing and serve it from a rank-gated `security definer`
   function, like `project_money()` / `company_rates()`. If only the
   server reads it, grant nothing.
2. **Grant `select` to `authenticated` only if the UI (signed-in client)
   actually reads it.** A column only read by server code, webhooks, or
   cron needs no grant — leaving it ungranted is the safer default.
3. **Never grant `update` on billing or security state.** Subscription
   status, Stripe ids, cancellation state, roles, counters, consent flags:
   writers are `service_role` / `security definer` functions only (PR #141
   is the worked example). Grant `update (<column>)` only for genuine
   user-editable profile/settings fields, and remember `companies` has no
   table-wide update to fall back on — while `timecards`, `projects`, and
   `change_orders` still have table-wide `insert`/`update`/`delete`, so a
   new column there is writable by signed-in users the moment it exists,
   whether or not it is readable. If that write access is wrong for the
   new column, that is a design problem to solve in the migration (guard
   trigger / function-only writes), not something a missing select grant
   protects you from.
4. **`service_role` is unaffected by these grants.** It bypasses RLS and
   its privileges are separate from `authenticated` column grants, so
   server-side code working proves nothing about the signed-in path.
   Always test the new column as `authenticated` (the PGlite suites do
   this; a service-role smoke test does not).
5. **RLS and column privileges are different gates, both must pass.**
   RLS decides which **rows** a role may touch; column privileges decide
   which **columns** it may name at all. A permissive policy cannot rescue
   a missing column grant, and a column grant cannot widen row access.
   Adding a column needs no policy change (policies scope whole rows) —
   which is exactly why the missing grant is easy to forget.
6. **Mind `select *` and `RETURNING`.** PostgREST `select=*`, an
   `.insert(...).select()` / `.update(...).select()` returning clause, or
   an `order by` on the new column all name columns and all fail the same
   way if the grant is missing — including for columns the page never
   displays. Prefer explicit column lists in app queries on these
   tables.
7. **Comment the grant** citing this doc or
   `20261104000320_review_fixes.sql`, the way the `tax_number` /
   `logo_path` migrations do, so the next author sees the pattern.
8. **Update this inventory** in the same PR if you add a column grant, a
   new exclusion, or a fifth column-grant table — the guard test checks
   the table list, but only a human can keep the column detail honest.

## Failure symptoms and diagnosis

Symptoms of a missing column grant:

- Postgres / PostgREST error `42501` with message
  `permission denied for column <column>` (sometimes reported as
  `permission denied for table <table>` when the query shape hides which
  column). The page or API route fails for signed-in users only.
- The same query works in the SQL editor / as `service_role` / in a
  server route using the service key — because none of those go through
  the `authenticated` column grants. "Works in the dashboard, breaks in
  the app" is the signature.
- It starts exactly when a migration adding the column is applied and app
  code starts naming it — or, with `select=*`, the moment the column
  exists, even if no code names it.
- RLS debugging goes nowhere: policies are fine, rows exist, other
  columns on the same row read fine.

Diagnosis steps:

1. Read the error: if it is `42501` / `permission denied for column X`,
   stop debugging RLS. Note the table and column.
2. Check this inventory: is the table in it? Was the column
   added after that table's dynamic re-grant (see source migrations)?
3. Run the read-only SQL below against production and confirm whether
   `authenticated` holds `SELECT` on that column.
4. Decide per the checklist whether signed-in users should read it. If
   yes, the fix is a new migration with
   `grant select (<column>) on public.<table> to authenticated;`
   (plus `grant update` only if it is user-editable and not billing /
   security state). If no, the fix is app code: stop naming the column
   in signed-in queries, or serve it from a rank-gated function.
5. Re-test as a signed-in user (not service role), including any
   `select=*` / `RETURNING` paths on that table.

## Pre-apply read-only SQL (production, SELECT only)

Run in the Supabase SQL editor before applying any queued migration that
touches these tables (and after `20261220170000` in particular). These
queries only read catalogs; they change nothing.

Every column privilege held by `authenticated` / `anon` on the
inventoried tables:

```sql
select table_name, column_name, grantee, privilege_type
from information_schema.column_privileges
where table_schema = 'public'
  and table_name in ('companies', 'timecards', 'projects', 'change_orders', 'proposal_follow_ups')
  and grantee in ('authenticated', 'anon')
order by table_name, column_name, grantee, privilege_type;
```

Columns on those tables with **no** `authenticated` select grant — the
deliberate exclusions from the inventory should appear here, and nothing
else should. Anything extra is either a deliberate server-only column
(document it) or the trap already sprung:

```sql
select c.table_name, c.column_name
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in ('companies', 'timecards', 'projects', 'change_orders', 'proposal_follow_ups')
  and not exists (
    select 1
    from information_schema.column_privileges p
    where p.table_schema = c.table_schema
      and p.table_name = c.table_name
      and p.column_name = c.column_name
      and p.grantee = 'authenticated'
      and p.privilege_type = 'SELECT'
  )
order by c.table_name, c.column_name;
```

Table-wide privileges alongside, to confirm `select` is still column-level
(no table-wide `SELECT` row for `authenticated` on any of them) while
`insert`/`update`/`delete` remain table-wide on the three module tables:

```sql
select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'public'
  and table_name in ('companies', 'timecards', 'projects', 'change_orders', 'proposal_follow_ups')
  and grantee in ('authenticated', 'anon')
order by table_name, grantee, privilege_type;
```

Raw ACLs, if the information_schema views look surprising
(`pg_attribute.attacl` holds per-column grants; `null` means no
column-level grant was ever made on that column):

```sql
select c.relname as table_name, a.attname as column_name, a.attacl
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('companies', 'timecards', 'projects', 'change_orders', 'proposal_follow_ups')
  and a.attnum > 0
  and not a.attisdropped
order by c.relname, a.attnum;
```

## Limits of this inventory

- It is parsed from migration files on `release/v1` (`acb856d`), not read
  from production. Applied-in-production state, manual dashboard changes,
  and the conditional restore/reconcile adds above can all make production
  differ; the read-only SQL is the ground truth there.
- The dynamic re-grants snapshot whatever columns existed at apply time,
  so the exact granted column list per table cannot be reconstructed from
  the files alone — the inventory states the rule and the exclusions,
  which are what a migration author needs.
- Queued-migration rows marked "unknown" are unknown: PR bodies were the
  source available to this lane, and bodies do not always enumerate
  columns. Check the migration file before applying.
- The guard test parses grant statements textually (including the dynamic
  `format('grant select (%s) …')` form). A grant built some other way —
  string concatenation, a loop over table names, `execute` with a variable
  table — would evade it. Keep grants in the plain forms used so far.

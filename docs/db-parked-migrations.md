# Parked DB migrations bundle — NOT APPLIED

Lane N, 2026-12-20. Five migrations, written and rehearsed locally in PGlite only.
**None of them has been applied to production, and none may be until Kyle explicitly
approves applying them** (approval to build/test is not approval to apply). The app
keeps working exactly as it does today before any of them is applied: no app or lib
code in this bundle depends on them. Where a migration needs follow-up code to be
useful, that code is specified below and deliberately not included.

Outreach tables are untouched. The outreach canonical migration
(`20261220120000`, PR #101) sorts before this bundle; apply in timestamp order across
PRs, or confirm the migration tooling accepts out-of-order application before applying
this bundle ahead of it. Never rename a migration after it has been applied anywhere.

## The five migrations

| # | File | What it does | Code follow-up needed |
|---|------|--------------|-----------------------|
| 1 | `20261220130100_fleet_service_alerts_verify.sql` | Re-seeds the 3 fleet/maintenance alert rules from `20261220060000` (identical values, upsert on `key`) and **fails loudly** if `automation_rules` is missing instead of silently skipping; asserts all 3 rows exist | None |
| 2 | `20261220130200_ai_usage_refund.sql` | `ai_usage_refunds` ledger + `refund_ai_message(company, day, idempotency_key)` — service-role only, refunds exactly 1 message, same key never refunds twice, count never below zero | Yes — server callers (below) |
| 3 | `20261220130300_holdback_release_lines.sql` | New invoice line type `holdback_release` priced/capped by the DB from the source invoice; no tax again, no holdback withheld on a release, releases don't eat contract room | Yes — editor + billing-math mirror (below) |
| 4 | `20261220130400_change_order_history.sql` | Append-only `change_order_history` + trigger snapshotting sign-off on approve and on reopen (signature evidence survives reopen); backfills standing approvals; PM-and-up read-only | Optional — UI/export (below) |
| 5 | `20261220130500_portal_local_date.sql` | Proposal share link expires at end of `valid_until` in the company's province (was midnight UTC = 6pm Regina on the last valid day); `portal_view.created_on` is the company-local date (was UTC date). `portal_view` is patched in place, refusing unverified shapes; handles production's `portal_view` / `portal_view_legacy` / `create_proposal_header_share` too | None |

All five are idempotent (safe to run more than once — rehearsed), backward
compatible, drop no live data, and preserve or strengthen RLS: new tables have RLS
on with no anon access; the refund RPC and ledger are service-role only; history is
select-only for PM-and-up in the same company.

## Rehearsal evidence

`tests/parked-migrations.test.ts` (fresh DB: all 59 migrations, then the bundle twice
more) and `tests/parked-migrations-upgrade.test.ts` (prod-like DB booted without the
bundle, seeded with a standing approved CO, AI usage, and the fleet rules deleted to
simulate the silent skip, then the bundle applied twice). Split into two files so each
PGlite boot gets its own process. Covers: idempotent re-apply, fleet fix-forward,
refund floor/double-refund/permissions, holdback cap/part/full/void-frees/mixed
invoice/contract room, CO approve→reopen evidence + RLS, portal expiry
(`2027-06-15` SK → `2027-06-16T06:00:00Z`) and local `created_on`, upgrade backfill
exactly once. Plus `npm run db:check` (59 migrations, versions unique).

Not proven by rehearsal: production's actual function definitions (see pre-apply
checks), production data shapes that differ from the repo (known: estimates/portal
diverged before — `20261124070000`/`20261124070500`), and concurrent-load behaviour
beyond the row locks described in each file.

## Apply procedure (only after Kyle's explicit approval to apply)

1. **Backup first.** Confirm a fresh production backup/snapshot exists and note its
   timestamp. Do not apply without one.
2. **Pre-apply definition diff (mandatory for #3 and #5).** Production has diverged
   from the repo before. For each function a migration replaces, compare production's
   definition with the repo copy it was derived from and stop if they differ beyond
   whitespace — the bundle must be re-derived, not forced:
   - #3 replaces `price_invoice_lines(uuid,uuid,uuid,jsonb)`, `guard_invoice()`,
     `guard_invoice_send()` — derived from `20261104000320_review_fixes.sql`.
   - #5 replaces `create_proposal_share(uuid,text)` — derived from
     `20261113000115_restore_client_portal.sql` — and patches `portal_view(text)` in
     place (it refuses on its own if no known expression is found). It knows both the
     repo shape and production's: production's `portal_view` reads `proposal_headers`
     as jsonb and hands proposal links to `portal_view_legacy(text)`, and production
     also has `create_proposal_header_share(uuid,text)`. Those two are patched the same
     way when present and skipped when absent.
   ```sql
   select pg_get_functiondef('public.price_invoice_lines(uuid,uuid,uuid,jsonb)'::regprocedure);
   select pg_get_functiondef('public.guard_invoice()'::regprocedure);
   select pg_get_functiondef('public.guard_invoice_send()'::regprocedure);
   select pg_get_functiondef('public.create_proposal_share(uuid,text)'::regprocedure);
   select pg_get_functiondef('public.portal_view(text)'::regprocedure);
   ```
3. **Existence checks.** #1/#5 raise with a clear message if their prerequisites
   (automation / client-portal migrations) are missing; #2 needs `companies` +
   `ai_usage`; #4 needs `change_orders` with `signature`/`approved_by`/`approved_at`.
   Also confirm `20261220060000` (fleet seed) is applied or applied first — #1 makes
   the result correct either way, but migration history should stay in order.
4. **Apply in filename order**, one file at a time, in a transaction where the tooling
   allows, during a quiet period. Suggested order is the numeric order above; the
   five are independent of each other and can be approved/applied individually.
5. **Verify after each** (read-only):
   ```sql
   -- #1
   select key from public.automation_rules
   where key in ('fleet.service_date','fleet.service_km','maintenance.due');
   -- #2 (expect: service_role only)
   select has_function_privilege('authenticated','public.refund_ai_message(uuid,date,text)','execute'),
          has_function_privilege('service_role','public.refund_ai_message(uuid,date,text)','execute');
   -- #3 (expect the new branch present)
   select position('holdback_release' in pg_get_functiondef('public.price_invoice_lines(uuid,uuid,uuid,jsonb)'::regprocedure)) > 0;
   -- #4
   select count(*) from public.change_order_history where event = 'approved';
   -- #5 (expect true)
   select position('alert_local_date' in pg_get_functiondef('public.portal_view(text)'::regprocedure)) > 0;
   -- #5, production only (expect true, true)
   select position('alert_local_date' in pg_get_functiondef('public.portal_view_legacy(text)'::regprocedure)) > 0,
          position('at time zone public.company_time_zone' in pg_get_functiondef('public.create_proposal_header_share(uuid,text)'::regprocedure)) > 0;
   ```
6. **Smoke test signed-in on scopeiron.ca**: share a proposal link, approve+reopen a
   throwaway change order, create/send a normal invoice. (Holdback release lines and
   AI refunds do nothing until their follow-up code ships.)

## Rollback

Each migration rolls back independently. Rolling back never deletes business data
created after apply except where noted; when in doubt, leave the schema in place —
all five are inert without their follow-up code.

1. **Fleet verify:** delete the three rules only if they should not exist at all
   (alerts referencing them cascade — check first):
   `delete from public.automation_rules where key in ('fleet.service_date','fleet.service_km','maintenance.due');`
   Normally: no rollback needed; the rows match `lib/alerts.ts`.
2. **AI refund:** `drop function public.refund_ai_message(uuid,date,text);`
   Keep `ai_usage_refunds` (it is the audit ledger; dropping it loses refund history
   and re-enables double-refund if the function is later restored).
3. **Holdback lines:** re-apply the three function definitions from
   `20261104000320_review_fixes.sql`. **Only safe if no invoice contains a
   `holdback_release` line** — check first; existing release lines would become
   unpriceable on their next save:
   ```sql
   select id, invoice_number, status from public.invoices
   where lines @> '[{"type":"holdback_release"}]';
   ```
4. **CO history:** `drop trigger change_orders_history on public.change_orders;`
   Keep the table (evidence). Dropping it destroys signature history — Kyle's call only.
5. **Portal local date:** re-apply `create_proposal_share` from
   `20261113000115_restore_client_portal.sql` and reverse the `portal_view`
   expression (`alert_local_date(...)` back to `v_proposal.created_at::date`) with the
   same guarded string-replace approach; in production do the same for
   `portal_view_legacy` and `create_proposal_header_share`, restoring the expressions
   shown in the migration's shape list. Links already issued keep their local
   end-of-day expiry either way.

## Required follow-up code (not in this bundle)

### AI refund callers (#2)
In `app/api/assistant/route.ts` and `app/api/ai/estimate/route.ts`, after
`consume_ai_message` returns `allowed: true`:
- Capture `p_day` as the UTC date at consume time (`new Date().toISOString().slice(0,10)`
  — `consume_ai_message` counts on the database's `current_date`, which is UTC) and a
  unique idempotency key per request (e.g. `crypto.randomUUID()`).
- On provider failure where no answer reached the user (assistant: both providers
  failed before text; estimate: `generateDraft` threw, not client abort), call
  `refund_ai_message` with the **service-role** client (`createSupabaseAdminClient`),
  `{ p_company: ctx.company.id, p_day, p_idempotency_key }`. Fire-and-forget with
  error logging; a `false` result is fine (already refunded / nothing to refund).
- Do not refund when text already streamed, the user aborted, or the request was
  refused before consume. Ship this only after #2 is applied, or guard the RPC error
  so a missing function never breaks the error path.

### Holdback release UI + mirrors (#3)
- `lib/billing-math.ts`: add `{ type: 'holdback_release', description?, source_invoice_id: uuid, amount? }`
  to `InvoiceLineSchema`, `source_invoice_id` to `InvoiceLine`, `'Holdback release'`
  in `lineKind`, and make `invoiceTotals` exclude `holdback_release` amounts from the
  holdback base (mirror of `guard_invoice`; release lines already carry `tax_pct: 0`).
- Invoice editor: picker of same-project Sent/Overdue/Paid invoices with holdback
  still held (amount optional = all remaining); show remaining holdback per source.
- Sums that currently count a release invoice's `amount` as new billing and must
  exclude release lines before release invoices are used at scale:
  `lib/job-cost.ts` billed/paid, dashboard figures, `recalc_job_cost` in the DB, and
  `guard_change_order`'s reopen billed check (currently conservative: a sent release
  can block a reopen it shouldn't). Receivables are already correct (original total
  excluded holdback; release total collects it).
- Tax assumption to confirm with Kyle's accountant before marketing the feature: the
  DB charges no tax on a release because the source invoice already taxed the full
  amount. That matches the app's current model; if a company's tax on holdback is
  deferred until release, this line type is not for them yet.

### CO history surface (#4, optional)
Show history on the change-order detail page (PM-and-up read already enforced by
RLS), include `change_order_history` in `lib/company-export.ts`, and update the
reopen confirm copy ("the signature is removed" → "…kept in history"). Recording
works without any of this.

### Fleet (#1) and portal (#5)
No code follow-up. Existing portal links keep their issued expiry; new links get the
local end-of-day.

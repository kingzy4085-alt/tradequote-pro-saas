# Digest / status claim safety — design (migration written, NOT applied)

Status: **NOT APPLIED.** `supabase/migrations/20261220160000_digest_claim_safety.sql`
is a written design with a PGlite rehearsal (`tests/digest-claim-safety.test.ts`).
Applying it requires Kyle's explicit per-migration approval, a fresh backup, and a
rehearsal against a production-shaped copy first. No email is sent by the migration,
and applying it alone changes no sending behaviour — the follow-up code below is what
starts using the claims. Checklists move only on signed-in production proof, which
this lane does not claim.

## Schema reality found (release/v1 @ acb856d)

- There is **no operator-alert table**. `checkAutomationHealth` in `lib/automation.ts`
  dedupes through the generic `public.automation_runs` log: it reads for a row with
  `job = 'operator-alert'` and `run_date = utcDate(now)`, sends, and only then inserts
  the row via `recordRun`. No unique constraint exists on `(job, run_date)`
  (`20261104000210_automation.sql`), so concurrent health checks can both send. The
  UTC key rolls at 18:00 America/Regina (Regina is UTC-6 year-round), so an alert at
  17:00 and another at 19:00 the same Regina evening are different "days" and both
  send. Later reconciles (`20261129214159`, `20261130001100`) add `run_date` as
  `text` if missing, so in production `run_date` may be `date` or `text` — the
  migration therefore derives dates from `created_at` and only falls back to
  `run_date::text::date`.
- `public.digest_sends` is `(company_id, user_id, digest_date)` primary key plus
  `sent_at timestamptz not null default now()`. The claim is the row itself, inserted
  by `claim_digest_send` before sending and deleted by `release_digest_send` on a
  handled failure. A crash in between leaves the row, and that member's digest for
  that company-local day is silently lost. `digest_date` is already the
  company-local date (`companyToday(province)`), which is correct and unchanged.
- `public.alerts.emailed_at` is overloaded as both claim and delivery proof:
  `sendImmediateAlerts` sets it before sending and clears it only when nobody was
  delivered to. A crash after claiming loses that alert's email; the 7-day sweep
  window then ages it out.
- Operator address validation was handled in PR #136 and is not redone here.

## Decisions

1. **Regina-local date for the operator alert, not UTC.** "At most once a day" is a
   human promise to the operator in Moose Jaw; the UTC key breaks it every evening at
   18:00. The claim function derives the date server-side
   (`(p_now at time zone 'America/Regina')::date`) so no caller can reintroduce a UTC
   key by mistake, and returns the date so completion still targets the right day if
   a send crosses Regina midnight.
2. **Dedicated `operator_alert_claims` table** (`alert_date` primary key), not a
   unique index on `automation_runs`. The runs table is a history log: `recordRun`
   must stay free to log retries, and historical duplicate operator rows must neither
   be deleted nor fail the migration. The migration seeds one already-sent claim per
   Regina date from existing operator rows (earliest `created_at` wins — deterministic
   collapse of duplicates), leaving the source rows untouched. So: no data deletion,
   no fail-loudly path needed, and applying the migration cannot re-send an alert
   already sent earlier that Regina day under the old UTC key.
3. **Explicit claim state on `digest_sends` and `alerts`** instead of overloading
   the sent marker: `status ('claimed'|'sent')`, `claimed_at`, `claim_expires_at`,
   `attempts` on `digest_sends`; `email_claimed_at`, `email_claim_expires_at`,
   `email_attempts` on `alerts`, with `emailed_at` becoming delivery proof only.
   Existing rows are legacy-sent and are not rewritten (column defaults only;
   `sent_at` / `emailed_at` untouched). `digest_sends.sent_at` becomes nullable so a
   claimed row cannot masquerade as sent in last-sent lookups; the old code path
   never writes a null, so this is inert until the v2 claim is used.
4. **Claim expiry, default TTL 15 minutes** (functions reject TTLs outside
   1 minute–6 hours). An expired, never-completed claim is reclaimable; a completed
   claim is never reclaimable, even after expiry. Release (handled send failure)
   expires the claim immediately and keeps the row and attempt count — nothing is
   deleted. Partial indexes on the expiry columns keep a future reaper/sweep cheap,
   but no reaper job is needed for correctness: reclaim happens on the next run.
5. **At-least-once, stated plainly.** Exactly-once email is impossible: if a send
   delivered but the process died before completing the claim, the post-expiry retry
   duplicates that one email. The alternative is today's silent loss. The TTL is far
   longer than a send call, and completion is the first thing after the provider
   accepts, so the duplicate window is a crash in that narrow gap.
6. **Old `release_digest_send` is guarded to `status = 'sent'` rows** — all the old
   claim path ever creates — so a mixed deploy cannot delete a v2 claim. The old
   `claim_digest_send` is left as-is; it inserts a `sent`-status row and loses to an
   existing v2 claim on conflict, which is safe but means mixed old/new digest code
   must not run for long (deploy order below).

## Migration contents

- `operator_alert_claims` table, RLS on, revoked from `public`/`anon`/`authenticated`,
  `select/insert/update` to `service_role`; seeded from `automation_runs` as above.
- Claim columns, guarded check constraints, and partial expiry indexes on
  `digest_sends` and `alerts`.
- Service-role-only functions: `claim_operator_alert` (returns `claimed, alert_date`),
  `complete_operator_alert`, `release_operator_alert`, `claim_digest_send_v2`,
  `complete_digest_send`, `release_digest_send_v2`, `claim_alert_email`,
  `complete_alert_email`, `release_alert_email`. All `security definer`,
  `search_path = ''`, execute revoked from `public`/`anon`/`authenticated`.
  `p_now`/`p_ttl` parameters exist for rehearsal and tests; production callers omit
  them.
- Guarded/idempotent DDL throughout (`if not exists`, constraint-existence checks,
  create-or-replace, seed `on conflict do nothing`): replaying the migration is a
  no-op, proven in the test. No rows are deleted anywhere.

## Apply order and gates

Written-not-applied queue, timestamp order: outreach canonical `20261220120000`
(#101), parked bundle `130100`–`130500` (#115), revokes `140000` (Lane AU), storage
orphan `150000` (Lane AY), then this `160000`. This migration touches only
`automation_runs` (read, for seeding), `digest_sends`, `alerts`, and the new table,
so it has no dependency on the earlier ones beyond queue order — but it must not jump
the queue without Kyle saying so.

Before applying, all of: Kyle's explicit approval for this migration; a fresh backup
checkpoint; rehearsal on a production-shaped copy (including confirming the actual
production type of `automation_runs.run_date` and that `created_at` is populated);
then apply, then ship the follow-up code promptly. Between apply and follow-up code,
behaviour is unchanged (old paths ignore the new claims), except the
`release_digest_send` guard, which is behaviour-preserving for the old path.

## Follow-up code owed (NOT built in this lane — routes/lib owned by #129/#136)

In `lib/automation.ts`, after the migration is applied:

1. `checkAutomationHealth`: replace the read-then-send-then-insert dedupe with
   `claim_operator_alert()` before sending; on provider accept,
   `complete_operator_alert(alert_date)` and keep the `recordRun` history row; on
   send failure, `release_operator_alert(alert_date)`. Delete the UTC `runDate`
   dedupe read. (Operator address validation from #136 stays.)
2. `runDigestJob`: claim with `claim_digest_send_v2`, `complete_digest_send` on
   accept, `release_digest_send_v2` on failure (replacing
   `claim_digest_send`/`release_digest_send` call sites). The last-sent lookup must
   filter `status = 'sent'` so a claimed row does not move a member's "since"
   window. A member whose claim crashed is retried on the next run after expiry,
   same `digest_date` while it is still that company-local day; after the day rolls,
   the stale claimed row is inert history (housekeeping already deletes
   `digest_sends` older than 90 days).
3. `sendImmediateAlerts`: claim with `claim_alert_email` instead of setting
   `emailed_at`; `complete_alert_email` when at least one recipient was delivered
   (preserving today's "released only if nobody got it" rule), `release_alert_email`
   when nobody was. The candidate query (`emailed_at is null`, 7-day window) already
   re-surfaces crashed claims; the claim function arbitrates. Note the partial-
   delivery edge is unchanged: if some recipients got it and the process then
   crashes before completion, the retry re-emails all recipients — same
   at-least-once trade as above, worth a comment at the call site.
4. Tests for the above in the owning lanes, plus retiring the old
   `claim_digest_send`/`release_digest_send` in a later migration once no caller
   remains. `operator_alert_claims` grows by at most one row a day; fold it into
   `automation_housekeeping` retention in that same later migration if desired.

## Rollback SQL (docs only — not in the migration)

Only safe before the follow-up code ships, or after reverting it. Claimed-but-unsent
digest rows must be given a `sent_at` before restoring `not null`; deleting them
instead would re-send those digests, so the update below is the no-resend choice.

```sql
drop function if exists public.claim_operator_alert(timestamptz, interval);
drop function if exists public.complete_operator_alert(date, timestamptz);
drop function if exists public.release_operator_alert(date, timestamptz);
drop function if exists public.claim_digest_send_v2(uuid, uuid, date, timestamptz, interval);
drop function if exists public.complete_digest_send(uuid, uuid, date, timestamptz);
drop function if exists public.release_digest_send_v2(uuid, uuid, date, timestamptz);
drop function if exists public.claim_alert_email(uuid, timestamptz, interval);
drop function if exists public.complete_alert_email(uuid, timestamptz);
drop function if exists public.release_alert_email(uuid, timestamptz);
-- restore the pre-migration release (deletes the claim row):
create or replace function public.release_digest_send(p_company uuid, p_user uuid, p_date date)
returns void language sql security definer set search_path = '' as $$
  delete from public.digest_sends d
   where d.company_id = p_company and d.user_id = p_user and d.digest_date = p_date
$$;
drop index if exists public.digest_sends_claim_expiry_idx;
drop index if exists public.alerts_email_claim_expiry_idx;
update public.digest_sends set sent_at = coalesce(sent_at, claimed_at, now())
 where sent_at is null;
alter table public.digest_sends alter column sent_at set not null;
alter table public.digest_sends
  drop constraint if exists digest_sends_status_check,
  drop constraint if exists digest_sends_attempts_check,
  drop constraint if exists digest_sends_claim_shape_check,
  drop column if exists status,
  drop column if exists claimed_at,
  drop column if exists claim_expires_at,
  drop column if exists attempts;
alter table public.alerts
  drop constraint if exists alerts_email_attempts_check,
  drop constraint if exists alerts_email_claim_shape_check,
  drop column if exists email_claimed_at,
  drop column if exists email_claim_expires_at,
  drop column if exists email_attempts;
drop table if exists public.operator_alert_claims;
notify pgrst, 'reload schema';
```

## Proof owed

- PGlite rehearsal in this lane: seeded duplicates/claims, migration applied twice,
  second same-Regina-day operator claim rejected, expired claims retryable,
  unexpired and completed claims not, existing sent rows untouched, privileges.
- Still owed before any "done" claim: Kyle-approved apply with backup, follow-up code
  shipped, and signed-in production proof on scopeiron.ca (digest/status behaviour
  observed live). None of that is claimed here.

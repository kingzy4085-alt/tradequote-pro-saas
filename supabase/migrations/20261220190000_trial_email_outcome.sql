-- ============================================================================
-- ScopeIron — trial-email outcome visibility (Lane BI). WRITTEN, NOT APPLIED.
-- Apply gate: Kyle's explicit approval + backup + queue order; see
-- docs/trial-email-outcome.md. Do not apply out of queue order.
--
-- Why: a trial_emails row is claimed before sending (primary key
-- company_id, step; 20261101000200_trial_emails.sql) and is also the only
-- durable "this step is done" marker. Per Lane BE (PR #143,
-- docs/trial-email-claim-semantics.md), a thrown/unknown send is kind
-- 'uncertain': keep the claim, never auto-resend, release only on provably
-- pre-accept failure (config/transient/preparation). Today a kept uncertain
-- claim is indistinguishable in this table from a successful send: the row
-- carries no outcome and no provider message id, and sent_at is really the
-- claim time (default now() at insert, before the send). This migration adds
-- additive outcome columns so uncertain claims become queryable by an
-- operator. It changes no claim semantics and no route/lib code: current
-- code that ignores the new columns keeps working (claim insert gets
-- outcome 'claimed' by default; release is still deleting the row).
--
-- Outcome values (evidence-based, mirroring PR #109 SendResult kinds
-- config / recipient / transient / uncertain):
--   claimed        row inserted, send not yet resolved (in-flight, or the
--                  process died before recording an outcome). A stale
--                  'claimed' row is operator-visible exactly like
--                  'uncertain': age does not prove pre- vs post-accept.
--   sent           Brevo accepted; provider_message_id captured when the
--                  provider returned one (nullable: acceptance without a
--                  returned id is still 'sent', never downgraded).
--   uncertain      thrown / timeout / dropped connection / Brevo 5xx.
--                  Claim kept, never auto-resent (Lane BE). Manual release
--                  only with Brevo-side proof of non-acceptance, one row.
--   failed         provably not sent, claim nevertheless kept. failure_kind
--                  says why: 'recipient' (refused outright; kept because
--                  retrying the same address is futile) or
--                  'config'/'transient' (releasable, but the release delete
--                  itself failed, so the row survives and an operator may
--                  delete it without Brevo proof — it is provably unsent).
--   legacy_unknown pre-existing row from before this migration. Backfilled
--                  honestly: NOT assumed sent. It still blocks any resend
--                  (the row exists), which is the fail-safe direction.
-- There is deliberately no 'released' outcome: release means deleting the
-- row (Lane BE), so a released claim leaves no row to stamp. Keeping
-- released rows would change the claim mechanism (the (company_id, step)
-- primary key would block the retry the release exists to allow) and is out
-- of scope for a schema-visibility lane.
-- There is deliberately no free-text reason/detail column: provider/runtime
-- error text can echo the recipient address. failure_kind is a closed enum.
--
-- Grants/RLS: this table is service-role-only. 20261101000200 enables RLS,
-- revokes all from anon/authenticated, and creates no policies, so only the
-- service role (which bypasses RLS) can read or write it;
-- 20261216100000_lock_email_opt_out_tables.sql restates that intent for the
-- sibling opt-out tables. No named-column grants on trial_emails exist in
-- any migration on this base (checked; Lane BG's column-grant inventory was
-- still in flight when this was written), but a table-level REVOKE does not
-- remove column-level privileges, so this migration also revokes any
-- column privileges for public/anon/authenticated defensively and asserts
-- none remain. It grants nothing to anon/authenticated and weakens no
-- policy. service_role gets an explicit grant (the table previously relied
-- on Supabase default privileges; 20261216100000 does the same for
-- email_unsubscribes).
--
-- Idempotent: safe to run more than once. The backfill only touches rows
-- whose outcome is still null (i.e. rows that predate the column), so a
-- re-run never overwrites a recorded sent/uncertain/failed outcome and
-- never reclassifies a live 'claimed' row as legacy.
-- ============================================================================

do $$
begin
  if to_regclass('public.trial_emails') is null then
    raise exception 'trial_email_outcome: public.trial_emails does not exist; refusing to guess its shape';
  end if;
end $$;

-- 1. Additive columns, nullable first so the backfill can tell pre-existing
--    rows (outcome null) from rows written after this migration.
alter table public.trial_emails
  add column if not exists outcome text,
  add column if not exists failure_kind text,
  add column if not exists provider_message_id text,
  add column if not exists outcome_at timestamptz,
  add column if not exists attempt_count integer;

-- 2. Honest backfill: every row that predates these columns is
--    legacy_unknown. outcome_at stays null (the transition time is not
--    known; copying sent_at would fabricate one — sent_at is claim time).
--    attempt_count 1: at least one attempt was made under the claim; the
--    true count is unknowable, so record the floor, not a guess above it.
update public.trial_emails
   set outcome = 'legacy_unknown',
       attempt_count = coalesce(attempt_count, 1)
 where outcome is null;

-- 3. Defaults + not-null for new writes. A claim insert that knows nothing
--    about outcomes (current production code) lands as 'claimed', 1 attempt.
alter table public.trial_emails
  alter column outcome set default 'claimed',
  alter column outcome set not null,
  alter column attempt_count set default 1,
  alter column attempt_count set not null;

-- 4. Closed vocabularies and cross-column consistency. Guarded so a re-run
--    does not error on existing constraints.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trial_emails_outcome_check'
                   and conrelid = 'public.trial_emails'::regclass) then
    alter table public.trial_emails
      add constraint trial_emails_outcome_check
      check (outcome in ('claimed', 'sent', 'uncertain', 'failed', 'legacy_unknown'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'trial_emails_failure_kind_check'
                   and conrelid = 'public.trial_emails'::regclass) then
    alter table public.trial_emails
      add constraint trial_emails_failure_kind_check
      check (failure_kind is null
             or failure_kind in ('config', 'transient', 'recipient', 'uncertain'));
  end if;

  -- A resolved outcome must say when it resolved and, if it failed, under
  -- which classified kind; a sent row carries no failure kind; a provider
  -- message id is evidence of acceptance and may only sit on a sent row
  -- (an operator who later finds the id in Brevo updates outcome and id
  -- together). 'claimed'/'legacy_unknown' may have null outcome_at.
  if not exists (select 1 from pg_constraint where conname = 'trial_emails_outcome_consistency_check'
                   and conrelid = 'public.trial_emails'::regclass) then
    alter table public.trial_emails
      add constraint trial_emails_outcome_consistency_check
      check (
        (outcome in ('claimed', 'legacy_unknown') or outcome_at is not null)
        and (outcome <> 'failed' or failure_kind is not null)
        and (outcome <> 'sent' or failure_kind is null)
        and (provider_message_id is null or outcome = 'sent')
        and (provider_message_id is null
             or char_length(provider_message_id) between 1 and 320)
      );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'trial_emails_attempt_count_check'
                   and conrelid = 'public.trial_emails'::regclass) then
    alter table public.trial_emails
      add constraint trial_emails_attempt_count_check
      check (attempt_count >= 1);
  end if;
end $$;

-- 5. Operator uncertain-queue index: uncertain rows plus stale claimed rows,
--    oldest claim first. Partial, so it stays tiny (resolved rows leave it).
--    No index on provider_message_id: the table is companies x steps, a
--    reverse lookup by message id is a trivial scan at that size.
create index if not exists trial_emails_uncertain_queue_idx
  on public.trial_emails (sent_at, company_id, step)
  where outcome in ('uncertain', 'claimed');

-- 6. Privileges: service-role-only, restated and asserted. Revoke table
--    privileges and any column privileges (a table-level revoke alone does
--    not remove column grants) from public/anon/authenticated.
alter table public.trial_emails enable row level security;
revoke all on table public.trial_emails from public, anon, authenticated;

do $$
declare
  col text;
begin
  for col in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'trial_emails'
  loop
    execute format('revoke all (%I) on table public.trial_emails from public, anon, authenticated', col);
  end loop;
end $$;

grant select, insert, update, delete on table public.trial_emails to service_role;

-- 7. Fail-loud assertion: if anything above did not land as specified,
--    abort loudly instead of leaving a half-visible schema an operator
--    would trust. (In a transaction this rolls the migration back.)
do $$
declare
  missing text;
begin
  select string_agg(want, ', ') into missing
    from unnest(array['outcome', 'failure_kind', 'provider_message_id', 'outcome_at', 'attempt_count']) as want
   where not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'trial_emails'
                        and column_name = want);
  if missing is not null then
    raise exception 'trial_email_outcome: missing columns %', missing;
  end if;

  if exists (select 1 from public.trial_emails where outcome is null or attempt_count is null) then
    raise exception 'trial_email_outcome: rows left without outcome/attempt_count after backfill';
  end if;

  if not exists (select 1 from pg_indexes
                  where schemaname = 'public' and tablename = 'trial_emails'
                    and indexname = 'trial_emails_uncertain_queue_idx') then
    raise exception 'trial_email_outcome: uncertain-queue index missing';
  end if;

  if not (select relrowsecurity from pg_class where oid = 'public.trial_emails'::regclass) then
    raise exception 'trial_email_outcome: row level security is not enabled on trial_emails';
  end if;

  if exists (select 1 from information_schema.table_privileges
              where table_schema = 'public' and table_name = 'trial_emails'
                and grantee in ('PUBLIC', 'anon', 'authenticated')) then
    raise exception 'trial_email_outcome: client-role table privileges remain on trial_emails';
  end if;

  if exists (select 1 from information_schema.column_privileges
              where table_schema = 'public' and table_name = 'trial_emails'
                and grantee in ('PUBLIC', 'anon', 'authenticated')) then
    raise exception 'trial_email_outcome: client-role column privileges remain on trial_emails';
  end if;
end $$;

notify pgrst, 'reload schema';

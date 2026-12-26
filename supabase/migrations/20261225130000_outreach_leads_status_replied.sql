begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- outreach_leads.status: let Production store 'replied', as the canonical schema already does.
--
-- 20261220120000_outreach_canonical.sql puts 'replied' in the status check, but only in its table
-- definition, which is skipped when the table already exists. Production already had outreach_leads, so
-- it kept its older check (pending, processing, sent, uncertain, bounced, unsubscribed; read-only check of
-- 2026-12-25). There, every write of status = 'replied' fails: marking a reply that moves the lead to
-- replied (lib/outreach-reply.ts: interested, out_of_office, wrong_person, other), a reply event from the
-- Brevo webhook (lib/brevo-events.ts), and setting it by hand. A lead whose reply could not be marked
-- stays 'sent', so its sequence can still send the next step.
--
-- This replaces the check with the canonical list, in one statement, so the table is never without one.
-- It only widens it: every row that passed the old check passes this one, and no row is changed. A
-- database that already has the canonical check (any fresh one) gets the same check back. Safe to run
-- more than once.
-- It first stops, changing nothing, if the table has any other check that names status or reads the
-- whole row: such a check might still refuse 'replied', and it is not this file's to drop.
-- Apply it on its own, not pasted into a script that has its own begin/commit: this file's commit would
-- end that script's transaction early.
-- Undo, only while no row says 'replied': the same statement with 'replied' left out of the list.

do $guard$
begin
  if exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'public.outreach_leads'::regclass
      and c.contype = 'c'
      and c.conname <> 'outreach_leads_status_check'
      and (
        0 = any (c.conkey)
        or exists (
          select 1
          from pg_attribute a
          where a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname = 'status'
        )
      )
  ) then
    raise exception 'outreach_leads has a check other than outreach_leads_status_check that reads status; nothing was changed';
  end if;
end
$guard$;

alter table public.outreach_leads
  drop constraint if exists outreach_leads_status_check,
  add constraint outreach_leads_status_check
    check (status in ('pending', 'processing', 'sent', 'bounced', 'unsubscribed', 'uncertain', 'replied'));

commit;

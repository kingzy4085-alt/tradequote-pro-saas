-- Canonical outreach schema: outreach_leads, outreach_settings, outreach_suppressions, outreach_send_log.
--
-- NOT APPLIED. This file was written 2026-12-20 to record, in the repo, the shape the code in lib/outreach.ts,
-- lib/outreach-reply.ts, lib/suppressions.ts and outreach/import-leads.cjs already expects. In production these
-- tables exist but were created outside migrations, so a fresh database could not rebuild them. Apply by hand
-- (Supabase SQL editor) only after review; nothing in the app applies migrations by itself.
--
-- Safe to run more than once, and safe against the existing production tables: every create is "if not exists"
-- and every added column is "add column if not exists". It never drops, renames or rewrites a column, never
-- touches a row except inserting the settings singleton when the table is empty, and sending stays OFF
-- (sending_enabled defaults to false) until a human turns it on.
--
-- What the code depends on before this file is applied: nothing new. Cap/warm-up counting, the claim reaper and
-- suppression all use columns that already exist. Only storing a reply classification (reply_classification /
-- replied_at / reply_note) needs this file; until then markReply still ends the sequence and reports that the
-- classification was not stored.
--
-- Known gap left on purpose: outreach_suppressions has no unique index on email in production, and this file
-- does not add one, because duplicate rows would make index creation fail. lib/suppressions.ts already
-- look-then-inserts. Dedupe first, then add a unique index in a follow-up if wanted. Likewise the unique(email)
-- below only lands on a fresh outreach_leads; on the existing table the import's onConflict('email') already
-- implies that constraint is there.

-- gen_random_uuid() is core Postgres (13+), so no extension is needed.

-- Leads: one row per address, with the CASL proof of consent the sender requires before picking it.
create table if not exists public.outreach_leads (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  contact_name text,
  company_name text,
  personalized_line text,
  trade text,
  province text,
  city text,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'bounced', 'unsubscribed', 'uncertain', 'replied')),
  -- Last claim/send time. Claiming sets it to now, so it is also the claim-expiry clock for the reaper.
  sent_at timestamptz,
  brevo_message_id text,
  last_error text,
  consent_basis text
    check (consent_basis is null or consent_basis in ('express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address')),
  consent_source text,
  consent_found_on date,
  relevance_note text,
  refusal_checked boolean not null default false,
  -- Manual reply marking (lib/outreach-reply.ts). Null until a human classifies a reply.
  reply_classification text
    check (reply_classification is null or reply_classification in ('interested', 'not_interested', 'unsubscribe', 'bounce', 'out_of_office', 'wrong_person', 'other')),
  replied_at timestamptz,
  reply_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The same columns, for the production table that predates this file.
alter table public.outreach_leads
  add column if not exists contact_name text,
  add column if not exists company_name text,
  add column if not exists personalized_line text,
  add column if not exists trade text,
  add column if not exists province text,
  add column if not exists city text,
  add column if not exists status text not null default 'pending',
  add column if not exists sent_at timestamptz,
  add column if not exists brevo_message_id text,
  add column if not exists last_error text,
  add column if not exists consent_basis text,
  add column if not exists consent_source text,
  add column if not exists consent_found_on date,
  add column if not exists relevance_note text,
  add column if not exists refusal_checked boolean not null default false,
  add column if not exists reply_classification text,
  add column if not exists replied_at timestamptz,
  add column if not exists reply_note text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'outreach_leads_reply_classification_check' and conrelid = 'public.outreach_leads'::regclass) then
    alter table public.outreach_leads add constraint outreach_leads_reply_classification_check
      check (reply_classification is null or reply_classification in ('interested', 'not_interested', 'unsubscribe', 'bounce', 'out_of_office', 'wrong_person', 'other'));
  end if;
end
$$;

-- Queue reads filter on status (and province); the reaper reads processing claims by sent_at.
create index if not exists outreach_leads_status_province_idx on public.outreach_leads (status, province);
create index if not exists outreach_leads_processing_claim_idx on public.outreach_leads (sent_at) where status = 'processing';
create index if not exists outreach_leads_email_lower_idx on public.outreach_leads (lower(email));

-- Settings: a singleton row. sending_enabled is the kill switch and defaults OFF; daily_cap is the ceiling the
-- warm-up ramp can only lower.
create table if not exists public.outreach_settings (
  id boolean primary key default true check (id),
  sending_enabled boolean not null default false,
  daily_cap integer not null default 30 check (daily_cap >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.outreach_settings
  add column if not exists sending_enabled boolean not null default false,
  add column if not exists daily_cap integer not null default 30;

-- One row, sending off, only when the table is empty. Never flips an existing switch.
insert into public.outreach_settings (sending_enabled, daily_cap)
select false, 30
where not exists (select 1 from public.outreach_settings);

-- Suppressions: never email this address (email) or anyone at this domain (domain) again.
create table if not exists public.outreach_suppressions (
  id uuid primary key default gen_random_uuid(),
  email text,
  domain text,
  reason text not null check (reason in ('unsubscribe', 'hard_bounce', 'complaint', 'dnc')),
  source text,
  created_at timestamptz not null default now(),
  check (email is not null or domain is not null)
);

alter table public.outreach_suppressions
  add column if not exists email text,
  add column if not exists domain text,
  add column if not exists reason text,
  add column if not exists source text,
  add column if not exists created_at timestamptz not null default now();

create index if not exists outreach_suppressions_email_idx on public.outreach_suppressions (email);
create index if not exists outreach_suppressions_domain_idx on public.outreach_suppressions (domain);
create index if not exists outreach_suppressions_reason_created_idx on public.outreach_suppressions (reason, created_at);

-- Send log: written before Brevo is called, so there is never a send without a record of why it was allowed.
-- Cap, warm-up, domain cap, follow-up proof, seed proof and the claim reaper all read this table.
-- (Same shape as 20261217130000_outreach_consent_and_log.sql, repeated so this file stands alone.)
create table if not exists public.outreach_send_log (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null,
  email text not null,
  template text not null,
  subject text not null,
  consent_basis text not null,
  consent_source text not null,
  outcome text not null default 'attempted' check (outcome in ('attempted', 'sent', 'refused', 'uncertain')),
  provider_message_id text,
  detail text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists outreach_send_log_created_idx on public.outreach_send_log (created_at);
-- Follow-up proof and the claim reaper look rows up by lead; without this that is a sequential scan per lead.
create index if not exists outreach_send_log_lead_id_idx on public.outreach_send_log (lead_id);
create index if not exists outreach_send_log_outcome_created_idx on public.outreach_send_log (outcome, created_at);

-- Service role only, like the rest of the outreach tables. The anon/authenticated roles get nothing.
alter table public.outreach_leads enable row level security;
revoke all on table public.outreach_leads from public, anon, authenticated;
grant select, insert, update, delete on table public.outreach_leads to service_role;

alter table public.outreach_settings enable row level security;
revoke all on table public.outreach_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.outreach_settings to service_role;

alter table public.outreach_suppressions enable row level security;
revoke all on table public.outreach_suppressions from public, anon, authenticated;
grant select, insert, update, delete on table public.outreach_suppressions to service_role;

alter table public.outreach_send_log enable row level security;
revoke all on table public.outreach_send_log from public, anon, authenticated;
grant select, insert, update on table public.outreach_send_log to service_role;

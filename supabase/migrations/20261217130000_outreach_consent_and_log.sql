-- Proof of consent on every cold-email lead, and a log of every send.
--
-- The sender only picks leads with a consent basis, a source and a checked "no solicitation" notice. Leads already in
-- the table get none of these, so they can't be emailed until someone fills them in. That is on purpose.
-- outreach_leads exists in production only, so that part is skipped elsewhere. Only adds columns and one table.
-- Safe to run more than once.

do $$
begin
  if to_regclass('public.outreach_leads') is null then
    return;
  end if;
  alter table public.outreach_leads
    add column if not exists consent_basis text,
    add column if not exists consent_source text,
    add column if not exists consent_found_on date,
    add column if not exists relevance_note text,
    add column if not exists refusal_checked boolean not null default false;
  if not exists (select 1 from pg_constraint where conname = 'outreach_leads_consent_basis_check' and conrelid = 'public.outreach_leads'::regclass) then
    alter table public.outreach_leads add constraint outreach_leads_consent_basis_check
      check (consent_basis is null or consent_basis in ('express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address'));
  end if;
end
$$;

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

alter table public.outreach_send_log enable row level security;
revoke all on table public.outreach_send_log from public, anon, authenticated;
grant select, insert, update on table public.outreach_send_log to service_role;

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table if not exists public.growth_outreach_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.user_company_id() references public.companies(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 128),
  event_type text not null check (char_length(event_type) between 1 and 80),
  email_sha256 text not null check (email_sha256 ~ '^[0-9a-f]{64}$'),
  source text not null check (source in ('seo_calculator', 'comparison_page', 'outbound_list', 'referral', 'reply', 'billing')),
  source_reference text not null check (char_length(source_reference) between 1 and 300),
  consent_recorded_at timestamptz,
  consent_source text check (consent_source is null or char_length(consent_source) between 1 and 120),
  consent_evidence_sha256 text check (consent_evidence_sha256 is null or consent_evidence_sha256 ~ '^[0-9a-f]{64}$'),
  stage text not null check (stage in ('captured', 'qualified', 'sequence_active', 'replied', 'trial_started', 'converted', 'unsubscribed')),
  status text not null default 'pending_review' check (status in ('pending_review', 'suppressed', 'not_eligible')),
  created_at timestamptz not null default now(),
  unique (company_id, idempotency_key)
);

create index if not exists growth_outreach_events_company_idx
  on public.growth_outreach_events(company_id, created_at desc);

alter table public.growth_outreach_events enable row level security;
revoke all on public.growth_outreach_events from anon, authenticated;
grant select, insert on public.growth_outreach_events to authenticated;
grant all on public.growth_outreach_events to service_role;

drop policy if exists growth_outreach_events_select on public.growth_outreach_events;
create policy growth_outreach_events_select on public.growth_outreach_events for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);

drop policy if exists growth_outreach_events_insert on public.growth_outreach_events;
create policy growth_outreach_events_insert on public.growth_outreach_events for insert to authenticated
  with check (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
    and created_by = auth.uid()
  );

notify pgrst, 'reload schema';

commit;

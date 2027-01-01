-- Where each new company came from: the link tags and referring site of its first visit, and its own answer to
-- "How did you hear about us?". One new table. Changes and removes nothing that exists.
begin;

create table if not exists public.company_signup_sources (
  company_id uuid primary key references public.companies(id) on delete cascade,
  attribution jsonb not null default '{}'::jsonb check (jsonb_typeof(attribution) = 'object' and octet_length(attribution::text) <= 4000),
  heard_from text check (heard_from ~ '^[a-z_]{2,40}$'),
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

-- Ours, not the contractors': no policy and no grant, so only server code with the service role can read or write it
alter table public.company_signup_sources enable row level security;
revoke all on public.company_signup_sources from public, anon, authenticated;
grant select, insert, update on public.company_signup_sources to service_role;

notify pgrst, 'reload schema';

commit;

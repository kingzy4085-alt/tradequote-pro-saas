alter table public.companies
  alter column trial_ends_at set default (now() + interval '7 days');
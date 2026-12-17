-- Calculator leads keep where they came from and what the person agreed to in leads.data.
-- Production already has this column, so there it changes nothing; a fresh database needs it.
alter table public.leads add column if not exists data jsonb;

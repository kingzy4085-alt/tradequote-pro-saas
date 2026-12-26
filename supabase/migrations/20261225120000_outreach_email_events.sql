-- outreach_email_events: what Brevo's webhook reported about each email (delivered, opened, clicked, bounced,
-- unsubscribed, complained) plus replies from an inbound relay. Written only by app/api/email/brevo-webhook
-- (lib/brevo-events.ts); read by supabase/queries/utm_campaign_scoreboard.sql.
--
-- Additive only: one new table and its indexes. It reads and changes no other table, drops nothing, and is safe
-- to run more than once. Until it is applied the webhook answers 503, and Brevo does not retry a 5xx, so apply
-- this before pointing Brevo at the webhook: in that order nothing is lost.
--
-- Server-only, like the other outreach tables: row level security is on with no policies, and the client
-- roles (anon, authenticated) get nothing. The service role reads and writes.
--
-- No foreign keys on purpose: an engagement record has to survive its lead being deleted, and the webhook must
-- be able to store events for sends the engine didn't make (smoke tests).

create table if not exists public.outreach_email_events (
  id uuid primary key default gen_random_uuid(),
  -- sha256 of what Brevo sent (event, message id, address, time, link path): a retried delivery is one row
  event_key text not null unique check (event_key ~ '^[0-9a-f]{64}$'),
  event text not null check (event in ('delivered', 'opened', 'clicked', 'bounced', 'unsubscribed', 'complained', 'replied')),
  -- Brevo's own name for it (unique_opened, proxy_open, hard_bounce, ...)
  raw_event text not null check (char_length(raw_event) between 1 and 40),
  bounce_type text check (bounce_type is null or bounce_type in ('hard', 'soft', 'blocked', 'invalid')),
  -- Apple Mail Privacy Protection and similar: an open by a proxy, not a person
  proxy_open boolean not null default false,
  -- Seed and smoke-test sends: stored, never counted on the scoreboard
  is_test boolean not null default false,
  email text,
  lead_id uuid,
  provider_message_id text,
  utm_campaign text,
  -- The subject/copy variant (docs/launch-packet.md calls it variant_id: email_a_v1, ...)
  utm_content text,
  -- The creative that went out (launch packet Asset ID, e.g. si-a-01), from the X-Mailin-custom header
  asset_id text,
  tags text[] not null default '{}',
  -- host + path of a clicked link; never its query string
  link_path text,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);

-- asset_id came after the first draft of this file; a table made from that draft gets it here.
alter table public.outreach_email_events add column if not exists asset_id text;

create index if not exists outreach_email_events_occurred_idx on public.outreach_email_events (occurred_at);
create index if not exists outreach_email_events_message_idx on public.outreach_email_events (provider_message_id);
create index if not exists outreach_email_events_campaign_idx on public.outreach_email_events (utm_campaign, event, occurred_at);
create index if not exists outreach_email_events_lead_idx on public.outreach_email_events (lead_id);

alter table public.outreach_email_events enable row level security;
revoke all on table public.outreach_email_events from public, anon, authenticated;
grant select, insert, update on table public.outreach_email_events to service_role;

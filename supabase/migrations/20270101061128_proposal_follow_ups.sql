-- Day 2 and day 5 reminders for a proposal the client was emailed and has not answered.
-- Adds one company setting, two tables and one function. Changes and removes nothing that exists.
-- Only proposals emailed after this is live get a row, so no older proposal is ever reminded.
begin;

-- On for everybody; an admin turns it off under Settings > Company
alter table public.companies add column if not exists proposal_reminders boolean not null default true;
grant select (proposal_reminders), update (proposal_reminders) on public.companies to authenticated;

-- One row per link that was emailed. The link itself is never stored: link_seed is useless without the server's
-- secret, and only the scheduled job reads it.
create table if not exists public.proposal_follow_ups (
  share_id uuid primary key references public.proposal_shares(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  proposal_id uuid not null references public.proposals(id) on delete cascade,
  recipient text not null check (recipient = lower(btrim(recipient)) and char_length(recipient) between 3 and 320),
  reply_to text check (char_length(reply_to) between 3 and 320),
  link_seed text not null check (link_seed ~ '^[A-Za-z0-9_-]{43}$'),
  started_at timestamptz not null default now(),
  paused_at timestamptz,
  stopped_reason text check (stopped_reason in ('opted_out', 'do_not_email', 'no_link')),
  day2_claimed_at timestamptz,
  day2_outcome text check (day2_outcome in ('sent', 'refused', 'uncertain')),
  day5_claimed_at timestamptz,
  day5_outcome text check (day5_outcome in ('sent', 'refused', 'uncertain'))
);
create index if not exists proposal_follow_ups_started_idx on public.proposal_follow_ups (started_at);
create index if not exists proposal_follow_ups_proposal_idx on public.proposal_follow_ups (proposal_id, started_at desc);
create index if not exists proposal_follow_ups_company_idx on public.proposal_follow_ups (company_id);

alter table public.proposal_follow_ups enable row level security;
drop policy if exists proposal_follow_ups_select on public.proposal_follow_ups;
create policy proposal_follow_ups_select on public.proposal_follow_ups for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);
-- Pausing is the only change a person can make; the column grant below holds it to that
drop policy if exists proposal_follow_ups_update on public.proposal_follow_ups;
create policy proposal_follow_ups_update on public.proposal_follow_ups for update to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
  with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write());
revoke all on public.proposal_follow_ups from public, anon, authenticated;
grant select (share_id, company_id, proposal_id, recipient, reply_to, started_at, paused_at, stopped_reason, day2_claimed_at, day2_outcome, day5_claimed_at, day5_outcome)
  on public.proposal_follow_ups to authenticated;
grant update (paused_at) on public.proposal_follow_ups to authenticated;
grant select, insert, update, delete on public.proposal_follow_ups to service_role;

-- A client who pressed "Stop reminders", for that one contractor only
create table if not exists public.proposal_reminder_opt_outs (
  company_id uuid not null references public.companies(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 320),
  created_at timestamptz not null default now(),
  primary key (company_id, email)
);
alter table public.proposal_reminder_opt_outs enable row level security;
revoke all on public.proposal_reminder_opt_outs from public, anon, authenticated;
grant select, insert, update, delete on public.proposal_reminder_opt_outs to service_role;

-- Called right after the proposal email went out, by the person who sent it. Same checks as create_proposal_share.
-- A pause carries over when the proposal is emailed again, and so does a client's "Stop reminders".
create or replace function public.start_proposal_follow_up(p_token_hash text, p_recipient text, p_link_seed text, p_reply_to text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_share public.proposal_shares%rowtype;
begin
  if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
    raise exception 'You do not have permission to share this proposal.' using errcode = '42501';
  end if;
  select * into v_share from public.proposal_shares s
   where s.token_hash = p_token_hash and s.company_id = public.user_company_id()
     and s.revoked_at is null and s.decided_at is null and s.expires_at > now() and s.proposal_id is not null;
  if not found then
    raise exception 'Link not found' using errcode = 'P0002';
  end if;
  insert into public.proposal_follow_ups (share_id, company_id, proposal_id, recipient, reply_to, link_seed, paused_at, stopped_reason)
  values (v_share.id, v_share.company_id, v_share.proposal_id, lower(btrim(p_recipient)), nullif(btrim(p_reply_to), ''), p_link_seed,
    (select f.paused_at from public.proposal_follow_ups f where f.proposal_id = v_share.proposal_id order by f.started_at desc limit 1),
    case when exists (select 1 from public.proposal_reminder_opt_outs o where o.company_id = v_share.company_id and o.email = lower(btrim(p_recipient))) then 'opted_out' end)
  on conflict (share_id) do nothing;
end $$;
revoke execute on function public.start_proposal_follow_up(text, text, text, text) from public, anon;
grant execute on function public.start_proposal_follow_up(text, text, text, text) to authenticated;

notify pgrst, 'reload schema';

commit;

-- NOT APPLIED TO PRODUCTION. Parked migration bundle, Lane N (2026-12-20).
-- Apply only after Kyle's explicit approval for this file. See docs/db-parked-migrations.md
-- for apply order, pre-apply checks (including the portal_view shape check) and rollback.
--
-- Proposal portal dates in the company's own time zone, not UTC. Supabase's clock is
-- UTC, already tomorrow by a Regina evening, and two portal dates used it:
--   1. create_proposal_share set the link to expire at (valid_until + 1)::timestamptz,
--      midnight UTC, so a Saskatchewan client's link died at 6pm on the last day the
--      prices were valid instead of at the end of that local day.
--   2. portal_view reported the proposal's created_on as created_at::date, the UTC
--      date, so an evening proposal showed tomorrow's date to the client.
-- Both now go through company_time_zone(province) / alert_local_date, the same helpers
-- the automation uses (20261104000210, matching lib/provinces.ts). Existing links keep
-- the expiry they were issued with; only new links get the local end-of-day.
-- Safe to run more than once.

do $$
begin
  if to_regprocedure('public.company_time_zone(text)') is null
     or to_regprocedure('public.alert_local_date(timestamptz, text)') is null then
    raise exception 'public.company_time_zone / public.alert_local_date do not exist: apply the automation migration (20261104000210) before the portal local-date fix. Refusing to install functions that would fail at runtime.';
  end if;
  if to_regprocedure('public.create_proposal_share(uuid, text)') is null
     or to_regprocedure('public.portal_view(text)') is null then
    raise exception 'The proposal portal functions do not exist: apply the client-portal migrations before the portal local-date fix.';
  end if;
end $$;

-- Same function as 20261113000115_restore_client_portal.sql, with the expiry computed
-- at the end of valid_until in the company's province instead of midnight UTC.
create or replace function public.create_proposal_share(p_proposal uuid, p_token_hash text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_proposal public.proposals%rowtype;
  v_province text;
  v_expires timestamptz;
begin
  if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
    raise exception 'You do not have permission to share this proposal.' using errcode = '42501';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid link.' using errcode = '22023';
  end if;
  select * into v_proposal from public.proposals p where p.id = p_proposal and p.company_id = public.user_company_id() for update;
  if not found then
    raise exception 'Proposal not found' using errcode = 'P0002';
  end if;
  if v_proposal.status <> 'Sent' then
    raise exception 'Set the proposal to Sent before sharing it with the client.' using errcode = 'P0001';
  end if;
  select c.province into v_province from public.companies c where c.id = v_proposal.company_id;
  -- Good until the end of the day its prices are, in the company's own time zone,
  -- or 30 days when no date is set
  v_expires := coalesce(
    ((v_proposal.valid_until + 1)::timestamp at time zone public.company_time_zone(v_province)),
    now() + interval '30 days');
  if v_expires <= now() then
    raise exception 'The prices on this proposal have expired. Change "Prices valid until" before sharing it.' using errcode = 'P0001';
  end if;
  update public.proposal_shares set revoked_at = now() where proposal_id = p_proposal and revoked_at is null and decided_at is null;
  insert into public.proposal_shares (company_id, proposal_id, token_hash, created_by, expires_at)
  values (v_proposal.company_id, p_proposal, p_token_hash, auth.uid(), v_expires);
  return v_expires;
end $$;
revoke execute on function public.create_proposal_share(uuid, text) from public, anon;
grant execute on function public.create_proposal_share(uuid, text) to authenticated;

-- The portal read functions are patched in place rather than replaced wholesale:
-- production's copies have diverged from the repo's (20261124070000 / 20261124070500),
-- so only the one UTC-date expression is rewritten, and only when it is found exactly
-- in one of the known shapes. Already patched is a no-op; anything else refuses, so an
-- unverified function shape is never silently rewritten.
--
-- Known shapes:
--   repo        portal_view(text) reads the proposal as a row:   v_proposal.created_at::date
--   production  portal_view(text) reads proposal_headers as jsonb and hands links made
--               from proposals to portal_view_legacy(text), which has the row shape.
--               production also has create_proposal_header_share(uuid, text), with the
--               same midnight-UTC expiry as the old create_proposal_share.
create or replace function pg_temp.portal_local_date_patch(
  p_function text, p_shapes text[][], p_required boolean
) returns void language plpgsql as $$
declare
  v_definition text;
  v_shape text[];
  i int;
begin
  select pg_get_functiondef(to_regprocedure(p_function)) into v_definition;
  if v_definition is null then
    if p_required then
      raise exception '% was not found.', p_function;
    end if;
    return;
  end if;
  -- Already patched (second run) in any known shape: nothing to do
  for i in 1 .. array_length(p_shapes, 1) loop
    if position(p_shapes[i][2] in v_definition) > 0 then
      return;
    end if;
  end loop;
  for i in 1 .. array_length(p_shapes, 1) loop
    if position(p_shapes[i][1] in v_definition) > 0 then
      if position(p_shapes[i][3] in v_definition) = 0 then
        raise exception '% has no % to take the province from; refusing an unverified rewrite.', p_function, p_shapes[i][3];
      end if;
      execute replace(v_definition, p_shapes[i][1], p_shapes[i][2]);
      return;
    end if;
  end loop;
  raise exception 'No known UTC date expression was found in %; refusing an unverified rewrite. Inspect pg_get_functiondef(''%'') before applying.', p_function, p_function;
end $$;

do $$
begin
  -- created_on: the day the proposal was made, in the company's own time zone
  perform pg_temp.portal_local_date_patch('public.portal_view(text)', array[
    array['v_proposal.created_at::date',
          'public.alert_local_date(v_proposal.created_at, public.company_time_zone(v_company.province))',
          'v_company'],
    array['coalesce(v_proposal->>''created_at'', now()::text)::timestamptz::date',
          'public.alert_local_date(coalesce(v_proposal->>''created_at'', now()::text)::timestamptz, public.company_time_zone(v_company->>''province''))',
          'v_company']
  ], true);
  -- Production only: links made from proposals are read here
  perform pg_temp.portal_local_date_patch('public.portal_view_legacy(text)', array[
    array['v_proposal.created_at::date',
          'public.alert_local_date(v_proposal.created_at, public.company_time_zone(v_company.province))',
          'v_company']
  ], false);
  -- Production only: the same end-of-local-day expiry as create_proposal_share above
  perform pg_temp.portal_local_date_patch('public.create_proposal_header_share(uuid, text)', array[
    array['coalesce(((v_proposal->>''valid_until'')::date + 1)::timestamptz,',
          'coalesce((((v_proposal->>''valid_until'')::date + 1)::timestamp at time zone public.company_time_zone((select c.province from public.companies c where c.id = v_company_id))),',
          'v_company_id']
  ], false);
end $$;

-- Server only, as before: a visitor's request reaches this through the app, never directly
revoke execute on function public.portal_view(text) from public, anon, authenticated;
grant execute on function public.portal_view(text) to service_role;

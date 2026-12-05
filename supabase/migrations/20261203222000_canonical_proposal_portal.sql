begin;

do $migration$
begin
  if to_regclass('public.proposal_headers') is not null
     and to_regclass('public.proposal_lines') is not null
     and to_regclass('public.proposal_shares') is not null then
    alter table public.proposal_shares alter column proposal_id drop not null;
    alter table public.proposal_shares
      add column if not exists proposal_header_id uuid references public.proposal_headers(id) on delete cascade;

    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.proposal_shares'::regclass
        and conname = 'proposal_shares_one_proposal_target'
    ) then
      alter table public.proposal_shares
        add constraint proposal_shares_one_proposal_target
        check ((proposal_id is not null) <> (proposal_header_id is not null));
    end if;

    create index if not exists proposal_shares_header_idx
      on public.proposal_shares(proposal_header_id, created_at desc)
      where proposal_header_id is not null;

    execute $function$
      create or replace function public.create_proposal_header_share(p_proposal uuid, p_token_hash text)
      returns timestamptz
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        v_proposal jsonb;
        v_company_id uuid;
        v_expires timestamptz;
      begin
        if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
          raise exception 'You do not have permission to share this proposal.' using errcode = '42501';
        end if;
        if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
          raise exception 'Invalid link.' using errcode = '22023';
        end if;

        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = public.user_company_id() for update'
          into v_proposal using p_proposal;
        if v_proposal is null then
          raise exception 'Proposal not found' using errcode = 'P0002';
        end if;
        if lower(coalesce(v_proposal->>'status', '')) <> 'pending' then
          raise exception 'Set the proposal to Sent before sharing it with the client.' using errcode = 'P0001';
        end if;

        v_company_id := (v_proposal->>'company_id')::uuid;
        v_expires := coalesce(((v_proposal->>'valid_until')::date + 1)::timestamptz, now() + interval '30 days');
        if v_expires <= now() then
          raise exception 'The prices on this proposal have expired. Change "Prices valid until" before sharing it.' using errcode = 'P0001';
        end if;

        update public.proposal_shares
        set revoked_at = now()
        where proposal_header_id = p_proposal and revoked_at is null and decided_at is null;
        insert into public.proposal_shares(company_id, proposal_id, proposal_header_id, token_hash, created_by, expires_at)
        values (v_company_id, null, p_proposal, p_token_hash, auth.uid(), v_expires);
        return v_expires;
      end
      $body$
    $function$;

    execute $function$
      create or replace function public.revoke_proposal_header_share(p_proposal uuid)
      returns integer
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        v_count integer;
      begin
        if auth.uid() is null or public.user_rank() < 3 or not public.company_can_write() then
          raise exception 'You do not have permission to change this proposal.' using errcode = '42501';
        end if;
        update public.proposal_shares
        set revoked_at = now()
        where proposal_header_id = p_proposal
          and company_id = public.user_company_id()
          and revoked_at is null
          and decided_at is null;
        get diagnostics v_count = row_count;
        return v_count;
      end
      $body$
    $function$;

    execute 'revoke all on function public.create_proposal_header_share(uuid, text) from public, anon';
    execute 'grant execute on function public.create_proposal_header_share(uuid, text) to authenticated, service_role';
    execute 'revoke all on function public.revoke_proposal_header_share(uuid) from public, anon';
    execute 'grant execute on function public.revoke_proposal_header_share(uuid) to authenticated, service_role';

    if to_regprocedure('public.portal_view(text)') is not null
       and to_regprocedure('public.portal_view_legacy(text)') is null then
      alter function public.portal_view(text) rename to portal_view_legacy;
    end if;
    if to_regprocedure('public.portal_decide(text,text,text,text,text,text,text)') is not null
       and to_regprocedure('public.portal_decide_legacy(text,text,text,text,text,text,text)') is null then
      alter function public.portal_decide(text,text,text,text,text,text,text) rename to portal_decide_legacy;
    end if;
    if to_regprocedure('public.portal_notice(text)') is not null
       and to_regprocedure('public.portal_notice_legacy(text)') is null then
      alter function public.portal_notice(text) rename to portal_notice_legacy;
    end if;

    execute $function$
      create or replace function public.portal_view(p_token_hash text)
      returns jsonb
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        v_share public.proposal_shares%rowtype;
        v_proposal jsonb;
        v_customer jsonb;
        v_company jsonb;
        v_status text;
        v_state text;
        v_lines jsonb;
        v_client_name text;
        v_client_address text;
      begin
        if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
        select s.* into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
        if not found then return null; end if;

        if v_share.proposal_header_id is null then
          return public.portal_view_legacy(p_token_hash);
        end if;

        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = $2'
          into v_proposal using v_share.proposal_header_id, v_share.company_id;
        if v_proposal is null then return null; end if;
        execute 'select to_jsonb(c) from public.companies c where c.id = $1'
          into v_company using v_share.company_id;
        if v_company is null then return null; end if;

        if to_regclass('public.customers') is not null and nullif(v_proposal->>'customer_id', '') is not null then
          execute 'select to_jsonb(c) from public.customers c where c.id = $1 and c.company_id = $2'
            into v_customer using (v_proposal->>'customer_id')::uuid, v_share.company_id;
        end if;
        v_client_name := coalesce(v_proposal->>'client_name', v_customer->>'name');
        v_client_address := coalesce(v_proposal->>'client_address', v_customer->>'address');
        v_status := case lower(coalesce(v_proposal->>'status', ''))
          when 'pending' then 'Sent'
          when 'accepted' then 'Accepted'
          when 'declined' then 'Declined'
          else coalesce(v_proposal->>'status', '')
        end;
        v_state := public.proposal_share_state(v_share, v_status);

        if v_state = 'closed' then
          return jsonb_build_object('state', 'closed', 'company', jsonb_build_object(
            'name', v_company->>'name', 'phone', v_company->>'phone', 'email', v_company->>'email'));
        end if;
        if v_share.first_viewed_at is null then
          update public.proposal_shares set first_viewed_at = now() where id = v_share.id;
        end if;

        select coalesce(jsonb_agg(jsonb_build_object(
          'description', l.description,
          'quantity', l.quantity,
          'unit', l.unit,
          'amount', l.total
        ) order by l.position), '[]'::jsonb)
        into v_lines
        from public.proposal_lines l
        where l.proposal_id = v_share.proposal_header_id
          and l.company_id = v_share.company_id
          and (
            not coalesce((to_jsonb(l)->>'is_optional')::boolean, false)
            or coalesce((to_jsonb(l)->>'selected')::boolean, false)
          );

        return jsonb_build_object(
          'state', v_state,
          'company', jsonb_build_object(
            'name', v_company->>'name',
            'contact', v_company->>'contact',
            'phone', v_company->>'phone',
            'email', v_company->>'email',
            'address', v_company->>'address',
            'tax_number', v_company->>'tax_number'),
          'proposal', jsonb_build_object(
            'title', v_proposal->>'title',
            'client_name', v_client_name,
            'client_address', v_client_address,
            'scope_of_work', coalesce(v_proposal->>'scope', v_proposal->>'scope_of_work'),
            'terms', coalesce(nullif(v_proposal->>'terms', ''), v_company->>'default_terms'),
            'total_amount', nullif(v_proposal->>'total', '')::numeric,
            'valid_until', v_proposal->>'valid_until',
            'created_on', coalesce(v_proposal->>'created_at', now()::text)::timestamptz::date),
          'lines', v_lines,
          'totals', jsonb_build_object(
            'subtotal', nullif(v_proposal->>'subtotal', '')::numeric,
            'tax_percentage', coalesce(nullif(v_proposal->>'tax_pct', '')::numeric, 0)
              + coalesce(nullif(v_proposal->>'tax2_pct', '')::numeric, 0),
            'tax', nullif(v_proposal->>'tax', '')::numeric,
            'total', nullif(v_proposal->>'total', '')::numeric),
          'expires_at', v_share.expires_at,
          'decided_at', v_share.decided_at,
          'signer_name', v_share.signer_name);
      end
      $body$
    $function$;

    execute $function$
      create or replace function public.portal_decide(
        p_token_hash text, p_decision text, p_name text, p_signature text,
        p_reason text, p_ip text, p_agent text
      ) returns text
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        v_share public.proposal_shares%rowtype;
        v_status text;
        v_name text := btrim(coalesce(p_name, ''));
      begin
        if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
          raise exception 'This link is not valid.' using errcode = 'P0002';
        end if;
        if p_decision is null or p_decision not in ('accepted', 'declined') then
          raise exception 'Choose accept or decline.' using errcode = '22023';
        end if;
        select * into v_share from public.proposal_shares s where s.token_hash = p_token_hash for update;
        if not found then raise exception 'This link is not valid.' using errcode = 'P0002'; end if;
        if v_share.proposal_header_id is null then
          return public.portal_decide_legacy(p_token_hash, p_decision, p_name, p_signature, p_reason, p_ip, p_agent);
        end if;

        execute 'select lower(p.status) from public.proposal_headers p where p.id = $1 and p.company_id = $2 for update'
          into v_status using v_share.proposal_header_id, v_share.company_id;
        if v_status is null then raise exception 'This link is not valid.' using errcode = 'P0002'; end if;
        if v_share.decision is not null then
          raise exception 'This proposal has already been answered.' using errcode = 'P0001';
        end if;
        if public.proposal_share_state(v_share, case v_status when 'pending' then 'Sent' else initcap(v_status) end) <> 'open' then
          raise exception 'This link is no longer open. Contact the company for a new one.' using errcode = 'P0001';
        end if;
        if p_decision = 'accepted' then
          if char_length(v_name) not between 1 and 200 then
            raise exception 'Enter the name of the person signing.' using errcode = '22023';
          end if;
          if p_signature is null or char_length(p_signature) > 300000 or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then
            raise exception 'Draw a signature first.' using errcode = '22023';
          end if;
        elsif char_length(v_name) > 200 or char_length(coalesce(p_reason, '')) > 2000 then
          raise exception 'That is too long.' using errcode = '22023';
        end if;

        execute 'update public.proposal_headers set status = $1 where id = $2 and company_id = $3'
          using case p_decision when 'accepted' then 'accepted' else 'declined' end,
            v_share.proposal_header_id, v_share.company_id;
        update public.proposal_shares set
          decided_at = now(),
          decision = p_decision,
          signer_name = nullif(v_name, ''),
          signature = case when p_decision = 'accepted' then p_signature end,
          decline_reason = case when p_decision = 'declined' then nullif(btrim(coalesce(p_reason, '')), '') end,
          decided_ip = left(p_ip, 100),
          decided_agent = left(p_agent, 500)
        where id = v_share.id;
        return p_decision;
      end
      $body$
    $function$;

    execute $function$
      create or replace function public.portal_notice(p_token_hash text)
      returns jsonb
      language plpgsql
      stable
      security definer
      set search_path = ''
      as $body$
      declare
        v_share public.proposal_shares%rowtype;
        v_proposal jsonb;
        v_company jsonb;
        v_customer jsonb;
        v_address text;
      begin
        select s.* into v_share from public.proposal_shares s where s.token_hash = p_token_hash;
        if not found or v_share.decision is null then return null; end if;
        if v_share.proposal_header_id is null then
          return public.portal_notice_legacy(p_token_hash);
        end if;
        execute 'select to_jsonb(p) from public.proposal_headers p where p.id = $1 and p.company_id = $2'
          into v_proposal using v_share.proposal_header_id, v_share.company_id;
        execute 'select to_jsonb(c) from public.companies c where c.id = $1'
          into v_company using v_share.company_id;
        if to_regclass('public.customers') is not null and nullif(v_proposal->>'customer_id', '') is not null then
          execute 'select to_jsonb(c) from public.customers c where c.id = $1 and c.company_id = $2'
            into v_customer using (v_proposal->>'customer_id')::uuid, v_share.company_id;
        end if;
        v_address := coalesce(nullif(btrim(v_company->>'email'), ''), (
          select u.email from public.company_users u
          where u.company_id = v_share.company_id and u.role = 'owner' and nullif(btrim(u.email), '') is not null
          order by u.created_at, u.user_id limit 1));
        if v_address is not null and exists (
          select 1 from public.email_unsubscribes e where e.email = lower(v_address) and e.scope = 'alerts'
        ) then v_address := null; end if;
        return jsonb_build_object(
          'to', v_address,
          'company', v_company->>'name',
          'proposal_id', v_share.proposal_header_id,
          'title', v_proposal->>'title',
          'client_name', coalesce(v_proposal->>'client_name', v_customer->>'name'),
          'total_amount', nullif(v_proposal->>'total', '')::numeric,
          'decision', v_share.decision,
          'signer_name', v_share.signer_name,
          'decline_reason', v_share.decline_reason);
      end
      $body$
    $function$;

    execute 'revoke all on function public.portal_view(text) from public, anon, authenticated';
    execute 'grant execute on function public.portal_view(text) to service_role';
    execute 'revoke all on function public.portal_decide(text,text,text,text,text,text,text) from public, anon, authenticated';
    execute 'grant execute on function public.portal_decide(text,text,text,text,text,text,text) to service_role';
    execute 'revoke all on function public.portal_notice(text) from public, anon, authenticated';
    execute 'grant execute on function public.portal_notice(text) to service_role';
  end if;
end
$migration$;

commit;

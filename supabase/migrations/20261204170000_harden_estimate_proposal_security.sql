begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local search_path = '';

alter table public.estimates enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_shares enable row level security;

drop policy if exists estimates_all_auth on public.estimates;
drop policy if exists company_select on public.estimates;
drop policy if exists company_insert on public.estimates;
drop policy if exists company_update on public.estimates;
drop policy if exists company_delete on public.estimates;
drop policy if exists estimates_select on public.estimates;
drop policy if exists estimates_insert on public.estimates;
drop policy if exists estimates_update on public.estimates;
drop policy if exists estimates_delete on public.estimates;
drop policy if exists estimates_company_select on public.estimates;
drop policy if exists estimates_company_insert on public.estimates;
drop policy if exists estimates_company_update on public.estimates;
drop policy if exists estimates_company_delete on public.estimates;

create policy estimates_select on public.estimates for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);
create policy estimates_insert on public.estimates for insert to authenticated
  with check (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  );
create policy estimates_update on public.estimates for update to authenticated
  using (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  )
  with check (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  );
create policy estimates_delete on public.estimates for delete to authenticated
  using (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  );

drop policy if exists proposals_all_auth on public.proposals;
drop policy if exists company_select on public.proposals;
drop policy if exists company_insert on public.proposals;
drop policy if exists company_update on public.proposals;
drop policy if exists company_delete on public.proposals;
drop policy if exists proposals_select on public.proposals;
drop policy if exists proposals_insert on public.proposals;
drop policy if exists proposals_update on public.proposals;
drop policy if exists proposals_delete on public.proposals;
drop policy if exists proposals_company_select on public.proposals;
drop policy if exists proposals_company_insert on public.proposals;
drop policy if exists proposals_company_update on public.proposals;
drop policy if exists proposals_company_delete on public.proposals;

create policy proposals_select on public.proposals for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);
create policy proposals_insert on public.proposals for insert to authenticated
  with check (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  );
create policy proposals_update on public.proposals for update to authenticated
  using (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  )
  with check (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  );
create policy proposals_delete on public.proposals for delete to authenticated
  using (
    company_id = public.user_company_id()
    and public.user_rank() >= 3
    and public.company_can_write()
  );

do $canonical_policies$
begin
  if to_regclass('public.estimate_headers') is not null then
    execute 'alter table public.estimate_headers enable row level security';
    execute 'drop policy if exists v1_office on public.estimate_headers';
    execute 'drop policy if exists estimate_headers_select on public.estimate_headers';
    execute 'drop policy if exists estimate_headers_insert on public.estimate_headers';
    execute 'drop policy if exists estimate_headers_update on public.estimate_headers';
    execute 'drop policy if exists estimate_headers_delete on public.estimate_headers';
    execute $policy$create policy estimate_headers_select on public.estimate_headers for select to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3)$policy$;
    execute $policy$create policy estimate_headers_insert on public.estimate_headers for insert to authenticated
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy estimate_headers_update on public.estimate_headers for update to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy estimate_headers_delete on public.estimate_headers for delete to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
  end if;

  if to_regclass('public.estimate_lines') is not null then
    execute 'alter table public.estimate_lines enable row level security';
    execute 'drop policy if exists v1_office on public.estimate_lines';
    execute 'drop policy if exists estimate_lines_select on public.estimate_lines';
    execute 'drop policy if exists estimate_lines_insert on public.estimate_lines';
    execute 'drop policy if exists estimate_lines_update on public.estimate_lines';
    execute 'drop policy if exists estimate_lines_delete on public.estimate_lines';
    execute $policy$create policy estimate_lines_select on public.estimate_lines for select to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3)$policy$;
    execute $policy$create policy estimate_lines_insert on public.estimate_lines for insert to authenticated
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy estimate_lines_update on public.estimate_lines for update to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy estimate_lines_delete on public.estimate_lines for delete to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
  end if;

  if to_regclass('public.proposal_headers') is not null then
    execute 'alter table public.proposal_headers enable row level security';
    execute 'drop policy if exists v1_office on public.proposal_headers';
    execute 'drop policy if exists v1_client_proposals on public.proposal_headers';
    execute 'drop policy if exists proposal_headers_select on public.proposal_headers';
    execute 'drop policy if exists proposal_headers_insert on public.proposal_headers';
    execute 'drop policy if exists proposal_headers_update on public.proposal_headers';
    execute 'drop policy if exists proposal_headers_delete on public.proposal_headers';
    execute 'drop policy if exists proposal_headers_office_select on public.proposal_headers';
    execute 'drop policy if exists proposal_headers_client_select on public.proposal_headers';
    execute $policy$create policy proposal_headers_office_select on public.proposal_headers for select to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3)$policy$;
    execute $policy$create policy proposal_headers_client_select on public.proposal_headers for select to authenticated
      using (
        company_id = public.current_company_id()
        and public.has_company_role(array['client']::text[])
        and customer_id = public.current_customer_id()
        and status = any(array['sent', 'accepted', 'declined', 'expired']::text[])
      )$policy$;
    execute $policy$create policy proposal_headers_insert on public.proposal_headers for insert to authenticated
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy proposal_headers_update on public.proposal_headers for update to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy proposal_headers_delete on public.proposal_headers for delete to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
  end if;

  if to_regclass('public.proposal_lines') is not null then
    execute 'alter table public.proposal_lines enable row level security';
    execute 'drop policy if exists v1_office on public.proposal_lines';
    execute 'drop policy if exists proposal_lines_select on public.proposal_lines';
    execute 'drop policy if exists proposal_lines_insert on public.proposal_lines';
    execute 'drop policy if exists proposal_lines_update on public.proposal_lines';
    execute 'drop policy if exists proposal_lines_delete on public.proposal_lines';
    execute $policy$create policy proposal_lines_select on public.proposal_lines for select to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3)$policy$;
    execute $policy$create policy proposal_lines_insert on public.proposal_lines for insert to authenticated
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy proposal_lines_update on public.proposal_lines for update to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())
      with check (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
    execute $policy$create policy proposal_lines_delete on public.proposal_lines for delete to authenticated
      using (company_id = public.user_company_id() and public.user_rank() >= 3 and public.company_can_write())$policy$;
  end if;
end
$canonical_policies$;

drop policy if exists proposal_shares_all_auth on public.proposal_shares;
drop policy if exists proposal_shares_select on public.proposal_shares;
create policy proposal_shares_select on public.proposal_shares for select to authenticated
  using (company_id = public.user_company_id() and public.user_rank() >= 3);

revoke all on table public.proposal_shares from public, anon, authenticated;
grant select on table public.proposal_shares to authenticated;
grant all on table public.proposal_shares to service_role;

do $migration$
declare
  v_function record;
begin
  for v_function in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any(array[
        'add_assembly_to_estimate',
        'client_decide_proposal',
        'create_proposal_header_share',
        'create_estimate_for_customer',
        'create_estimate_from_template',
        'create_project_from_proposal',
        'create_proposal_from_estimate',
        'create_proposal_share',
        'duplicate_estimate',
        'estimate_needs_approval',
        'estimate_totals',
        'portal_decide',
        'portal_notice',
        'portal_view',
        'reprice_estimate',
        'request_estimate_approval',
        'review_estimate_approval',
        'revoke_proposal_share',
        'revoke_proposal_header_share',
        'save_estimate_as_template',
        'save_estimate',
        'save_estimate_items',
        'set_proposal_status'
      ])
  loop
    execute format('revoke execute on function %s from public, anon', v_function.signature);
  end loop;

  execute 'revoke all on function public.portal_view(text) from public, anon, authenticated';
  execute 'grant execute on function public.portal_view(text) to service_role';
  execute 'revoke all on function public.portal_decide(text,text,text,text,text,text,text) from public, anon, authenticated';
  execute 'grant execute on function public.portal_decide(text,text,text,text,text,text,text) to service_role';
  execute 'revoke all on function public.portal_notice(text) from public, anon, authenticated';
  execute 'grant execute on function public.portal_notice(text) to service_role';

  for v_function in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.oid in (
        to_regprocedure('public.client_decide_proposal(uuid,boolean,text,text,text)'),
        to_regprocedure('public.create_project_from_proposal(uuid,date)'),
        to_regprocedure('public.create_proposal_from_estimate(uuid,text,integer)'),
        to_regprocedure('public.create_proposal_share(uuid,text)'),
        to_regprocedure('public.revoke_proposal_share(uuid)'),
        to_regprocedure('public.save_estimate(uuid,jsonb,jsonb)'),
        to_regprocedure('public.create_proposal_header_share(uuid,text)'),
        to_regprocedure('public.revoke_proposal_header_share(uuid)')
      )
  loop
    execute format('grant execute on function %s to authenticated, service_role', v_function.signature);
  end loop;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.proname = any(array[
        'client_decide_proposal',
        'create_proposal_header_share',
        'create_proposal_share',
        'portal_decide',
        'portal_notice',
        'portal_view',
        'revoke_proposal_header_share',
        'revoke_proposal_share'
      ])
      and not coalesce(p.proconfig, array[]::text[]) @> array['search_path=""']
  ) then
    raise exception 'Estimate/proposal SECURITY DEFINER functions must set an empty search_path';
  end if;

  if has_function_privilege('anon', 'public.portal_view(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.portal_view(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.portal_view(text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.portal_decide(text,text,text,text,text,text,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.portal_decide(text,text,text,text,text,text,text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.portal_decide(text,text,text,text,text,text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.portal_notice(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.portal_notice(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.portal_notice(text)', 'EXECUTE') then
    raise exception 'Token portal RPC grants must remain service_role-only';
  end if;

  if to_regprocedure('public.client_decide_proposal(uuid,boolean,text,text,text)') is not null
     and (
       not has_function_privilege('authenticated', 'public.client_decide_proposal(uuid,boolean,text,text,text)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.client_decide_proposal(uuid,boolean,text,text,text)', 'EXECUTE')
       or has_function_privilege('anon', 'public.client_decide_proposal(uuid,boolean,text,text,text)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role client-decision RPC grants are missing';
  end if;

  if to_regprocedure('public.create_proposal_from_estimate(uuid,text,integer)') is not null
     and (
       not has_function_privilege('authenticated', 'public.create_proposal_from_estimate(uuid,text,integer)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.create_proposal_from_estimate(uuid,text,integer)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role proposal conversion RPC grants are missing';
  end if;

  if to_regprocedure('public.create_proposal_share(uuid,text)') is not null
     and (
       not has_function_privilege('authenticated', 'public.create_proposal_share(uuid,text)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.create_proposal_share(uuid,text)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role legacy share RPC grants are missing';
  end if;

  if to_regprocedure('public.revoke_proposal_share(uuid)') is not null
     and (
       not has_function_privilege('authenticated', 'public.revoke_proposal_share(uuid)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.revoke_proposal_share(uuid)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role legacy revoke RPC grants are missing';
  end if;

  if to_regprocedure('public.save_estimate(uuid,jsonb,jsonb)') is not null
     and (
       not has_function_privilege('authenticated', 'public.save_estimate(uuid,jsonb,jsonb)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.save_estimate(uuid,jsonb,jsonb)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role canonical estimate RPC grants are missing';
  end if;

  if to_regprocedure('public.create_proposal_header_share(uuid,text)') is not null
     and (
       not has_function_privilege('authenticated', 'public.create_proposal_header_share(uuid,text)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.create_proposal_header_share(uuid,text)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role canonical share RPC grants are missing';
  end if;

  if to_regprocedure('public.revoke_proposal_header_share(uuid)') is not null
     and (
       not has_function_privilege('authenticated', 'public.revoke_proposal_header_share(uuid)', 'EXECUTE')
       or not has_function_privilege('service_role', 'public.revoke_proposal_header_share(uuid)', 'EXECUTE')
     ) then
    raise exception 'Required authenticated/service_role canonical revoke RPC grants are missing';
  end if;
end
$migration$;

notify pgrst, 'reload schema';

commit;
-- Forward-only security hardening for estimate/proposal RPCs & RLS policies (synced with production)
DROP POLICY IF EXISTS estimates_all_auth ON public.estimates;
DROP POLICY IF EXISTS proposals_all_auth ON public.proposals;
DROP POLICY IF EXISTS proposal_shares_all_auth ON public.proposal_shares;

DO $$
DECLARE
  fn_sig text;
  high_risk_fns text[] := ARRAY[
    'public.client_decide_proposal(uuid, boolean, text, text, text)',
    'public.portal_company()',
    'public.portal_company_name()',
    'public.portal_proposal_lines(uuid)',
    'public.recalc_proposal(uuid)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY high_risk_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon;', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', fn_sig);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  fn_sig text;
  legacy_array_fns text[] := ARRAY[
    'public.create_project_from_proposal(uuid[])',
    'public.create_proposal_from_estimate(uuid[])',
    'public.create_proposal_share(uuid[])',
    'public.portal_decide(uuid[])',
    'public.portal_notice(uuid[])',
    'public.portal_view(uuid[])',
    'public.revoke_proposal_share(uuid[])',
    'public.save_estimate_items(uuid[])'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY legacy_array_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon;', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', fn_sig);
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp;', fn_sig);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  fn_sig text;
  auth_mutation_fns text[] := ARRAY[
    'public.add_assembly_to_estimate(uuid, uuid, numeric, text)',
    'public.create_estimate_for_customer(uuid, text, text, numeric)',
    'public.create_estimate_from_template(uuid, uuid, text)',
    'public.duplicate_estimate(uuid)',
    'public.reprice_estimate(uuid)',
    'public.request_estimate_approval(uuid)',
    'public.review_estimate_approval(uuid, boolean, text)',
    'public.save_estimate_as_template(uuid, text)',
    'public.set_proposal_status(uuid, text)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY auth_mutation_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon;', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', fn_sig);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  fn_sig text;
  portal_token_fns text[] := ARRAY[
    'public.portal_view(text)',
    'public.portal_decide(text, text, text, text, text, text, text)',
    'public.portal_notice(text)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY portal_token_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn_sig);
    END IF;
  END LOOP;
END $$;


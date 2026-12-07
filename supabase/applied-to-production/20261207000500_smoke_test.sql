-- 20261207000500_smoke_test.sql
-- End-to-end smoke test for every engine and pipeline in the database.
-- Every test runs inside its own rolled-back step: NOTHING is saved. Safe on production.
-- Run:  select * from public.smoke_test();            (uses your main company)
--  or:  select * from public.smoke_test('<company uuid>');

create or replace function public.smoke_test(p_company uuid default '8a3e9a10-2dfe-4753-98f1-373ab4b25511')
returns table (pipeline text, test text, result text, detail text)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_est bigint; v_n int; v_num numeric; v_txt text; v_tool uuid; v_doc uuid; v_thread uuid; r record;
begin
  select cu.user_id into v_user from public.company_users cu
   where cu.company_id = p_company order by public.role_rank(cu.role) desc limit 1;
  if v_user is null then
    pipeline := 'setup'; test := 'company has an owner'; result := 'FAIL'; detail := 'no users for '||p_company; return next; return;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_user::text, true);

  -- helper macro pattern: do work, then RAISE 'PASS:<detail>' so the step's changes roll back.
  -- ============ 1. ESTIMATING (trades, tax, packages, calculators data) ============
  pipeline := '1 Estimating';
  begin
    select combined_pct into v_num from public.province_tax('SK');
    if v_num <> 11 then raise exception 'SK tax %', v_num; end if;
    select combined_pct into v_num from public.province_tax('ON');
    if v_num <> 13 then raise exception 'ON tax %', v_num; end if;
    raise exception 'PASS:SK 11%%, ON 13%%';
  exception when others then test := 'provincial tax'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from public.trade_packages;
    if v_n <> 50 then raise exception '% packages', v_n; end if;
    select count(*) into v_n from (select trade from public.trade_packages group by trade having count(*) = 10) t;
    if v_n <> 5 then raise exception 'trades with 10 packages: %', v_n; end if;
    select count(*) into v_n from public.trade_packages p where not exists (select 1 from public.trade_package_lines l where l.package_code = p.code);
    if v_n > 0 then raise exception '% packages without lines', v_n; end if;
    select count(*) into v_n from public.trade_packages p where not exists (select 1 from public.price_benchmarks b where b.package_code = p.code and b.province_code='WEST');
    if v_n > 0 then raise exception '% packages without a benchmark', v_n; end if;
    raise exception 'PASS:50 packages, 10 per trade, all priced';
  exception when others then test := 'trade packages'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    insert into public.estimates (company_id) values (p_company) returning id into v_est;
    update public.estimates set province_code = 'SK', trade = 'electrical' where id = v_est;
    v_n := public.add_trade_package(v_est, 'ELEC-200A-UPG');
    if v_n < 3 then raise exception 'only % lines added', v_n; end if;
    select round(sum(quantity*material_unit_cost + quantity*labour_hours_per_unit*65)*1.25) into v_num from public.estimate_items where estimate_id = v_est;
    if v_num not between 2500 and 6000 then raise exception '200A upgrade priced at $%', v_num; end if;
    raise exception 'PASS:200A upgrade in SK = $% (% lines)', v_num, v_n;
  exception when others then test := 'add package to estimate'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    for r in select code from public.trade_packages loop
      insert into public.estimates (company_id, province_code) values (p_company, 'AB') returning id into v_est;
      perform public.add_trade_package(v_est, r.code);
    end loop;
    raise exception 'PASS:all 50 packages add cleanly';
  exception when others then test := 'every package adds'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from public.trade_materials;
    if v_n < 50 then raise exception '% materials', v_n; end if;
    v_n := public.seed_company_materials('electrical');
    raise exception 'PASS:% catalogue items, % copied to company', (select count(*) from public.trade_materials), v_n;
  exception when others then test := 'material catalogue (ENG-02)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  -- ============ 2. PROPOSALS & SALES ============
  pipeline := '2 Proposals';
  begin
    perform 1 from public.v_proposal_economics limit 1;
    perform 1 from public.v_proposal_status limit 1;
    select count(*) into v_n from pg_constraint where conname in ('fk_proposal_headers_estimate','fk_projects_proposal','fk_proposal_headers_customer') and confdeltype = 'n';
    if v_n <> 3 then raise exception 'only % of 3 links set to clear on delete', v_n; end if;
    raise exception 'PASS:views work, deletes no longer blocked';
  exception when others then test := 'proposals, economics, delete rules (ENG-04/05)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from pg_proc where proname in ('create_proposal_from_estimate','save_estimate_items','save_canonical_estimate','set_proposal_status','portal_view','portal_decide') and pronamespace = 'public'::regnamespace;
    if v_n < 4 then raise exception 'only % proposal functions present', v_n; end if;
    raise exception 'PASS:% proposal/portal functions present', v_n;
  exception when others then test := 'proposal functions'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  -- ============ 3. FIELD: TIMECARDS, JOB COSTING, TOOLS ============
  pipeline := '3 Field & Job Costing';
  begin
    perform 1 from public.v_timecard_labour_by_project limit 1;
    perform 1 from public.v_job_cost_summary limit 1;
    select count(*) into v_n from public.v_job_cost_summary where company_id = p_company;
    raise exception 'PASS:rollups run (% projects)', v_n;
  exception when others then test := 'timecard + job cost rollups (ENG-17/32)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    v_n := public.seed_company_tools('electrical');
    select id into v_tool from public.tool_crib where company_id = p_company and checked_out_at is null and coalesce(condition,'good') not in ('out_of_service','lost') limit 1;
    if v_tool is null then raise exception 'no tool to test'; end if;
    perform public.tool_check_out(v_tool, v_user, 'Smoke Test', null, current_date - 2, 'test');
    select count(*) into v_n from public.v_tools_overdue where id = v_tool;
    if v_n <> 1 then raise exception 'overdue list missed the tool'; end if;
    begin perform public.tool_check_out(v_tool, v_user, 'Again', null, current_date, null); raise exception 'double checkout allowed';
    exception when others then if sqlerrm = 'double checkout allowed' then raise; end if; end;
    perform public.tool_check_in(v_tool, 'good', 'ok', 'returned');
    select count(*) into v_n from public.tool_checkouts where tool_id = v_tool;
    if v_n < 2 then raise exception 'history missing'; end if;
    raise exception 'PASS:seed, out, overdue, no double-out, in, history';
  exception when others then test := 'tool crib (ENG-24)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  -- ============ 4. SAFETY ============
  pipeline := '4 Safety';
  begin
    select count(*) into v_n from public.safety_doc_templates;
    if v_n < 8 then raise exception '% templates', v_n; end if;
    insert into public.safety_doc_entries (company_id, template_code, created_by) values (p_company, 'LOTO', v_user) returning id into v_doc;
    begin perform public.sign_safety_doc(v_doc, 'worker', 'Test'); raise exception 'signed with empty checklist';
    exception when others then if sqlerrm = 'signed with empty checklist' then raise; end if; end;
    update public.safety_doc_entries set answers = (select jsonb_object_agg(i->>'key', true) from public.safety_doc_templates t, jsonb_array_elements(t.checklist) i where t.code='LOTO') where id = v_doc;
    begin perform public.sign_safety_doc(v_doc, 'supervisor', 'Test'); raise exception 'out-of-order signature allowed';
    exception when others then if sqlerrm = 'out-of-order signature allowed' then raise; end if; end;
    perform public.sign_safety_doc(v_doc, 'worker', 'W');
    perform public.sign_safety_doc(v_doc, 'verifier', 'V');
    v_txt := public.sign_safety_doc(v_doc, 'supervisor', 'S');
    select status into v_txt from public.safety_doc_entries where id = v_doc;
    if v_txt <> 'locked' then raise exception 'not locked after last signature (%)', v_txt; end if;
    perform public.reopen_safety_doc(v_doc, 'smoke test');
    raise exception 'PASS:checklist enforced, order enforced, locks, PM reopen';
  exception when others then test := 'LOTO sign-off flow (ENG-19)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from public.trade_safety_templates;
    raise exception 'PASS:% trade safety documents, % templates with checklists', v_n, (select count(*) from public.safety_doc_templates);
  exception when others then test := 'safety documents per trade'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  -- ============ 5. MONEY: INVOICES, CHANGE ORDERS, PROJECT MONEY ============
  pipeline := '5 Money';
  begin
    select count(*) into v_n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%''profit_amount'', 0%';
    if v_n > 0 then raise exception '% placeholder functions remain', v_n; end if;
    select count(*) into v_n from pg_proc where pronamespace='public'::regnamespace and proname in
      ('save_invoice','invoice_tax','price_invoice_lines','next_company_number','project_balance','project_money','change_order_money','job_cost_rollup','recalc_job_costs','timecard_pay','decide_timecards','export_timecards');
    if v_n < 12 then raise exception 'only % of 12 money functions present', v_n; end if;
    raise exception 'PASS:all 12 money functions real, 0 placeholders';
  exception when others then test := 'restored money functions'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    v_num := public.next_company_number(p_company, 'invoice', 1001);
    if v_num < 1001 then raise exception 'invoice number %', v_num; end if;
    raise exception 'PASS:next invoice number would be %', v_num;
  exception when others then test := 'invoice numbering'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  -- ============ 6. AI, SETTINGS, OUTREACH, PRICING ============
  pipeline := '6 AI, Settings & Outreach';
  begin
    insert into public.assistant_threads (company_id, user_id) values (p_company, v_user) returning id into v_thread;
    insert into public.assistant_messages (thread_id, company_id, role, content, input_mode) values (v_thread, p_company, 'user', 'What size conductor for a 60A EV circuit?', 'voice');
    select title into v_txt from public.assistant_threads where id = v_thread;
    if v_txt is null then raise exception 'thread title not set'; end if;
    raise exception 'PASS:thread + message saved, title "%"', left(v_txt, 30);
  exception when others then test := 'AI assistant storage (ENG-14)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from public.company_settings where company_id = p_company;
    if v_n <> 1 then raise exception 'settings rows: %', v_n; end if;
    select count(*) into v_n from public.engine_voice_fields;
    raise exception 'PASS:settings row present, % voice fields', v_n;
  exception when others then test := 'settings + voice fields (ENG-08)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    update public.outreach_settings set sending_enabled = false;
    select count(*) into v_n from public.outreach_due_batch(10);
    if v_n <> 0 then raise exception 'claimed % while switched off', v_n; end if;
    update public.outreach_settings set sending_enabled = true, daily_cap = 5;
    select count(*) into v_n from public.outreach_due_batch(10);
    if v_n > 5 then raise exception 'cap ignored: %', v_n; end if;
    raise exception 'PASS:kill switch works, cap works (% emails due right now)', v_n;
  exception when others then test := 'outreach claim, cap, kill switch (ENG-10)'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from public.outreach_suppressions;
    select count(*) filter (where verification_status='verified' and not do_not_contact) into v_n from public.outreach_prospects;
    raise exception 'PASS:% verified prospects ready, % campaigns active', v_n, (select count(*) from public.outreach_campaigns where status='active');
  exception when others then test := 'outreach readiness'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select count(*) into v_n from public.package_regional_factors;
    if v_n < 20 then raise exception 'only % province prices', v_n; end if;
    perform 1 from public.price_update_queue limit 1;
    raise exception 'PASS:% province prices, update queue ready', v_n;
  exception when others then test := 'pricing + twice-monthly update tables'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  -- ============ 7. SECURITY ============
  pipeline := '7 Security';
  begin
    select string_agg(c.relname, ', ') into v_txt from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity;
    if v_txt is not null then raise exception 'tables without row security: %', v_txt; end if;
    raise exception 'PASS:every table has row security on';
  exception when others then test := 'row level security on every table'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;

  begin
    select string_agg(c.relname, ', ') into v_txt from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
       and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
       and c.relname not in ('price_history','price_update_queue','price_refresh_runs','outreach_settings','outreach_callbacks','stripe_events','rate_limits','zz_data_api_probe');
    if v_txt is not null then raise exception 'locked tables with no policy (users see nothing): %', v_txt; end if;
    raise exception 'PASS:every user-facing table has a policy';
  exception when others then test := 'policies present'; result := case when sqlerrm like 'PASS:%' then 'PASS' else 'FAIL' end; detail := replace(sqlerrm,'PASS:',''); return next; end;
end $$;
revoke all on function public.smoke_test(uuid) from public, anon, authenticated;

select * from public.smoke_test();

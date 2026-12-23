-- NOT APPLIED TO PRODUCTION. Parked migration bundle, Lane N (2026-12-20).
-- Apply only after Kyle's explicit approval for this file. See docs/db-parked-migrations.md
-- for apply order, the mandatory pre-apply function-definition diff, the required
-- app-code follow-up and rollback.
--
-- Holdback release/collection invoice lines. Until now there is no line type for
-- collecting holdback an earlier invoice withheld: a free line can ask for any amount,
-- gets taxed again, and gets holdback withheld on it again. This adds a
-- 'holdback_release' line type, priced by the database from the source invoice:
--   { "type": "holdback_release", "source_invoice_id": "<uuid>", "amount": <optional> }
-- No amount means release everything still held; an amount is a part release. The
-- database caps it at the source invoice's holdback_amount less releases already on
-- non-void invoices, refuses draft/void/other-project/other-company sources and
-- duplicates, stores tax_pct 0 (the source invoice already charged tax on its full
-- amount before holdback came off), and guard_invoice/guard_invoice_send no longer
-- withhold holdback on, or count against the contract, money that is only a release.
--
-- The three functions below are the current definitions from
-- 20261104000320_review_fixes.sql with only the holdback-release delta added (the
-- repo's copy-forward convention). Before applying, diff production's
-- pg_get_functiondef for each against that file and stop if production has diverged.
-- Backward compatible: existing line types price exactly as before, and the app keeps
-- working before this is applied (it cannot create release lines until the follow-up
-- in docs/db-parked-migrations.md lands). Safe to run more than once.

create or replace function public.price_invoice_lines(p_invoice uuid, p_company uuid, p_project uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_line jsonb;
  v_n integer;
  v_type text;
  v_description text;
  v_amount numeric;
  v_percent numeric;
  v_percent_total numeric := 0;
  v_contract numeric;
  v_billed numeric;
  v_billed_dollars numeric;
  v_billed_lines integer;
  v_percent_dollars numeric := 0;
  v_percent_lines integer := 0;
  v_last_percent integer;
  v_last_amount numeric;
  v_excess numeric;
  v_id uuid;
  v_co record;
  v_draw record;
  v_src record;
  v_released numeric;
  v_remaining numeric;
  v_seen uuid[] := '{}';
  v_seen_release uuid[] := '{}';
  v_out jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Invoice lines are not valid.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 200 then
    raise exception 'An invoice can have up to 200 lines.' using errcode = '22023';
  end if;

  for v_line, v_n in select t.x, t.ord::integer from jsonb_array_elements(p_lines) with ordinality as t(x, ord) loop
    if jsonb_typeof(v_line) is distinct from 'object' then
      raise exception 'Line %: not valid.', v_n using errcode = '22023';
    end if;
    v_type := coalesce(v_line ->> 'type', 'free');
    v_description := left(btrim(coalesce(v_line ->> 'description', '')), 500);

    if v_type = 'change_order' then
      v_id := (v_line ->> 'change_order_id')::uuid;
      select co.id, co.co_number, co.title, co.status, co.price, co.tax_pct, co.project_id, co.invoice_id, co.billed_in_old_app into v_co
      from public.change_orders co where co.id = v_id and co.company_id = p_company for update;
      if not found then
        raise exception 'Line %: that change order could not be found.', v_n using errcode = '22023';
      elsif v_co.status <> 'Approved' then
        raise exception 'Line %: change order #% is not approved, so it cannot be billed yet.', v_n, v_co.co_number using errcode = '22023';
      elsif v_co.billed_in_old_app then
        raise exception 'Line %: change order #% was already invoiced before this app tracked billing.', v_n, v_co.co_number using errcode = '22023';
      elsif coalesce(v_co.price, 0) = 0 or not public.is_finite_number(v_co.price) then
        raise exception 'Line %: change order #% has no price, so there is nothing to bill.', v_n, v_co.co_number using errcode = '22023';
      elsif v_co.invoice_id is not null and v_co.invoice_id <> p_invoice then
        raise exception 'Line %: change order #% is already on another invoice.', v_n, v_co.co_number using errcode = '22023';
      elsif v_co.project_id is distinct from p_project then
        raise exception 'Line %: change order #% belongs to a different project.', v_n, v_co.co_number using errcode = '22023';
      elsif v_id = any(v_seen) then
        raise exception 'Line %: change order #% is on this invoice twice.', v_n, v_co.co_number using errcode = '22023';
      end if;
      v_seen := v_seen || v_id;
      v_amount := v_co.price;
      if v_description = '' then v_description := 'Change order #' || v_co.co_number || ': ' || v_co.title; end if;
      v_out := v_out || (jsonb_build_object('type', v_type, 'description', v_description, 'amount', v_amount, 'change_order_id', v_id)
        || case when v_co.tax_pct is null then '{}'::jsonb else jsonb_build_object('tax_pct', v_co.tax_pct) end);

    elsif v_type = 'percent' then
      v_percent := round((v_line ->> 'percent')::numeric, 4);
      if v_percent is null or v_percent <= 0 or v_percent > 100 then
        raise exception 'Line %: enter a percent above 0 and up to 100.', v_n using errcode = '22023';
      end if;
      if p_project is null then
        raise exception 'Line %: pick the project before billing a percent of its contract.', v_n using errcode = '22023';
      end if;
      if v_contract is null then
        select p.contract_value into v_contract from public.projects p where p.id = p_project and p.company_id = p_company for update;
        if coalesce(v_contract, 0) <= 0 or not public.is_finite_number(v_contract) then
          raise exception 'Line %: enter the contract value on the project first.', v_n using errcode = '22023';
        end if;
      end if;
      v_percent_total := v_percent_total + v_percent;
      v_amount := round(v_contract * v_percent / 100, 2);
      if v_description = '' then v_description := trim_scale(v_percent)::text || '% of contract'; end if;
      v_percent_dollars := v_percent_dollars + v_amount;
      v_percent_lines := v_percent_lines + 1;
      v_last_percent := jsonb_array_length(v_out);
      v_last_amount := v_amount;
      v_out := v_out || jsonb_build_object('type', v_type, 'description', v_description, 'amount', v_amount, 'percent', v_percent);

    elsif v_type = 'draw' then
      v_id := (v_line ->> 'progress_billing_id')::uuid;
      select d.id, d.title, d.billing_period, d.amount_billed, d.project_id, d.invoice_id, d.status into v_draw
      from public.progress_billing d where d.id = v_id and d.company_id = p_company for update;
      if not found then
        raise exception 'Line %: that draw could not be found.', v_n using errcode = '22023';
      elsif v_draw.invoice_id is not null and v_draw.invoice_id <> p_invoice then
        raise exception 'Line %: draw "%" is already on another invoice.', v_n, v_draw.title using errcode = '22023';
      elsif v_draw.status in ('Invoiced', 'Paid') and v_draw.invoice_id is null then
        -- Only the old app could leave one like this. Whoever knows better can set it back to Draft.
        raise exception 'Line %: draw "%" is already marked %.', v_n, v_draw.title, lower(v_draw.status) using errcode = '22023';
      elsif v_draw.project_id is distinct from p_project then
        raise exception 'Line %: draw "%" belongs to a different project.', v_n, v_draw.title using errcode = '22023';
      elsif coalesce(v_draw.amount_billed, 0) <= 0 or not public.is_finite_number(v_draw.amount_billed) then
        raise exception 'Line %: enter the amount billed on draw "%" first.', v_n, v_draw.title using errcode = '22023';
      elsif v_id = any(v_seen) then
        raise exception 'Line %: draw "%" is on this invoice twice.', v_n, v_draw.title using errcode = '22023';
      end if;
      v_seen := v_seen || v_id;
      v_amount := v_draw.amount_billed;
      if v_description = '' then v_description := concat_ws(', ', v_draw.title, nullif(btrim(v_draw.billing_period), '')); end if;
      v_out := v_out || jsonb_build_object('type', v_type, 'description', v_description, 'amount', v_amount, 'progress_billing_id', v_id);

    elsif v_type = 'holdback_release' then
      -- Collecting holdback an earlier invoice withheld. The amount is capped at what
      -- that invoice still holds: its holdback_amount less every release line already
      -- on a non-void invoice (drafts count, so two drafts cannot promise the same
      -- holdback; voiding a release frees it again). The source row is locked, so two
      -- releases priced at once take turns and the second sees the first.
      v_id := (v_line ->> 'source_invoice_id')::uuid;
      if v_id is null or v_id = p_invoice then
        raise exception 'Line %: pick the invoice whose holdback is being released.', v_n using errcode = '22023';
      end if;
      select i.id, i.invoice_number, i.status, i.project_id, i.holdback_amount into v_src
      from public.invoices i where i.id = v_id and i.company_id = p_company for update;
      if not found then
        raise exception 'Line %: that invoice could not be found.', v_n using errcode = '22023';
      elsif v_src.status not in ('Sent', 'Overdue', 'Paid') then
        raise exception 'Line %: invoice #% has not been sent, so it holds no holdback to release.', v_n, v_src.invoice_number using errcode = '22023';
      elsif coalesce(v_src.holdback_amount, 0) <= 0 or not public.is_finite_number(v_src.holdback_amount) then
        raise exception 'Line %: invoice #% withheld no holdback, so there is nothing to release.', v_n, v_src.invoice_number using errcode = '22023';
      elsif v_src.project_id is distinct from p_project then
        raise exception 'Line %: invoice #% belongs to a different project.', v_n, v_src.invoice_number using errcode = '22023';
      elsif v_id = any(v_seen_release) then
        raise exception 'Line %: invoice #%''s holdback is on this invoice twice. Put it on one line.', v_n, v_src.invoice_number using errcode = '22023';
      end if;
      select coalesce(sum((l.x ->> 'amount')::numeric), 0) into v_released
      from public.invoices i
      cross join lateral jsonb_array_elements(i.lines) as l(x)
      where i.company_id = p_company and i.id <> p_invoice and i.status <> 'Void'
        and l.x ->> 'type' = 'holdback_release'
        and (l.x ->> 'source_invoice_id')::uuid = v_id;
      v_remaining := round(v_src.holdback_amount - v_released, 2);
      if v_remaining <= 0 then
        raise exception 'Line %: invoice #%''s holdback has already been released in full.', v_n, v_src.invoice_number using errcode = '22023';
      end if;
      -- No amount asked for means release everything still held; an amount is a part release
      v_amount := case when nullif(v_line ->> 'amount', '') is null then v_remaining
                       else round((v_line ->> 'amount')::numeric, 2) end;
      if v_amount is null or not public.is_finite_number(v_amount) or v_amount <= 0 then
        raise exception 'Line %: enter an amount above zero to release.', v_n using errcode = '22023';
      elsif v_amount > v_remaining then
        raise exception 'Line %: only $% of invoice #%''s holdback is left to release, so this line cannot ask for $%.',
          v_n, to_char(v_remaining, 'FM999999999990.00'), v_src.invoice_number,
          to_char(v_amount, 'FM999999999990.00') using errcode = '22023';
      end if;
      v_seen_release := v_seen_release || v_id;
      if v_description = '' then v_description := 'Holdback release from invoice #' || v_src.invoice_number; end if;
      -- tax_pct 0: the source invoice already charged tax on its full amount before
      -- holdback came off (guard_invoice), so taxing the release would charge it twice.
      v_out := v_out || jsonb_build_object('type', v_type, 'description', v_description, 'amount', v_amount,
                                           'source_invoice_id', v_id, 'tax_pct', 0);

    elsif v_type = 'free' then
      v_amount := round((v_line ->> 'amount')::numeric, 2);
      if v_amount is null or not public.is_finite_number(v_amount) then
        raise exception 'Line %: enter an amount.', v_n using errcode = '22023';
      elsif v_description = '' then
        raise exception 'Line %: enter a description.', v_n using errcode = '22023';
      end if;
      v_out := v_out || jsonb_build_object('type', v_type, 'description', v_description, 'amount', v_amount);

    else
      raise exception 'Line %: not a kind of line this app knows.', v_n using errcode = '22023';
    end if;
  end loop;

  if v_percent_total > 0 then
    select coalesce(sum((l.x ->> 'percent')::numeric), 0), coalesce(sum((l.x ->> 'amount')::numeric), 0), count(*)::integer
    into v_billed, v_billed_dollars, v_billed_lines
    from public.invoices i
    cross join lateral jsonb_array_elements(i.lines) as l(x)
    where i.company_id = p_company and i.project_id = p_project and i.status <> 'Void' and i.id <> p_invoice
      and l.x ->> 'type' = 'percent';
    if v_billed + v_percent_total > 100 then
      raise exception 'Other invoices have billed % of this contract, so only % is left. This invoice asks for %.',
        trim_scale(v_billed)::text || '%', trim_scale(100 - v_billed)::text || '%', trim_scale(v_percent_total)::text || '%' using errcode = '22023';
    end if;
    -- Percents can add up to 100 and still round to more or fewer dollars than the contract, by at
    -- most half a cent a line. That goes on the last line. More over than that means the contract
    -- came down after the other invoices were priced, which is for a person to sort out; more under
    -- means it went up, and the balance is still there to bill. Mirrors pricePercentLines in lib/billing-math.ts.
    v_excess := v_billed_dollars + v_percent_dollars - v_contract;
    if v_excess > 0 then
      if v_excess > 0.005 * (v_billed_lines + v_percent_lines) or v_excess > v_last_amount then
        raise exception 'Other invoices have billed $% of this $% contract, so this invoice''s $% of percent lines is too much.',
          to_char(v_billed_dollars, 'FM999999999990.00'), to_char(v_contract, 'FM999999999990.00'), to_char(v_percent_dollars, 'FM999999999990.00') using errcode = '22023';
      end if;
      v_out := jsonb_set(v_out, array[v_last_percent::text, 'amount'], to_jsonb(v_last_amount - v_excess));
    elsif v_excess < 0 and v_billed + v_percent_total = 100 and -v_excess <= 0.005 * (v_billed_lines + v_percent_lines) then
      v_out := jsonb_set(v_out, array[v_last_percent::text, 'amount'], to_jsonb(v_last_amount - v_excess));
    end if;
  end if;

  return v_out;
end $$;
revoke execute on function public.price_invoice_lines(uuid, uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.guard_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_system boolean := auth.uid() is null;
  v_tax numeric;
  v_holdback numeric;
  v_subtotal numeric;
  v_release numeric;
  -- What can still change once an invoice has left Draft
  v_fixed text[] := array['status', 'paid_at', 'holdback_release_date', 'updated_at'];
begin
  if tg_op = 'DELETE' then
    if v_system then return old; end if;
    if old.status <> 'Draft' then
      raise exception 'Only a draft invoice can be deleted. Void this one instead.' using errcode = 'P0001';
    end if;
    -- Before the row goes, or the links back to it would stop the delete
    update public.change_orders set invoice_id = null where invoice_id = old.id;
    update public.progress_billing set invoice_id = null, status = 'Draft' where invoice_id = old.id;
    delete from public.receivables where invoice_id = old.id;
    return old;
  end if;

  if new.status not in ('Draft', 'Sent', 'Paid', 'Overdue', 'Void') then
    raise exception 'That is not an invoice status.' using errcode = '22023';
  end if;

  if tg_op = 'INSERT' then
    if not v_system and new.company_id is distinct from public.user_company_id() then
      raise exception 'You do not have permission to do that.' using errcode = '42501';
    end if;
    if not v_system and new.status <> 'Draft' then
      raise exception 'A new invoice starts as a draft.' using errcode = 'P0001';
    end if;
    if new.invoice_number is null or not v_system then
      new.invoice_number := public.next_company_number(new.company_id, 'invoice', 1001)::text;
    end if;
    select c.default_tax, c.default_holdback_pct into v_tax, v_holdback from public.companies c where c.id = new.company_id;
    new.tax_pct := coalesce(new.tax_pct, public.project_accepted_tax(new.project_id, new.company_id), v_tax);
    new.holdback_pct := coalesce(new.holdback_pct, v_holdback);
    new.issue_date := coalesce(new.issue_date, current_date);
    new.due_date := coalesce(new.due_date, new.issue_date + 30);
  end if;

  -- The service role (the overdue job, tests that set up data) is trusted with what it sets
  if v_system then return new; end if;

  if tg_op = 'UPDATE' then
    if new.company_id is distinct from public.user_company_id() then
      raise exception 'You do not have permission to do that.' using errcode = '42501';
    end if;
    new.invoice_number := old.invoice_number;

    if old.status <> 'Draft' and (to_jsonb(new) - v_fixed - 'amount'::text - 'gst'::text - 'holdback_amount'::text - 'total'::text)
         is distinct from (to_jsonb(old) - v_fixed - 'amount'::text - 'gst'::text - 'holdback_amount'::text - 'total'::text) then
      raise exception 'Only a draft invoice can be edited. Set it back to Draft first.' using errcode = 'P0001';
    end if;
    -- A void record keeps what it said. Nothing else can change in the same write.
    if old.status = 'Draft' and new.status = 'Void' and (to_jsonb(new) - v_fixed - 'amount'::text - 'gst'::text - 'holdback_amount'::text - 'total'::text)
         is distinct from (to_jsonb(old) - v_fixed - 'amount'::text - 'gst'::text - 'holdback_amount'::text - 'total'::text) then
      raise exception 'Void this invoice on its own, with no other changes.' using errcode = 'P0001';
    end if;

    -- A draft moved onto a job takes the rate quoted for that job, unless this same save picked one
    if old.status = 'Draft' and new.project_id is distinct from old.project_id and new.tax_pct is not distinct from old.tax_pct then
      new.tax_pct := coalesce(public.project_accepted_tax(new.project_id, new.company_id), new.tax_pct);
    end if;

    if new.status is distinct from old.status then
      if new.status = 'Overdue' then
        raise exception 'Overdue is worked out from the due date.' using errcode = 'P0001';
      elsif old.status = 'Void' then
        raise exception 'A void invoice stays void. Make a new one instead.' using errcode = 'P0001';
      elsif old.status = 'Paid' and new.status <> 'Sent' then
        raise exception 'Undo the payment first, which puts this invoice back to Sent.' using errcode = 'P0001';
      elsif old.status = 'Draft' and new.status = 'Paid' then
        raise exception 'Mark this invoice as sent before marking it paid.' using errcode = 'P0001';
      elsif old.status = 'Draft' and new.status = 'Sent' and jsonb_array_length(new.lines) = 0 then
        raise exception 'Add at least one line before sending this invoice.' using errcode = 'P0001';
      end if;
    end if;
    if new.status is distinct from old.status then
      new.paid_at := case when new.status = 'Paid' then current_date end;
    else
      new.paid_at := old.paid_at;
    end if;
  else
    new.paid_at := null;
  end if;

  if tg_op = 'INSERT' or (old.status = 'Draft' and new.status <> 'Void') then
    if coalesce(new.tax_pct, 0) not between 0 and 100 or coalesce(new.holdback_pct, 0) not between 0 and 100 then
      raise exception 'Tax and holdback must be between 0 and 100%%.' using errcode = '22023';
    end if;
    -- Leaving Draft prices it one last time, so a percent line goes out at today's contract
    if tg_op = 'INSERT' or new.lines is distinct from old.lines or new.project_id is distinct from old.project_id or new.status is distinct from old.status then
      new.lines := public.price_invoice_lines(new.id, new.company_id, new.project_id, new.lines);
    end if;
    -- Only when something behind the money moved, so renaming an old draft keeps its hand-typed tax
    if tg_op = 'INSERT' or old.total is null or new.lines is distinct from old.lines
       or new.tax_pct is distinct from old.tax_pct or new.holdback_pct is distinct from old.holdback_pct then
      -- Mirrors invoiceTotals in lib/billing-math.ts: holdback comes off the pre-tax amount
      select coalesce(sum((l.x ->> 'amount')::numeric), 0),
             coalesce(sum((l.x ->> 'amount')::numeric) filter (where l.x ->> 'type' = 'holdback_release'), 0)
      into v_subtotal, v_release from jsonb_array_elements(new.lines) as l(x);
      new.amount := round(v_subtotal, 2);
      new.gst := public.invoice_tax(new.lines, new.tax_pct);
      -- A holdback release is money already withheld once; this invoice does not
      -- withhold holdback on it again. New work on the same invoice still does.
      new.holdback_amount := round((new.amount - v_release) * coalesce(new.holdback_pct, 0) / 100, 2);
      new.total := round(new.amount + new.gst - new.holdback_amount, 2);
    else
      new.amount := old.amount;
      new.gst := old.gst;
      new.holdback_amount := old.holdback_amount;
      new.total := old.total;
    end if;
  else
    new.amount := old.amount;
    new.gst := old.gst;
    new.holdback_amount := old.holdback_amount;
    new.total := old.total;
  end if;

  return new;
end $$;
revoke execute on function public.guard_invoice() from public, anon, authenticated;

create or replace function public.guard_invoice_send() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_line jsonb;
  v_n integer;
  v_revised numeric;
  v_prior numeric;
  v_prior_contract numeric;
  v_room numeric;
  v_percent numeric := 0;
  v_billed numeric := 0;
  v_amount numeric;
  v_out jsonb := '[]'::jsonb;
  v_subtotal numeric;
  v_release numeric;
begin
  if auth.uid() is null or new.project_id is null or not exists (
    select 1 from jsonb_array_elements(new.lines) as l(x)
    where l.x ->> 'type' in ('percent', 'change_order', 'draw')
       or (l.x ->> 'type' = 'free' and lower(btrim(l.x ->> 'description')) = 'balance of contract')) then
    return new;
  end if;

  select p.revised_contract into v_revised from public.projects p where p.id = new.project_id and p.company_id = new.company_id for update;
  if not public.is_finite_number(v_revised) then v_revised := 0; end if;

  -- Holdback releases are not new billing against the contract: the work was billed
  -- (and counted here) on the invoice that withheld the holdback, so a release
  -- invoice's amount comes back out of what has been billed.
  select coalesce(sum(i.amount) filter (where public.is_finite_number(i.amount)), 0)
       - coalesce(sum(rel.amount), 0) into v_prior
  from public.invoices i
  left join lateral (
    select sum((l.x ->> 'amount')::numeric) as amount
    from jsonb_array_elements(i.lines) as l(x)
    where l.x ->> 'type' = 'holdback_release'
  ) rel on true
  where i.project_id = new.project_id and i.company_id = new.company_id and i.id <> new.id and i.status in ('Sent', 'Overdue', 'Paid');

  select coalesce(sum((l.x ->> 'amount')::numeric), 0) into v_prior_contract
  from public.invoices i
  cross join lateral jsonb_array_elements(i.lines) as l(x)
  where i.project_id = new.project_id and i.company_id = new.company_id and i.id <> new.id and i.status in ('Sent', 'Overdue', 'Paid')
    and l.x ->> 'type' <> 'holdback_release'
    and (l.x ->> 'type' <> 'free' or lower(btrim(l.x ->> 'description')) = 'balance of contract');

  select coalesce(sum((l.x ->> 'amount')::numeric) filter (where l.x ->> 'type' = 'percent'), 0),
         coalesce(sum((l.x ->> 'amount')::numeric) filter (where l.x ->> 'type' in ('change_order', 'draw')), 0)
  into v_percent, v_billed
  from jsonb_array_elements(new.lines) as l(x);

  v_room := coalesce(v_revised, 0) - v_prior - v_billed - v_percent;
  if v_percent > 0 and v_room < 0 then
    raise exception 'This invoice would bill past the contract: $% is already billed on this $% contract, and this invoice adds $%. Change its lines before sending it.',
      to_char(v_prior, 'FM999999999990.00'), to_char(coalesce(v_revised, 0), 'FM999999999990.00'), to_char(v_percent + v_billed, 'FM999999999990.00') using errcode = 'P0001';
  end if;
  if v_billed > 0 and coalesce(v_revised, 0) > 0 and coalesce(v_revised, 0) - v_prior_contract - v_billed - v_percent < 0 then
    raise exception 'This invoice would bill past the contract: $% is already billed on this $% contract, and this invoice adds $%. Change its lines before sending it.',
      to_char(v_prior_contract, 'FM999999999990.00'), to_char(coalesce(v_revised, 0), 'FM999999999990.00'), to_char(v_percent + v_billed, 'FM999999999990.00') using errcode = 'P0001';
  end if;

  for v_line, v_n in select t.x, t.ord::integer from jsonb_array_elements(new.lines) with ordinality as t(x, ord) loop
    if v_line ->> 'type' = 'free' and lower(btrim(v_line ->> 'description')) = 'balance of contract' and (v_line ->> 'amount')::numeric > 0 then
      if v_room <= 0 then
        raise exception 'Line %: this contract has nothing left to bill, so there is no balance to send. Change or void this invoice.', v_n using errcode = 'P0001';
      end if;
      v_amount := least((v_line ->> 'amount')::numeric, round(v_room, 2));
      v_line := jsonb_set(v_line, '{amount}', to_jsonb(v_amount));
      v_room := v_room - v_amount;
    end if;
    v_out := v_out || v_line;
  end loop;

  if v_out is distinct from new.lines then
    new.lines := v_out;
    -- The same sums as guard_invoice
    select coalesce(sum((l.x ->> 'amount')::numeric), 0),
           coalesce(sum((l.x ->> 'amount')::numeric) filter (where l.x ->> 'type' = 'holdback_release'), 0)
    into v_subtotal, v_release from jsonb_array_elements(new.lines) as l(x);
    new.amount := round(v_subtotal, 2);
    new.gst := public.invoice_tax(new.lines, new.tax_pct);
    -- Same sums as guard_invoice: no holdback withheld on a holdback release
    new.holdback_amount := round((new.amount - v_release) * coalesce(new.holdback_pct, 0) / 100, 2);
    new.total := round(new.amount + new.gst - new.holdback_amount, 2);
  end if;
  return new;
end $$;
revoke execute on function public.guard_invoice_send() from public, anon, authenticated;

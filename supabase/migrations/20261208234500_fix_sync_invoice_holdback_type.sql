-- Forward-only repair for PostgreSQL 42883 in public.sync_invoice().
-- progress_billing.holdback_percent is text; invoices.holdback_pct is numeric.
-- Production was independently verified with a rolled-back invoice INSERT.
create or replace function public.sync_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cos uuid[] := '{}';
  v_draws uuid[] := '{}';
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.lines is not distinct from old.lines
     and new.total is not distinct from old.total and new.holdback_pct is not distinct from old.holdback_pct
     and new.holdback_release_date is not distinct from old.holdback_release_date then
    return null;
  end if;

  if new.status <> 'Void' then
    select coalesce(array_agg((l.x ->> 'change_order_id')::uuid) filter (where l.x ->> 'type' = 'change_order'), '{}'),
           coalesce(array_agg((l.x ->> 'progress_billing_id')::uuid) filter (where l.x ->> 'type' = 'draw'), '{}')
    into v_cos, v_draws
    from jsonb_array_elements(new.lines) as l(x);
  end if;

  update public.change_orders set invoice_id = null where invoice_id = new.id and id <> all(v_cos);
  update public.change_orders set invoice_id = new.id where id = any(v_cos) and invoice_id is distinct from new.id;

  update public.progress_billing set invoice_id = null, status = 'Draft' where invoice_id = new.id and id <> all(v_draws);
  update public.progress_billing
  set invoice_id = new.id, status = case when new.status = 'Paid' then 'Paid' else 'Invoiced' end,
      holdback_percent = new.holdback_pct::text, holdback_release_date = new.holdback_release_date
  where id = any(v_draws)
    and (invoice_id is distinct from new.id or status is distinct from case when new.status = 'Paid' then 'Paid' else 'Invoiced' end
         or holdback_percent is distinct from new.holdback_pct::text or holdback_release_date is distinct from new.holdback_release_date);

  if new.status in ('Sent', 'Overdue', 'Paid') then
    insert into public.receivables (company_id, created_by, title, status, project_id, client_name, amount, due_date, invoice_id)
    values (new.company_id, new.created_by, left('Invoice ' || new.invoice_number || ': ' || new.title, 300),
            case when new.status = 'Paid' then 'Collected' else public.receivable_age_status(new.due_date) end,
            new.project_id, new.client_name, new.total, new.due_date, new.id)
    on conflict (invoice_id) where invoice_id is not null do update set
      title = excluded.title, status = excluded.status, project_id = excluded.project_id,
      client_name = excluded.client_name, amount = excluded.amount, due_date = excluded.due_date;
  else
    delete from public.receivables where invoice_id = new.id;
  end if;
  return null;
end $$;
revoke execute on function public.sync_invoice() from public, anon, authenticated;

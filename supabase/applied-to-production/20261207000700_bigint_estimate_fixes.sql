-- 20261207000700_bigint_estimate_fixes.sql  (already applied to production on 2026-12-07)
-- estimates.id is bigint in production: overloads and text comparisons so estimate lines save.
create or replace function public.estimate_totals(p_estimate bigint, p_rate numeric, p_markup numeric, p_tax numeric)
returns table (material numeric, labour_hours numeric, labour numeric, subtotal numeric, markup numeric, before_tax numeric, tax numeric, total numeric)
language plpgsql stable security invoker set search_path = '' as $$
begin
  select coalesce(sum(round(i.quantity * i.material_unit_cost, 2)), 0), round(coalesce(sum(i.quantity * i.labour_hours_per_unit), 0), 2)
  into material, labour_hours from public.estimate_items i where i.estimate_id = p_estimate;
  labour := round(labour_hours * coalesce(p_rate, 0), 2); subtotal := round(material + labour, 2);
  markup := round(subtotal * coalesce(p_markup, 0) / 100, 2); before_tax := round(subtotal + markup, 2);
  tax := round(before_tax * coalesce(p_tax, 0) / 100, 2); total := round(before_tax + tax, 2);
  return next;
end $$;
create or replace function public.estimate_is_with_client(p_estimate bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.proposals p where p.estimate_id::text = p_estimate::text and p.status in ('Sent', 'Accepted')) $$;
create or replace function public.estimate_lock_hint(p_estimate bigint, p_what text) returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.projects pr join public.proposals p on pr.proposal_id = p.id where p.estimate_id::text = p_estimate::text)
              then 'A project was made from it, so add new work to the job as a change order.'
              else 'Set the proposal back to Draft to change ' || p_what || '.' end $$;
-- guard_record_links, estimate_items_changed, sync_estimate_proposals and tool_check_out were replaced
-- in the SQL editor with text-safe versions on 2026-12-07; see the chat log for their full text.

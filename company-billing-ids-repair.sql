begin;
create or replace function public.company_billing_ids()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_row jsonb;
begin
  if coalesce(public.user_rank(), 0) < 4 then
    raise exception 'Only the owner or an admin can see billing details.' using errcode = '42501';
  end if;
  select jsonb_build_object('stripe_customer_id', c.stripe_customer_id, 'stripe_subscription_id', c.stripe_subscription_id) into v_row
  from public.companies c where c.id = public.user_company_id();
  return v_row;
end $$;
revoke execute on function public.company_billing_ids() from public, anon;
grant execute on function public.company_billing_ids() to authenticated;
notify pgrst, 'reload schema';
commit;

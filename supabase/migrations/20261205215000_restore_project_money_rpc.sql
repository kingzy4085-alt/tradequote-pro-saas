create or replace function public.project_money(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_rows jsonb;
begin
  if coalesce(public.user_rank(), 0) < 3 then
    raise exception 'Only a project manager or above can see contract amounts.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'project_id', p.id,
        'contract_value', coalesce(p.contract_value, 0),
        'approved_changes', coalesce(p.approved_changes, 0),
        'revised_contract', coalesce(p.revised_contract, p.contract_value, 0)
      )
    ),
    '[]'::jsonb
  )
  into v_rows
  from public.projects p
  where p.company_id = public.user_company_id()
    and p.id = any(coalesce(p_ids, array[]::uuid[]));

  return v_rows;
end;
$function$;

revoke execute on function public.project_money(uuid[]) from public, anon;
grant execute on function public.project_money(uuid[]) to authenticated;

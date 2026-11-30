begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Production-only forward repair.
-- The Production companies table does not contain tax_number, but the
-- compatibility portal_view definition referenced that field. Replace only
-- that invalid field reference and preserve the rest of the verified function.

do $migration$
declare
  v_estimate_id_type text;
  v_definition text;
begin
  select c.data_type
    into v_estimate_id_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'estimates'
    and c.column_name = 'id';

  if v_estimate_id_type = 'bigint'
     and not exists (
       select 1
       from information_schema.columns c
       where c.table_schema = 'public'
         and c.table_name = 'companies'
         and c.column_name = 'tax_number'
     ) then

    select pg_get_functiondef(
      to_regprocedure('public.portal_view(text)')
    )
    into v_definition;

    if v_definition is null then
      raise exception 'public.portal_view(text) was not found.';
    end if;

    if position('v_company.tax_number' in v_definition) = 0 then
      raise exception
        'Expected portal_view tax_number reference was not found; refusing an unverified rewrite.';
    end if;

    v_definition := replace(
      v_definition,
      'v_company.tax_number',
      'null::text'
    );

    execute v_definition;

    revoke all
      on function public.portal_view(text)
      from public, anon, authenticated;

    grant execute
      on function public.portal_view(text)
      to service_role;
  end if;
end
$migration$;

notify pgrst, 'reload schema';

commit;

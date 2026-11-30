CREATE OR REPLACE FUNCTION public.create_company(p_name text, p_province text, p_full_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_company uuid;
  v_user uuid := auth.uid();
  v_full_name text := nullif(btrim(p_full_name), '');
  v_email text := lower(auth.jwt() ->> 'email');
  v_has_name boolean;
  v_has_full_name boolean;
  v_has_email boolean;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  if nullif(btrim(p_name), '') is null then
    raise exception 'A company name is required' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.company_users
    where user_id = v_user
  ) then
    raise exception 'You already belong to a company' using errcode = '23505';
  end if;

  insert into public.companies (name, province)
  values (
    btrim(p_name),
    upper(nullif(btrim(p_province), ''))
  )
  returning id into v_company;

  select
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_users'
        and column_name = 'name'
    ),
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_users'
        and column_name = 'full_name'
    ),
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_users'
        and column_name = 'email'
    )
  into v_has_name, v_has_full_name, v_has_email;

  if v_has_name and v_has_full_name and v_has_email then
    execute 'insert into public.company_users
      (user_id, company_id, role, name, full_name, email)
      values ($1, $2, ''owner'', $3, $3, $4)'
      using v_user, v_company, v_full_name, v_email;

  elsif v_has_name and v_has_full_name then
    execute 'insert into public.company_users
      (user_id, company_id, role, name, full_name)
      values ($1, $2, ''owner'', $3, $3)'
      using v_user, v_company, v_full_name;

  elsif v_has_name and v_has_email then
    execute 'insert into public.company_users
      (user_id, company_id, role, name, email)
      values ($1, $2, ''owner'', $3, $4)'
      using v_user, v_company, v_full_name, v_email;

  elsif v_has_full_name and v_has_email then
    execute 'insert into public.company_users
      (user_id, company_id, role, full_name, email)
      values ($1, $2, ''owner'', $3, $4)'
      using v_user, v_company, v_full_name, v_email;

  elsif v_has_name then
    execute 'insert into public.company_users
      (user_id, company_id, role, name)
      values ($1, $2, ''owner'', $3)'
      using v_user, v_company, v_full_name;

  elsif v_has_full_name then
    execute 'insert into public.company_users
      (user_id, company_id, role, full_name)
      values ($1, $2, ''owner'', $3)'
      using v_user, v_company, v_full_name;

  else
    raise exception 'company_users has neither name nor full_name'
      using errcode = 'P0001';
  end if;

  -- Seed starter catalog (assemblies with items + estimate templates)
  PERFORM public.clone_starter_catalog(
    v_company,
    '01fceba0-b908-405c-a240-8afaaeb1fe77'::uuid,
    'f5c500b5-b051-4d3c-8b52-7b7887c3d348'::uuid
  );

  return v_company;
end
$function$


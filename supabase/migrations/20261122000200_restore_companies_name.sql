alter table public.companies
  add column if not exists name text;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'companies'
      and column_name = 'company_name'
  ) then
    execute 'update public.companies
             set name = company_name
             where name is null';
  end if;
end
$$;

do $$
begin
  if exists (
    select 1
    from public.companies
    where name is null
       or char_length(name) not between 1 and 200
  ) then
    raise exception 'Cannot enforce companies.name constraints: invalid company names exist';
  end if;
end
$$;

alter table public.companies
  alter column name set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.companies'::regclass
      and conname = 'companies_name_check'
  ) then
    alter table public.companies
      add constraint companies_name_check
      check (char_length(name) between 1 and 200);
  end if;
end
$$;

notify pgrst, 'reload schema';

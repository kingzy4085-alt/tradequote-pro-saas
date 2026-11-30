alter table public.trial_emails
  add column if not exists step text,
  add column if not exists recipient text;

create unique index if not exists trial_emails_company_id_step_key
  on public.trial_emails (company_id, step);

do $$
begin
  if not exists (
    select 1
    from information_schema.table_constraints
    where table_schema = 'public'
      and table_name = 'trial_emails'
      and constraint_type = 'FOREIGN KEY'
  ) then
    alter table public.trial_emails
      add constraint trial_emails_company_id_fkey
      foreign key (company_id) references public.companies(id) on delete cascade;
  end if;

  if not exists (
    select 1
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
    where tc.table_schema = 'public'
      and tc.table_name = 'company_users'
      and tc.constraint_type = 'FOREIGN KEY'
      and kcu.column_name = 'company_id'
  ) then
    alter table public.company_users
      add constraint company_users_company_id_fkey
      foreign key (company_id) references public.companies(id) on delete cascade;
  end if;
end $$;

notify pgrst, 'reload schema';

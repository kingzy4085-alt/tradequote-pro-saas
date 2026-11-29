do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'company_users'
      and c.contype = 'f'
      and pg_get_constraintdef(c.oid) like 'FOREIGN KEY (company_id) REFERENCES companies(id)%'
  ) then
    alter table public.company_users
      add constraint company_users_company_id_fkey
      foreign key (company_id)
      references public.companies(id)
      on delete cascade;
  end if;
end
$$;

notify pgrst, 'reload schema';

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- Forward hardening for production assembly_lines.
-- Never silently repair invalid customer data.

do $check$
begin
  if exists (
    select 1
    from public.assembly_lines
    where quantity < 0
       or material_unit_cost < 0
       or labour_hours_per_unit < 0
       or char_length(unit) > 20
  ) then
    raise exception 'assembly_lines contains values that violate canonical constraints';
  end if;
end
$check$;
do $constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assembly_lines'::regclass
      and conname = 'assembly_lines_quantity_check'
  ) then
    alter table public.assembly_lines
      add constraint assembly_lines_quantity_check
      check (quantity >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assembly_lines'::regclass
      and conname = 'assembly_lines_unit_length_check'
  ) then
    alter table public.assembly_lines
      add constraint assembly_lines_unit_length_check
      check (char_length(unit) <= 20);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assembly_lines'::regclass
      and conname = 'assembly_lines_material_unit_cost_check'
  ) then
    alter table public.assembly_lines
      add constraint assembly_lines_material_unit_cost_check
      check (material_unit_cost >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assembly_lines'::regclass
      and conname = 'assembly_lines_labour_hours_per_unit_check'
  ) then
    alter table public.assembly_lines
      add constraint assembly_lines_labour_hours_per_unit_check
      check (labour_hours_per_unit >= 0);
  end if;
end
$constraints$;
notify pgrst, 'reload schema';
commit;

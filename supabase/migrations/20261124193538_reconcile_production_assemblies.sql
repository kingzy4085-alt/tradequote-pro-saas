begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production Assemblies compatibility repair.
-- Preserve the legacy assembly_items engine while restoring the canonical
-- assemblies + assembly_lines contract expected by the application.
-- Replay-safe: on a clean canonical database every step is a no-op or an
-- identical re-creation of 20261112000020_assemblies.sql.

alter table public.assemblies
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz;

update public.assemblies
set
  category = coalesce(category, ''),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, created_at, now())
where category is null
   or created_at is null
   or updated_at is null;

alter table public.assemblies
  alter column company_id set default public.user_company_id(),
  alter column created_by set default auth.uid(),
  alter column category set default '',
  alter column created_at set default now(),
  alter column updated_at set default now(),
  alter column category set not null,
  alter column created_at set not null,
  alter column updated_at set not null;

-- Keep assembly_items intact. Create the canonical line table beside it.
create table if not exists public.assembly_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.user_company_id()
    references public.companies(id) on delete cascade,
  assembly_id uuid not null
    references public.assemblies(id) on delete cascade,
  sort integer not null default 0,
  description text not null default '',
  quantity numeric(14,3) not null default 1,
  unit text not null default 'ea',
  material_unit_cost numeric(14,2) not null default 0,
  labour_hours_per_unit numeric(12,3) not null default 0
);

create index if not exists assembly_lines_assembly_idx
  on public.assembly_lines(assembly_id, sort);

-- Translate old assembly_items rows without overwriting canonical rows.
-- assembly_items exists only on the legacy Production schema; a clean
-- canonical replay never creates it, so the copy runs only when it is present.
do $$
begin
  if to_regclass('public.assembly_items') is not null then
    execute $sql$
      insert into public.assembly_lines (
        id,
        company_id,
        assembly_id,
        sort,
        description,
        quantity,
        unit,
        material_unit_cost,
        labour_hours_per_unit
      )
      select
        ai.id,
        ai.company_id,
        ai.assembly_id,
        ai.position,
        left(coalesce(ai.description, ''), 500),
        -- Fold the legacy waste allowance into the quantity.
        round(greatest(coalesce(ai.qty_per_unit, 0), 0)
              * (1 + greatest(coalesce(ai.waste_pct, 0), 0) / 100), 3),
        left(coalesce(nullif(btrim(ai.unit), ''), 'ea'), 20),
        greatest(coalesce(ai.unit_cost, 0), 0),
        greatest(coalesce(ai.hours_per_unit, 0), 0)
      from public.assembly_items ai
      join public.assemblies a
        on a.id = ai.assembly_id
       and a.company_id = ai.company_id
      on conflict (id) do nothing
    $sql$;
  end if;
end
$$;

drop trigger if exists assemblies_updated on public.assemblies;

create trigger assemblies_updated
before update on public.assemblies
for each row
execute function public.set_updated_at();

-- Add canonical uniqueness only if legacy data permits it.
do $$
begin
  if not exists (
    select 1
    from public.assemblies
    group by company_id, lower(name)
    having count(*) > 1
  ) then
    create unique index if not exists assemblies_company_name_idx
      on public.assemblies(company_id, lower(name));
  else
    raise notice 'assemblies_company_name_idx deferred because legacy duplicate names exist';
  end if;
end
$$;

-- Canonical Assemblies security.
drop policy if exists v1_office on public.assemblies;
drop policy if exists company_select on public.assemblies;
drop policy if exists company_insert on public.assemblies;
drop policy if exists company_update on public.assemblies;
drop policy if exists company_delete on public.assemblies;
drop policy if exists assemblies_select on public.assemblies;
drop policy if exists assemblies_insert on public.assemblies;
drop policy if exists assemblies_update on public.assemblies;
drop policy if exists assemblies_delete on public.assemblies;

alter table public.assemblies enable row level security;

create policy assemblies_select
on public.assemblies for select to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
);

create policy assemblies_insert
on public.assemblies for insert to authenticated
with check (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
);

create policy assemblies_update
on public.assemblies for update to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
)
with check (
  company_id = public.user_company_id()
);

create policy assemblies_delete
on public.assemblies for delete to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
);

-- Canonical line security.
drop policy if exists assembly_lines_select on public.assembly_lines;
drop policy if exists assembly_lines_insert on public.assembly_lines;
drop policy if exists assembly_lines_update on public.assembly_lines;
drop policy if exists assembly_lines_delete on public.assembly_lines;

alter table public.assembly_lines enable row level security;

create policy assembly_lines_select
on public.assembly_lines for select to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and exists (
    select 1
    from public.assemblies a
    where a.id = assembly_id
      and a.company_id = assembly_lines.company_id
  )
);

create policy assembly_lines_insert
on public.assembly_lines for insert to authenticated
with check (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
  and exists (
    select 1
    from public.assemblies a
    where a.id = assembly_id
      and a.company_id = assembly_lines.company_id
  )
);

create policy assembly_lines_update
on public.assembly_lines for update to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
)
with check (
  company_id = public.user_company_id()
  and exists (
    select 1
    from public.assemblies a
    where a.id = assembly_id
      and a.company_id = assembly_lines.company_id
  )
);

create policy assembly_lines_delete
on public.assembly_lines for delete to authenticated
using (
  company_id = public.user_company_id()
  and public.user_rank() >= 3
  and public.company_can_write()
);

-- Canonical CHECK constraints (names as Postgres gives the inline checks in
-- 20261112000020_assemblies.sql). On the legacy table they are added NOT VALID
-- so they protect every new write, then validated when the old data allows.
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('public.assemblies', 'assemblies_name_check',
       'check (char_length(name) between 1 and 120 and name = btrim(name))'),
      ('public.assemblies', 'assemblies_category_check',
       'check (char_length(category) <= 60)'),
      ('public.assembly_lines', 'assembly_lines_description_check',
       'check (char_length(description) <= 500)'),
      ('public.assembly_lines', 'assembly_lines_quantity_check',
       'check (quantity >= 0)'),
      ('public.assembly_lines', 'assembly_lines_unit_check',
       'check (char_length(unit) <= 20)'),
      ('public.assembly_lines', 'assembly_lines_material_unit_cost_check',
       'check (material_unit_cost >= 0)'),
      ('public.assembly_lines', 'assembly_lines_labour_hours_per_unit_check',
       'check (labour_hours_per_unit >= 0)')
    ) as t(tbl, name, def)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = c.tbl::regclass and conname = c.name
    ) then
      execute format('alter table %s add constraint %I %s not valid', c.tbl, c.name, c.def);
      begin
        execute format('alter table %s validate constraint %I', c.tbl, c.name);
      exception when check_violation then
        raise notice '% left NOT VALID: legacy rows out of range', c.name;
      end;
    end if;
  end loop;
end
$$;

-- Legacy assembly_items is kept (legacy functions still read it) but closed
-- down: Production granted ALL to anon and authenticated (TRUNCATE ignores RLS)
-- and its v1_office policy applied to PUBLIC. Same rank-3 gate as assemblies.
do $$
begin
  if to_regclass('public.assembly_items') is not null then
    execute 'revoke all on table public.assembly_items from anon, authenticated';
    execute 'grant select, insert, update, delete on table public.assembly_items to authenticated';
    execute 'alter table public.assembly_items enable row level security';
    execute 'drop policy if exists v1_office on public.assembly_items';
    execute 'drop policy if exists assembly_items_company on public.assembly_items';
    execute $p$
      create policy assembly_items_company
      on public.assembly_items for all to authenticated
      using (
        company_id = public.user_company_id()
        and public.user_rank() >= 3
      )
      with check (
        company_id = public.user_company_id()
        and public.user_rank() >= 3
        and public.company_can_write()
      )
    $p$;
  end if;
end
$$;

revoke all on table public.assemblies from anon, authenticated;
grant select, insert, update, delete on table public.assemblies to authenticated;

revoke all on table public.assembly_lines from anon, authenticated;
grant select, insert, update, delete on table public.assembly_lines to authenticated;

-- Restore the application RPC.
create or replace function public.save_assembly(
  p_id uuid,
  p_name text,
  p_category text,
  p_lines jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'An assembly needs between 1 and 200 lines'
      using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.assemblies (name, category)
    values (btrim(p_name), coalesce(btrim(p_category), ''))
    returning id into v_id;
  else
    update public.assemblies
    set
      name = btrim(p_name),
      category = coalesce(btrim(p_category), '')
    where id = p_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Assembly not found'
        using errcode = 'P0002';
    end if;

    delete from public.assembly_lines
    where assembly_id = v_id;
  end if;

  insert into public.assembly_lines (
    assembly_id,
    sort,
    description,
    quantity,
    unit,
    material_unit_cost,
    labour_hours_per_unit
  )
  select
    v_id,
    (t.ord - 1)::integer,
    -- Identical to the canonical body: bad values reach the CHECK constraints
    -- and are refused, never silently clamped.
    coalesce(t.x ->> 'description', ''),
    coalesce((t.x ->> 'quantity')::numeric, 0),
    coalesce(t.x ->> 'unit', 'ea'),
    coalesce((t.x ->> 'material_unit_cost')::numeric, 0),
    coalesce((t.x ->> 'labour_hours_per_unit')::numeric, 0)
  from jsonb_array_elements(p_lines)
       with ordinality as t(x, ord);

  return v_id;
end
$$;

revoke execute
on function public.save_assembly(uuid, text, text, jsonb)
from public, anon;

grant execute
on function public.save_assembly(uuid, text, text, jsonb)
to authenticated;

notify pgrst, 'reload schema';

commit;
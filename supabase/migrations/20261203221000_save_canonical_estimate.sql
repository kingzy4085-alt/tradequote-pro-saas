begin;

do $migration$
begin
  if to_regclass('public.estimate_headers') is not null
     and to_regclass('public.estimate_lines') is not null then
    execute $function$
      create or replace function public.save_estimate(
        p_estimate uuid,
        p_header jsonb,
        p_lines jsonb
      ) returns void
      language plpgsql
      security invoker
      set search_path = ''
      as $body$
      declare
        v_estimate public.estimate_headers%rowtype;
        v_assignments text;
      begin
        if jsonb_typeof(p_header) is distinct from 'object' then
          raise exception 'Estimate details must be an object' using errcode = '22023';
        end if;
        if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 2000 then
          raise exception 'An estimate can have up to 1000 lines' using errcode = '22023';
        end if;

        select h.* into v_estimate
        from public.estimate_headers h
        where h.id = p_estimate
        for update;
        if not found then
          raise exception 'Estimate not found' using errcode = 'P0002';
        end if;
        if v_estimate.status <> 'draft' then
          raise exception 'Only a draft estimate can be changed' using errcode = 'P0001';
        end if;

        select string_agg(format('%1$I = (jsonb_populate_record(null::public.estimate_headers, $1)).%1$I', c.column_name), ', ')
        into v_assignments
        from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = 'estimate_headers'
          and c.column_name = any(array[
            'title', 'scope', 'terms', 'client_name', 'client_address', 'bid_due',
            'labour_rate', 'markup_percentage', 'tax_pct', 'tax2_pct',
            'contingency_pct', 'overhead_pct', 'inclusions', 'exclusions'
          ])
          and p_header ? c.column_name;

        if v_assignments is not null then
          execute format('update public.estimate_headers set %s where id = $2', v_assignments)
          using p_header, p_estimate;
        end if;

        delete from public.estimate_lines l where l.estimate_id = p_estimate;
        insert into public.estimate_lines(
          company_id, estimate_id, position, item_type, description, unit, quantity,
          unit_cost, markup, total, group_label, is_optional, material_id
        )
        select
          v_estimate.company_id,
          p_estimate,
          l.position,
          l.item_type,
          l.description,
          l.unit,
          l.quantity,
          l.unit_cost,
          l.markup,
          l.total,
          l.group_label,
          l.is_optional,
          l.material_id
        from jsonb_to_recordset(p_lines) as l(
          position integer,
          item_type text,
          description text,
          unit text,
          quantity numeric,
          unit_cost numeric,
          markup numeric,
          total numeric,
          group_label text,
          is_optional boolean,
          material_id uuid
        );
      end
      $body$
    $function$;

    execute 'revoke all on function public.save_estimate(uuid, jsonb, jsonb) from public, anon';
    execute 'grant execute on function public.save_estimate(uuid, jsonb, jsonb) to authenticated, service_role';
  end if;
end
$migration$;

commit;

CREATE OR REPLACE FUNCTION public.clone_starter_catalog(p_target_company_id uuid, p_assembly_source_company_id uuid DEFAULT '01fceba0-b908-405c-a240-8afaaeb1fe77'::uuid, p_template_source_company_id uuid DEFAULT 'f5c500b5-b051-4d3c-8b52-7b7887c3d348'::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_target_company_id IS NULL THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE _asm_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _tpl_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;

  IF p_assembly_source_company_id IS NOT NULL AND p_assembly_source_company_id <> p_target_company_id THEN
    INSERT INTO _asm_map (old_id, new_id)
    SELECT a.id, gen_random_uuid()
    FROM public.assemblies a
    WHERE a.company_id = p_assembly_source_company_id
      AND EXISTS (SELECT 1 FROM public.assembly_items ai WHERE ai.assembly_id = a.id);

    INSERT INTO public.assemblies (
      id, company_id, name, category, unit_label, notes, created_at, updated_at,
      takeoff_divisor, created_by, client_id, data, description, photos, project_id, signatures, status, title
    )
    SELECT
      m.new_id, p_target_company_id, a.name, a.category, a.unit_label, a.notes, now(), now(),
      a.takeoff_divisor, a.created_by, NULL, a.data, a.description, a.photos, NULL, NULL, a.status, a.title
    FROM public.assemblies a
    JOIN _asm_map m ON m.old_id = a.id;

    INSERT INTO public.assembly_items (
      id, company_id, assembly_id, position, item_type, material_id, description, unit, qty_per_unit, waste_pct, unit_cost, hours_per_unit
    )
    SELECT
      gen_random_uuid(), p_target_company_id, m.new_id, ai.position, ai.item_type, ai.material_id,
      ai.description, ai.unit, ai.qty_per_unit, ai.waste_pct, ai.unit_cost, ai.hours_per_unit
    FROM public.assembly_items ai
    JOIN _asm_map m ON m.old_id = ai.assembly_id
    WHERE ai.company_id = p_assembly_source_company_id;
  END IF;

  IF p_template_source_company_id IS NOT NULL AND p_template_source_company_id <> p_target_company_id THEN
    INSERT INTO _tpl_map (old_id, new_id)
    SELECT id, gen_random_uuid()
    FROM public.estimate_templates
    WHERE company_id = p_template_source_company_id;

    INSERT INTO public.estimate_templates (
      id, company_id, name, description, labour_factor, contingency_pct, overhead_pct, tax_pct, tax2_pct, inclusions, exclusions, created_at
    )
    SELECT
      m.new_id, p_target_company_id, t.name, t.description, t.labour_factor, t.contingency_pct,
      t.overhead_pct, t.tax_pct, t.tax2_pct, t.inclusions, t.exclusions, now()
    FROM public.estimate_templates t
    JOIN _tpl_map m ON m.old_id = t.id;

    INSERT INTO public.estimate_template_lines (
      id, company_id, template_id, position, item_type, description, unit, markup, group_label, assembly_id, material_id, labour_hours, is_optional
    )
    SELECT
      gen_random_uuid(), p_target_company_id, tm.new_id, tl.position, tl.item_type, tl.description,
      tl.unit, tl.markup, tl.group_label, am.new_id, tl.material_id, tl.labour_hours, tl.is_optional
    FROM public.estimate_template_lines tl
    JOIN _tpl_map tm ON tm.old_id = tl.template_id
    LEFT JOIN _asm_map am ON am.old_id = tl.assembly_id
    WHERE tl.company_id = p_template_source_company_id;
  END IF;
END;
$function$


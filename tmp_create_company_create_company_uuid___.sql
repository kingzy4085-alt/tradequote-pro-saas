[
  {
    "def": "CREATE OR REPLACE FUNCTION public.create_company(p_ids uuid[])\n RETURNS jsonb\n LANGUAGE sql\n STABLE\nAS $function$\n  SELECT COALESCE(\n    jsonb_agg(\n      jsonb_build_object(\n        'id', pid,\n        'project_id', pid,\n        'change_order_id', pid,\n        'amount', 0,\n        'total', 0,\n        'contract_value', 0,\n        'billed_amount', 0,\n        'cost_amount', 0,\n        'profit_amount', 0\n      )\n    ),\n    '[]'::jsonb\n  )\n  FROM unnest(COALESCE(p_ids, ARRAY[]::uuid[])) AS pid;\n$function$\n"
  }
]

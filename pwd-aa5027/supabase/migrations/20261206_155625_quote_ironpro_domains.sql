BEGIN;

UPDATE public.company_settings
SET
  brand_name = 'Quote IronPro',
  primary_domain = 'quoteiron.ca',
  ui_prefs = COALESCE(ui_prefs, '{}'::jsonb) || jsonb_build_object(
    'supabase_project_ref', 'bdnyqiojevpgvfdeqpmb',
    'product_label', 'Quote IronPro',
    'production_domain', 'quoteiron.ca',
    'secondary_domain', 'quoteiron.com',
    'production_urls', jsonb_build_array('https://quoteiron.ca', 'https://quoteiron.com'),
    'show_outreach_tab', true,
    'show_settings_tab', true
  ),
  updated_at = now()
WHERE company_id = '8a3e9a10-2dfe-4753-98f1-373ab4b25511'::uuid;

COMMIT;

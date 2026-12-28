-- Read-only: the lists outreach/discover-leads.cjs checks new businesses against, as one JSON value.
-- It selects only. Save the output outside OneDrive, and delete it after the run (it holds addresses):
--   supabase db query --linked -f outreach/discovery-snapshot.sql > C:\ScopeIron-Local\known-snapshot.json
--   node outreach/discover-leads.cjs --snapshot C:\ScopeIron-Local\known-snapshot.json
select json_build_object(
  'outreach_leads', (select coalesce(json_agg(json_build_object('email', email, 'company_name', company_name, 'consent_source', consent_source)), '[]') from public.outreach_leads),
  'outreach_send_log', (select coalesce(json_agg(json_build_object('email', email)), '[]') from public.outreach_send_log),
  'outreach_prospects', (select coalesce(json_agg(json_build_object('email', email, 'email_domain', email_domain, 'company_name', company_name, 'source_url', source_url)), '[]') from public.outreach_prospects),
  'outreach_suppressions', (select coalesce(json_agg(json_build_object('email', email, 'domain', domain)), '[]') from public.outreach_suppressions),
  'email_unsubscribes', (select coalesce(json_agg(json_build_object('email', email)), '[]') from public.email_unsubscribes)
) as snapshot;

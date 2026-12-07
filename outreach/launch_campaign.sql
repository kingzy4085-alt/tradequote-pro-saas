-- LAUNCH CHECKLIST + FIRST CAMPAIGN (run each step in its own SQL Editor tab, in order)
-- Replace the two [BRACKETS] first. CASL requires a real mailing address (a PO box is fine).

-- STEP A: create the campaign (draft)
select public.outreach_create_campaign(
  'Western Canada contractors - Dec 2026',
  'Kyle Ingalls, ScopeIron',
  '[YOUR MAILING ADDRESS, CITY, PROVINCE, POSTAL CODE]',
  'kyle',
  '[
    {"step_number":1,"delay_days":0,
     "subject":"Quoting a 200A upgrade in 3 minutes, {{first_name}}?",
     "body_text":"Hi {{first_name}},\n\nI build ScopeIron, estimating and field software made for {{trade}} contractors in {{province}}.\n\nPick a job like a 200A service upgrade, heat pump or basement finish, choose the province, and it fills the lines, labour hours and correct GST/PST/HST. One click turns it into a proposal, then a project with job costing, timecards and safety sign-offs (LOTO, tailgates) on the phone.\n\nPrices are researched for Western Canada and checked twice a month.\n\nWorth a 7-day free trial at scopeiron.ca? $299/month after, the whole company, not per seat.\n\nKyle"},
    {"step_number":2,"delay_days":4,
     "subject":"Re: quoting faster at {{company_name}}",
     "body_text":"Hi {{first_name}},\n\nOne thing contractors tell me eats their evenings: re-typing the same estimate lines and looking up tax by province.\n\nScopeIron has 10 ready-made high-value packages per trade, built-in calculators (voltage drop, heat loss, roof squares, concrete) and an assistant that answers Canadian code questions with the rule number.\n\nTry it free for 7 days: scopeiron.ca\n\nKyle"},
    {"step_number":3,"delay_days":7,
     "subject":"Last note from me, {{first_name}}",
     "body_text":"Hi {{first_name}},\n\nI will leave it here. If faster quotes, clean proposals and job costing that shows when a job goes over budget would help {{company_name}} next season, the 7-day trial is at scopeiron.ca.\n\nThanks for reading,\nKyle"}
  ]'::jsonb
) as campaign_id;

-- STEP B: see prospects ready to enroll
select count(*) filter (where verification_status='verified' and not do_not_contact) as ready,
       count(*) as total, string_agg(distinct province, ', ') as provinces
from public.outreach_prospects;

-- STEP C: enroll verified prospects (Western provinces first). Paste the campaign_id from step A.
insert into public.outreach_enrollments (campaign_id, prospect_id, status, current_step, next_step_due_at, created_by)
select '[CAMPAIGN_ID]'::uuid, p.id, 'active', 0, now(), 'kyle'
from public.outreach_prospects p
where p.verification_status = 'verified' and not p.do_not_contact
  and coalesce(p.province,'') in ('BC','AB','SK','MB','British Columbia','Alberta','Saskatchewan','Manitoba')
  and public.outreach_suppression_reason(p.email) is null
  and not exists (select 1 from public.outreach_enrollments e where e.prospect_id = p.id and e.status in ('pending_approval','active','paused'))
limit 50;

-- STEP D: preview exactly what one prospect will receive
select x.* from public.outreach_enrollments e, public.outreach_render(e.id, 1) x
where e.campaign_id = '[CAMPAIGN_ID]'::uuid limit 1;

-- STEP E: activate the campaign and approve the first email for everyone enrolled
select public.outreach_set_campaign_status('[CAMPAIGN_ID]'::uuid, 'active', 'kyle');
select public.outreach_approve_campaign('[CAMPAIGN_ID]'::uuid, 'kyle') as approved;

-- STEP F: turn sending on (start small: 25/day for a new sending domain, raise weekly)
update public.outreach_settings set sending_enabled = true, daily_cap = 25;

-- EMERGENCY STOP at any time
-- update public.outreach_settings set sending_enabled = false;

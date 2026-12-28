-- Paid-ad trial funnel by source, medium, campaign and creative. READ ONLY: a single SELECT, no writes.
-- tests/ad-landing.test.ts checks that this file stays one read-only statement.
--
-- Run it in the Supabase SQL editor, or: psql "$DATABASE_URL" -f supabase/queries/ad_funnel_scoreboard.sql
-- Change the window, and optionally only_campaign, in `params`. Leave campaign null to see every campaign.
--
-- Every row is one first-touch combination of utm_source / utm_medium / utm_campaign / utm_content.
-- Traffic and trials with no tags are reported as '(none)', never credited to an ad.
--
-- How each number is counted (all from public.growth_events; see lib/growth-events.ts and lib/funnel.ts)
--   landing_tabs      landing_viewed: browser tabs that opened a public page with these tags. Browsers that send
--                     Do Not Track / Global Privacy Control, bots and automated browsers are not counted, so this
--                     undercounts real visits. Read the ad platform's landing-page views beside it.
--   cta_clicks        trial_cta_click: tabs that clicked a "Start your free 7-day trial" button (once per tab and button).
--   signup_started    signup_started: tabs that typed into the signup form.
--   signup_submitted  signup_submitted: signups the auth service accepted. NOT proof of an account: an address that
--                     already has one can get the same answer, and the email may still need confirming.
--   trials            trial_started: companies created (the only proof of a trial), credited to the owner's FIRST
--                     tagged visit. trials_last_touch credits the owner's LAST tagged visit instead.
--   activated         of those trials, companies with first_quote_created (a first real estimate; the sample
--                     estimate onboarding makes does not count), at any time so far.
--   paid              of those trials, companies with subscription_started, at any time so far.
-- trial_started, first_quote_created and subscription_started are written by the daily events sweep
-- (/api/cron/events), so the newest day can lag. Small numbers are directional, not proof.

with params as (
  select now() - interval '28 days' as since, now() as until, null::text as only_campaign
),
tagged as (
  select
    e.type,
    e.company_id,
    coalesce(nullif(e.data->>'utm_source', ''), '(none)')                       as source,
    coalesce(nullif(e.data->>'utm_medium', ''), '(none)')                       as medium,
    coalesce(nullif(e.campaign, ''), nullif(e.data->>'utm_campaign', ''), '(none)') as campaign,
    coalesce(nullif(e.data->>'utm_content', ''), '(none)')                      as content,
    coalesce(nullif(e.data->>'last_utm_source', ''), nullif(e.data->>'utm_source', ''), '(none)')     as last_source,
    coalesce(nullif(e.data->>'last_utm_medium', ''), nullif(e.data->>'utm_medium', ''), '(none)')     as last_medium,
    coalesce(nullif(e.data->>'last_utm_campaign', ''), nullif(e.campaign, ''), nullif(e.data->>'utm_campaign', ''), '(none)') as last_campaign,
    coalesce(nullif(e.data->>'last_utm_content', ''), nullif(e.data->>'utm_content', ''), '(none)')   as last_content
  from public.growth_events e, params p
  where e.type in ('landing_viewed', 'trial_cta_click', 'signup_started', 'signup_submitted', 'trial_started')
    and e.occurred_at >= p.since and e.occurred_at < p.until
),
scoped as (
  select t.* from tagged t, params p where p.only_campaign is null or t.campaign = p.only_campaign or t.last_campaign = p.only_campaign
),
browser as (
  select source, medium, campaign, content,
    count(*) filter (where type = 'landing_viewed')   as landing_tabs,
    count(*) filter (where type = 'trial_cta_click')  as cta_clicks,
    count(*) filter (where type = 'signup_started')   as signup_started,
    count(*) filter (where type = 'signup_submitted') as signup_submitted
  from scoped, params p
  where type <> 'trial_started' and (p.only_campaign is null or campaign = p.only_campaign)
  group by 1, 2, 3, 4
),
trials as (
  select s.*,
    exists (select 1 from public.growth_events q where q.type = 'first_quote_created' and q.company_id = s.company_id) as activated,
    exists (select 1 from public.growth_events b where b.type = 'subscription_started' and b.company_id = s.company_id) as paid
  from scoped s
  where s.type = 'trial_started'
),
first_touch as (
  select source, medium, campaign, content,
    count(*) as trials,
    count(*) filter (where activated) as activated,
    count(*) filter (where paid) as paid
  from trials, params p
  where p.only_campaign is null or campaign = p.only_campaign
  group by 1, 2, 3, 4
),
last_touch as (
  select last_source as source, last_medium as medium, last_campaign as campaign, last_content as content, count(*) as trials_last_touch
  from trials, params p
  where p.only_campaign is null or last_campaign = p.only_campaign
  group by 1, 2, 3, 4
),
keys as (
  select source, medium, campaign, content from browser
  union select source, medium, campaign, content from first_touch
  union select source, medium, campaign, content from last_touch
)
select
  k.source  as utm_source,
  k.medium  as utm_medium,
  k.campaign as utm_campaign,
  k.content as utm_content,
  coalesce(b.landing_tabs, 0)      as landing_tabs,
  coalesce(b.cta_clicks, 0)        as cta_clicks,
  coalesce(b.signup_started, 0)    as signup_started,
  coalesce(b.signup_submitted, 0)  as signup_submitted,
  coalesce(f.trials, 0)            as trials,
  coalesce(l.trials_last_touch, 0) as trials_last_touch,
  coalesce(f.activated, 0)         as activated,
  coalesce(f.paid, 0)              as paid,
  round(100.0 * b.cta_clicks / nullif(b.landing_tabs, 0), 1) as cta_click_pct,
  round(100.0 * f.trials / nullif(b.landing_tabs, 0), 1)     as trial_per_landing_pct,
  round(100.0 * f.activated / nullif(f.trials, 0), 1)        as activation_pct,
  round(100.0 * f.paid / nullif(f.trials, 0), 1)             as trial_to_paid_pct
from keys k
left join browser b     using (source, medium, campaign, content)
left join first_touch f using (source, medium, campaign, content)
left join last_touch l  using (source, medium, campaign, content)
order by trials desc, landing_tabs desc, k.campaign, k.content;

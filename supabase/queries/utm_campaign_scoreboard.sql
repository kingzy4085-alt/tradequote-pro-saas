-- 7-day campaign scoreboard: sends, delivered, opens, clicks, replies, bounces, unsubscribes, signups and
-- trials by utm_campaign, with click and signup rates. READ ONLY: one SELECT, no writes, no temp tables.
--
-- Run it in the Supabase SQL editor (it reads auth.users, so it needs the postgres role), or:
--   psql "$DATABASE_URL" -f supabase/queries/utm_campaign_scoreboard.sql
-- Change the window in `params`.
--
-- How each number is counted
--   sends          outreach_send_log rows with outcome 'sent' in the window. Seed tests are left out. The campaign
--                  is rebuilt from the template and the lead's trade exactly as lib/outreach-sequence.ts names the
--                  CTA's utm_campaign (campaignOfSend / tradeOf), so a send and its clicks land on the same row.
--   delivered,     distinct messages with that event, from outreach_email_events (the Brevo webhook). An event
--   opens, clicks, for an engine send is counted with that send's cohort, but only when the send is inside the
--   bounces,       window. Events for sends the engine didn't make (smoke tests are excluded) count by their own
--   unsubscribes   utm_campaign when they happened inside the window.
--   opens          people only: Apple Mail Privacy Protection proxy opens are in opens_incl_proxy.
--   clicks         clicks on anything but the unsubscribe link.
--   replies        leads with a window send that replied: outreach_leads reply fields (markReply), or a webhook
--                  'replied' event, credited to the lead's latest send in the window.
--   signups        accounts created in the window, by the first tagged campaign their browser carried
--                  (user_metadata.attribution.utm_campaign, see lib/attribution.ts). signups_last_touch credits
--                  the last tagged campaign instead.
--   trials         growth_events 'trial_started' in the window (filled by the daily events sweep), by the
--                  owner's first tagged campaign.
--   ctr_pct        clicks / delivered. signup_per_click_pct = signups / clicks. signup_per_send_pct = signups / sends.
-- Rates are null where the denominator is 0. Delivered/opens/clicks/bounces stay 0 until the Brevo webhook is
-- live, and only count events received after that.

with params as (
  select now() - interval '7 days' as since, now() as until
),

-- Every engine send ever (not just the window), so an event can always find out whether it belongs to one.
all_sends as (
  select
    l.id::text                                    as send_id,
    l.lead_id,
    l.created_at                                  as sent_at,
    nullif(btrim(l.provider_message_id, '<> '), '') as message_id,
    'step'
      || case when l.template like 'step-3%' then '3' when l.template like 'step-2%' then '2' else '1' end
      || '-'
      || case
           when l.template ~ '^step-1-(electrical|plumbing|hvac|carpenter)$' then substring(l.template from '^step-1-(.*)$')
           when l.template !~ '^step-[23]' then 'general'
           when ld.trade ~* 'electric' then 'electrical'
           when ld.trade ~* 'plumb' then 'plumbing'
           when ld.trade ~* 'hvac|heating|cooling|furnace|refrigeration|mechanical' then 'hvac'
           when ld.trade ~* 'carpent|framing|general contract|renovat' then 'carpenter'
           else 'general'
         end                                      as utm_campaign
  from public.outreach_send_log l
  left join public.outreach_leads ld on ld.id = l.lead_id
  where l.outcome = 'sent'
    and l.consent_basis <> 'seed_test'
),

window_sends as (
  select s.* from all_sends s, params p where s.sent_at >= p.since and s.sent_at < p.until
),

events as (
  select
    coalesce(ws.utm_campaign, e.utm_campaign, '(untagged)') as utm_campaign,
    coalesce(e.provider_message_id, e.id::text)               as message_key,
    e.event, e.proxy_open, e.link_path, e.lead_id
  from public.outreach_email_events e
  cross join params p
  left join all_sends s  on s.message_id = e.provider_message_id
  left join window_sends ws on ws.message_id = e.provider_message_id
  where not e.is_test
    and (
      ws.send_id is not null                                                -- an engine send in the window
      or (s.send_id is null and e.occurred_at >= p.since and e.occurred_at < p.until)  -- not an engine send
    )
),

-- Each lead's latest send in the window: the one a reply is credited to.
latest_send as (
  select distinct on (lead_id) lead_id, utm_campaign
  from window_sends
  order by lead_id, sent_at desc
),

replies as (
  select ls.utm_campaign, ls.lead_id::text as lead_key
  from latest_send ls
  join public.outreach_leads ld on ld.id = ls.lead_id
  where ld.replied_at is not null or ld.reply_classification is not null or ld.status = 'replied'
  union
  select ls.utm_campaign, ls.lead_id::text
  from latest_send ls
  join events e on e.lead_id = ls.lead_id and e.event = 'replied'
),

signups as (
  select
    u.id::text as user_key,
    nullif(u.raw_user_meta_data -> 'attribution' ->> 'utm_campaign', '')      as first_campaign,
    nullif(u.raw_user_meta_data -> 'attribution' ->> 'last_utm_campaign', '') as last_campaign
  from auth.users u, params p
  where u.created_at >= p.since and u.created_at < p.until
),

trials as (
  select coalesce(nullif(g.campaign, ''), '(untagged)') as utm_campaign, g.key as trial_key
  from public.growth_events g, params p
  where g.type = 'trial_started' and g.occurred_at >= p.since and g.occurred_at < p.until
),

-- One row per counted thing; the totals row below needs the raw rows because distinct counts don't add up.
facts as (
  select utm_campaign, 'send' as kind, send_id as unit from window_sends
  union all
  select utm_campaign,
         case
           when event = 'opened' and proxy_open then 'open_proxy'
           when event = 'opened' then 'open'
           when event = 'clicked' and coalesce(link_path, '') like '%/unsubscribe%' then 'unsubscribe_click'
           when event = 'clicked' then 'click'
           when event = 'bounced' then 'bounce'
           when event = 'unsubscribed' then 'unsubscribe'
           when event = 'complained' then 'complaint'
           else event
         end,
         message_key
  from events
  where event <> 'replied'
  union all
  select utm_campaign, 'reply', lead_key from replies
  union all
  select coalesce(first_campaign, '(untagged)'), 'signup', user_key from signups
  union all
  select coalesce(last_campaign, first_campaign, '(untagged)'), 'signup_last', user_key from signups
  union all
  select utm_campaign, 'trial', trial_key from trials
),

counts as (
  select
    case when grouping(utm_campaign) = 1 then 'ALL CAMPAIGNS' else utm_campaign end as utm_campaign,
    grouping(utm_campaign)                                                     as is_total,
    count(distinct unit) filter (where kind = 'send')                          as sends,
    count(distinct unit) filter (where kind = 'delivered')                     as delivered,
    count(distinct unit) filter (where kind = 'open')                          as opens,
    count(distinct unit) filter (where kind in ('open', 'open_proxy'))         as opens_incl_proxy,
    count(distinct unit) filter (where kind = 'click')                         as clicks,
    count(distinct unit) filter (where kind = 'reply')                         as replies,
    count(distinct unit) filter (where kind = 'bounce')                        as bounces,
    count(distinct unit) filter (where kind in ('unsubscribe', 'complaint'))   as unsubscribes,
    count(distinct unit) filter (where kind = 'signup')                        as signups,
    count(distinct unit) filter (where kind = 'signup_last')                   as signups_last_touch,
    count(distinct unit) filter (where kind = 'trial')                         as trials
  from facts
  group by grouping sets ((utm_campaign), ())
)

select
  c.utm_campaign,
  c.sends, c.delivered, c.opens, c.opens_incl_proxy, c.clicks, c.replies, c.bounces, c.unsubscribes,
  c.signups, c.signups_last_touch, c.trials,
  round(100.0 * c.clicks  / nullif(c.delivered, 0), 1) as ctr_pct,
  round(100.0 * c.opens   / nullif(c.delivered, 0), 1) as open_rate_pct,
  round(100.0 * c.replies / nullif(c.sends, 0), 1)     as reply_rate_pct,
  round(100.0 * c.bounces / nullif(c.sends, 0), 1)     as bounce_rate_pct,
  round(100.0 * c.signups / nullif(c.clicks, 0), 1)    as signup_per_click_pct,
  round(100.0 * c.signups / nullif(c.sends, 0), 1)     as signup_per_send_pct,
  (select since from params)                           as window_start,
  (select until from params)                           as window_end
from counts c
order by c.is_total, c.sends desc, c.signups desc, c.utm_campaign;

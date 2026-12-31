// The email-events table and the 7-day campaign scoreboard, on a real Postgres (PGlite) with every migration
// applied. The scoreboard file is run exactly as it ships.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bootDb } from './helpers/db';

const MIGRATION = 'supabase/migrations/20261225120000_outreach_email_events.sql';
const SCOREBOARD = 'supabase/queries/utm_campaign_scoreboard.sql';
const OWNER = { id: '00000000-0000-4000-8000-000000000001', email: 'o@a.ca' };

const key = (n: number) => n.toString(16).padStart(64, '0');

describe('outreach_email_events', () => {
  it('is closed to visitors and signed-in users, refuses a second copy of an event, and can be applied twice', async () => {
    const db = await bootDb({ owner: OWNER });
    const add = `insert into public.outreach_email_events (event_key, event, raw_event, occurred_at) values ('${key(1)}', 'delivered', 'delivered', now())`;
    await db.asService(add);
    await expect(db.asService(add)).rejects.toThrow(/duplicate/);
    for (const who of ['owner', null] as const) {
      expect(await db.fails(who, 'select * from public.outreach_email_events')).toMatch(/permission denied/);
      expect(await db.fails(who, add.replace(key(1), key(2)))).toMatch(/permission denied/);
    }
    await expect(db.asService(`insert into public.outreach_email_events (event_key, event, raw_event, occurred_at) values ('${key(3)}', 'sent', 'sent', now())`)).rejects.toThrow(/check/);
    // Only a sha256 hex key: anything else could collide with or shadow a real event
    await expect(db.asService(`insert into public.outreach_email_events (event_key, event, raw_event, occurred_at) values ('${'Z'.repeat(64)}', 'delivered', 'delivered', now())`)).rejects.toThrow(/check/);
    await db.pg.exec(readFileSync(MIGRATION, 'utf8'));
    expect(await db.asService('select count(*)::int as n from public.outreach_email_events')).toEqual([{ n: 1 }]);
  }, 120_000);
});

describe('utm_campaign_scoreboard.sql', () => {
  it('counts sends, engagement, replies, signups and trials by campaign, and leaves tests and old sends out', async () => {
    const db = await bootDb({ owner: OWNER });
    // Real Supabase has these on auth.users; the test stub doesn't
    await db.asSystem(`alter table auth.users add column if not exists created_at timestamptz not null default now(), add column if not exists raw_user_meta_data jsonb not null default '{}'::jsonb`);
    await db.pg.exec(`
      insert into public.outreach_leads (id, email, trade, status, reply_classification, replied_at) values
        ('10000000-0000-4000-8000-000000000001', 'one@sparky.ca', 'Electrical contractor', 'sent', null, null),
        ('10000000-0000-4000-8000-000000000002', 'two@pipes.ca', 'Plumbing', 'replied', 'interested', now() - interval '1 day'),
        ('10000000-0000-4000-8000-000000000003', 'three@heat.ca', 'HVAC', 'sent', null, null),
        ('10000000-0000-4000-8000-000000000004', 'four@vent.ca', 'HVAC', 'sent', null, null);

      insert into public.outreach_send_log (lead_id, email, template, subject, consent_basis, consent_source, outcome, provider_message_id, created_at) values
        ('10000000-0000-4000-8000-000000000001', 'one@sparky.ca', 'step-1-electrical', 's', 'published_business_address', 'site', 'sent', '<A@relay>', now() - interval '2 days'),
        ('10000000-0000-4000-8000-000000000002', 'two@pipes.ca', 'step-2-followup', 's', 'published_business_address', 'site', 'sent', '<B@relay>', now() - interval '3 days'),
        ('10000000-0000-4000-8000-000000000003', 'three@heat.ca', 'step-1-hvac', 's', 'published_business_address', 'site', 'sent', '<C@relay>', now() - interval '10 days'),
        ('10000000-0000-4000-8000-000000000003', 'three@heat.ca', 'step-2-followup', 's', 'published_business_address', 'site', 'refused', null, now() - interval '1 day'),
        ('10000000-0000-4000-8000-000000000004', 'four@vent.ca', 'step-1-hvac', 's', 'published_business_address', 'site', 'sent', '<D@relay>', now() - interval '2 days'),
        ('00000000-0000-4000-8000-000000000000', 'support@scopeiron.ca', 'step-1-intro', 's', 'seed_test', 'Our own inbox', 'sent', '<S@relay>', now() - interval '1 day');

      insert into public.outreach_email_events (event_key, event, raw_event, provider_message_id, proxy_open, bounce_type, link_path, utm_campaign, is_test, occurred_at) values
        ('${key(10)}', 'delivered', 'delivered',     'A@relay', false, null, null, null, false, now() - interval '2 days'),
        ('${key(11)}', 'opened',    'unique_opened', 'A@relay', false, null, null, null, false, now() - interval '2 days'),
        ('${key(12)}', 'opened',    'opened',        'A@relay', false, null, null, null, false, now() - interval '2 days'),
        ('${key(13)}', 'clicked',   'click',         'A@relay', false, null, 'scopeiron.ca/free-calculators/200a-service-upgrade', null, false, now() - interval '1 day'),
        ('${key(14)}', 'clicked',   'click',         'A@relay', false, null, 'scopeiron.ca/api/email/unsubscribe', null, false, now() - interval '23 hours'),
        ('${key(20)}', 'delivered', 'delivered',     'B@relay', false, null, null, null, false, now() - interval '3 days'),
        ('${key(21)}', 'opened',    'proxy_open',    'B@relay', true,  null, null, null, false, now() - interval '3 days'),
        ('${key(22)}', 'bounced',   'soft_bounce',   'B@relay', false, 'soft', null, null, false, now() - interval '3 days'),
        ('${key(30)}', 'opened',    'opened',        'C@relay', false, null, null, null, false, now() - interval '1 day'),
        ('${key(35)}', 'delivered', 'delivered',     'D@relay', false, null, null, null, false, now() - interval '2 days'),
        ('${key(36)}', 'opened',    'opened',        'D@relay', false, null, null, null, false, now() - interval '2 days' + interval '19 seconds'),
        ('${key(37)}', 'clicked',   'click',         'D@relay', false, null, 'scopeiron.ca/api/email/unsubscribe', null, false, now() - interval '2 days' + interval '138 seconds'),
        ('${key(38)}', 'clicked',   'click',         'D@relay', false, null, 'scopeiron.ca/free-calculators/furnace-replacement', null, false, now() - interval '2 days' + interval '139 seconds'),
        ('${key(40)}', 'delivered', 'delivered',     'S@relay', false, null, null, null, true,  now() - interval '1 day'),
        ('${key(50)}', 'delivered', 'delivered',     'X@relay', false, null, null, 'promo-x', false, now() - interval '1 day'),
        ('${key(51)}', 'delivered', 'delivered',     'Y@relay', false, null, null, 'promo-x', false, now() - interval '10 days');

      insert into auth.users (id, email, created_at, raw_user_meta_data) values
        ('20000000-0000-4000-8000-000000000001', 'u1@a.ca', now() - interval '1 day',  '{"attribution": {"utm_campaign": "step1-electrical", "last_utm_campaign": "step1-electrical"}}'),
        ('20000000-0000-4000-8000-000000000002', 'u2@a.ca', now() - interval '2 days', '{"attribution": {"utm_campaign": "promo-x", "last_utm_campaign": "step2-plumbing"}}'),
        ('20000000-0000-4000-8000-000000000003', 'u3@a.ca', now() - interval '20 days', '{"attribution": {"utm_campaign": "step1-electrical"}}'),
        ('20000000-0000-4000-8000-000000000004', 'u4@a.ca', now() - interval '1 day',  '{}');

      insert into public.growth_events (key, type, campaign, occurred_at) values
        ('trial_started:c1', 'trial_started', 'step1-electrical', now() - interval '1 day'),
        ('trial_started:c0', 'trial_started', 'step1-electrical', now() - interval '30 days');
    `);

    const rows = await db.asSystem<Record<string, unknown>>(readFileSync(SCOREBOARD, 'utf8'));
    const pick = ['utm_campaign', 'sends', 'delivered', 'opens', 'opens_incl_proxy', 'scanner_opens', 'clicks', 'scanner_clicks', 'replies', 'bounces', 'unsubscribes', 'signups', 'signups_last_touch', 'trials', 'ctr_pct', 'signup_per_click_pct'];
    const table = rows.map((r) => Object.fromEntries(pick.map((k) => [k, k === 'utm_campaign' ? r[k] : r[k] === null ? null : Number(r[k])])));
    // Untagged signups are u4 plus bootDb's own owner account, created just now with no attribution.
    expect(table).toEqual([
      { utm_campaign: 'step1-electrical', sends: 1, delivered: 1, opens: 1, opens_incl_proxy: 1, scanner_opens: 0, clicks: 1, scanner_clicks: 0, replies: 0, bounces: 0, unsubscribes: 0, signups: 1, signups_last_touch: 1, trials: 1, ctr_pct: 100, signup_per_click_pct: 100 },
      // Only a mail scanner touched it
      { utm_campaign: 'step1-hvac', sends: 1, delivered: 1, opens: 0, opens_incl_proxy: 1, scanner_opens: 1, clicks: 0, scanner_clicks: 1, replies: 0, bounces: 0, unsubscribes: 0, signups: 0, signups_last_touch: 0, trials: 0, ctr_pct: 0, signup_per_click_pct: null },
      { utm_campaign: 'step2-plumbing', sends: 1, delivered: 1, opens: 0, opens_incl_proxy: 1, scanner_opens: 0, clicks: 0, scanner_clicks: 0, replies: 1, bounces: 1, unsubscribes: 0, signups: 0, signups_last_touch: 1, trials: 0, ctr_pct: 0, signup_per_click_pct: null },
      { utm_campaign: '(untagged)', sends: 0, delivered: 0, opens: 0, opens_incl_proxy: 0, scanner_opens: 0, clicks: 0, scanner_clicks: 0, replies: 0, bounces: 0, unsubscribes: 0, signups: 2, signups_last_touch: 2, trials: 0, ctr_pct: null, signup_per_click_pct: null },
      { utm_campaign: 'promo-x', sends: 0, delivered: 1, opens: 0, opens_incl_proxy: 0, scanner_opens: 0, clicks: 0, scanner_clicks: 0, replies: 0, bounces: 0, unsubscribes: 0, signups: 1, signups_last_touch: 0, trials: 0, ctr_pct: 0, signup_per_click_pct: null },
      { utm_campaign: 'ALL CAMPAIGNS', sends: 3, delivered: 4, opens: 1, opens_incl_proxy: 3, scanner_opens: 1, clicks: 1, scanner_clicks: 1, replies: 1, bounces: 1, unsubscribes: 0, signups: 4, signups_last_touch: 4, trials: 1, ctr_pct: 25, signup_per_click_pct: 400 },
    ]);
  }, 120_000);

  it('only reads', () => {
    const sql = readFileSync(SCOREBOARD, 'utf8').replace(/--.*$/gm, '').toLowerCase();
    expect(sql).not.toMatch(/\b(insert|update|delete|drop|alter|create|grant|revoke)\b/);
  });
});

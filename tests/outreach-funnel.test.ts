// The cold-email funnel readout: what counts as a click, which email a visit belongs to, and what the endpoint
// gives back. The endpoint runs against the in-memory stand-in, with the real route code.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => state.admin, createSupabaseServerClient: async () => state.admin }));

import { GET } from '@/app/api/cron/scoreboard/route';
import { biggestDrop, buildOutreachFunnel, type FunnelEmailEvent, type FunnelSend, type FunnelSiteEvent } from '@/lib/outreach-funnel';

type Row = Record<string, unknown>;
const T0 = Date.parse('2026-12-28T15:00:00Z');
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();
const send = (n: number, template = 'step-1-electrical', extra: Row = {}) =>
  ({ id: `s${n}`, lead_id: `l${n}`, email: `shop${n}@co.ca`, template, outcome: 'sent', consent_basis: 'published_business_address', provider_message_id: `<m${n}@relay>`, created_at: at(0), ...extra }) as FunnelSend & Row;
let eventId = 0;
const mail = (n: number, event: string, seconds: number, extra: Row = {}) =>
  ({ id: `e${++eventId}`, provider_message_id: `m${n}@relay`, event, proxy_open: false, is_test: false, link_path: null, email: `shop${n}@co.ca`, occurred_at: at(seconds), ...extra }) as FunnelEmailEvent & Row;
const CALC = { link_path: 'scopeiron.ca/free-calculators/200a-service-upgrade' };
const UNSUB = { link_path: 'scopeiron.ca/api/email/unsubscribe' };
const site = (type: string, visit: string, campaign: string | null, tool?: string, last?: string) =>
  ({ key: `${type}:${visit}${tool ? `:${tool}` : ''}`, type, campaign, data: last ? { last_utm_campaign: last } : {}, occurred_at: at(100_000) }) as FunnelSiteEvent & Row;
// A window after everything was being recorded
const JAN = { since: Date.parse('2027-01-01T06:00:00Z'), until: Date.parse('2027-02-01T06:00:00Z') };
const DEC = { since: Date.parse('2026-12-01T06:00:00Z'), until: Date.parse('2027-01-01T06:00:00Z') };
const build = (sends: FunnelSend[], emailEvents: FunnelEmailEvent[], siteEvents: FunnelSiteEvent[] = [], trades: [string, string][] = [], window = DEC) =>
  buildOutreachFunnel({ sends, trades: new Map(trades), emailEvents, siteEvents, window });

describe('email steps', () => {
  it('counts each email once per step, however many times it was opened or clicked', () => {
    const { total } = build([send(1)], [mail(1, 'delivered', 5), mail(1, 'opened', 900), mail(1, 'opened', 950), mail(1, 'clicked', 960, CALC), mail(1, 'clicked', 999, CALC)]);
    expect(total).toMatchObject({ sent: 1, delivered: 1, opened: 1, clicked: 1, automatic_clicks: 0 });
  });

  it('a click seconds after delivery is a scanner, not a reader', () => {
    const { total } = build([send(1)], [mail(1, 'delivered', 5), mail(1, 'clicked', 23, UNSUB), mail(1, 'clicked', 24, CALC)]);
    expect(total).toMatchObject({ clicked: 0, automatic_clicks: 1, unsubscribe_clicks: 0 });
    // The same person coming back later is a reader
    const back = build([send(1)], [mail(1, 'delivered', 5), mail(1, 'clicked', 24, CALC), mail(1, 'clicked', 4000, CALC)]);
    expect(back.total).toMatchObject({ clicked: 1, automatic_clicks: 0 });
    // No delivery notice: measured from the send
    expect(build([send(1)], [mail(1, 'clicked', 24, CALC)]).total).toMatchObject({ clicked: 0, automatic_clicks: 1, delivered: 1 });
  });

  it('an unsubscribe click is not interest, and a proxy open is not a person', () => {
    const { total } = build([send(1)], [mail(1, 'delivered', 5), mail(1, 'opened', 60, { proxy_open: true }), mail(1, 'clicked', 5000, UNSUB)]);
    expect(total).toMatchObject({ opened: 0, opened_incl_proxy: 1, clicked: 0, unsubscribe_clicks: 1 });
  });

  it('a bounce is not a delivery, and events of emails outside the window are left out', () => {
    const { total } = build([send(1)], [mail(1, 'bounced', 5), mail(9, 'clicked', 5000, CALC)]);
    expect(total).toMatchObject({ sent: 1, delivered: 0, bounced: 1, clicked: 0 });
  });

  it('splits by step and trade, reading a follow-up trade from the lead', () => {
    const { campaigns } = build([send(1), send(2, 'step-2-followup'), send(3, 'step-1-intro')], [], [], [['l1', 'Electrical'], ['l2', 'Plumbing contractor']]);
    expect(campaigns.map((c) => [c.campaign, c.step, c.trade, c.sent])).toEqual([['step1-electrical', 1, 'electrical', 1], ['step1-general', 1, 'general', 1], ['step2-plumbing', 2, 'plumbing', 1]]);
  });
});

describe('site steps', () => {
  it('credits the last email link, else the first, and keeps other traffic apart', () => {
    const out = build([], [], [
      site('landing_viewed', 'a', 'launch-sk-ab', undefined, 'step1-electrical'),
      site('landing_viewed', 'b', 'step1-hvac', undefined, 'launch-sk-ab'),
      site('landing_viewed', 'c', null),
      site('landing_viewed', 'd', 'launch-sk-ab'),
    ]);
    expect(out.campaigns.map((c) => [c.campaign, c.site_visits])).toEqual([['step1-electrical', 1], ['step1-hvac', 1]]);
    expect(out.other_traffic.site_visits).toBe(2);
  });

  it('one tab pressing two trial buttons is one, and each trial is its own', () => {
    const { total } = build([], [], [
      site('trial_cta_click', 'a', 'step1-electrical', 'calc-job'),
      site('trial_cta_click', 'a', 'step1-electrical', 'pricing-card'),
      site('signup_started', 'a', 'step1-electrical'),
      site('signup_submitted', 'a', 'step1-electrical'),
      site('trial_started', 'company-1', 'step1-electrical'),
      site('trial_started', 'company-2', 'step1-electrical'),
    ]);
    expect(total).toMatchObject({ trial_button: 1, signup_started: 1, signup_submitted: 1, trial_started: 2 });
  });
});

describe('the step where people drop', () => {
  const { total: zero } = build([], []);
  it('names the largest loss after the click', () => {
    expect(biggestDrop({ ...zero, clicked: 40, site_visits: 35, trial_button: 4, signup_started: 3 })).toEqual({ from: 'site_visits', to: 'trial_button', from_count: 35, to_count: 4, lost: 31, small_sample: false });
    expect(biggestDrop({ ...zero, clicked: 10, site_visits: 9, trial_button: 8, signup_started: 1 })).toMatchObject({ from: 'trial_button', to: 'signup_started', small_sample: true });
  });
  it('does not blame a step that was not being recorded', () => {
    // 40 visits before the signup form was counted, then real signups later: nothing was lost
    const early = Array.from({ length: 40 }, (_, i) => ({ ...site('landing_viewed', `v${i}`, 'step1-electrical'), occurred_at: '2026-12-20T12:00:00Z' }));
    const late = Array.from({ length: 20 }, (_, i) => ({ ...site('trial_started', `c${i}`, 'step1-electrical'), occurred_at: '2026-12-31T12:00:00Z' }));
    const out = build([], [], [...early, ...late]);
    expect(out.total).toMatchObject({ site_visits: 40, trial_started: 20 });
    expect(out.biggest_drop_after_click).toBeNull();
    expect(out.drop_basis).toMatchObject({ from: '2026-12-28T10:40:00.000Z', skipped_steps: ['trial_button'], site_visits: 0 });
    expect(out.partly_measured.map((m) => m.name)).toEqual(['email_events', 'signup_steps', 'trial_button']);
    // Once everything is recorded, the trial button is compared like the rest
    const jan = build([], [], early.map((e) => ({ ...e, occurred_at: '2027-01-05T12:00:00Z' })), [], JAN);
    expect(jan.biggest_drop_after_click).toMatchObject({ from: 'site_visits', to: 'trial_button', lost: 40 });
    expect(jan.partly_measured).toEqual([]);
  });
  it('a click after the window is counted, but not compared with visits inside it', () => {
    const out = build([send(1, 'step-1-electrical', { created_at: '2026-12-31T20:00:00Z' })], [mail(1, 'clicked', 0, { ...CALC, occurred_at: '2027-01-02T15:00:00Z' })]);
    expect(out.total.clicked).toBe(1);
    expect(out.biggest_drop_after_click).toBeNull();
  });
  it('ignores the steps before the click and says nothing when nobody clicked', () => {
    expect(biggestDrop({ ...zero, sent: 500, delivered: 400 })).toBeNull();
  });
});

describe('GET /api/cron/scoreboard', () => {
  const tables = (): Record<string, Row[]> => ({
    growth_scoreboard: [
      { day: '2026-12-28', type: 'landing_viewed', trade: '', province: '', campaign: 'step1-electrical', total: 1 },
      { day: '2027-01-01', type: 'landing_viewed', trade: '', province: '', campaign: '', total: 50 },
    ],
    companies: [],
    outreach_leads: [{ id: 'l1', trade: 'Electrical' }],
    outreach_send_log: [
      send(1),
      send(2, 'step-1-intro', { consent_basis: 'seed_test' }),
      send(3, 'step-1-electrical', { outcome: 'refused' }),
      send(4, 'step-1-electrical', { created_at: '2027-01-01T06:00:00.000Z' }),
      // 11 p.m. in Regina on the last day of the month
      send(5, 'step-1-electrical', { created_at: '2027-01-01T05:00:00.000Z' }),
    ],
    outreach_email_events: [mail(1, 'delivered', 5), mail(1, 'clicked', 5000, CALC), mail(1, 'opened', 5000, { is_test: true })],
    growth_events: [site('landing_viewed', 'a', 'step1-electrical'), site('landing_viewed', 'b', 'step1-electrical'), { ...site('signup_started', 'z', 'step1-electrical'), occurred_at: '2027-01-02T00:00:00.000Z' }],
  });
  const get = (query: string, auth = 'Bearer cron-test') => GET(new Request(`https://app.test/api/cron/scoreboard${query}`, { headers: { authorization: auth } }));
  const december = '?from=2026-12-01&to=2026-12-31';

  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', 'cron-test');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('gives December by campaign and names the drop, with no address or id in the answer', async () => {
    const db = fakeSupabase(tables());
    state.admin = db;
    const res = await get(december);
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body).toMatchObject({ from: '2026-12-01', to: '2026-12-31', outreach_error: null });
    expect(body.days).toBeUndefined();
    expect(body.funnel[0].total).toBe(1);
    expect(body.outreach.total).toMatchObject({ sent: 2, delivered: 1, opened: 0, clicked: 1, site_visits: 2, trial_button: 0, signup_started: 0 });
    expect(body.outreach.campaigns).toHaveLength(1);
    expect(body.outreach.biggest_drop_after_click).toMatchObject({ from: 'site_visits', to: 'signup_started', from_count: 2, to_count: 0, small_sample: true });
    expect(text).not.toMatch(/@|"l1"|"s1"|relay/);
    expect(db.log.every((c) => c.op === 'select')).toBe(true);
  });

  it('refuses the wrong secret and dates that are not a real range', async () => {
    state.admin = fakeSupabase(tables());
    expect((await get(december, 'Bearer nope')).status).toBe(401);
    for (const q of ['?from=2026-12-01', '?to=2026-12-31', '?from=2026-12-31&to=2026-12-01', '?from=2026-02-30&to=2026-12-31', '?from=2026-13-01&to=2026-12-31', '?from=&to=']) {
      expect((await get(q)).status, q).toBe(400);
    }
  });

  it('a table that cannot be read is an error, never zeros, and the rest still answers', async () => {
    state.admin = fakeSupabase(tables(), { failOn: ({ table }) => (table === 'outreach_email_events' ? { message: 'relation secret_detail' } : null) });
    const res = await get(december);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.outreach).toBeNull();
    expect(body.outreach_error).toBe('the outreach numbers could not be read');
    expect(body.funnel[0].total).toBe(1);
  });

  it('days still works as before', async () => {
    state.admin = fakeSupabase(tables());
    expect(await (await get('?days=7')).json()).toMatchObject({ days: 7 });
  });
});

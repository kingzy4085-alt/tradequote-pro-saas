// Funnel analytics: scrubbing, first/last touch, who is not counted, scoreboard rates,
// and cohort activation. Fixtures only — nothing here touches a real database or network.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as visit } from '@/app/api/events/route';
import { GET as scoreboard } from '@/app/api/cron/scoreboard/route';
import { AttributionSchema, firstTouch, lastTouch, scrubLanding, scrubReferrer, scrubTag, touchSummary } from '@/lib/attribution';
import { activationFromRecords, buildScoreboard, classifyVisit, FUNNEL_STEPS } from '@/lib/funnel';

const NOW = new Date('2027-01-20T18:00:00Z');
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();
const hour = (n: number) => new Date(NOW.getTime() + n * 3_600_000).toISOString();
const VISIT = '22222222-2222-4222-8222-222222222222';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'cron-test');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('scrubbing: a tag is a slug, never a person', () => {
  it('keeps the tags Kyle actually writes', () => {
    for (const tag of ['outreach', 'step1-electrical', 'subject-a', 'sk-electrical', 'proof-check']) expect(scrubTag(tag)).toBe(tag);
    expect(scrubTag('Step2-Plumbing')).toBe('step2-plumbing');
  });

  it('drops emails, phones, urls and free text instead of storing them', () => {
    for (const bad of ['kyle@example.ca', '306-555-0142', '13065550142', 'https://example.ca/x', 'call me maybe', '', 'a'.repeat(101), 42, null]) {
      expect(scrubTag(bad)).toBeUndefined();
    }
  });

  it('cuts referrers to a host and landings to a path', () => {
    expect(scrubReferrer('https://www.google.com/search?q=someone@example.ca')).toBe('www.google.com');
    expect(scrubReferrer('203.0.113.9')).toBeUndefined();
    expect(scrubReferrer('not a host')).toBeUndefined();
    expect(scrubLanding('/free-calculators/panel-change?email=a@b.ca#x')).toBe('/free-calculators/panel-change');
    expect(scrubLanding('https://example.ca/x')).toBeUndefined();
  });

  it('scrubs a whole attribution record from any caller', () => {
    const a = AttributionSchema.parse({
      utm_source: 'outreach',
      utm_campaign: 'owner@shop.ca',
      last_utm_campaign: 'step2-hvac',
      referrer: 'https://www.google.com/search?q=x',
      landing: '/electrical?utm_campaign=owner@shop.ca',
      trade: 'roofing',
      province: 'sk',
      tool: 'panel-change',
    });
    expect(a).toMatchObject({ utm_source: 'outreach', last_utm_campaign: 'step2-hvac', referrer: 'www.google.com', landing: '/electrical', province: 'SK', tool: 'panel-change' });
    expect(a.utm_campaign).toBeUndefined();
    expect(a.trade).toBeUndefined();
    expect(JSON.stringify(a)).not.toContain('@');
  });
});

describe('first-tagged and last-tagged touch', () => {
  const page = { search: '?utm_source=outreach&utm_medium=email&utm_campaign=step1-electrical&utm_content=subject-a', pathname: '/free-calculators/panel-change', referrer: '', host: 'scopeiron.ca', now: day(-10) };

  it('labels a campaign that arrived after an untagged first visit instead of backdating it', () => {
    const plain = firstTouch({}, { ...page, search: '', pathname: '/', now: day(-12) });
    const filled = firstTouch(plain, page);
    expect(filled).toMatchObject({ utm_campaign: 'step1-electrical', landing: '/', first_seen: day(-12), first_tagged_at: day(-10) });
    expect(touchSummary(filled).campaign_arrived_after_first_visit).toBe(true);
  });

  it('keeps the first campaign and records the last beside it', () => {
    const first = firstTouch({}, page);
    const again = firstTouch(first, { ...page, search: '?utm_campaign=step3-electrical', now: day(-2) });
    expect(again.utm_campaign).toBe('step1-electrical');
    const last = lastTouch({ search: '?utm_source=outreach&utm_campaign=step3-electrical', pathname: '/pricing', now: day(-2) });
    const both = { ...again, ...last };
    expect(touchSummary(both)).toMatchObject({ model: 'first_tagged_and_last_tagged', first_campaign: 'step1-electrical', last_campaign: 'step3-electrical', same_campaign: false });
  });

  it('an untagged page never erases the last campaign', () => {
    expect(lastTouch({ search: '', pathname: '/pricing', now: day(-1) })).toEqual({});
    expect(lastTouch({ search: '?utm_campaign=owner@shop.ca', pathname: '/pricing', now: day(-1) })).toEqual({});
  });
});

describe('who is not counted', () => {
  it('counts an ordinary browser and drops bots, DNT, GPC, self and no-agent', () => {
    expect(classifyVisit({ userAgent: UA })).toEqual({ count: true });
    expect(classifyVisit({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' })).toEqual({ count: false, reason: 'bot' });
    expect(classifyVisit({ userAgent: 'curl/8.0' }).count).toBe(false);
    expect(classifyVisit({ userAgent: UA, dnt: '1' })).toEqual({ count: false, reason: 'do_not_track' });
    expect(classifyVisit({ userAgent: UA, secGpc: '1' })).toEqual({ count: false, reason: 'global_privacy_control' });
    expect(classifyVisit({ userAgent: UA, self: true })).toEqual({ count: false, reason: 'self' });
    expect(classifyVisit({ userAgent: '' })).toEqual({ count: false, reason: 'no_user_agent' });
  });
});

describe('the scoreboard computation', () => {
  const row = (type: string, total: number, extra: Record<string, string> = {}) => ({ day: '2027-01-19', type, trade: 'electrical', province: 'SK', campaign: 'step1-electrical', total, ...extra });

  it('orders the funnel that matters and rates period counts with honest nulls', () => {
    const { funnel } = buildScoreboard([row('landing_viewed', 100), row('calculator_started', 40), row('calculator_completed', 25), row('lead_captured', 5), row('trial_started', 2)]);
    expect(funnel.map((f) => f.step)).toEqual(FUNNEL_STEPS.map((s) => s.step));
    expect(funnel[1]).toMatchObject({ total: 40, conversion_from_previous: 0.4, conversion_from_landing: 0.4 });
    expect(funnel.find((f) => f.step === 'lead_captured')).toMatchObject({ conversion_from_previous: 0.2 });
    // Nothing after trial: rate against 2 is a real 0, and the step after that has no denominator.
    expect(funnel.find((f) => f.step === 'first_quote_created')).toMatchObject({ total: 0, conversion_from_previous: 0 });
    expect(funnel.find((f) => f.step === 'proposal_sent')?.conversion_from_previous).toBeNull();
  });

  it('flags a step that out-counts the previous one instead of capping it', () => {
    const { funnel } = buildScoreboard([row('proposal_sent', 1), row('proposal_signed', 3)]);
    const signed = funnel.find((f) => f.step === 'proposal_signed')!;
    expect(signed.exceeds_previous).toBe(true);
    expect(signed.conversion_from_previous).toBeGreaterThan(1);
  });

  it('scrubs split keys, folds the tail into other, and splits sum to the total', () => {
    const rows = [row('landing_viewed', 10, { campaign: 'owner@shop.ca' }), row('landing_viewed', 5, { campaign: '' }), row('landing_viewed', 3, { trade: 'roofing', province: 'Saskatchewan' })];
    for (let i = 0; i < 12; i++) rows.push(row('landing_viewed', 1, { campaign: `campaign-${i}` }));
    const landing = buildScoreboard(rows).funnel[0];
    expect(JSON.stringify(landing)).not.toContain('@');
    expect(landing.by_campaign.unknown).toBe(15);
    expect(landing.by_campaign.other).toBeGreaterThan(0);
    expect(Object.values(landing.by_campaign).reduce((a, b) => a + b, 0)).toBe(landing.total);
    expect(landing.by_trade.unknown).toBe(3);
    expect(landing.by_province.unknown).toBe(3);
  });

  it('daily totals carry no campaign keys at all', () => {
    const { daily, auxiliary } = buildScoreboard([row('landing_viewed', 4), row('demo_completed', 2), row('made_up_event', 9)]);
    expect(daily).toEqual([{ day: '2027-01-19', totals: { landing_viewed: 4, demo_completed: 2 } }]);
    expect(auxiliary.find((a) => a.step === 'demo_completed')?.total).toBe(2);
  });
});

describe('activation from records', () => {
  it('computes cohort milestones, medians and mature-only window rates', () => {
    const out = activationFromRecords({
      now: NOW,
      companies: [
        { id: 'a', created_at: day(-20), subscription_status: 'active', stripe_subscription_id: 'sub_a' },
        { id: 'b', created_at: day(-20), subscription_status: 'trialing' },
        { id: 'c', created_at: day(-1), subscription_status: 'trialing' },
        { id: 'd', created_at: day(-30), subscription_status: 'canceled', stripe_subscription_id: null },
      ],
      estimates: [
        { company_id: 'a', title: 'Sample: Panel change', created_at: day(-20) },
        { company_id: 'a', title: 'Smith panel', created_at: hour(-20 * 24 + 6) },
        { company_id: 'b', title: 'Jones furnace', created_at: day(-10) },
        { company_id: 'c', title: 'Fast quote', created_at: hour(-20) },
        { company_id: 'd', title: 'Too early', created_at: day(-31) },
      ],
      shares: [
        { company_id: 'a', proposal_id: 'p1', created_at: day(-18), decision: 'accepted', decided_at: day(-17) },
        { company_id: 'b', proposal_id: 'p2', created_at: day(-9), decision: null },
      ],
    });
    expect(out.cohort).toBe(4);
    expect(out.ignored_before_signup).toBe(1);
    const first = out.milestones.first_estimate;
    expect(first.reached).toBe(3); // sample and pre-signup estimates do not count
    expect(first.rate).toBe(0.75);
    expect(first.median_hours).toBe(6); // hours to first estimate: a=6, b=240, c=4
    // Mature for 7d: a, b, d (c is a day old). Of those, a activated within 7d; b took 10d.
    expect(first.within_7d).toEqual({ reached: 1, of_mature: 3, rate: 0.3333 });
    expect(out.milestones.proposal_signed.reached).toBe(1);
    // Paid: a is active. d canceled with no subscription never paid.
    expect(out.milestones.paid).toMatchObject({ reached: 1, rate: 0.25, median_hours: null });
    expect(JSON.stringify(out)).not.toContain('sub_a');
  });

  it('an empty cohort is unknown, not zero', () => {
    const out = activationFromRecords({ now: NOW, companies: [], estimates: [], shares: [] });
    expect(out.cohort).toBe(0);
    expect(out.milestones.first_estimate).toMatchObject({ reached: 0, rate: null, median_hours: null });
  });
});

describe('the routes', () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    visit(new Request('https://app.test/api/events', { method: 'POST', headers: { 'user-agent': UA, 'x-forwarded-for': '203.0.113.9', ...headers }, body: JSON.stringify(body) }));
  const body = {
    type: 'landing_viewed',
    visit: VISIT,
    trade: 'electrical',
    province: 'SK',
    attribution: { utm_source: 'outreach', utm_campaign: 'owner@shop.ca', last_utm_campaign: 'step2-electrical', referrer: 'https://www.google.com/search?q=a@b.ca', landing: '/electrical?x=1' },
  };

  it('counts a real visit once, scrubbed, with first and last touch side by side', async () => {
    const w = fakeSupabase({ growth_events: [] }, { keys: { growth_events: 'key' } });
    mocks.admin = w;
    await post(body);
    await post(body);
    const saved = w.tables.growth_events as Record<string, unknown>[];
    expect(saved).toHaveLength(1);
    expect(saved[0].campaign).toBeUndefined();
    expect(saved[0].data).toMatchObject({ landing: '/electrical', referrer: 'www.google.com', last_utm_campaign: 'step2-electrical' });
    expect(JSON.stringify(saved)).not.toContain('@');
  });

  it('drops bots, DNT, GPC and self-marked traffic without an error', async () => {
    const w = fakeSupabase({ growth_events: [] }, { keys: { growth_events: 'key' } });
    mocks.admin = w;
    for (const [b, h] of [
      [body, { 'user-agent': 'Googlebot/2.1' }],
      [body, { dnt: '1' }],
      [body, { 'sec-gpc': '1' }],
      [{ ...body, self: true }, {}],
    ] as const) {
      expect((await post(b, h)).status).toBe(204);
    }
    expect(w.tables.growth_events).toHaveLength(0);
  });

  it('the scoreboard returns rates, daily totals and activation, with no ids or addresses', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const line = { day: today, trade: 'electrical', province: 'SK', campaign: 'step1-electrical' };
    mocks.admin = fakeSupabase({
      growth_scoreboard: [
        { ...line, type: 'landing_viewed', total: 50 },
        { ...line, type: 'trial_started', total: 2 },
      ],
      companies: [{ id: 'co-1', created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(), subscription_status: 'trialing', stripe_subscription_id: null }],
      estimates: [{ company_id: 'co-1', title: 'Real quote', created_at: new Date(Date.now() - 9 * 86_400_000).toISOString() }],
      proposal_shares: [],
    });
    const res = await scoreboard(new Request('https://app.test/api/cron/scoreboard?days=30', { headers: { authorization: 'Bearer cron-test' } }));
    const json = await res.json();
    expect(json.basis.funnel).toBe('period_counts_not_cohort');
    expect(json.funnel[0]).toMatchObject({ step: 'landing_viewed', total: 50 });
    expect(json.daily[0].totals).toMatchObject({ landing_viewed: 50, trial_started: 2 });
    expect(json.activation).toMatchObject({ cohort: 1 });
    expect(json.activation.milestones.first_estimate).toMatchObject({ reached: 1, median_hours: 24 });
    expect(JSON.stringify(json)).not.toContain('co-1');
  });
});

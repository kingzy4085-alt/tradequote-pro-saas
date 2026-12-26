// The event list: what is found, counted once, signed and retried. The network is a fake: nothing leaves.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { GET as eventsCron } from '@/app/api/cron/events/route';
import { GET as scoreboard } from '@/app/api/cron/scoreboard/route';
import { POST as visit } from '@/app/api/events/route';
import { BROWSER_EVENTS, SENT_EVENTS, deliverEvents, recordEvents, signature, sweepEvents } from '@/lib/growth-events';
import { isPublicPath } from '@/middleware';

const NOW = new Date('2027-01-20T18:00:00Z');
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();
const SECRET = 's'.repeat(40);
const VISIT = '11111111-1111-4111-8111-111111111111';

function world(extra: Record<string, Record<string, unknown>[]> = {}, options = {}) {
  let n = 0;
  const db = fakeSupabase(
    {
      growth_events: [],
      companies: [
        { id: 'new', province: 'SK', created_at: day(-6), trial_ends_at: day(1), subscription_status: 'trialing' },
        { id: 'paid', province: 'AB', created_at: day(-60), trial_ends_at: day(-53), subscription_status: 'active', stripe_subscription_id: 'sub_1', current_period_end: day(10) },
        { id: 'late', province: 'AB', created_at: day(-60), trial_ends_at: day(-53), subscription_status: 'past_due', stripe_subscription_id: 'sub_2', current_period_end: day(3) },
        { id: 'gone', province: 'AB', created_at: day(-90), trial_ends_at: day(-83), subscription_status: 'canceled', stripe_subscription_id: 'sub_3', current_period_end: day(-20) },
        { id: 'lapsed', province: 'SK', created_at: day(-30), trial_ends_at: day(-23), subscription_status: 'trialing' },
      ],
      company_users: [{ user_id: 'u-new', company_id: 'new', role: 'owner' }],
      estimates: [
        { id: 1, company_id: 'new', title: 'Sample: Panel change', created_at: day(-6) },
        { id: 3, company_id: 'new', title: 'Second', created_at: day(-2) },
        { id: 2, company_id: 'new', title: 'Smith panel', created_at: day(-5) },
        { id: 4, company_id: 'paid', title: 'Old', created_at: day(-50) },
        { id: 5, company_id: 'paid', title: 'Newer', created_at: day(-1) },
      ],
      proposal_shares: [
        { id: 's1', company_id: 'new', proposal_id: 'p1', created_at: day(-4), decision: 'accepted', decided_at: day(-3) },
        { id: 's2', company_id: 'new', proposal_id: 'p1', created_at: day(-3), decision: null },
        { id: 's3', company_id: 'new', proposal_id: 'p2', created_at: day(-3), decision: 'declined', decided_at: day(-2) },
      ],
      change_orders: [
        { id: 'c1', company_id: 'new', status: 'Approved', signature: 'x', approved_at: day(-2) },
        { id: 'c2', company_id: 'new', status: 'Approved', signature: null, approved_at: day(-2) },
      ],
      invoices: [{ id: 'i1', company_id: 'new', project_id: 'j1', created_at: day(-1) }, { id: 'i2', company_id: 'new', project_id: null, created_at: day(-1) }],
      invitations: [{ id: 'v1', company_id: 'new', created_at: day(-1) }],
      leads: [
        { id: 'l1', email: 'no@shop.ca', created_at: day(-1), data: { source: 'calculator', tool: 'panel-change', trade: 'electrical', province: 'SK', consent: { marketing: false } } },
        { id: 'l2', email: 'yes@shop.ca', created_at: day(-1), data: { consent: { marketing: true, at: day(-1), wording: 'Words' }, attribution: { utm_campaign: 'sk-electrical' } } },
      ],
      email_unsubscribes: [{ email: 'stop@shop.ca', scope: 'marketing' }],
      outreach_suppressions: [{ id: 'x1', email: null, domain: 'bounce.test', reason: 'bounce' }],
      ...extra,
    },
    { keys: { growth_events: 'key' }, ...options }
  );
  const inner = db.from;
  // The real table fills these in itself
  const from = (table: string) => {
    const q = inner(table);
    if (table !== 'growth_events') return q;
    const upsert = q.upsert;
    q.upsert = ((rows: Record<string, unknown>[]) => upsert(rows.map((r) => ({ id: `g${++n}`, attempts: 0, next_attempt_at: day(-1), delivered_at: null, ...r })) as never)) as never;
    return q;
  };
  const auth = { admin: { getUserById: async (id: string) => ({ data: { user: id === 'u-new' ? { user_metadata: { attribution: { trade: 'electrical', utm_campaign: 'sk-electrical', quote: 'job=secret', landing: '/electrical' } } } : null } }) } };
  return { ...db, from, auth };
}
type World = ReturnType<typeof world>;
const as = (w: World) => w as never;
const saved = (w: World) => w.tables.growth_events as { key: string; type: string; trade?: string; province?: string; campaign?: string; data: Record<string, unknown> }[];

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'cron-test');
  vi.stubEnv('EVENTS_WEBHOOK_URL', '');
  vi.stubEnv('EVENTS_WEBHOOK_SECRET', '');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => {
    throw new Error('nothing should be sent');
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('finding what happened', () => {
  it('finds each thing once, from the record that proves it', async () => {
    const w = world();
    const first = await sweepEvents(as(w), NOW);
    expect(saved(w).map((e) => e.key).filter((k) => !k.startsWith('unsubscribe')).sort()).toEqual(
      [
        'change_order_signed:c1', 'crew_invited:v1', 'first_quote_created:new', 'lead_captured:l1', 'lead_captured:l2', `payment_failed:sub_2:${day(3).slice(0, 10)}`, 'progress_invoice_created:i1',
        'proposal_sent:p1', 'proposal_sent:p2', 'proposal_signed:p1', 'subscription_cancelled:sub_3', 'subscription_started:sub_1', 'suppression:x1', `trial_expiring:new:${day(1).slice(0, 10)}`, 'trial_started:new',
        'winback_eligible:gone', 'winback_eligible:lapsed',
      ].sort()
    );
    expect(first.added).toBe(18);
    expect(await sweepEvents(as(w), NOW)).toEqual({ found: 19, added: 0 });
  });

  it('carries trade, province and campaign from signup to every company event, and never the saved quote', async () => {
    const w = world();
    await sweepEvents(as(w), NOW);
    for (const key of ['trial_started:new', 'proposal_signed:p1', 'progress_invoice_created:i1']) expect(saved(w).find((e) => e.key === key)).toMatchObject({ trade: 'electrical', province: 'SK', campaign: 'sk-electrical' });
    expect(saved(w).find((e) => e.key === 'first_quote_created:new')?.data).toEqual({ estimate_id: '2' });
    expect(JSON.stringify(saved(w))).not.toContain('job=secret');
  });

  it('carries the signup campaign tags on the paid event, so a payment traces to its platform and post', async () => {
    const w = world({ company_users: [{ user_id: 'u-new', company_id: 'new', role: 'owner' }, { user_id: 'u-new', company_id: 'paid', role: 'owner' }] });
    await sweepEvents(as(w), NOW);
    const paid = saved(w).find((e) => e.key === 'subscription_started:sub_1');
    expect(paid).toMatchObject({ campaign: 'sk-electrical', data: { utm_campaign: 'sk-electrical', landing: '/electrical' } });
    expect(JSON.stringify(paid)).not.toContain('job=secret');
  });

  it('keeps a lead’s address out unless they agreed to marketing', async () => {
    const w = world();
    await sweepEvents(as(w), NOW);
    expect(JSON.stringify(saved(w))).not.toContain('no@shop.ca');
    expect(saved(w).find((e) => e.key === 'lead_captured:l2')?.data).toMatchObject({ email: 'yes@shop.ca', marketing_consent: true, consent_wording: 'Words' });
  });

  it('records nothing if a source cannot be read, rather than half a picture', async () => {
    const w = world({}, { failOn: (c: { table: string }) => (c.table === 'email_unsubscribes' ? { message: 'down' } : null) });
    await expect(sweepEvents(as(w), NOW)).rejects.toThrow('down');
    expect(saved(w)).toEqual([]);
  });
});

describe('sending to n8n', () => {
  const calls: { url: string; init: RequestInit }[] = [];
  let status = 200;
  const turnOn = () => {
    vi.stubEnv('EVENTS_WEBHOOK_URL', 'https://n8n.test/events');
    vi.stubEnv('EVENTS_WEBHOOK_SECRET', SECRET);
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response('', { status })));
  };
  beforeEach(() => {
    calls.length = 0;
    status = 200;
  });
  const one = { key: 'proposal_signed:p1', type: 'proposal_signed' as const, occurred_at: day(-1) };

  it('sends nothing without both an https address and a long secret', async () => {
    const w = world();
    await recordEvents(as(w), [one]);
    for (const [url, secret] of [['', SECRET], ['https://n8n.test', ''], ['https://n8n.test', 'short'], ['http://n8n.test', SECRET]]) {
      vi.stubEnv('EVENTS_WEBHOOK_URL', url);
      vi.stubEnv('EVENTS_WEBHOOK_SECRET', secret);
      expect(await deliverEvents(as(w), NOW)).toMatchObject({ sent: 0, failed: 0, reason: expect.stringContaining('not both set') });
    }
  });

  it('signs the exact body, and sends each event once', async () => {
    turnOn();
    const w = world();
    await recordEvents(as(w), [one]);
    expect(await deliverEvents(as(w), NOW)).toEqual({ sent: 1, failed: 0 });
    const { init } = calls[0];
    const headers = init.headers as Record<string, string>;
    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(headers['X-ScopeIron-Signature'])!;
    expect(createHmac('sha256', SECRET).update(`${t}.${init.body}`).digest('hex')).toBe(v1);
    expect(JSON.parse(String(init.body))).toMatchObject({ id: one.key, event: 'proposal_signed' });
    expect(headers['X-ScopeIron-Event-Id']).toBe(one.key);
    expect(JSON.stringify(calls)).not.toContain(SECRET);
    expect(await deliverEvents(as(w), NOW)).toEqual({ sent: 0, failed: 0 });
    expect(signature(SECRET, 'a', 1)).not.toBe(signature(SECRET, 'a', 2));
  });

  it('waits longer after each failure, and stops after 8 tries', async () => {
    turnOn();
    status = 500;
    const w = world();
    await recordEvents(as(w), [one]);
    const row = w.tables.growth_events[0];
    expect(await deliverEvents(as(w), NOW)).toEqual({ sent: 0, failed: 1 });
    expect(row).toMatchObject({ attempts: 1, last_error: 'HTTP 500', delivered_at: null, next_attempt_at: new Date(NOW.getTime() + 300_000).toISOString() });
    expect(await deliverEvents(as(w), new Date(NOW.getTime() + 60_000))).toEqual({ sent: 0, failed: 0 });
    for (let i = 1; i < 12; i++) await deliverEvents(as(w), new Date(NOW.getTime() + i * 86_400_000));
    expect(calls).toHaveLength(8);
  });

  it('only counts page views and calculator starts, and never sends them', async () => {
    turnOn();
    const w = world();
    await recordEvents(as(w), BROWSER_EVENTS.map((type) => ({ key: `${type}:${VISIT}`, type, occurred_at: day(-1) })));
    await deliverEvents(as(w), NOW);
    expect(calls.map((c) => JSON.parse(String(c.init.body)).event).sort()).toEqual(['calculator_completed', 'demo_completed']);
  });
});

describe('the routes', () => {
  const get = (path: string, auth?: string) => new Request(`https://app.test${path}`, auth ? { headers: { authorization: auth } } : undefined);
  const post = (body: unknown) => visit(new Request('https://app.test/api/events', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' }, body: JSON.stringify(body) }));

  it('the sweep and the scoreboard need the cron secret', async () => {
    mocks.admin = world();
    for (const route of [eventsCron, scoreboard]) {
      expect((await route(get('/x'))).status).toBe(401);
      expect((await route(get('/x', 'Bearer wrong'))).status).toBe(401);
    }
    expect((await eventsCron(get('/x', 'Bearer cron-test'))).status).toBe(200);
  });

  it('does nothing, and does not fail the daily job, before the table exists', async () => {
    mocks.admin = world({}, { failOn: (c: { table: string }) => (c.table === 'growth_events' ? { code: '42P01', message: 'relation does not exist' } : null) });
    const res = await eventsCron(get('/x', 'Bearer cron-test'));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ready: false });
    expect((await post({ type: 'landing_viewed', visit: VISIT })).status).toBe(204);
    expect(readFileSync('app/api/cron/daily/route.ts', 'utf8')).toContain("'/api/cron/events'");
  });

  it('counts a visit once, with no address in it, and ignores anything unexpected', async () => {
    const w = world();
    mocks.admin = w;
    expect(isPublicPath('/api/events')).toBe(true);
    const body = { type: 'calculator_started', visit: VISIT, tool: 'panel-change', trade: 'electrical', province: 'SK', attribution: { utm_campaign: 'sk', landing: '/electrical', quote: 'job=x' } };
    await post(body);
    await post(body);
    expect(saved(w)).toHaveLength(1);
    expect(saved(w)[0]).toMatchObject({ trade: 'electrical', province: 'SK', campaign: 'sk', data: { tool: 'panel-change', landing: '/electrical' } });
    expect(JSON.stringify(saved(w))).not.toMatch(/203\.0|job=x/);
    for (const bad of [{ ...body, type: 'subscription_started' }, { ...body, visit: 'me' }, { ...body, tool: '<script>' }, 'x']) expect((await post(bad)).status).toBe(204);
    expect(saved(w)).toHaveLength(1);
  });

  it('adds up the funnel by step, trade and campaign', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const line = { day: today, trade: 'electrical', province: 'SK', campaign: '' };
    mocks.admin = fakeSupabase({ growth_scoreboard: [{ ...line, type: 'trial_started', total: 2 }, { ...line, type: 'trial_started', province: 'AB', total: 3 }, { ...line, type: 'landing_viewed', total: 40 }] });
    const json = await (await scoreboard(get('/x?days=7', 'Bearer cron-test'))).json();
    expect(json.funnel[0]).toMatchObject({ step: 'landing_viewed', total: 40 });
    expect(json.funnel.find((f: { step: string }) => f.step === 'trial_started')).toMatchObject({ total: 5, by_province: { SK: 2, AB: 3 }, by_campaign: { unknown: 5 } });
  });
});

describe('the table', () => {
  it('is closed to visitors and signed-in users, refuses a second copy, and feeds the scoreboard', async () => {
    const db = await bootDb({ owner: { id: '00000000-0000-4000-8000-000000000001', email: 'o@a.ca' } });
    const add = `insert into public.growth_events (key, type, trade, occurred_at) values ('trial_started:a', 'trial_started', 'electrical', '2027-01-02T03:00:00Z')`;
    await db.asService(add);
    await expect(db.asService(add)).rejects.toThrow(/duplicate/);
    for (const who of ['owner', null] as const) for (const table of ['growth_events', 'growth_scoreboard']) expect(await db.fails(who, `select * from public.${table}`)).toMatch(/permission denied/);
    expect(await db.fails('owner', add)).toMatch(/permission denied/);
    // 3 a.m. UTC on the 2nd is still the 1st in Regina
    expect(await db.asService(`select day::text, type, trade, campaign, total from public.growth_scoreboard`)).toEqual([{ day: '2027-01-01', type: 'trial_started', trade: 'electrical', campaign: '', total: 1 }]);
    await db.pg.exec(readFileSync('supabase/migrations/20261217120000_growth_events.sql', 'utf8'));
  }, 120_000);

  it('documents every event it sends', () => {
    const doc = readFileSync('docs/n8n-events.md', 'utf8');
    for (const type of SENT_EVENTS) expect(doc).toContain(`\`${type}\``);
  });
});

// The cold outreach batch in the daily cron: switches, cap, opt-outs, dry run. fetch is replaced, so nothing is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as batch } from '@/app/api/cron/outreach/route';
import { GET as daily } from '@/app/api/cron/daily/route';
import { POST as unsubscribe } from '@/app/api/email/unsubscribe/route';
import { runOutreachBatch } from '@/lib/outreach';
import { unsubscribeUrl } from '@/lib/trial-emails';

const SECRET = 'u'.repeat(40);
const CRON = 'c'.repeat(40);
type Row = Record<string, unknown>;
const lead = (n: number, extra: Row = {}): Row => ({ id: `l${n}`, email: `shop${n}@co${n}.ca`, company_name: `Shop ${n}`, contact_name: null, personalized_line: null, province: 'SK', status: 'pending', created_at: `2026-12-0${n}`, sent_at: '', ...extra });
const db = (leads: Row[], extra: Record<string, Row[]> = {}, options = {}) =>
  fakeSupabase({ outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }], outreach_leads: leads, outreach_suppressions: [], email_unsubscribes: [], ...extra }, options);
const run = (admin: unknown, opts = {}) => runOutreachBatch(admin as Parameters<typeof runOutreachBatch>[0], opts);

// A Thursday, noon in Saskatchewan: inside sending hours in every province
const NOW = new Date('2026-12-17T18:00:00Z');
let brevo: ReturnType<typeof vi.fn>;
let events: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  events = vi.fn(async () => Response.json({}));
  brevo = vi.fn(async () => Response.json({ messageId: 'm1' }, { status: 201 }));
  vi.stubGlobal('fetch', (url: string, init: unknown) => (url.includes('/statistics/events') ? events(url, init) : brevo(url, init)));
  for (const [k, v] of Object.entries({ BREVO_API_KEY: 'test-key', UNSUBSCRIBE_SECRET: SECRET, CRON_SECRET: CRON, BUSINESS_NAME: 'ScopeIron', BUSINESS_MAILING_ADDRESS: '1 Test St', OUTREACH_SITE_URL: 'https://site.test', OUTREACH_DRY_RUN: '' })) vi.stubEnv(k, v);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('outreach batch', () => {
  it('sends pending leads once, with a working unsubscribe link and mailing address', async () => {
    const admin = db([lead(1), lead(2, { status: 'sent' })]);
    expect(await run(admin)).toMatchObject({ processed: 1, sent: 1 });
    const body = JSON.parse(brevo.mock.calls[0][1].body);
    expect(body.headers['List-Unsubscribe']).toContain(unsubscribeUrl('https://site.test', 'shop1@co1.ca', SECRET));
    expect(body.htmlContent).toContain('1 Test St');
    expect(admin.tables.outreach_leads[0]).toMatchObject({ status: 'sent', brevo_message_id: 'm1' });
    expect(body.textContent).toContain('1 Test St');
    expect(body.textContent).toContain(unsubscribeUrl('https://site.test', 'shop1@co1.ca', SECRET));
    expect(JSON.stringify(body)).not.toContain('{{');
    await run(admin);
    expect(brevo).toHaveBeenCalledTimes(1);
  });

  it('escapes lead details in the HTML', async () => {
    await run(db([lead(1, { contact_name: '<img src=x>' })]));
    expect(JSON.parse(brevo.mock.calls[0][1].body).htmlContent).not.toContain('<img');
  });

  it('sends nothing when switched off, without a key, or over the cap', async () => {
    const off = { outreach_settings: [{ sending_enabled: false, daily_cap: 50 }] };
    expect((await run(db([lead(1)], off))).reason).toMatch(/switched off/);
    expect((await run(db([lead(1)], { outreach_settings: [] }))).reason).toMatch(/could not be read/);
    const cap = { outreach_settings: [{ sending_enabled: true, daily_cap: 1 }] };
    expect((await run(db([lead(1), lead(2, { status: 'sent', sent_at: new Date().toISOString() })], cap))).reason).toMatch(/cap/);
    vi.stubEnv('BUSINESS_MAILING_ADDRESS', ' ');
    expect(await run(db([lead(1)]))).toMatchObject({ addressConfigured: false, reason: expect.stringMatching(/BUSINESS_MAILING_ADDRESS/) });
    vi.stubEnv('BREVO_API_KEY', '');
    expect((await run(db([lead(1)]))).reason).toMatch(/BREVO_API_KEY/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('skips opted-out people, and suppressed addresses and domains', async () => {
    const admin = db([lead(1), lead(2), lead(3)], { email_unsubscribes: [{ email: 'shop1@co1.ca', scope: 'marketing' }], outreach_suppressions: [{ id: 's1', email: 'shop2@co2.ca' }, { id: 's2', domain: 'co3.ca' }] });
    expect(await run(admin)).toMatchObject({ suppressed: 3, sent: 0 });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('stops if an opt-out list cannot be read', async () => {
    const admin = db([lead(1)], {}, { failOn: ({ table }: { table: string }) => (table === 'outreach_suppressions' ? { message: 'down' } : null) });
    expect((await run(admin)).reason).toMatch(/opt-out/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('a dry run counts the batch even when switched off, and changes nothing', async () => {
    const admin = db([lead(1), lead(2)], { outreach_settings: [{ sending_enabled: false, daily_cap: 50 }] });
    expect(await run(admin, { dryRun: true })).toMatchObject({ dryRun: true, wouldSend: 2, sent: 0, sendingEnabled: false });
    expect(brevo).not.toHaveBeenCalled();
    expect(admin.log.every((c) => c.op === 'select')).toBe(true);
  });

  it('puts the lead back and stops when Brevo refuses the key', async () => {
    brevo.mockImplementation(async () => new Response('no', { status: 401 }));
    const admin = db([lead(1), lead(2)]);
    expect((await run(admin)).reason).toMatch(/refused/);
    expect(brevo).toHaveBeenCalledTimes(1);
    expect(admin.tables.outreach_leads.map((l) => l.status)).toEqual(['pending', 'pending']);
  });

  it('a refusal stops the run, is not counted as a send, and only a bad lead is set aside', async () => {
    for (const [code, status] of [[402, 'pending'], [429, 'pending'], [400, 'uncertain']] as const) {
      brevo.mockClear();
      brevo.mockImplementation(async () => new Response('no', { status: code }));
      const admin = db([lead(1), lead(2)]);
      expect(await run(admin)).toMatchObject({ sent: 0, uncertain: 0, reason: `Brevo refused the email (HTTP ${code})` });
      expect(brevo).toHaveBeenCalledTimes(1);
      expect(admin.tables.outreach_leads).toMatchObject([{ status, sent_at: null }, { status: 'pending' }]);
    }
  });

  it('a blank name or personalized line does not stop the queue', async () => {
    await run(db([lead(1, { company_name: ' ', contact_name: ' ', personalized_line: ' ' })]));
    const body = JSON.parse(brevo.mock.calls[0][1].body);
    expect(body.subject).toContain('your crew');
    expect(body.textContent).toContain('Hi there,');
  });

  it('honours an opt-out saved in capitals', async () => {
    expect(await run(db([lead(1)], { email_unsubscribes: [{ email: 'Shop1@CO1.ca', scope: 'marketing' }] }))).toMatchObject({ sent: 0, suppressed: 1 });
  });

  it('never retries a send that may have gone out', async () => {
    brevo.mockImplementation(async () => { throw new Error('timeout'); });
    const admin = db([lead(1)]);
    expect(await run(admin)).toMatchObject({ uncertain: 1 });
    expect(admin.tables.outreach_leads[0].status).toBe('uncertain');
  });
});

describe('warm-up limits', () => {
  const sentOn = (day: string, count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: `s-${day}-${i}`, email: `s${day}${i}@old.ca`, status: 'sent', province: 'SK', sent_at: `${day}T18:00:00Z` }));
  const queue = (count: number, extra: Row = {}) => Array.from({ length: count }, (_, i) => ({ ...lead(1), id: `q${i}`, email: `q${i}@new${i}.ca`, ...extra }));
  const settings = { outreach_settings: [{ sending_enabled: true, daily_cap: 250 }] };

  it('holds week 1 to 30 a day, 3 a run, however many runs there are', async () => {
    const admin = db(queue(60), settings);
    for (let i = 0; i < 15; i++) expect((await run(admin)).sent).toBeLessThanOrEqual(3);
    expect(brevo).toHaveBeenCalledTimes(30);
    expect(await run(admin)).toMatchObject({ week: 1, dailyCap: 30, sentToday: 30, sent: 0, reason: 'daily cap reached' });
  });

  it('daily_cap in the database wins when it is lower', async () => {
    const admin = db(queue(9), { outreach_settings: [{ sending_enabled: true, daily_cap: 2 }] });
    for (let i = 0; i < 4; i++) await run(admin);
    expect(brevo).toHaveBeenCalledTimes(2);
  });

  it('two runs at once stay within the cap', async () => {
    const admin = db([...sentOn('2026-12-17', 28), ...queue(10)], settings);
    const results = await Promise.all([run(admin), run(admin)]);
    expect(results.reduce((n, r) => n + r.sent, 0)).toBeLessThanOrEqual(3);
    expect(new Set(brevo.mock.calls.map((c) => JSON.parse(c[1].body).to[0].email)).size).toBe(brevo.mock.calls.length);
  });

  it('a send that may have gone out still uses up the cap', async () => {
    brevo.mockImplementation(async () => { throw new Error('timeout'); });
    const admin = db(queue(5), { outreach_settings: [{ sending_enabled: true, daily_cap: 1 }] });
    expect(await run(admin)).toMatchObject({ uncertain: 1 });
    expect((await run(admin)).reason).toBe('daily cap reached');
  });

  it('sends only where it is a weekday between 8 and 4', async () => {
    vi.setSystemTime('2026-12-17T13:30:00Z'); // 8:30 in Ontario, 7:30 in Saskatchewan
    const admin = db([lead(1), lead(2, { province: 'ON' }), lead(3, { province: 'Ontario' })]);
    expect(await run(admin)).toMatchObject({ sent: 1 });
    expect(admin.tables.outreach_leads.map((l) => l.status)).toEqual(['pending', 'sent', 'pending']);
    for (const closed of ['2026-12-19T18:00:00Z', '2026-12-18T04:00:00Z']) {
      vi.setSystemTime(closed);
      expect((await run(admin)).reason).toBe('outside sending hours');
    }
  });

  it('never emails a bounced address or a complainer, and records both', async () => {
    events.mockImplementation(async (url: string) => Response.json({ events: [{ email: url.includes('hardBounces') ? 'Shop1@co1.ca' : 'shop2@co2.ca' }] }));
    const admin = db([lead(1), lead(2), lead(3, { status: 'sent', sent_at: '2026-12-01T18:00:00Z' })]);
    expect(await run(admin)).toMatchObject({ sent: 0 });
    expect(admin.tables.outreach_leads.map((l) => l.status)).toEqual(['bounced', 'unsubscribed', 'sent']);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('sends nothing when the bounce list or past sends cannot be read', async () => {
    events.mockImplementation(async () => new Response('no', { status: 500 }));
    expect((await run(db([lead(1)]))).reason).toMatch(/bounce list/);
    events.mockImplementation(async () => Response.json({}));
    const failing = db([lead(1)], {}, { failOn: ({ table, filters }: { table: string; filters: [string, string, unknown][] }) => (table === 'outreach_leads' && filters.some((f) => f[1] === 'sent_at') ? { message: 'down' } : null) });
    expect((await run(failing)).reason).toMatch(/could not be counted/);
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('daily route', () => {
  const call = (query: string, auth?: string) => daily(new Request(`https://site.test/api/cron/daily${query}`, { headers: auth ? { authorization: auth } : {} }));

  it('needs the cron secret', async () => expect((await call('?dryRun=1')).status).toBe(401));

  it('?dryRun=1 only previews outreach', async () => {
    const admin = db([lead(1)]);
    mocks.admin = admin;
    const res = await call('?dryRun=1', `Bearer ${CRON}`);
    expect(await res.json()).toMatchObject({ ok: true, outreach: { dryRun: true, wouldSend: 1 } });
    expect(brevo).not.toHaveBeenCalled();
    expect(admin.log.every((c) => c.op === 'select')).toBe(true);
  });
});

it('a dry run says whether the sending address is verified, and only reads', async () => {
  mocks.admin = db([lead(1)]);
  const dry = async () => (await batch(new Request('https://site.test/api/cron/outreach', { method: 'POST', headers: { authorization: `Bearer ${CRON}` }, body: '{"checkSender":true}' }))).json();
  brevo.mockImplementation(async () => Response.json({ senders: [{ email: 'Outreach@scopeiron.ca', active: true }] }));
  expect(await dry()).toMatchObject({ ok: true, senderVerified: true, outreach: { dryRun: true, sent: 0 } });
  brevo.mockImplementation(async () => Response.json({ senders: [{ email: 'outreach@scopeiron.ca', active: false }] }));
  expect((await dry()).senderVerified).toBe(false);
  brevo.mockImplementation(async () => new Response('no', { status: 401 }));
  expect((await dry()).senderVerified).toBeNull();
  expect(brevo.mock.calls.every(([url, init]) => url === 'https://api.brevo.com/v3/senders' && !init.method && !init.body)).toBe(true);
});

it('unsubscribing saves without needing a unique index, and twice is fine', async () => {
  const admin = db([]);
  mocks.admin = admin;
  const post = () => unsubscribe(new Request(unsubscribeUrl('https://site.test', 'Shop1@co1.ca', SECRET), { method: 'POST' }));
  expect((await post()).status).toBe(200);
  expect((await post()).status).toBe(200);
  expect(admin.tables.email_unsubscribes).toEqual([{ email: 'shop1@co1.ca', scope: 'marketing' }]);
});

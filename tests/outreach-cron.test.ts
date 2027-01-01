// The cold outreach batch in the daily cron: switches, cap, opt-outs, dry run. fetch is replaced, so nothing is ever sent.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import schedule from '../outreach/warmup-schedule.json';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { GET as hourly, POST as batch } from '@/app/api/cron/outreach/route';
import { POST as suppressions } from '@/app/api/cron/suppressions/route';
import { GET as daily } from '@/app/api/cron/daily/route';
import { POST as unsubscribe } from '@/app/api/email/unsubscribe/route';
import { SEED_INBOXES, runOutreachBatch } from '@/lib/outreach';
import { unsubscribeUrl } from '@/lib/trial-emails';

const SECRET = 'u'.repeat(40);
const CRON = 'c'.repeat(40);
type Row = Record<string, unknown>;
const lead = (n: number, extra: Row = {}): Row => ({ id: `l${n}`, email: `shop${n}@co${n}.ca`, company_name: `Shop ${n}`, contact_name: null, personalized_line: null, province: 'SK', status: 'pending', created_at: `2026-12-0${n}`, sent_at: '', consent_basis: 'published_business_address', consent_source: 'https://co.ca/contact', consent_found_on: '2026-12-01', relevance_note: 'They quote service upgrades', refusal_checked: true, ...extra });
const db = (leads: Row[], extra: Record<string, Row[]> = {}, options = {}) =>
  fakeSupabase({ outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }], outreach_leads: leads, outreach_suppressions: [], email_unsubscribes: [], outreach_send_log: [{ id: 'seed1', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' }], ...extra }, options);
const run = (admin: unknown, opts: { dryRun?: boolean } = { dryRun: false }) => runOutreachBatch(admin as Parameters<typeof runOutreachBatch>[0], opts);

// A Thursday, noon in Saskatchewan: inside sending hours in every province
const NOW = new Date('2026-12-17T18:00:00Z');
let brevo: ReturnType<typeof vi.fn>;
let events: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  events = vi.fn(async () => Response.json({}));
  brevo = vi.fn(async () => Response.json({ messageId: 'm1' }, { status: 201 }));
  vi.stubGlobal('fetch', (url: string, init: unknown) => (/statistics\/events|blockedContacts/.test(url) ? events(url, init) : brevo(url, init)));
  for (const [k, v] of Object.entries({ BREVO_API_KEY: 'test-key', UNSUBSCRIBE_SECRET: SECRET, CRON_SECRET: CRON, BUSINESS_NAME: 'ScopeIron', BUSINESS_MAILING_ADDRESS: '1 Test St', OUTREACH_SITE_URL: 'https://site.test', OUTREACH_ENABLED: 'true', OUTREACH_DRY_RUN: '' })) vi.stubEnv(k, v);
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
    // Exactly the one-click link: an opt-out emailed to an inbox is never recorded
    expect(body.headers['List-Unsubscribe']).toBe(`<${unsubscribeUrl('https://site.test', 'shop1@co1.ca', SECRET)}>`);
    expect(body.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(body.htmlContent).toContain('1 Test St');
    expect(admin.tables.outreach_leads[0]).toMatchObject({ status: 'sent', brevo_message_id: 'm1' });
    expect(body.textContent).toContain('1 Test St');
    expect(body.textContent).toContain(unsubscribeUrl('https://site.test', 'shop1@co1.ca', SECRET));
    expect(JSON.stringify(body)).not.toContain('{{');
    await run(admin);
    expect(brevo).toHaveBeenCalledTimes(1);
  });

  it('links each contractor to the calculator in their own province', async () => {
    await run(db([lead(1, { province: 'AB' }), lead(2, { province: 'ON' })]));
    const sent = brevo.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(sent.map((b) => /[?&]province=([A-Z]{2})\b/.exec(b.textContent)?.[1]).sort()).toEqual(['AB', 'ON']);
    for (const b of sent) expect(b.htmlContent).toMatch(/[?&](amp;)?province=(AB|ON)\b/);
  });

  it('escapes lead details in the HTML', async () => {
    await run(db([lead(1, { contact_name: '<img src=x>' })]));
    expect(JSON.parse(brevo.mock.calls[0][1].body).htmlContent).not.toContain('<img');
  });

  it('sends nothing when switched off, without a key, or over the cap', async () => {
    const off = { outreach_settings: [{ sending_enabled: false, daily_cap: 50 }] };
    expect((await run(db([lead(1)], off))).reason).toMatch(/switched off/);
    expect((await run(db([lead(1)], { outreach_settings: [] }))).reason).toMatch(/could not be read/);
    const cap = { outreach_settings: [{ sending_enabled: true, daily_cap: 1 }], outreach_send_log: [{ id: 'seed1', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' }, { id: 'today1', lead_id: 'l2', email: 'shop2@co2.ca', template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'sent', created_at: new Date().toISOString() }] };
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
  // Past sends are send-log rows: cap and warm-up count the log, not leads.sent_at (a follow-up overwrites that).
  const sentOn = (day: string, count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: `s-${day}-${i}`, lead_id: `old-${day}-${i}`, email: `s${day}${i}@old.ca`, template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'sent', created_at: `${day}T18:00:00Z` }));
  const seedRow: Row = { id: 'seed1', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' };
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
    const admin = db(queue(10), { ...settings, outreach_send_log: [seedRow, ...sentOn('2026-12-17', 28)] });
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

  it('sends only where it is between 8 and 4 local time, any day of the week', async () => {
    vi.setSystemTime('2026-12-17T13:30:00Z'); // 8:30 in Ontario, 7:30 in Saskatchewan
    const admin = db([lead(1), lead(2, { province: 'ON' }), lead(3, { province: 'Ontario' })]);
    expect(await run(admin)).toMatchObject({ sent: 1 });
    expect(admin.tables.outreach_leads.map((l) => l.status)).toEqual(['pending', 'sent', 'pending']);
    for (const closed of ['2026-12-18T04:00:00Z', '2026-12-19T03:00:00Z']) {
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
    const failing = db([lead(1)], {}, { failOn: ({ table, filters }: { table: string; filters: [string, string, unknown][] }) => (table === 'outreach_send_log' && filters.some((f) => f[0] === 'gt' && f[1] === 'created_at') ? { message: 'down' } : null) });
    expect((await run(failing)).reason).toMatch(/could not be (counted|read)/);
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('proof of consent, the send log and the stop rules', () => {
  it('never picks a lead without a basis, a source and a checked refusal notice', async () => {
    const admin = db([lead(1, { consent_basis: null }), lead(2, { consent_basis: 'bought_list' }), lead(3, { refusal_checked: false }), lead(4, { consent_source: ' ' })]);
    expect(await run(admin)).toMatchObject({ sent: 0, noConsent: 1 });
    expect(await run(admin, { dryRun: true })).toMatchObject({ wouldSend: 0 });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('needs a reason it is relevant and a real, past date, and lets a business relationship run out', async () => {
    const relationship = { consent_basis: 'existing_business_relationship' };
    const bad = [{ relevance_note: ' ' }, { relevance_note: null }, { consent_found_on: null }, { consent_found_on: 'last week' }, { consent_found_on: '2999-01-01' }, { ...relationship, consent_found_on: '2026-06-19' }];
    for (const extra of bad) expect(await run(db([lead(1, extra)])), JSON.stringify(extra)).toMatchObject({ sent: 0 });
    expect(brevo).not.toHaveBeenCalled();
    expect(await run(db([lead(1, { ...relationship, consent_found_on: '2026-06-21' })]))).toMatchObject({ sent: 1 });
  });

  it('sends nothing before the consent columns exist', async () => {
    const admin = db([lead(1)], {}, { failOn: ({ table, filters }: { table: string; filters: [string, string, unknown][] }) => (table === 'outreach_leads' && filters.some((f) => f[1] === 'consent_basis') ? { code: '42703', message: 'column does not exist' } : null) });
    expect((await run(admin)).reason).toMatch(/proof of consent/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('logs the template, consent and outcome of every send', async () => {
    const admin = db([lead(1), lead(2)]);
    await run(admin);
    expect(admin.tables.outreach_send_log).toHaveLength(3); // the seed proof row, then both sends
    expect(admin.tables.outreach_send_log[1]).toMatchObject({ lead_id: 'l1', email: 'shop1@co1.ca', template: 'step-1-intro', consent_basis: 'published_business_address', consent_source: 'https://co.ca/contact', outcome: 'sent', provider_message_id: 'm1' });
    brevo.mockImplementation(async () => { throw new Error('timeout'); });
    const lost = db([lead(1)]);
    await run(lost);
    expect(lost.tables.outreach_send_log[1]).toMatchObject({ outcome: 'uncertain', detail: 'timeout' });
  });

  it('does not send if the log cannot be written, and puts the lead back', async () => {
    const admin = db([lead(1)], {}, { failOn: ({ table }: { table: string }) => (table === 'outreach_send_log' ? { message: 'down' } : null) });
    expect((await run(admin)).reason).toMatch(/send log/);
    expect(brevo).not.toHaveBeenCalled();
    expect(admin.tables.outreach_leads[0].status).toBe('pending');
  });

  it('stops for review when more than 3% bounced in the last 7 days, but not for a single bounce', async () => {
    const past = (bounced: number, total: number) => Array.from({ length: total }, (_, i) => lead(i + 10, { status: i < bounced ? 'bounced' : 'sent', sent_at: '2026-12-15T18:00:00Z' }));
    const pastLog = (total: number): Row[] => [{ id: 'seed1', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' }, ...Array.from({ length: total }, (_, i) => ({ id: `past${i}`, lead_id: `l${i + 10}`, email: `shop${i + 10}@co${i + 10}.ca`, template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'sent', created_at: '2026-12-15T18:00:00Z' }))];
    const settings = { outreach_settings: [{ sending_enabled: true, daily_cap: 50 }] };
    expect((await run(db([lead(1), ...past(2, 50)], { ...settings, outreach_send_log: pastLog(50) }))).reason).toMatch(/2 of 50 emails bounced/);
    expect(brevo).not.toHaveBeenCalled();
    expect(await run(db([lead(1), ...past(1, 10)], { ...settings, outreach_send_log: pastLog(10) }))).toMatchObject({ sent: 1 });
    expect(await run(db([lead(1), ...past(2, 100)], { ...settings, outreach_send_log: pastLog(100) }))).toMatchObject({ sent: 1 });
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
  brevo.mockImplementation(async () => Response.json({ senders: [{ email: 'Outreach@scopeiron.ca', active: true }], domains: [] }));
  expect(await dry()).toMatchObject({ ok: true, senderVerified: true, outreach: { dryRun: true, sent: 0 } });
  brevo.mockImplementation(async () => Response.json({ senders: [{ email: 'outreach@scopeiron.ca', active: false }], domains: [] }));
  expect((await dry()).senderVerified).toBe(false);
  brevo.mockImplementation(async () => new Response('no', { status: 401 }));
  expect((await dry()).senderVerified).toBeNull();
  expect(brevo.mock.calls.every(([url, init]) => /^https:\/\/api\.brevo\.com\/v3\/senders(\/domains)?$/.test(url) && !init.method && !init.body)).toBe(true);
});

it('unsubscribing saves without needing a unique index, and twice is fine', async () => {
  const admin = db([]);
  mocks.admin = admin;
  const post = () => unsubscribe(new Request(unsubscribeUrl('https://site.test', 'Shop1@co1.ca', SECRET), { method: 'POST' }));
  expect((await post()).status).toBe(200);
  expect((await post()).status).toBe(200);
  expect(admin.tables.email_unsubscribes).toEqual([{ email: 'shop1@co1.ca', scope: 'marketing' }]);
});

describe('sending has to be asked for', () => {
  it('left out, undefined or anything but false is a dry run', async () => {
    for (const opts of [undefined, {}, { dryRun: undefined }, { dryRun: true }, { dryRun: 'false' as unknown as boolean }, { dryRun: 0 as unknown as boolean }]) {
      const admin = db([lead(1)]);
      const result = await runOutreachBatch(admin as unknown as Parameters<typeof runOutreachBatch>[0], opts);
      expect(result, JSON.stringify(opts)).toMatchObject({ dryRun: true, sent: 0, wouldSend: 1 });
      expect(admin.log.every((c) => c.op === 'select')).toBe(true);
    }
    expect(brevo).not.toHaveBeenCalled();
    expect(events).not.toHaveBeenCalled();
  });

  it('the n8n route previews on an empty body', async () => {
    mocks.admin = db([lead(1)]);
    for (const body of [undefined, '{}', '{"dryRun":null}', '{"dryRun":"no"}', 'junk']) {
      const res = await batch(new Request('https://site.test/api/cron/outreach', { method: 'POST', headers: { authorization: `Bearer ${CRON}` }, body }));
      expect((await res.json()).outreach).toMatchObject({ dryRun: true, sent: 0 });
    }
    expect(brevo).not.toHaveBeenCalled();
  });

  it('a live run needs OUTREACH_ENABLED to say yes, not just be missing', async () => {
    for (const value of ['', ' ', 'false', '0', '1', 'yes', 'on', 'maybe']) {
      vi.stubEnv('OUTREACH_ENABLED', value);
      expect((await run(db([lead(1)]))).reason, value).toMatch(/OUTREACH_ENABLED/);
    }
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the kill switch stops a batch that is already running', async () => {
    const admin = db([lead(1), lead(2), lead(3)]);
    brevo.mockImplementation(async () => {
      admin.tables.outreach_settings[0].sending_enabled = false;
      return Response.json({ messageId: 'm1' }, { status: 201 });
    });
    expect(await run(admin)).toMatchObject({ sent: 1, reason: expect.stringMatching(/switched off/) });
    expect(admin.tables.outreach_leads.map((l) => l.status)).toEqual(['sent', 'pending', 'pending']);
  });
});

describe('one suppression list', () => {
  const tell = (body: object, auth = `Bearer ${CRON}`) => suppressions(new Request('https://site.test/api/cron/suppressions', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) }));

  it('needs the cron secret and a clear instruction', async () => {
    mocks.admin = db([]);
    expect((await tell({ email: 'a@b.ca', reason: 'unsubscribe' }, 'Bearer wrong')).status).toBe(401);
    for (const bad of [{}, { email: 'a@b.ca' }, { email: 'nope', reason: 'bounce' }, { email: 'a@b.ca', reason: 'other' }, { sync: 'yes' }]) expect((await tell(bad)).status).toBe(400);
  });

  it.each([['not_interested', 'dnc', 'unsubscribed'], ['unsubscribe', 'unsubscribe', 'unsubscribed'], ['bounce', 'hard_bounce', 'bounced'], ['complaint', 'complaint', 'unsubscribed']])('%s from n8n stops every later send and reaches Brevo', async (reason, stored, status) => {
    const admin = db([lead(1), lead(2)]);
    mocks.admin = admin;
    for (let i = 0; i < 2; i++) expect(await (await tell({ email: 'Shop1@CO1.ca', reason })).json()).toEqual({ ok: true, brevo: true });
    expect(admin.tables.outreach_suppressions).toEqual([{ email: 'shop1@co1.ca', reason: stored, source: 'n8n' }]);
    expect(admin.tables.outreach_leads[0].status).toBe(status);
    expect(brevo.mock.calls[0][0]).toBe('https://api.brevo.com/v3/contacts');
    expect(JSON.parse(brevo.mock.calls[0][1].body)).toEqual({ email: 'shop1@co1.ca', emailBlacklisted: true, updateEnabled: true });
    brevo.mockClear();
    admin.tables.outreach_leads[0].status = 'pending'; // even if it is queued again by an import
    if (reason === 'complaint') {
      // One complaint stops everyone's email, not only that person's
      admin.tables.outreach_suppressions[0].created_at = NOW.toISOString();
      expect(await run(admin)).toMatchObject({ sent: 0, reason: expect.stringContaining('reported spam') });
      expect(brevo).not.toHaveBeenCalled();
      vi.setSystemTime('2026-12-29T18:00:00Z');
    }
    expect(await run(admin, { dryRun: true })).toMatchObject({ suppressed: 1, wouldSend: 1 });
    expect(await run(admin)).toMatchObject({ suppressed: 1, sent: 1 });
    expect(JSON.parse(brevo.mock.calls[0][1].body).to[0].email).toBe('shop2@co2.ca');
  });

  it("copies Brevo's blocked list, bounces and complaints into ours", async () => {
    events.mockImplementation(async (url: string) => {
      if (url.includes('blockedContacts')) return Response.json({ contacts: [{ email: 'Gone@a.ca', reason: { code: 'unsubscribedViaEmail' } }, { email: 'dead@a.ca', reason: { code: 'hardBounce' } }] });
      return Response.json(url.includes('spam') ? { events: [{ email: 'cross@a.ca' }] } : {});
    });
    const admin = db([]);
    mocks.admin = admin;
    expect(await (await tell({ sync: true })).json()).toEqual({ ok: true, refused: 3 });
    expect(admin.tables.outreach_suppressions.map((r) => [r.email, r.reason]).sort()).toEqual([['cross@a.ca', 'complaint'], ['dead@a.ca', 'hard_bounce'], ['gone@a.ca', 'unsubscribe']]);
    events.mockImplementation(async () => new Response('no', { status: 500 }));
    expect((await tell({ sync: true })).status).toBe(502);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the unsubscribe link still works when Brevo is down', async () => {
    brevo.mockImplementation(async () => { throw new Error('down'); });
    const admin = db([]);
    mocks.admin = admin;
    expect((await unsubscribe(new Request(unsubscribeUrl('https://site.test', 'a@b.ca', SECRET), { method: 'POST' }))).status).toBe(200);
    expect(admin.tables.email_unsubscribes).toHaveLength(1);
  });
});

describe('seed test', () => {
  const post = (body: unknown, auth = `Bearer ${CRON}`) => batch(new Request('https://site.test/api/cron/outreach', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const off = { outreach_settings: [{ id: true, sending_enabled: false, daily_cap: 50 }], outreach_send_log: [] as Row[] };
  const sentTo = () => brevo.mock.calls.map((c) => JSON.parse(c[1].body).to[0].email);

  it('reaches our own two inboxes only, with sending off, and logs both', async () => {
    const admin = db([lead(1)], { ...off, outreach_send_log: [] });
    mocks.admin = admin;
    const json = await (await post({ seed: true, dryRun: false, email: 'shop1@co1.ca', to: ['shop1@co1.ca'] })).json();
    expect(json.seed.results.map((r: Row) => r.outcome)).toEqual(['sent', 'sent']);
    expect(sentTo()).toEqual([...SEED_INBOXES]);
    expect(admin.tables.outreach_send_log).toMatchObject([{ outcome: 'sent', consent_basis: 'seed_test' }, { outcome: 'sent', consent_basis: 'seed_test' }]);
    expect(admin.tables.outreach_leads[0].status).toBe('pending');
    expect(JSON.parse(brevo.mock.calls[0][1].body).headers['List-Unsubscribe']).toContain(unsubscribeUrl('https://site.test', SEED_INBOXES[0], SECRET));
    // Opening our own test must not count as a campaign visit; a real lead's link never carries this
    for (const c of brevo.mock.calls) expect(JSON.parse(c[1].body).textContent).toMatch(/utm_campaign=step1-general\S*&sip_self=1/);
  });

  it('is a dry run by default, and needs the cron secret', async () => {
    const admin = db([], { ...off, outreach_send_log: [] });
    mocks.admin = admin;
    for (const dryRun of [undefined, null, true, 0, '', 'no']) expect((await (await post({ seed: true, dryRun })).json()).seed).toMatchObject({ dryRun: true });
    expect((await post({ seed: true, dryRun: false }, 'Bearer wrong')).status).toBe(401);
    expect((await post({ seed: 'yes', dryRun: false })).status).toBe(400);
    expect(brevo).not.toHaveBeenCalled();
    expect(admin.tables.outreach_send_log).toHaveLength(0);
  });

  it('sends nothing without OUTREACH_ENABLED, a readable opt-out list or a send log', async () => {
    const reason = async (admin: unknown) => { mocks.admin = admin; return (await (await post({ seed: true, dryRun: false })).json()).seed.reason; };
    expect(await reason(db([], off, { failOn: ({ table }: { table: string }) => (table === 'outreach_send_log' ? { message: 'missing' } : null) }))).toMatch(/send log/);
    expect(await reason(db([], off, { failOn: ({ table }: { table: string }) => (table === 'email_unsubscribes' ? { message: 'down' } : null) }))).toMatch(/opt-out/);
    vi.stubEnv('OUTREACH_ENABLED', '');
    expect(await reason(db([], off))).toMatch(/OUTREACH_ENABLED/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('skips an inbox that has unsubscribed', async () => {
    mocks.admin = db([], { ...off, outreach_send_log: [], email_unsubscribes: [{ email: SEED_INBOXES[0], scope: 'marketing' }] });
    expect((await (await post({ seed: true, dryRun: false })).json()).seed.results.map((r: Row) => r.outcome)).toEqual(['opted out', 'sent']);
    expect(sentTo()).toEqual([SEED_INBOXES[1]]);
  });

  it('a real batch refuses without a successful seed in the last 30 days, and reports seedReady on dry runs', async () => {
    const admin = db([lead(1)], { outreach_send_log: [] });
    expect(await run(admin, { dryRun: true })).toMatchObject({ seedReady: false, wouldSend: 1 });
    expect(await run(admin)).toMatchObject({ sent: 0, seedReady: false, reason: expect.stringContaining('seed test') });
    const stale = db([lead(1)], { outreach_send_log: [{ id: 's', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-11-01T00:00:00Z' }] });
    expect(await run(stale)).toMatchObject({ sent: 0, reason: expect.stringContaining('seed test') });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('unsubscribing also copies to the suppression list and pulls the lead from the queue', async () => {
    const admin = db([lead(1)]);
    mocks.admin = admin;
    expect((await unsubscribe(new Request(unsubscribeUrl('https://site.test', 'shop1@co1.ca', SECRET), { method: 'POST' }))).status).toBe(200);
    expect(admin.tables.outreach_suppressions).toMatchObject([{ email: 'shop1@co1.ca', reason: 'unsubscribe' }]);
    expect(admin.tables.outreach_leads[0].status).toBe('unsubscribed');
  });
});

describe('hourly batch on Vercel schedules', () => {
  const call = (query = '', auth = `Bearer ${CRON}`) => hourly(new Request(`https://site.test/api/cron/outreach${query}`, { headers: { authorization: auth } }));
  beforeEach(() => void vi.spyOn(console, 'info').mockImplementation(() => {}));

  it('has one schedule in every hour from 5 a.m. to 5 p.m. in Saskatchewan, each once a day as the free plan requires', () => {
    const { crons } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
    for (const c of crons) expect(c.schedule).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
    const hours = crons.filter((c) => c.path === '/api/cron/outreach').map((c) => Number(c.schedule.split(' ')[1]) - 6);
    expect(hours).toEqual(Array.from({ length: 13 }, (_, i) => i + 5));
    // The daily job makes one more call. runsPerDay has to match, or the cap is spread wrongly.
    expect(hours.length + crons.filter((c) => c.path === '/api/cron/daily').length).toBe(schedule.runsPerDay);
  });

  it('refuses a missing or wrong secret before touching anything', async () => {
    const admin = (mocks.admin = db([lead(1)]));
    vi.stubEnv('OUTREACH_DRY_RUN', 'false');
    for (const auth of ['', 'Bearer wrong']) expect((await call('', auth)).status).toBe(401);
    expect(admin.log).toHaveLength(0);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('sends only when OUTREACH_DRY_RUN is exactly false, and no query value can override that', async () => {
    for (const [value, query] of [['', ''], ['true', ''], ['', '?dryRun=false'], ['false', '?dryRun=1'], ['false', '?dryRun=true'], ['false', '?dryRun=']]) {
      mocks.admin = db([lead(1)]);
      vi.stubEnv('OUTREACH_DRY_RUN', value);
      expect((await (await call(query)).json()).outreach, `${value} ${query}`).toMatchObject({ dryRun: true, sent: 0 });
    }
    expect(brevo).not.toHaveBeenCalled();
    mocks.admin = db([lead(1)]);
    vi.stubEnv('OUTREACH_DRY_RUN', 'false');
    expect((await (await call()).json()).outreach).toMatchObject({ dryRun: false, sent: 1 });
  });

  it('a repeated call never emails the same contractor twice, and the off switch still stops it', async () => {
    vi.stubEnv('OUTREACH_DRY_RUN', 'false');
    // Both addresses have had their seed test, so the only email is the contractor's
    const outreach_send_log = [null, '[from outreach@send.scopeiron.ca]'].map((detail, i) => ({ id: `seed${i}`, consent_basis: 'seed_test', outcome: 'sent', detail, created_at: new Date(Date.now() - 86_400_000).toISOString() }));
    mocks.admin = db([lead(1)], { outreach_send_log });
    await call();
    await call();
    expect(brevo).toHaveBeenCalledTimes(1);
    mocks.admin = db([lead(2)], { outreach_settings: [{ id: true, sending_enabled: false, daily_cap: 30 }] });
    expect((await (await call()).json()).outreach.reason).toMatch(/switched off/);
    expect(brevo).toHaveBeenCalledTimes(1);
  });
});

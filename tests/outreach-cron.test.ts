// The cold outreach batch in the daily cron: switches, cap, opt-outs, dry run. fetch is replaced, so nothing is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { GET as daily } from '@/app/api/cron/daily/route';
import { POST as unsubscribe } from '@/app/api/email/unsubscribe/route';
import { runOutreachBatch } from '@/lib/outreach';
import { unsubscribeUrl } from '@/lib/trial-emails';

const SECRET = 'u'.repeat(40);
const CRON = 'c'.repeat(40);
type Row = Record<string, unknown>;
const lead = (n: number, extra: Row = {}): Row => ({ id: `l${n}`, email: `shop${n}@co${n}.ca`, company_name: `Shop ${n}`, contact_name: null, personalized_line: null, status: 'pending', created_at: `2026-12-0${n}`, sent_at: '', ...extra });
const db = (leads: Row[], extra: Record<string, Row[]> = {}, options = {}) =>
  fakeSupabase({ outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }], outreach_leads: leads, outreach_suppressions: [], email_unsubscribes: [], ...extra }, options);
const run = (admin: unknown, opts = {}) => runOutreachBatch(admin as Parameters<typeof runOutreachBatch>[0], opts);

let brevo: ReturnType<typeof vi.fn>;
beforeEach(() => {
  brevo = vi.fn(async () => Response.json({ messageId: 'm1' }, { status: 201 }));
  vi.stubGlobal('fetch', brevo);
  for (const [k, v] of Object.entries({ BREVO_API_KEY: 'test-key', UNSUBSCRIBE_SECRET: SECRET, CRON_SECRET: CRON, BUSINESS_NAME: 'ScopeIron', BUSINESS_MAILING_ADDRESS: '1 Test St', OUTREACH_SITE_URL: 'https://site.test', OUTREACH_DRY_RUN: '' })) vi.stubEnv(k, v);
});
afterEach(() => {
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

  it('never retries a send that may have gone out', async () => {
    brevo.mockImplementation(async () => { throw new Error('timeout'); });
    const admin = db([lead(1)]);
    expect(await run(admin)).toMatchObject({ uncertain: 1 });
    expect(admin.tables.outreach_leads[0].status).toBe('uncertain');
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

it('unsubscribing saves without needing a unique index, and twice is fine', async () => {
  const admin = db([]);
  mocks.admin = admin;
  const post = () => unsubscribe(new Request(unsubscribeUrl('https://site.test', 'Shop1@co1.ca', SECRET), { method: 'POST' }));
  expect((await post()).status).toBe(200);
  expect((await post()).status).toBe(200);
  expect(admin.tables.email_unsubscribes).toEqual([{ email: 'shop1@co1.ca', scope: 'marketing' }]);
});

// Outreach monitoring: overlapping runs can't pass the daily or domain cap, a repeated recipient stops sending,
// and the daily report keeps attempts apart from Brevo's delivery outcomes, counts each outcome once, and warns
// at its written-down thresholds. fetch is replaced, so nothing is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as outreachRoute } from '@/app/api/cron/outreach/route';
import type { EmailSettings } from '@/lib/automation';
import { runOutreachBatch } from '@/lib/outreach';
import { alertsFor, outreachDailyReport, previousReginaDate, reginaDayStart, renderOutreachReport, sendOutreachReport, type OutreachDailyReport } from '@/lib/outreach-report';

type Row = Record<string, unknown>;
const CRON = 'c'.repeat(40);
const lead = (n: number, extra: Row = {}): Row => ({
  id: `l${n}`,
  email: `shop${n}@co${n}.ca`,
  company_name: `Shop ${n}`,
  contact_name: null,
  personalized_line: null,
  trade: 'electrical',
  province: 'SK',
  status: 'pending',
  created_at: '2026-12-01',
  sent_at: '',
  consent_basis: 'published_business_address',
  consent_source: 'https://co.ca/contact',
  consent_found_on: '2026-12-01',
  relevance_note: 'They quote service upgrades',
  refusal_checked: true,
  ...extra,
});
const seedRow: Row = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-21T17:00:00Z' };
const logRow = (id: string, extra: Row = {}): Row => ({
  id,
  lead_id: `lead-${id}`,
  email: `${id}@${id}.ca`,
  template: 'step-1-electrical',
  consent_basis: 'published_business_address',
  outcome: 'sent',
  provider_message_id: `<${id}@smtp-relay.mailin.fr>`,
  detail: null,
  created_at: '2026-12-27T15:00:00Z',
  ...extra,
});
const db = (tables: Record<string, Row[]>, options = {}) =>
  fakeSupabase(
    {
      outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }],
      outreach_leads: [],
      outreach_suppressions: [],
      email_unsubscribes: [],
      outreach_email_events: [],
      automation_runs: [],
      outreach_send_log: [seedRow],
      ...tables,
    },
    options,
  );
type Admin = Parameters<typeof runOutreachBatch>[0];

const SEND_NOW = new Date('2026-12-17T18:00:00Z'); // Thursday noon in Saskatchewan, week 1
let brevoSend: ReturnType<typeof vi.fn>;
let brevoLog: ReturnType<typeof vi.fn>;
beforeEach(() => {
  brevoSend = vi.fn(async () => Response.json({ messageId: '<new@smtp-relay.mailin.fr>' }, { status: 201 }));
  brevoLog = vi.fn(async () => Response.json({ events: [] }));
  vi.stubGlobal('fetch', (url: string, init: unknown) => {
    if (/statistics\/events\?startDate/.test(url)) return brevoLog(url, init);
    if (/statistics\/events|blockedContacts/.test(url)) return Promise.resolve(Response.json({}));
    return brevoSend(url, init);
  });
  vi.stubEnv('BREVO_API_KEY', 'test-key');
  vi.stubEnv('BUSINESS_MAILING_ADDRESS', '1 Test St, Moose Jaw, SK');
  vi.stubEnv('OUTREACH_ENABLED', 'true');
  vi.stubEnv('UNSUBSCRIBE_SECRET', 'u'.repeat(40));
  vi.stubEnv('CRON_SECRET', CRON);
  vi.stubEnv('OPERATOR_EMAIL', 'ops@scopeiron.ca');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** An overlapping run writing its own attempted row at the moment this run writes one. */
const overlapping = (rows: Row[]) => {
  let done = false;
  return {
    failOn: ({ table, op }: { table: string; op: string }) => {
      if (table === 'outreach_send_log' && op === 'insert' && !done) {
        done = true;
        rows.forEach((r) => admin().tables.outreach_send_log.push(r));
      }
      return null;
    },
  };
};
let current: ReturnType<typeof db>;
const admin = () => current;

describe('overlapping runs never pass a cap', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: SEND_NOW }));

  it('holds back when another run took the last slot of the day between the count and the send', async () => {
    const other = { id: 'other', lead_id: 'lx', email: 'x@else.ca', template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'attempted', created_at: SEND_NOW.toISOString() };
    current = db({ outreach_settings: [{ sending_enabled: true, daily_cap: 1 }], outreach_leads: [lead(1)] }, overlapping([other]));
    const result = await runOutreachBatch(current as unknown as Admin, { dryRun: false });
    expect(brevoSend).not.toHaveBeenCalled();
    expect(result.sent).toBe(0);
    expect(result.reason).toBe('daily cap reached');
    const mine = current.tables.outreach_send_log.find((r) => r.lead_id === 'l1')!;
    expect(mine.outcome).toBe('refused');
    expect(String(mine.detail)).toMatch(/^held back: an overlapping run reached the daily cap/);
    expect(current.tables.outreach_leads[0].status).toBe('pending');
  });

  it('holds back a domain that another run filled meanwhile, and goes on to the next lead', async () => {
    const others = ['a', 'b'].map((x) => ({ id: `o${x}`, lead_id: `lo${x}`, email: `${x}@co1.ca`, template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'attempted', created_at: SEND_NOW.toISOString() }));
    current = db({ outreach_leads: [lead(1), lead(2, { created_at: '2026-12-02' })] }, overlapping(others));
    const result = await runOutreachBatch(current as unknown as Admin, { dryRun: false });
    expect(result.domainSkipped).toBe(1);
    expect(brevoSend).toHaveBeenCalledTimes(1);
    expect(current.tables.outreach_leads.find((l) => l.id === 'l1')!.status).toBe('pending');
    expect(current.tables.outreach_leads.find((l) => l.id === 'l2')!.status).toBe('sent');
  });

  it('logs every send as attempted before Brevo is called', async () => {
    current = db({ outreach_leads: [lead(1)] });
    const seen: unknown[] = [];
    brevoSend.mockImplementation(async () => {
      seen.push(current.tables.outreach_send_log.find((r) => r.lead_id === 'l1')?.outcome);
      return Response.json({ messageId: 'm' }, { status: 201 });
    });
    await runOutreachBatch(current as unknown as Admin, { dryRun: false });
    expect(seen).toEqual(['attempted']);
  });
});

describe('a repeated recipient stops sending', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: SEND_NOW }));

  it('stops for review when one address got the same step twice in 7 days', async () => {
    const twice = [logRow('d1', { email: 'dup@co.ca', created_at: '2026-12-15T15:00:00Z' }), logRow('d2', { email: 'DUP@co.ca', created_at: '2026-12-16T15:00:00Z' })];
    current = db({ outreach_leads: [lead(1)], outreach_send_log: [seedRow, ...twice] });
    const result = await runOutreachBatch(current as unknown as Admin, { dryRun: false });
    expect(result.reason).toMatch(/^stopped for review: one address was sent step 1 twice/);
    expect(brevoSend).not.toHaveBeenCalled();
  });

  it('a step 2 after a step 1 is a follow-up, not a repeat', async () => {
    const steps = [logRow('s1', { email: 'one@co.ca', created_at: '2026-12-11T15:00:00Z' }), logRow('s2', { email: 'one@co.ca', template: 'step-2-electrical', created_at: '2026-12-16T15:00:00Z' })];
    current = db({ outreach_leads: [lead(1)], outreach_send_log: [seedRow, ...steps] });
    const result = await runOutreachBatch(current as unknown as Admin, { dryRun: false });
    expect(result.reason).toBeUndefined();
    expect(result.sent).toBe(1);
  });

  it('refused and seed rows never count as a repeat', async () => {
    const rows = [logRow('r1', { email: 'r@co.ca', outcome: 'refused' }), logRow('r2', { email: 'r@co.ca', created_at: '2026-12-16T15:00:00Z' }), { ...seedRow, id: 'seed2' }];
    current = db({ outreach_leads: [lead(1)], outreach_send_log: [seedRow, ...rows] });
    expect((await runOutreachBatch(current as unknown as Admin, { dryRun: false })).sent).toBe(1);
  });
});

describe('a marked reply stops the follow-up', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: SEND_NOW }));

  it.each([
    ['interested', 'replied', null],
    ['not_interested', 'unsubscribed', 'dnc'],
    ['unsubscribe', 'unsubscribed', 'unsubscribe'],
    ['bounce', 'bounced', 'hard_bounce'],
  ])('%s: step 2 is due, the reply is marked, and the next live run sends that lead nothing', async (classification, status, reason) => {
    // Step 1 went out 5 days ago, so step 2 is due (4 days)
    const sent = lead(1, { status: 'sent', sent_at: '2026-12-12T18:00:00Z' });
    current = db({ outreach_leads: [sent], outreach_send_log: [seedRow, logRow('s1', { lead_id: 'l1', email: 'shop1@co1.ca', created_at: '2026-12-12T18:00:00Z' })] });
    const before = await runOutreachBatch(current as unknown as Admin, { dryRun: true });
    expect(before.byStep[2]).toBe(1);

    const { markReply } = await import('@/lib/outreach-reply');
    expect(await markReply(current as unknown as Parameters<typeof markReply>[0], { email: 'shop1@co1.ca', classification })).toMatchObject({ ok: true, status });
    if (reason) expect(current.tables.outreach_suppressions).toMatchObject([{ email: 'shop1@co1.ca', reason }]);
    else expect(current.tables.outreach_suppressions).toEqual([]);

    const after = await runOutreachBatch(current as unknown as Admin, { dryRun: false });
    expect(after.byStep[2]).toBe(0);
    expect(brevoSend).not.toHaveBeenCalled();
    expect(current.tables.outreach_leads[0]).toMatchObject({ status, reply_classification: classification });
  });

  it('a reply from the webhook (an inbound relay) ends the sequence too', async () => {
    const { ingestBrevoEvents } = await import('@/lib/brevo-events');
    current = db({
      outreach_leads: [lead(1, { status: 'sent', sent_at: '2026-12-12T18:00:00Z' })],
      outreach_send_log: [seedRow, logRow('s1', { lead_id: 'l1', email: 'shop1@co1.ca', created_at: '2026-12-12T18:00:00Z', provider_message_id: '<s1@relay>' })],
    });
    const summary = await ingestBrevoEvents(current as unknown as Admin, [{ event: 'reply', 'message-id': '<s1@relay>', ts_epoch: SEND_NOW.getTime() - 1000 }], SEND_NOW);
    expect(summary.repliesMarked).toBe(1);
    expect((await runOutreachBatch(current as unknown as Admin, { dryRun: false })).byStep[2]).toBe(0);
    expect(brevoSend).not.toHaveBeenCalled();
  });
});

const REPORT_NOW = new Date('2026-12-27T22:00:00Z'); // 4 p.m. in Regina
const day = () => [
  logRow('m1', { created_at: '2026-12-27T14:48:06Z' }),
  logRow('m2', { created_at: '2026-12-27T14:48:07Z', template: 'step-2-electrical' }),
  logRow('m3', { created_at: '2026-12-27T19:00:00Z' }),
  logRow('m4', { created_at: '2026-12-27T21:30:00Z' }),
  logRow('r1', { outcome: 'refused', provider_message_id: null, detail: 'HTTP 401: key not found' }),
  logRow('h1', { outcome: 'refused', provider_message_id: null, detail: 'held back: an overlapping run reached the daily cap first' }),
  logRow('yesterday', { created_at: '2026-12-27T05:59:59Z' }),
];
const event = (id: string, event: string, extra: Row = {}): Row => ({
  provider_message_id: `${id}@smtp-relay.mailin.fr`,
  event,
  bounce_type: null,
  proxy_open: false,
  is_test: false,
  occurred_at: '2026-12-27T16:00:00Z',
  received_at: '2026-12-27T16:00:01Z',
  ...extra,
});

describe('the daily report', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: REPORT_NOW }));

  it('keeps attempts apart from delivery and counts each outcome once, from both sources', async () => {
    brevoLog.mockImplementation(async () =>
      Response.json({ events: [{ messageId: '<m1@smtp-relay.mailin.fr>', event: 'delivered' }, { messageId: '<m1@smtp-relay.mailin.fr>', event: 'requests' }, { messageId: '<m3@smtp-relay.mailin.fr>', event: 'deferred' }, { messageId: '<someone-else>', event: 'delivered' }] }),
    );
    current = db({
      outreach_leads: [lead(1), lead(2, { refusal_checked: false })],
      outreach_send_log: [seedRow, { ...seedRow, id: 'seed-today', created_at: '2026-12-27T15:00:00Z' }, ...day()],
      // A webhook redelivery is a second row only if Brevo changed the timestamp; either way one message counts once
      outreach_email_events: [event('m1', 'delivered'), event('m1', 'delivered', { occurred_at: '2026-12-27T16:00:05Z' }), event('m2', 'bounced', { bounce_type: 'hard' }), event('m1', 'opened', { proxy_open: true }), event('seed', 'delivered', { is_test: true })],
    });
    const r = await outreachDailyReport(current as unknown as Admin, { apiKey: 'test-key' });
    expect(r.date).toBe('2026-12-27');
    expect(r.attempts).toEqual({ attempted: 6, accepted: 4, refused: 1, heldBack: 1, uncertain: 0, inFlight: 0, byStep: { 1: 3, 2: 1, 3: 0 } });
    expect(r.delivery).toMatchObject({ source: 'brevo+webhook', delivered: 1, hardBounced: 1, deferred: 1, proxyOpened: 1, opened: 0, awaiting: 2, awaitingOverWarn: 1 });
    expect(r.sending).toMatchObject({ week: 1, dailyCap: 30, counted: 4, remaining: 26 });
    expect(r.queue.pendingEligible).toBe(1);
    expect(r.queue.pendingNotEligible).toBe(1);
    const codes = r.alerts.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(['brevo_auth', 'bounced', 'awaiting_delivery', 'deferred', 'queue_low']));
    expect(r.alerts.find((a) => a.code === 'brevo_auth')!.level).toBe('critical');
    expect(JSON.stringify(r)).not.toMatch(/@/);
  });

  it('falls back to the webhook alone when Brevo cannot be read, and never calls the send endpoint', async () => {
    brevoLog.mockImplementation(async () => new Response('busy', { status: 429 }));
    current = db({ outreach_send_log: [seedRow, ...day()], outreach_email_events: [event('m1', 'delivered')] });
    const r = await outreachDailyReport(current as unknown as Admin, { apiKey: 'test-key' });
    expect(r.delivery.source).toBe('webhook');
    expect(r.delivery.delivered).toBe(1);
    expect(brevoSend).not.toHaveBeenCalled();
  });

  it('reports another Regina day by date, from 06:00 UTC to 06:00 UTC', async () => {
    expect(reginaDayStart('2026-12-27').toISOString()).toBe('2026-12-27T06:00:00.000Z');
    expect(previousReginaDate(REPORT_NOW)).toBe('2026-12-26');
    current = db({ outreach_send_log: [seedRow, ...day()] });
    const r = await outreachDailyReport(current as unknown as Admin, { date: '2026-12-26' });
    expect(r.attempts.attempted).toBe(1);
    expect(r.delivery.source).toBe('webhook');
  });

  it('throws rather than report on a failed read', async () => {
    current = db({}, { failOn: ({ table }: { table: string }) => (table === 'outreach_email_events' ? { message: 'down' } : null) });
    await expect(outreachDailyReport(current as unknown as Admin)).rejects.toThrow(/could not be read/);
  });

  it('renders counts only', async () => {
    current = db({ outreach_send_log: [seedRow, ...day()], outreach_email_events: [event('m1', 'delivered')] });
    const { subject, text, html } = renderOutreachReport(await outreachDailyReport(current as unknown as Admin));
    expect(subject).toMatch(/^ScopeIron outreach 2026-12-27: 4 sent, 1 delivered, \d+ critical$/);
    expect(text + html).not.toMatch(/@/);
  });
});

const base = (): OutreachDailyReport => ({
  date: '2026-12-27',
  timezone: 'America/Regina',
  generatedAt: REPORT_NOW.toISOString(),
  sending: { enabled: true, week: 1, dailyCap: 30, counted: 10, remaining: 20, stopReason: null },
  attempts: { attempted: 10, accepted: 10, refused: 0, heldBack: 0, uncertain: 0, inFlight: 0, byStep: { 1: 10, 2: 0, 3: 0 } },
  delivery: { delivered: 10, deferred: 0, softBounced: 0, hardBounced: 0, blocked: 0, invalid: 0, error: 0, complained: 0, unsubscribed: 0, opened: 0, proxyOpened: 0, clicked: 0, source: 'brevo+webhook', awaiting: 0, awaitingOverWarn: 0 },
  suppressions: {},
  replies: {},
  queue: { pendingEligible: 200, pendingNotEligible: 0, followUpsDue: 0, replied: 0, uncertain: 0, stuckProcessing: 0 },
  last7Days: { sends: 100, hardBounces: 0, complaints: 0, unsubscribes: 0 },
  alerts: [],
});
const ctx = { brevoDelivered: 10, webhookSeen: 10, lastWebhookAt: 0, now: REPORT_NOW, todayDailyCap: 30 };
const codes = (r: OutreachDailyReport, log: Row[] = [], c = ctx) => alertsFor(r, log as never, c).map((a) => `${a.level}:${a.code}`);

describe('alert thresholds', () => {
  it('a quiet day has no alerts', () => expect(codes(base())).toEqual([]));

  it('the sender\'s stop rules and a paused switch are reported, never acted on here', () => {
    expect(codes({ ...base(), sending: { ...base().sending, stopReason: 'someone reported spam in the last 7 days', enabled: false } })).toEqual(['critical:sending_stopped', 'info:paused']);
  });

  it('a cap passed, a repeated recipient or an overfilled domain is critical', () => {
    const log = [logRow('a', { email: 'a@x.ca' }), logRow('b', { email: 'a@x.ca' }), logRow('c', { email: 'c@x.ca' })];
    expect(codes({ ...base(), sending: { ...base().sending, counted: 31 } }, log)).toEqual(['critical:cap_exceeded', 'critical:duplicate_recipient', 'critical:domain_cap_exceeded']);
  });

  it('unsubscribes warn at 2 and over 2% of 7 days\' sends, not before', () => {
    expect(codes({ ...base(), last7Days: { ...base().last7Days, unsubscribes: 2 } })).toEqual([]);
    expect(codes({ ...base(), last7Days: { ...base().last7Days, unsubscribes: 3 } })).toEqual(['warning:unsubscribe_spike']);
  });

  it('repeated API failures warn at 2; an uncertain send always warns', () => {
    expect(codes({ ...base(), attempts: { ...base().attempts, refused: 1 } })).toEqual([]);
    expect(codes({ ...base(), attempts: { ...base().attempts, refused: 1, uncertain: 1 } })).toEqual(['warning:api_failures', 'warning:uncertain']);
  });

  it('a silent webhook, a short queue and a complaint are named', () => {
    expect(codes(base(), [], { ...ctx, webhookSeen: 0 })).toEqual(['warning:webhook_silent']);
    expect(codes({ ...base(), queue: { ...base().queue, pendingEligible: 89 } })).toEqual(['warning:queue_low']);
    expect(codes({ ...base(), queue: { ...base().queue, pendingEligible: 90 } })).toEqual([]);
    expect(codes({ ...base(), delivery: { ...base().delivery, complained: 1 } })).toEqual(['critical:complaint']);
  });
});

const settings = { siteUrl: 'https://scopeiron.ca', secret: 's'.repeat(40), sender: { business: 'ScopeIron', address: '1 Test St' }, config: {} } as unknown as EmailSettings;

describe('the operator email', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: REPORT_NOW }));

  it('goes to the operator only, once per date', async () => {
    current = db({ outreach_send_log: [seedRow, ...day()] });
    const send = vi.fn(async () => ({ ok: true as const }));
    const first = await sendOutreachReport(current as unknown as Admin, { settings, send });
    const second = await sendOutreachReport(current as unknown as Admin, { settings, send });
    expect(first.emailed).toBe(true);
    expect(second).toMatchObject({ emailed: false, skipped: 'already sent for this date' });
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0] as unknown as [{ to: string }])[0].to).toBe('ops@scopeiron.ca');
    expect(current.tables.automation_runs).toEqual([expect.objectContaining({ job: 'outreach-report', run_date: '2026-12-27' })]);
  });

  it('a failed send is not recorded, so it is tried again', async () => {
    current = db({});
    const send = vi.fn(async () => ({ ok: false as const, error: 'down', kind: 'transient' as never, uncertain: false }));
    expect(await sendOutreachReport(current as unknown as Admin, { settings, send })).toMatchObject({ emailed: false, skipped: 'the email could not be sent' });
    expect(current.tables.automation_runs).toEqual([]);
  });

  it('without an operator address or email settings it says so and sends nothing', async () => {
    current = db({});
    const send = vi.fn();
    expect(await sendOutreachReport(current as unknown as Admin, { settings: null, send })).toMatchObject({ skipped: 'email is not configured' });
    vi.stubEnv('OPERATOR_EMAIL', '');
    vi.stubEnv('EMAIL_REPLY_TO', '');
    expect(await sendOutreachReport(current as unknown as Admin, { settings, send })).toMatchObject({ skipped: 'no operator address (OPERATOR_EMAIL)' });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('the cron route', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: REPORT_NOW }));
  const call = (body: unknown) => outreachRoute(new Request('https://scopeiron.ca/api/cron/outreach', { method: 'POST', headers: { authorization: `Bearer ${CRON}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }));

  it('returns the report without sending, emails it only with dryRun false, and needs the cron secret', async () => {
    current = db({ outreach_send_log: [seedRow, ...day()] });
    mocks.admin = current;
    const res = await call({ report: true });
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.report.attempts.accepted).toBe(4);
    // email: true without dryRun false is still only the report
    expect((await (await call({ report: true, email: true })).json()).report).toBeDefined();
    expect(brevoSend).not.toHaveBeenCalled();
    const denied = await outreachRoute(new Request('https://scopeiron.ca/api/cron/outreach', { method: 'POST', body: JSON.stringify({ report: true }) }));
    expect(denied.status).toBe(401);
  });
});

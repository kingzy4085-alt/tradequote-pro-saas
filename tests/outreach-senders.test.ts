// Several sending addresses: the config, the warm-up ramp, the pause, rotation, and proof that with today's config
// nothing about live sending changes. fetch is replaced, so nothing is ever sent.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ config: null as unknown, admin: null as unknown, seeded: false }));
vi.mock('@/lib/sending-domains.json', () => ({ get default() { return mocks.config; } }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { GET as hourlyRoute, POST as outreachRoute } from '@/app/api/cron/outreach/route';
import { runDueSeedTests, runOutreachBatch, runSeedTest } from '@/lib/outreach';
import { alertsFor, outreachDailyReport, renderOutreachReport } from '@/lib/outreach-report';
import { SenderPlan, firstSender, globalCap, markOutcomes, markSender, parseSenderConfig, rampStage, senderOf, senderStatuses, type SenderConfig, type SentEmail } from '@/lib/outreach-senders';

type Row = Record<string, unknown>;
type Admin = Parameters<typeof runOutreachBatch>[0];
const DAY = 86_400_000;
const LIVE = 'outreach@scopeiron.ca';
const SEND = 'outreach@send.scopeiron.ca';
const GO = 'outreach@go.scopeiron.ca';
const real = () => JSON.parse(readFileSync('lib/sending-domains.json', 'utf8'));
/** Today's config with send.scopeiron.ca switched on, and any change on top. */
const twoSenders = (change: (c: any) => void = () => {}) => {
  const c = real();
  Object.assign(c.senders[1], { enabled: true, startDate: '2026-12-17' });
  change(c);
  return c;
};
const valid = (raw: unknown): SenderConfig => {
  const parsed = parseSenderConfig(raw);
  if ('error' in parsed) throw new Error(parsed.error);
  return parsed.config;
};

const NOW = new Date('2026-12-30T18:00:00Z'); // noon in Saskatchewan
const at = (daysAgo: number, minutes = 0) => new Date(NOW.getTime() - daysAgo * DAY + minutes * 60_000).toISOString();
const lead = (n: number, extra: Row = {}): Row => ({
  id: `l${n}`, email: `shop${n}@co${n}.ca`, company_name: `Shop ${n}`, contact_name: null, personalized_line: null, trade: 'electrical', province: 'SK', status: 'pending',
  created_at: '2026-12-01', sent_at: '', consent_basis: 'published_business_address', consent_source: 'https://co.ca/contact', consent_found_on: '2026-12-01', relevance_note: 'They quote service upgrades', refusal_checked: true, ...extra,
});
const seedRow: Row = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: at(1) };
/** A seed test that went out from send.scopeiron.ca, which it needs before it may send. */
const sendSeed: Row = { ...seedRow, id: 'seed2', detail: `[from ${SEND}]` };
const logged = (id: string, daysAgo: number, extra: Row = {}): Row => ({ id, lead_id: `lead-${id}`, email: `${id}@${id}.ca`, template: 'step-1-electrical', consent_basis: 'published_business_address', outcome: 'sent', provider_message_id: `<${id}@relay>`, detail: null, created_at: at(daysAgo), ...extra });
const many = (count: number, daysAgo: number, prefix: string, extra: Row = {}) => Array.from({ length: count }, (_, i) => logged(`${prefix}${i}`, daysAgo, extra));
const bounce = (id: string, daysAgo: number): Row => ({ id: `e-${id}`, email: `${id}@${id}.ca`, provider_message_id: `${id}@relay`, event: 'bounced', bounce_type: 'hard', is_test: false, occurred_at: at(daysAgo, 1), received_at: at(daysAgo, 1) });
const db = (tables: Record<string, Row[]>, options = {}) =>
  fakeSupabase({ outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 30 }], outreach_leads: [], outreach_suppressions: [], email_unsubscribes: [], outreach_email_events: [], automation_runs: [], outreach_send_log: [seedRow], ...tables, ...(tables.outreach_send_log?.includes(sendSeed) || !mocks.seeded ? {} : { outreach_send_log: [sendSeed, ...(tables.outreach_send_log ?? [seedRow])] }) }, options);
const run = (admin: unknown, dryRun = false) => runOutreachBatch(admin as Admin, { dryRun });

let brevo: ReturnType<typeof vi.fn>;
let verified: ReturnType<typeof vi.fn>;
const bodies = () => brevo.mock.calls.map(([, init]) => JSON.parse(init.body));
beforeEach(() => {
  mocks.config = real();
  mocks.seeded = false;
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  let n = 0;
  brevo = vi.fn(async () => Response.json({ messageId: `<new${n++}@relay>` }, { status: 201 }));
  verified = vi.fn(async () => Response.json({ senders: [LIVE, SEND, GO].map((email) => ({ email, active: true })) }));
  vi.stubGlobal('fetch', (url: string, init: unknown) => (/statistics\/events|blockedContacts/.test(url) ? Promise.resolve(Response.json({})) : url.endsWith('/v3/senders') ? verified(url, init) : brevo(url, init)));
  vi.stubEnv('BREVO_API_KEY', 'test-key');
  vi.stubEnv('BUSINESS_MAILING_ADDRESS', '1 Test St, Moose Jaw, SK');
  vi.stubEnv('OUTREACH_ENABLED', 'true');
  vi.stubEnv('UNSUBSCRIBE_SECRET', 'u'.repeat(40));
  vi.stubEnv('CRON_SECRET', 'c'.repeat(40));
  vi.stubEnv('EMAIL_REPLY_TO', '');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the config file', () => {
  it('is valid, with only the live sender on', () => {
    const c = valid(real());
    expect(c.senders.filter((s) => s.enabled).map((s) => s.address)).toEqual([LIVE]);
    expect(c.senders.find((s) => s.address === SEND)).toMatchObject({ enabled: false });
    expect(c.ramp).toEqual([20, 40, 75, 110, 150, 225, 300]);
  });

  it.each<[string, (c: any) => void]>([
    ['a mail. subdomain', (c) => Object.assign(c.senders[1], { address: 'outreach@mail.scopeiron.ca', domain: 'mail.scopeiron.ca' })],
    ['a mail. subdomain that is off', (c) => c.senders.push({ address: 'a@mail.scopeiron.ca', domain: 'mail.scopeiron.ca', enabled: false, startDate: null })],
    ['mail deeper in the name', (c) => Object.assign(c.senders[1], { address: 'a@go.mail.scopeiron.ca', domain: 'go.mail.scopeiron.ca' })],
    ['another domain', (c) => Object.assign(c.senders[1], { address: 'a@example.com', domain: 'example.com' })],
    ['an address off its domain', (c) => Object.assign(c.senders[1], { address: 'outreach@mail.scopeiron.ca' })],
    ['enabled as text', (c) => (c.senders[1].enabled = 'false')],
    ['no start date while on', (c) => (c.senders[1].startDate = null)],
    ['a date that does not exist', (c) => (c.senders[1].startDate = '2027-02-30')],
    ['a new subdomain skipping the warm-up', (c) => (c.senders[1].alreadyWarm = true)],
    ['one domain twice', (c) => c.senders.push({ ...c.senders[1], address: 'hello@send.scopeiron.ca' })],
    ['the first sender removed', (c) => c.senders.shift()],
    ['no senders', (c) => (c.senders = [])],
    ['a ramp that goes down', (c) => (c.ramp = [20, 10])],
    ['a rate of 2 for 2%', (c) => (c.pause.maxBounceRate = 2)],
    ['no pause rules', (c) => delete c.pause],
    ['no global cap', (c) => delete c.globalDailyCap],
  ])('refuses %s, and then nothing sends', async (_, change) => {
    const c = twoSenders(change);
    expect(parseSenderConfig(c)).toHaveProperty('error');
    mocks.config = c;
    const result = await run(db({ outreach_leads: [lead(1)] }));
    expect(result.reason).toMatch(/^lib\/sending-domains\.json is not valid/);
    expect((await runSeedTest(db({}) as unknown as Admin, { dryRun: false })).reason).toMatch(/not valid/);
    expect(brevo).not.toHaveBeenCalled();
    expect(globalCap(30, 30)).toBe(0);
  });

  it.each([null, [], 'x', 1])('refuses %j', (raw) => expect(parseSenderConfig(raw)).toHaveProperty('error'));
});

describe('the sender on the send log', () => {
  it('marks every sender but the first, after any error text', () => {
    expect(markSender(undefined, LIVE)).toBeUndefined();
    expect(markSender('HTTP 500: x', LIVE)).toBe('HTTP 500: x');
    expect(markSender(undefined, SEND)).toBe(`[from ${SEND}]`);
    expect(senderOf(markSender('HTTP 401: key', SEND))).toBe(SEND);
    expect(markSender('HTTP 401: key', SEND)).toMatch(/^HTTP 401\b/); // the report reads the start
    for (const none of [null, undefined, '', 'timeout']) expect(senderOf(none)).toBe(LIVE);
    expect(senderOf('Scrubbed')).toBeNull();
  });

  it('a lead belongs to whoever sent its first email', () => {
    expect(firstSender([{ template: 'step-2-followup', created_at: at(1), detail: null }, { template: 'step-1-hvac', created_at: at(5), detail: `[from ${SEND}]` }])).toBe(SEND);
    expect(firstSender([{ template: 'step-1-hvac', created_at: at(5) }])).toBe(LIVE);
    expect(firstSender([])).toBeNull();
  });

  it('counts a bounce once, on the send it belongs to, and ignores strangers', () => {
    const rows = [logged('a', 5), logged('a', 1, { id: 'a2', provider_message_id: '<a2@relay>' })] as never[];
    const signals = [{ kind: 'bounce', email: 'A@a.ca', messageId: 'a@relay', at: at(5, 1) }, { kind: 'bounce', email: 'a@a.ca', at: at(4) }, { kind: 'complaint', email: 'a@a.ca', at: at(0) }, { kind: 'bounce', email: 'other@x.ca', at: at(0) }, { kind: 'bounce', email: 'a@a.ca', at: at(9) }] as const;
    expect(markOutcomes(rows, [...signals]).map((s) => [s.bounced, s.complainedAt])).toEqual([[true, null], [false, NOW.getTime()]]);
  });
});

/** Sends from one address: perDay[i] on each day in turn, the last one yesterday. */
const history = (perDay: (number | { n: number; bounced?: number; complained?: number })[], sender = SEND): SentEmail[] =>
  perDay.flatMap((d, i) => {
    const { n, bounced = 0, complained = 0 } = typeof d === 'number' ? { n: d } : d;
    return Array.from({ length: n }, (_, k) => ({ sender, at: NOW.getTime() - (perDay.length - i) * DAY, bounced: k < bounced, complainedAt: k < complained ? NOW.getTime() - (perDay.length - i) * DAY : null }));
  });

describe('the warm-up ramp', () => {
  const config = valid(twoSenders());
  const stage = (perDay: Parameters<typeof history>[0]) => rampStage(history(perDay), config, '2026-01-01', NOW);

  it('starts at 20 and moves up one stage only after 100 sends over 3 full days', () => {
    expect(stage([])).toBe(0);
    expect(stage([20, 20, 20, 20])).toBe(0); // 80 sends
    expect(stage([50, 50])).toBe(0); // 100 sends in 2 days
    expect(stage([5, 5, 5, ...Array(20).fill(5)])).toBe(0); // a trickle: no full day
    expect(stage([20, 20, 20, 20, 20])).toBe(1);
    expect(stage([20, 20, 20, 20, 20, 40, 40])).toBe(1);
    expect(stage([20, 20, 20, 20, 20, 40, 40, 40])).toBe(2);
  });

  it('healthy sending reaches 300 in 20 sending days and stays there', () => {
    const all = [...Array(5).fill(20), ...[40, 75, 110, 150, 225].flatMap((n) => [n, n, n])];
    expect(config.ramp[stage(all)]).toBe(300);
    expect(config.ramp[stage(all.slice(0, -1))]).toBe(225);
    expect(config.ramp[stage([...all, 300, 300, 300, 300])]).toBe(300);
  });

  it('holds at 2% bounces or at any complaint this small a stage can have, until good sends outweigh it', () => {
    expect(stage([20, 20, 20, 20, { n: 20, bounced: 1 }])).toBe(1); // 1%
    expect(stage([20, 20, 20, 20, { n: 20, bounced: 2 }])).toBe(0); // exactly 2% is not under 2%
    expect(stage([20, 20, 20, 20, { n: 20, bounced: 2 }, 20])).toBe(1); // 2 of 120
    expect(stage([...Array(10).fill(20), { n: 20, complained: 1 }].reverse())).toBe(0);
  });

  it('today does not count, and a newer start date starts the ramp over', () => {
    const now = history([20, 20, 20, 20]).concat(Array.from({ length: 20 }, () => ({ sender: SEND, at: NOW.getTime() - 60_000, bounced: false, complainedAt: null })));
    expect(rampStage(now, config, '2026-01-01', NOW)).toBe(0);
    expect(rampStage(history([20, 20, 20, 20, 20]), config, '2026-12-28', NOW)).toBe(0);
  });
});

describe('the pause', () => {
  const config = valid(twoSenders());
  const state = (sends: SentEmail[], address = SEND) => senderStatuses(config, sends, NOW).find((s) => s.address === address)!;

  it('needs 2 bounces and over 2% on the ramp, or one complaint, in 7 days', () => {
    expect(state(history([{ n: 20, bounced: 1 }])).state).toBe('active');
    expect(state(history([{ n: 100, bounced: 2 }])).state).toBe('active'); // exactly 2%
    expect(state(history([{ n: 99, bounced: 2 }])).state).toBe('paused');
    expect(state(history([{ n: 20, bounced: 2 }]))).toMatchObject({ state: 'paused', reason: '2 of 20 emails bounced in the last 7 days (over 2%)' });
    expect(state(history([{ n: 150, bounced: 3 }])).state).toBe('active'); // exactly 2%
    expect(state(history([{ n: 149, bounced: 3 }])).state).toBe('paused');
    expect(state(history([{ n: 5000, complained: 1 }]))).toMatchObject({ state: 'paused', reason: '1 spam complaint(s) in the last 7 days' });
    expect(state(history([{ n: 20, bounced: 9, complained: 1 }, 0, 0, 0, 0, 0, 0, 0])).state).toBe('active'); // 8 days old
  });

  it('is for one sender: the others keep going', () => {
    const sends = history([{ n: 20, bounced: 3 }]);
    expect(state(sends, LIVE)).toMatchObject({ state: 'active', recent: { sends: 0, bounces: 0, complaints: 0 } });
  });

  it("today's live numbers (2 bounces in 123 sends) do not pause the live sender; a third bounce would", () => {
    expect(state(history([{ n: 123, bounced: 2 }], LIVE), LIVE).state).toBe('active');
    expect(state(history([{ n: 90, bounced: 2 }], LIVE), LIVE).state).toBe('active'); // 2.2%, still under 3 bounces
    expect(state(history([{ n: 123, bounced: 3 }], LIVE), LIVE).state).toBe('paused');
  });

  it('a complaint counts from when it was made, not from when the email went out', () => {
    const old = history([5, 0, 0, 0, 0, 0, 0, 0]); // sent 8 days ago
    old[0].complainedAt = NOW.getTime() - 60_000;
    expect(state(old)).toMatchObject({ state: 'paused', recent: { sends: 0, complaints: 1 } });
    old[0].complainedAt = NOW.getTime() - 8 * DAY;
    expect(state(old).state).toBe('active');
  });
});

describe("with today's config, live sending does not change", () => {
  it('same sender, same log row, same 3 a run, and no extra question to Brevo', async () => {
    // 105 sends in 7 days with 2 hard bounces, as in production
    const past = [1, 2, 3, 4, 5].flatMap((d) => many(21, d, `p${d}x`));
    const admin = db({ outreach_leads: Array.from({ length: 10 }, (_, i) => lead(i + 1)), outreach_send_log: [seedRow, ...past], outreach_email_events: [bounce('p1x0', 1), bounce('p2x0', 2)] });
    const result = await run(admin);
    expect(result).toMatchObject({ sent: 3, dailyCap: 30, senderWaiting: 0 });
    expect(bodies().map((b) => b.sender.email)).toEqual([LIVE, LIVE, LIVE]);
    expect(verified).not.toHaveBeenCalled();
    const mine = admin.tables.outreach_send_log.filter((r) => r.lead_id === 'l1')[0];
    expect(mine).not.toHaveProperty('detail');
  });

  it('runs all day until exactly 30 have gone out, never more', async () => {
    const admin = db({ outreach_leads: Array.from({ length: 60 }, (_, i) => lead(i + 1)) });
    let last;
    for (let i = 0; i < 14; i++) last = await run(admin);
    expect(brevo).toHaveBeenCalledTimes(30);
    expect(last!.reason).toBe('daily cap reached');
  });

  it('a follow-up to a lead with no sender on record still goes out from the live address', async () => {
    const admin = db({ outreach_leads: [lead(1, { status: 'sent', sent_at: at(5) })], outreach_send_log: [seedRow, logged('s1', 5, { lead_id: 'l1', email: 'shop1@co1.ca' })] });
    expect((await run(admin)).byStep[2]).toBe(1);
    expect(bodies()[0].sender.email).toBe(LIVE);
  });

  it('a third bounce pauses the live sender, and with no other sender on nothing goes out', async () => {
    const admin = db({ outreach_leads: [lead(1)], outreach_send_log: [seedRow, ...many(105, 2, 'p')], outreach_email_events: [bounce('p0', 2), bounce('p1', 2), bounce('p2', 2)] });
    const result = await run(admin);
    expect(result.reason).toBe('no sender may send now: scopeiron.ca paused (3 of 105 emails bounced in the last 7 days (over 2%)); send.scopeiron.ca disabled (switched off in lib/sending-domains.json)');
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the whole-program stop rule still comes first', async () => {
    const admin = db({ outreach_leads: [lead(1)], outreach_suppressions: [{ id: 's', email: 'x@x.ca', reason: 'complaint', created_at: at(1) }] });
    expect((await run(admin)).reason).toBe('stopped for review: someone reported spam in the last 7 days');
  });

  it('stops when someone who had already unsubscribed reports spam 8 days after the email, and the report says so', async () => {
    const { ingestBrevoEvents } = await import('@/lib/brevo-events');
    const { suppress } = await import('@/lib/suppressions');
    const admin = db({ outreach_leads: [lead(1), lead(2, { status: 'sent', sent_at: at(8) })], outreach_send_log: [seedRow, logged('s2', 8, { lead_id: 'l2', email: 'shop2@co2.ca' })] });
    vi.setSystemTime(at(7));
    await suppress(admin as never, ['shop2@co2.ca'], 'unsubscribe', 'site');
    admin.tables.outreach_suppressions[0].created_at = at(7);
    vi.setSystemTime(NOW);
    expect((await run(admin, true)).wouldSend).toBe(1);
    await ingestBrevoEvents(admin as never, [{ event: 'spam', email: 'shop2@co2.ca', 'message-id': '<s2@relay>', ts_epoch: NOW.getTime() - 60_000 }], NOW);
    expect(admin.tables.outreach_suppressions.map((r) => r.reason)).toEqual(['unsubscribe']); // no complaint row: the events alone must stop it
    expect((await run(admin)).reason).toBe('stopped for review: someone reported spam in the last 7 days');
    expect(brevo).not.toHaveBeenCalled();
    const alerts = (await outreachDailyReport(admin as unknown as Admin)).alerts.map((a) => a.code);
    expect(alerts).toEqual(expect.arrayContaining(['sending_stopped', 'sender_paused']));
  });

  it("sends nothing when the senders' record can't be read", async () => {
    const admin = db({ outreach_leads: [lead(1)] }, { failOn: ({ table }: { table: string }) => (table === 'outreach_email_events' ? { message: 'down' } : null) });
    expect((await run(admin)).reason).toBe('the opt-out list, or recent bounces, could not be read');
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('two senders', () => {
  beforeEach(() => void Object.assign(mocks, { config: twoSenders(), seeded: true }));
  const queue = () => Array.from({ length: 80 }, (_, i) => lead(i + 1));

  it('share the one global cap of 30, each keeps its own, and every email keeps the legal parts', async () => {
    const admin = db({ outreach_leads: queue() });
    for (let i = 0; i < 14; i++) await run(admin);
    const sent = bodies();
    expect(sent).toHaveLength(30);
    const by = (a: string) => sent.filter((b) => b.sender.email === a);
    expect(by(SEND).length).toBeGreaterThan(5);
    expect(by(SEND).length).toBeLessThanOrEqual(20);
    expect(by(LIVE).length + by(SEND).length).toBe(30);
    for (const b of sent) {
      expect(b.replyTo.email).toBe('support@scopeiron.ca');
      expect(b.headers['List-Unsubscribe']).toMatch(/^<https:/);
      expect(b.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      for (const part of [b.htmlContent, b.textContent]) expect(part).toContain('1 Test St, Moose Jaw, SK');
      expect(b.textContent).toContain('Unsubscribe:');
    }
    const rows = admin.tables.outreach_send_log.filter((r) => r.consent_basis !== 'seed_test');
    expect(rows.filter((r) => r.detail === `[from ${SEND}]`)).toHaveLength(by(SEND).length);
  });

  it('a new subdomain on its own never passes its stage, whatever the global cap', async () => {
    mocks.config = twoSenders((c) => (c.senders[0].enabled = false));
    const admin = db({ outreach_leads: queue() });
    let last;
    for (let i = 0; i < 14; i++) last = await run(admin);
    expect(brevo).toHaveBeenCalledTimes(20);
    expect(last!.reason).toMatch(/send\.scopeiron\.ca reached its own cap/);
  });

  it('new leads spread the same way every time, and a new sender moves only its own share', () => {
    const plan = (c: unknown) => new SenderPlan(senderStatuses(valid(c), [], NOW));
    const third = twoSenders((c) => c.senders.push({ address: GO, domain: 'go.scopeiron.ca', enabled: true, startDate: '2026-12-17' }));
    const emails = Array.from({ length: 300 }, (_, i) => `a${i}@b${i}.ca`);
    const two = emails.map((e) => plan(mocks.config).pick(e));
    expect(emails.map((e) => plan(mocks.config).pick(e))).toEqual(two);
    expect(two.filter((a) => a === SEND).length).toBeGreaterThan(110);
    expect(two.filter((a) => a === LIVE).length).toBeGreaterThan(110);
    const three = emails.map((e) => plan(third).pick(e));
    expect(three.every((a, i) => a === GO || a === two[i])).toBe(true);
    expect(three.filter((a) => a === GO).length).toBeGreaterThan(60);
  });

  const followUp = (from: string | null) => ({ outreach_leads: [lead(1, { status: 'sent', sent_at: at(5) })], outreach_send_log: [seedRow, logged('s1', 5, { lead_id: 'l1', email: 'shop1@co1.ca', detail: from })] });

  it('a follow-up comes from the address that sent the first email', async () => {
    await run(db(followUp(`[from ${SEND}]`)));
    await run(db(followUp(null)));
    expect(bodies().map((b) => b.sender.email)).toEqual([SEND, LIVE]);
  });

  it.each<[string, () => { from: string; events?: Row[]; more?: Row[] }]>([
    ['switched off', () => ((mocks.config = real()), { from: `[from ${SEND}]` })],
    ['no longer listed', () => ({ from: `[from ${GO}]` })],
    ['wiped from the log', () => ({ from: 'Scrubbed' })],
    ['paused', () => ({ from: `[from ${SEND}]`, more: many(40, 2, 'b', { detail: `[from ${SEND}]` }).concat(many(100, 2, 'c')), events: [bounce('b0', 2), bounce('b1', 2), bounce('b2', 2)] })],
    ['unverified in Brevo', () => (verified.mockImplementation(async () => Response.json({ senders: [{ email: LIVE, active: true }, { email: SEND, active: false }] })), { from: `[from ${SEND}]` })],
  ])('its follow-ups wait while the sender is %s, and new leads still go from the other', async (_, setup) => {
    const { from, events = [], more = [] } = setup();
    const tables = followUp(from);
    const admin = db({ outreach_leads: [...tables.outreach_leads, lead(2)], outreach_send_log: [...tables.outreach_send_log, ...more], outreach_email_events: events });
    const result = await run(admin);
    expect(result).toMatchObject({ sent: 1, senderWaiting: 1, byStep: { 1: 1, 2: 0, 3: 0 } });
    if (from !== 'Scrubbed' && !from.includes('go.')) expect(bodies()[0].sender.email).toBe(LIVE);
    expect(admin.tables.outreach_leads[0].status).toBe('sent');
  });

  it('a new sender with no seed test of its own sends nothing, and the report says so; the live one goes on', async () => {
    mocks.seeded = false;
    const failed = { ...sendSeed, outcome: 'refused' };
    const admin = db({ outreach_leads: queue(), outreach_send_log: [seedRow, failed] });
    await run(admin);
    expect(bodies().map((b) => b.sender.email)).toEqual([LIVE, LIVE, LIVE]);
    expect((await outreachDailyReport(admin as unknown as Admin)).alerts.map((a) => a.code)).toContain('sender_untested');
  });

  it("sends nothing when Brevo's verified list can't be read", async () => {
    verified.mockImplementation(async () => new Response('no', { status: 500 }));
    expect((await run(db({ outreach_leads: [lead(1)] }))).reason).toMatch(/^no sender may send now: scopeiron\.ca unverified/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it("holds back when an overlapping run took the sender's last slot", async () => {
    mocks.config = twoSenders((c) => (c.senders[0].enabled = false));
    const other = logged('other', 0, { outcome: 'attempted', detail: `[from ${SEND}]` });
    let done = false;
    const admin: ReturnType<typeof db> = db({ outreach_leads: [lead(1)], outreach_send_log: [seedRow, ...many(19, 0, 't', { detail: `[from ${SEND}]` })] }, {
      failOn: ({ table, op }: { table: string; op: string }) => {
        if (table === 'outreach_send_log' && op === 'insert' && !done) {
          done = true;
          admin.tables.outreach_send_log.push(other);
        }
        return null;
      },
    });
    expect(await run(admin)).toMatchObject({ sent: 0, senderWaiting: 1 });
    expect(brevo).not.toHaveBeenCalled();
    expect(admin.tables.outreach_leads[0].status).toBe('pending');
    expect(admin.tables.outreach_send_log.find((r) => r.lead_id === 'l1')!.detail).toBe(`held back: an overlapping run reached the sender cap first [from ${SEND}]`);
  });
});

describe('the seed test and the sender check', () => {
  it('can test a listed sender before it is switched on, never an unlisted or unverified one', async () => {
    const admin = db({});
    await runSeedTest(admin as unknown as Admin, { dryRun: false, from: SEND });
    expect(bodies().map((b) => [b.sender.email, b.to[0].email])).toEqual([[SEND, 'support@scopeiron.ca'], [SEND, 'hello@scopeiron.ca']]);
    brevo.mockClear();
    expect((await runSeedTest(admin as unknown as Admin, { dryRun: false, from: GO })).reason).toMatch(/not listed/);
    verified.mockImplementation(async () => Response.json({ senders: [] }));
    expect((await runSeedTest(admin as unknown as Admin, { dryRun: false, from: SEND })).reason).toMatch(/not verified/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the route reports every listed sender', async () => {
    mocks.admin = db({});
    verified.mockImplementation(async () => Response.json({ senders: [{ email: LIVE, active: true }] }));
    const res = await outreachRoute(new Request('https://site.test/api/cron/outreach', { method: 'POST', headers: { authorization: `Bearer ${'c'.repeat(40)}` }, body: '{"checkSender":true}' }));
    expect(await res.json()).toMatchObject({ senderVerified: true, sendersVerified: { [LIVE]: true, [SEND]: false } });
  });
});

describe('seed tests the hourly job sends by itself', () => {
  const due = (admin: unknown) => runDueSeedTests(admin as Admin);
  /** A live hour, unless the test says otherwise. */
  const hourly = (dryRun = 'false') => {
    vi.stubEnv('OUTREACH_DRY_RUN', dryRun);
    return hourlyRoute(new Request('https://site.test/api/cron/outreach', { headers: { authorization: `Bearer ${'c'.repeat(40)}` } }));
  };
  const seedAt = (daysAgo: number, extra: Row = {}) => ({ ...seedRow, id: `seed-${daysAgo}-${Object.keys(extra).length}`, created_at: at(daysAgo), ...extra });
  const testing = (change: (c: any) => void = () => {}) => {
    const c = real();
    c.senders[1].seedTest = true;
    change(c);
    return c;
  };
  beforeEach(() => void (mocks.config = Object.assign(real(), { senders: real().senders.map((s: Row) => ({ ...s, seedTest: undefined })) })));

  it("renews the test a week before the 30-day stop, once, and only to our own inboxes", async () => {
    expect(await due(db({ outreach_send_log: [seedAt(22)] }))).toEqual([]);
    const admin = db({ outreach_send_log: [seedAt(24)], outreach_leads: [lead(1)] });
    expect(await due(admin)).toMatchObject([{ domain: 'scopeiron.ca', sent: 2 }]);
    expect(bodies().map((b) => [b.sender.email, b.to[0].email])).toEqual([[LIVE, 'support@scopeiron.ca'], [LIVE, 'hello@scopeiron.ca']]);
    expect(await due(admin)).toEqual([]);
    expect(admin.tables.outreach_leads[0].status).toBe('pending');
  });

  it('without it, sending stops on day 31; with it, the hourly job carries on', async () => {
    const queue = () => ({ outreach_leads: [lead(1)], outreach_send_log: [seedAt(31)] });
    expect((await run(db(queue()))).reason).toMatch(/no successful seed test/);
    mocks.admin = db(queue());
    const res = await hourly();
    expect(await res.json()).toMatchObject({ ok: true, outreach: { sent: 1 }, seedTests: [{ domain: 'scopeiron.ca', sent: 2 }] });
  });

  it('tests a new address marked seedTest once, and never sends it to a lead while it is off', async () => {
    mocks.config = testing();
    const admin = db({ outreach_leads: [lead(1), lead(2)] });
    expect(await due(admin)).toMatchObject([{ domain: 'send.scopeiron.ca', sent: 2 }]);
    expect(new Set(bodies().map((b) => b.sender.email))).toEqual(new Set([SEND]));
    expect(await due(admin)).toEqual([]);
    brevo.mockClear();
    await run(admin);
    expect(new Set(bodies().map((b) => b.sender.email))).toEqual(new Set([LIVE]));
  });

  it('tries a refused address once a day, not every hour, and never sends from an unverified one', async () => {
    mocks.config = testing();
    brevo.mockImplementation(async () => new Response('no', { status: 400 }));
    const admin = db({});
    expect(await due(admin)).toMatchObject([{ domain: 'send.scopeiron.ca', sent: 0 }]);
    expect(await due(admin)).toEqual([]);
    vi.setSystemTime(new Date(NOW.getTime() + DAY));
    expect(await due(admin)).toHaveLength(1);
    brevo.mockClear();
    verified.mockImplementation(async () => Response.json({ senders: [] }));
    expect(await due(db({}))).toMatchObject([{ sent: 0, reason: expect.stringMatching(/not verified/) }]);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('sends no test while either switch is off, or on a dry run; the same hour with both on does', async () => {
    const old = { outreach_send_log: [seedAt(24)] };
    mocks.admin = db({ ...old, outreach_settings: [{ id: true, sending_enabled: false, daily_cap: 30 }] });
    await hourly();
    mocks.admin = db(old);
    await hourly('true');
    vi.stubEnv('OUTREACH_ENABLED', 'false');
    await hourly();
    expect(brevo).not.toHaveBeenCalled();
    vi.stubEnv('OUTREACH_ENABLED', 'true');
    await hourly();
    expect(brevo).toHaveBeenCalledTimes(2);
  });

  it('a send log that cannot be read sends no test', async () => {
    const admin = db({ outreach_send_log: [seedAt(24)] }, { failOn: ({ table, op }: { table: string; op: string }) => (table === 'outreach_send_log' && op === 'select' ? { message: 'down' } : null) });
    expect(await due(admin)).toEqual([]);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the live list asks for one test from send.scopeiron.ca, which stays off', () => {
    const parsed = valid(real());
    expect(parsed.senders.map((s) => [s.address, s.enabled, s.seedTest])).toEqual([[LIVE, true, false], [SEND, false, true]]);
    expect(parseSenderConfig(testing((c) => (c.senders[1].seedTest = 'yes')))).toEqual({ error: 'sender 2 needs seedTest to be true or false' });
  });
});

describe('the daily report', () => {
  it('names a paused sender and why, without an address', async () => {
    mocks.config = twoSenders();
    const admin = db({ outreach_send_log: [seedRow, ...many(100, 2, 'c'), ...many(40, 2, 'b', { detail: `[from ${SEND}]` })], outreach_email_events: [bounce('b0', 2), bounce('b1', 2), bounce('b2', 2)] });
    const report = await outreachDailyReport(admin as unknown as Admin);
    expect(report.alerts.find((a) => a.code === 'sender_paused')).toMatchObject({ level: 'critical', message: expect.stringContaining('The sender on send.scopeiron.ca is paused: 3 of 40 emails bounced in the last 7 days (over 2%)') });
    const { text, html } = renderOutreachReport(report);
    expect(text).toContain('send.scopeiron.ca: paused: 3 of 40');
    expect(text).toContain('scopeiron.ca: active. No cap of its own');
    expect(text + html).not.toContain('@');
  });

  it('says nothing can send when the config is refused', async () => {
    mocks.config = { senders: [] };
    const report = await outreachDailyReport(db({ outreach_send_log: [seedRow, ...many(5, 0, 'x')] }) as unknown as Admin);
    expect(report.sending.counted).toBe(5);
    expect(report.alerts.map((a) => a.code)).not.toContain('cap_exceeded');
    expect(report.alerts.map((a) => a.code)).toContain('sender_config');
    expect(report.sending.dailyCap).toBe(0);
    expect(alertsFor({ ...report, senderConfigError: undefined }, [], { brevoDelivered: 0, webhookSeen: 0, lastWebhookAt: 0, now: NOW, todayDailyCap: 0 }).map((a) => a.code)).not.toContain('sender_config');
  });
});

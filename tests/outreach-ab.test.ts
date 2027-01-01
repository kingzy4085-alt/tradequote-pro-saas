// The subject A/B test: when a winner is promoted, who gets which subject, what counts as an open, and that a failed
// read never stops sending. fetch is replaced, so nothing is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runOutreachBatch } from '@/lib/outreach';
import { LOSER_SHARE, MIN_DELIVERED, assignVariant, decideWinner, loadSubjectState, subjectState, subjectTestRows, subjectVariant, type OpenEventRow, type SendRow, type SubjectState } from '@/lib/outreach-ab';
import { ingestBrevoEvents } from '@/lib/brevo-events';
import { loadTemplate, renderTemplate, subjectMatcher } from '@/lib/outreach-email';
import { outreachDailyReport, renderOutreachReport } from '@/lib/outreach-report';
import { ALL_TEMPLATES, variantFor } from '@/lib/outreach-sequence';
import { fakeSupabase } from './helpers/fake-supabase';

type Row = Record<string, unknown>;
type Admin = Parameters<typeof runOutreachBatch>[0];
const NOW = new Date('2026-12-17T18:00:00Z'); // Thursday noon in Saskatchewan
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const ELECTRICAL = { a: 'How does Shop price a service upgrade?', b: '200 A service upgrade: flat price or by the hour?' };

const send = (id: string, variant: 'a' | 'b', extra: Partial<SendRow> = {}): SendRow & { id: string; email: string } => ({
  id,
  lead_id: `lead-${id}`,
  email: `${id}@${id}.ca`,
  template: 'step-1-electrical',
  subject: ELECTRICAL[variant],
  outcome: 'sent',
  consent_basis: 'published_business_address',
  provider_message_id: `<${id}@mail>`,
  created_at: ago(20),
  ...extra,
});
const event = (id: string, name: 'delivered' | 'opened', extra: Partial<OpenEventRow> = {}): OpenEventRow & { id: string; occurred_at: string; received_at: string } => ({
  id: `${id}-${name}`,
  provider_message_id: `${id}@mail`,
  event: name,
  proxy_open: false,
  is_test: false,
  occurred_at: ago(20),
  received_at: ago(20),
  ...extra,
});
/** `n` delivered emails per subject, of which the first `opensA` / `opensB` were opened. */
function history(n: number, opensA: number, opensB: number) {
  const sends = (['a', 'b'] as const).flatMap((v) => Array.from({ length: n }, (_, i) => send(`${v}${i}`, v)));
  const events = sends.flatMap((s) => {
    const opened = Number(s.id.slice(1)) < (s.id[0] === 'a' ? opensA : opensB);
    return [event(s.id, 'delivered'), ...(opened ? [event(s.id, 'opened')] : [])];
  });
  return { sends, events };
}
const testOf = (state: SubjectState, template = 'step-1-electrical') => state.tests!.find((t) => t.template === template)!;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('subjects', () => {
  it.each(ALL_TEMPLATES)('%s has two different, honest subjects, and each is recognized once sent', (name) => {
    const template = loadTemplate(name);
    expect(template.subjectB).toBeTruthy();
    expect(template.subjectB).not.toBe(template.subject);
    for (const s of [template.subject, template.subjectB!]) {
      expect(s).not.toMatch(/^(re|fwd?):|guarantee|best|#1|as discussed|following up on our|most (quotes|contractors|shops)|save \$|!/i);
      expect(s.replace('{{COMPANY_NAME}}', 'Shop').length).toBeLessThanOrEqual(60);
    }
    const which = subjectMatcher(template);
    const values = { GREETING: 'Hi,', COMPANY_NAME: 'A+ (Sparky) $& Co. price?', BUSINESS_ADDRESS: 'x', UNSUBSCRIBE_URL: 'x', CTA_URL: 'x', JOB: 'x', PRICE: 'x' };
    for (const v of ['a', 'b'] as const) expect(which(renderTemplate(template, values, v).subject)).toBe(v);
    expect(which('The holdback math most quotes miss')).toBeNull();
  });
});

describe('decideWinner', () => {
  const s = (opened: number, delivered: number) => ({ opened, delivered });
  const one = (a: ReturnType<typeof s>, b: ReturnType<typeof s>) => decideWinner([{ a, b }]);
  it('needs the minimum on both sides, however big the gap', () => {
    expect(decideWinner([])).toBeNull();
    expect(one(s(90, MIN_DELIVERED), s(5, MIN_DELIVERED - 1))).toBeNull();
    expect(one(s(90, MIN_DELIVERED - 1), s(5, 900))).toBeNull();
    expect(one(s(90, MIN_DELIVERED), s(5, MIN_DELIVERED))).toBe('a');
  });
  it('ignores a gap that could be chance, a tie, and rates with no spread', () => {
    expect(one(s(35, 100), s(28, 100))).toBeNull();
    expect(one(s(30, 100), s(30, 100))).toBeNull();
    expect(one(s(0, 100), s(0, 100))).toBeNull();
    expect(one(s(100, 100), s(100, 100))).toBeNull();
    // z is 2.25 here, but five opens are too few
    expect(one(s(5, 100), s(0, 100))).toBeNull();
  });
  it('promotes either side at the margin, not just under it', () => {
    expect(one(s(34, 100), s(21, 100))).toBe('a'); // z = 2.05
    expect(one(s(33, 100), s(21, 100))).toBeNull(); // z = 1.90
    expect(one(s(21, 100), s(34, 100))).toBe('b');
  });
  it('adds up small weeks, and a week with only one subject says nothing', () => {
    const weeks = Array.from({ length: 10 }, () => ({ a: s(4, 10), b: s(2, 10) }));
    expect(decideWinner(weeks)).toBe('a');
    expect(decideWinner([...weeks, { a: s(0, 500), b: s(0, 0) }])).toBe('a');
  });
  it('keeps a true winner when open rates fall after its promotion', () => {
    // All together: A 212/950 and B 69/350, a gap that looks like chance (z = 1.01)
    expect(decideWinner([{ a: s(68, 150), b: s(45, 150) }, { a: s(144, 800), b: s(24, 200) }])).toBe('a');
    expect(one(s(212, 950), s(69, 350))).toBeNull();
  });
  it('does not keep a false winner because open rates rose after its promotion', () => {
    // The subjects are equal every week. All together A looks far better (z = 2.76), only because it got more emails later
    expect(decideWinner([{ a: s(15, 150), b: s(15, 150) }, { a: s(320, 800), b: s(80, 200) }])).toBeNull();
    expect(one(s(335, 950), s(95, 350))).toBe('a');
  });
});

describe('assignVariant', () => {
  const emails = Array.from({ length: 4000 }, (_, i) => `owner${i}@shop${i * 7}.ca`);
  const shareOfB = (winner: 'a' | 'b' | null) => emails.filter((e) => assignVariant(e, 1, winner) === 'b').length / emails.length;
  it('is the old 50/50 split until there is a winner', () => {
    for (const e of emails.slice(0, 200)) expect(assignVariant(e, 2, null)).toBe(variantFor(e, 2));
    expect(shareOfB(null)).toBeGreaterThan(0.47);
    expect(shareOfB(null)).toBeLessThan(0.53);
  });
  it('gives the winner about 80% and keeps about 20% on the other subject', () => {
    expect(Math.abs(shareOfB('b') - (1 - LOSER_SHARE))).toBeLessThan(0.03);
    expect(Math.abs(shareOfB('a') - LOSER_SHARE)).toBeLessThan(0.03);
  });
  it('gives a lead subjects at each step that do not depend on each other', () => {
    for (const [x, y] of [[1, 2], [2, 3], [1, 3]] as const) {
      const same = emails.filter((e) => variantFor(e, x) === variantFor(e, y)).length / emails.length;
      expect(Math.abs(same - 0.5)).toBeLessThan(0.03);
    }
  });
  it('is stable, whatever the case of the address', () => {
    for (const e of emails.slice(0, 200)) expect(assignVariant(e.toUpperCase(), 1, 'b')).toBe(assignVariant(e, 1, 'b'));
  });
});

describe('subjectState', () => {
  it('counts each email once, whatever Brevo repeats', () => {
    const { sends, events } = history(2, 1, 0);
    const state = subjectState(sends, [...events, event('a0', 'opened'), event('a0', 'opened'), event('a0', 'delivered')], NOW);
    expect(testOf(state)).toMatchObject({ a: { delivered: 2, opened: 1 }, b: { delivered: 2, opened: 0 }, winner: null });
  });

  it('ignores proxy opens, test events, seed sends, undelivered and not yet settled emails', () => {
    const { sends, events } = history(1, 0, 0);
    const state = subjectState(
      [...sends, send('seed', 'a', { consent_basis: 'seed_test' }), send('undelivered', 'a'), send('refused', 'a', { outcome: 'refused' }), send('fresh', 'a', { created_at: ago(1) }), send('noid', 'a', { provider_message_id: null })],
      [...events, event('a0', 'opened', { proxy_open: true }), event('b0', 'opened', { is_test: true }), event('undelivered', 'opened'), ...['seed', 'refused', 'fresh'].flatMap((id) => [event(id, 'delivered'), event(id, 'opened')])],
      NOW,
    );
    expect(testOf(state)).toMatchObject({ a: { delivered: 1, opened: 0 }, b: { delivered: 1, opened: 0 } });
  });

  it('groups emails by the week they were sent, so rates that drift together do not make or break a winner', () => {
    const week = (name: string, days: number, a: [number, number], b: [number, number]) => {
      const sends = ([['a', a], ['b', b]] as const).flatMap(([v, [, n]]) => Array.from({ length: n }, (_, i) => send(`${name}${v}${i}`, v, { created_at: ago(days) })));
      return { sends, events: sends.flatMap((r) => [event(r.id, 'delivered'), ...(Number(r.id.slice(2)) < (r.id[1] === 'a' ? a : b)[0] ? [event(r.id, 'opened')] : [])]) };
    };
    const winner = (...w: ReturnType<typeof week>[]) => testOf(subjectState(w.flatMap((x) => x.sends), w.flatMap((x) => x.events), NOW)).winner;
    expect(winner(week('x', 60, [68, 150], [45, 150]), week('y', 20, [144, 800], [24, 200]))).toBe('a');
    expect(winner(week('x', 60, [15, 150], [15, 150]), week('y', 20, [320, 800], [80, 200]))).toBeNull();
  });

  it('starts counting again when a subject is changed', () => {
    const old = [send('old1', 'a', { created_at: ago(60) }), send('old2', 'b', { subject: 'An older second subject', created_at: ago(60) })];
    const { sends, events } = history(1, 1, 0);
    const state = subjectState([...old, ...sends], [...events, event('old1', 'delivered'), event('old2', 'delivered')], NOW);
    expect(testOf(state)).toMatchObject({ a: { delivered: 1, opened: 1 }, b: { delivered: 1, opened: 0 } });
  });

  it('pools the trades on the shared follow-up templates and keeps the templates apart', () => {
    const step2 = [send('x', 'a', { template: 'step-2-followup', subject: 'The free calculator I sent Pipes Ltd' }), send('y', 'b', { template: 'step-2-followup', subject: 'Check it against a job you already priced' })];
    const state = subjectState(step2, [event('x', 'delivered'), event('y', 'delivered'), event('y', 'opened')], NOW);
    expect(testOf(state, 'step-2-followup')).toMatchObject({ a: { delivered: 1, opened: 0 }, b: { delivered: 1, opened: 1 } });
    expect(testOf(state)).toMatchObject({ a: { delivered: 0 }, b: { delivered: 0 } });
  });

  it('a retry keeps the subject it had, even after the other one was promoted, but only within that step', () => {
    const { sends, events } = history(150, 60, 15);
    const loser = Array.from({ length: 50 }, (_, i) => `x${i}@x.ca`).find((e) => variantFor(e, 1) === 'b' && assignVariant(e, 1, 'a') === 'a')!;
    const state = subjectState([...sends, send('retry', 'b', { lead_id: 'retry', outcome: 'refused' })], events, NOW);
    expect(testOf(state).winner).toBe('a');
    const to = { email: loser, step: 1 as const, template: 'step-1-electrical' };
    expect(subjectVariant(state, { ...to, leadId: 'retry' })).toBe('b');
    expect(subjectVariant(state, { ...to, leadId: 'someone-else' })).toBe('a');
    expect(state.used.get('retry|2')).toBeUndefined();
  });
});

const lead = (n: number, extra: Row = {}): Row => ({
  id: `l${n}`, email: `shop${n}@co${n}.ca`, company_name: `Shop ${n}`, contact_name: null, personalized_line: null, trade: 'electrical', province: 'SK',
  status: 'pending', created_at: '2026-12-01', sent_at: '', consent_basis: 'published_business_address', consent_source: 'https://co.ca/contact',
  consent_found_on: '2026-12-01', relevance_note: 'They quote service upgrades', refusal_checked: true, ...extra,
});
const seed: Row = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', subject: 'x', consent_basis: 'seed_test', outcome: 'sent', created_at: ago(0.04) };
const db = (leads: Row[], h: { sends: Row[]; events: Row[] }, options: Parameters<typeof fakeSupabase>[1] = {}) =>
  fakeSupabase(
    {
      outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 30 }],
      outreach_leads: leads,
      outreach_suppressions: [],
      email_unsubscribes: [],
      automation_runs: [],
      outreach_send_log: [seed, ...h.sends],
      outreach_email_events: h.events,
    },
    options,
  );

describe('loadSubjectState', () => {
  it('reads past the first page', async () => {
    const admin = db([], history(700, 300, 100) as never);
    expect(testOf(await loadSubjectState(admin as never, NOW))).toMatchObject({ a: { delivered: 700, opened: 300 }, b: { delivered: 700, opened: 100 }, winner: 'a' });
  });

  it('never decides on part of the events, but still knows what a retry was given', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let reads = 0;
    const admin = db([], history(700, 300, 100) as never, { failOn: ({ table }) => (table === 'outreach_email_events' && ++reads === 2 ? { message: 'down' } : null) });
    const state = await loadSubjectState(admin as never, NOW);
    expect(reads).toBe(2);
    expect(state.tests).toBeNull();
    expect(state.used.get('lead-a0|1')).toBe('a');
    expect(subjectTestRows(state.tests)).toEqual([['Status', 'could not be read; subjects stay at 50/50']]);
  });

  it('a client that throws is the same as a failed read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { from: () => { throw new Error('no connection'); } };
    expect(await loadSubjectState(broken as never, NOW)).toEqual({ tests: null, used: new Map() });
  });
});

describe('through the sender', () => {
  let brevo: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    brevo = vi.fn(async () => Response.json({ messageId: '<new@mail>' }, { status: 201 }));
    vi.stubGlobal('fetch', (url: string, init: unknown) => (/statistics\/events|blockedContacts/.test(url) ? Promise.resolve(Response.json({})) : brevo(url, init)));
    vi.stubEnv('BREVO_API_KEY', 'test-key');
    vi.stubEnv('BUSINESS_MAILING_ADDRESS', '1 Test St, Moose Jaw, SK');
    vi.stubEnv('OUTREACH_ENABLED', 'true');
    vi.stubEnv('UNSUBSCRIBE_SECRET', 'u'.repeat(40));
  });
  const run = (admin: unknown) => runOutreachBatch(admin as Admin, { dryRun: false });
  const sentBody = (n = 0) => JSON.parse(brevo.mock.calls[n][1].body);
  // Split to B by the plain hash, moved to A once A is promoted
  const moved = Array.from({ length: 50 }, (_, i) => i + 1).find((n) => variantFor(`shop${n}@co${n}.ca`, 1) === 'b' && assignVariant(`shop${n}@co${n}.ca`, 1, 'a') === 'a')!;

  it('sends the promoted subject, with the same variant on every tag, the link and the webhook event', async () => {
    const admin = db([lead(moved)], history(150, 60, 15) as never);
    expect(await run(admin)).toMatchObject({ sent: 1 });
    const body = sentBody();
    expect(body.subject).toBe(`How does Shop ${moved} price a service upgrade?`);
    expect(body.tags).toEqual(['step1-electrical', 'subject-a']);
    expect(body.headers['X-Mailin-custom']).toBe('utm_campaign=step1-electrical&utm_content=subject-a');
    expect(body.textContent).toContain('utm_content=subject-a');
    expect(body.textContent).not.toContain('subject-b');
    for (const part of [body.textContent, body.htmlContent]) expect(part).toContain('1 Test St, Moose Jaw, SK');
    expect(body.textContent).toContain('Unsubscribe:');
    expect(admin.tables.outreach_send_log.at(-1)).toMatchObject({ subject: body.subject, outcome: 'sent' });

    // The event is filed under the subject that went out, not the plain split, with or without Brevo's header
    await ingestBrevoEvents(admin as never, [{ event: 'delivered', email: `shop${moved}@co${moved}.ca`, 'message-id': '<new@mail>', ts: Math.floor(NOW.getTime() / 1000) }], NOW);
    expect(admin.tables.outreach_email_events.at(-1)).toMatchObject({ utm_campaign: 'step1-electrical', utm_content: 'subject-a' });
  });

  it('keeps the plain split while the test is running', async () => {
    const admin = db([lead(moved)], history(99, 60, 15) as never);
    await run(admin);
    expect(sentBody().subject).toBe(ELECTRICAL.b);
    expect(sentBody().tags[1]).toBe('subject-b');
  });

  it('keeps sending at the plain split when the events or the log history can not be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const failOn of [
      ({ table, filters }: { table: string; filters: [string, string, unknown][] }) => (table === 'outreach_email_events' && filters.some(([, , v]) => Array.isArray(v) && v.includes('opened')) ? { message: 'down' } : null),
      ({ table, filters }: { table: string; filters: [string, string, unknown][] }) => (table === 'outreach_send_log' && filters.some(([, col, v]) => col === 'created_at' && v === ago(180)) ? { message: 'down' } : null),
    ]) {
      brevo.mockClear();
      expect(await run(db([lead(moved)], history(150, 60, 15) as never, { failOn }))).toMatchObject({ sent: 1 });
      expect(sentBody().subject).toBe(ELECTRICAL.b);
    }
    // Bounces and complaints can't be read either: that stops sending (lib/outreach-senders.ts)
    brevo.mockClear();
    expect(await run(db([lead(moved)], history(150, 60, 15) as never, { failOn: ({ table }: { table: string }) => (table === 'outreach_email_events' ? { message: 'down' } : null) }))).toMatchObject({ sent: 0 });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('a lead Brevo refused gets the same subject on the retry, though the other won meanwhile', async () => {
    const admin = db([lead(moved)], { sends: [], events: [] });
    brevo.mockImplementationOnce(async () => new Response('slow down', { status: 429 }));
    await run(admin);
    expect(admin.tables.outreach_leads[0].status).toBe('pending');
    const h = history(150, 60, 15);
    admin.tables.outreach_send_log.push(...(h.sends as never[]));
    admin.tables.outreach_email_events.push(...(h.events as never[]));
    expect(await run(admin)).toMatchObject({ sent: 1 });
    expect(sentBody(1).subject).toBe(sentBody(0).subject);
    expect(sentBody(1).tags).toEqual(sentBody(0).tags);
  });

  it('the daily report shows counts, open rates and the state, and no address', async () => {
    const admin = db([], history(150, 60, 15) as never);
    const report = await outreachDailyReport(admin as never, { now: NOW });
    const { text, html } = renderOutreachReport(report);
    expect(text).toContain('step-1-electrical: A 60/150 opened (40.0%), B 15/150 opened (10.0%): A promoted, gets 80% of new emails');
    expect(text).toContain('step-3-breakup: A 0/0 opened, B 0/0 opened: still testing 50/50, needs 100 delivered each');
    expect(html).toContain('Subject tests');
    expect(text).not.toContain('@');
  });

  it('the report is still built when the test numbers can not be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const admin = db([], history(1, 0, 0) as never, { failOn: ({ table, filters }) => (table === 'outreach_email_events' && filters.some(([k, col]) => k === 'eq' && col === 'proxy_open') ? { message: 'down' } : null) });
    const report = await outreachDailyReport(admin as never, { now: NOW });
    expect(report.subjectTests).toBeNull();
    expect(renderOutreachReport(report).text).toContain('could not be read; subjects stay at 50/50');
  });
});

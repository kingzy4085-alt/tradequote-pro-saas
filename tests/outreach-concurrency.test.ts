// Concurrent sending: several real runs at once, through the n8n route (POST /api/cron/outreach) and the function
// the daily Vercel cron calls (runOutreachBatch), sharing one database. Every database call waits a random 0-4 ms
// before it runs, so the runs' reads and writes interleave in a different order each trial, as overlapping
// requests do. Each statement is atomic, as one PostgREST call is. Whatever the order, no trial may pass the daily
// cap or the domain cap, or email one address twice. fetch is replaced, so nothing is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as outreachRoute } from '@/app/api/cron/outreach/route';
import { runOutreachBatch } from '@/lib/outreach';

type Row = Record<string, unknown>;
const CRON = 'c'.repeat(40);
const NOW = new Date('2026-12-17T18:00:00Z'); // Thursday noon in Saskatchewan, warm-up week 1: 30 a day, 3 a run
const lead = (n: number, domain = `co${n}.ca`): Row => ({
  id: `l${String(n).padStart(3, '0')}`,
  email: `shop${n}@${domain}`,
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
});
const seedRow: Row = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-16T17:00:00Z' };
const sentToday = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, lead_id: `old${i}`, email: `old${i}@old${i}.ca`, template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'sent', created_at: '2026-12-17T14:00:00Z' }));

/** A small seeded random generator, so a failing trial can be replayed. */
const random = (seed: number) => () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);

/**
 * The same database, with every call delayed by a random 0-4 ms before it runs. `logWriteMs` makes each insert
 * into the send log slow instead, the worst case: every overlapping run gets its count in before any run's log row lands.
 */
function jittered(admin: ReturnType<typeof fakeSupabase>, rand: () => number, logWriteMs = 0, onLogWrite?: () => void) {
  const wrap = <T extends object>(builder: T, table: string): T => {
    let inserting = false;
    const proxy: T = new Proxy(builder, {
      get(target, prop) {
        const value = Reflect.get(target, prop);
        if (prop === 'then') {
          const logWrite = inserting && table === 'outreach_send_log';
          if (logWrite) onLogWrite?.();
          const wait = logWrite && logWriteMs ? logWriteMs : Math.floor(rand() * 5);
          return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
            new Promise((r) => setTimeout(r, wait)).then(() => (value as (a: unknown, b: unknown) => unknown).call(target, resolve, reject));
        }
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          if (prop === 'insert') inserting = true;
          const out = (value as (...a: unknown[]) => unknown).apply(target, args);
          return out === target ? proxy : out;
        };
      },
    });
    return proxy;
  };
  return { ...admin, from: (table: string) => wrap(admin.from(table), table) };
}

let brevo: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  let n = 0;
  brevo = vi.fn(async () => Response.json({ messageId: `<m${++n}@smtp-relay.mailin.fr>` }, { status: 201 }));
  vi.stubGlobal('fetch', (url: string, init: unknown) => (/statistics\/events|blockedContacts/.test(url) ? Promise.resolve(Response.json({})) : brevo(url, init)));
  vi.stubEnv('BREVO_API_KEY', 'test-key');
  vi.stubEnv('BUSINESS_MAILING_ADDRESS', '1 Test St, Moose Jaw, SK');
  vi.stubEnv('OUTREACH_ENABLED', 'true');
  vi.stubEnv('UNSUBSCRIBE_SECRET', 'u'.repeat(40));
  vi.stubEnv('CRON_SECRET', CRON);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const n8nCall = () => outreachRoute(new Request('https://scopeiron.ca/api/cron/outreach', { method: 'POST', headers: { authorization: `Bearer ${CRON}`, 'content-type': 'application/json' }, body: JSON.stringify({ dryRun: false }) }));
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Two n8n requests and two daily-cron batches at once, on one database. With `chain`, it is one n8n request and
 * one daily-cron batch, and the batch starts at the moment the request begins writing its first send-log row: it
 * reads a queue without the lead just claimed and counts before that row lands. That is the window an overlap
 * has to hit to pass a cap when the runs start apart, which is how the hourly schedule, Run now and the 09:00 cron meet.
 */
async function overlap(tables: Record<string, Row[]>, seed: number, options: { logWriteMs?: number; chain?: boolean } = {}) {
  const base = fakeSupabase({ outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }], outreach_suppressions: [], email_unsubscribes: [], ...tables });
  const daily = () => runOutreachBatch(admin as unknown as Parameters<typeof runOutreachBatch>[0], { dryRun: false });
  let second: Promise<unknown> | null = null;
  const admin = jittered(base, random(seed), options.logWriteMs, options.chain ? () => (second ??= daily()) : undefined);
  mocks.admin = admin;
  if (options.chain) {
    await n8nCall();
    await second;
  } else {
    await Promise.all([n8nCall(), daily(), n8nCall(), daily()]);
  }
  const recipients = brevo.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body).to[0].email as string);
  const counted = base.tables.outreach_send_log.filter((r) => r.consent_basis !== 'seed_test' && ['attempted', 'sent', 'uncertain'].includes(String(r.outcome)));
  return { base, recipients, counted, chained: second !== null };
}

const TRIALS = 40;

// 40 interleavings take 15-25s alone; under the full parallel suite they can pass the 60s default.
describe('simultaneous n8n and daily-cron runs', { timeout: 240_000 }, () => {
  it(`never pass the daily cap with one slot left, in ${TRIALS} random interleavings`, async () => {
    let filled = 0;
    for (let seed = 1; seed <= TRIALS; seed++) {
      brevo.mockClear();
      // 29 of 30 already sent today: one slot left, four runs that each think they may send 1
      const { recipients, counted } = await overlap({ outreach_leads: Array.from({ length: 20 }, (_, i) => lead(i + 1)), outreach_send_log: [seedRow, ...sentToday(29)] }, seed);
      expect(recipients.length, `seed ${seed}`).toBeLessThanOrEqual(1);
      expect(counted.length, `seed ${seed}`).toBeLessThanOrEqual(30);
      filled += recipients.length;
    }
    // Holding back may leave the slot unused now and then; it must not leave it unused every time
    expect(filled).toBeGreaterThan(0);
  });

  it('never pass the daily cap when every run counts before any run has logged (slow log writes)', async () => {
    for (const left of [1, 2]) {
      brevo.mockClear();
      const { recipients, counted } = await overlap({ outreach_leads: Array.from({ length: 20 }, (_, i) => lead(i + 1)), outreach_send_log: [seedRow, ...sentToday(30 - left)] }, left, { logWriteMs: 40 });
      expect(recipients.length, `${left} left`).toBeLessThanOrEqual(left);
      expect(counted.length, `${left} left`).toBeLessThanOrEqual(30);
      expect(new Set(recipients).size).toBe(recipients.length);
    }
  });

  it('never pass the daily cap when a later run counts while an earlier one is writing its log row', async () => {
    // 29 of 30 sent today: one slot. Without the recount after logging, both runs send (31).
    const { recipients, counted, chained, base } = await overlap({ outreach_leads: Array.from({ length: 20 }, (_, i) => lead(i + 1)), outreach_send_log: [seedRow, ...sentToday(29)] }, 7, { logWriteMs: 1000, chain: true });
    expect(chained).toBe(true);
    expect(recipients).toHaveLength(1);
    expect(counted).toHaveLength(30);
    expect(base.tables.outreach_send_log.filter((r) => String(r.detail ?? '').startsWith('held back'))).toHaveLength(1);
    expect(base.tables.outreach_leads.filter((l) => l.status === 'processing')).toEqual([]);
  });

  it('never pass the domain cap when a later run counts while an earlier one is writing its log row', async () => {
    // One email to the company already today: one left. Without the recount after logging, both runs send (3).
    const prior: Row = { id: 'p1', lead_id: 'p', email: 'office@samecompany.ca', template: 'step-1-intro', consent_basis: 'published_business_address', outcome: 'sent', created_at: '2026-12-17T14:00:00Z' };
    const { recipients, chained, base } = await overlap({ outreach_leads: Array.from({ length: 6 }, (_, i) => lead(i + 1, 'samecompany.ca')), outreach_send_log: [seedRow, prior] }, 7, { logWriteMs: 1000, chain: true });
    expect(chained).toBe(true);
    expect(recipients).toHaveLength(1);
    expect(base.tables.outreach_leads.filter((l) => l.status === 'processing')).toEqual([]);
    expect(base.tables.outreach_leads.filter((l) => l.status === 'pending')).toHaveLength(5);
  });

  it(`never pass the daily cap with two slots left, in ${TRIALS} random interleavings`, async () => {
    for (let seed = 1; seed <= TRIALS; seed++) {
      brevo.mockClear();
      const { recipients, counted } = await overlap({ outreach_leads: Array.from({ length: 20 }, (_, i) => lead(i + 1)), outreach_send_log: [seedRow, ...sentToday(28)] }, seed);
      expect(recipients.length, `seed ${seed}`).toBeLessThanOrEqual(2);
      expect(counted.length, `seed ${seed}`).toBeLessThanOrEqual(30);
      expect(new Set(recipients).size, `seed ${seed}`).toBe(recipients.length);
    }
  });

  it(`never send one domain more than 2 in a day, in ${TRIALS} random interleavings`, async () => {
    for (let seed = 1; seed <= TRIALS; seed++) {
      brevo.mockClear();
      // Twelve addresses at one company: four runs that each think the domain has 2 left
      const { recipients, base } = await overlap({ outreach_leads: Array.from({ length: 12 }, (_, i) => lead(i + 1, 'samecompany.ca')), outreach_send_log: [seedRow] }, seed);
      expect(recipients.length, `seed ${seed}`).toBeLessThanOrEqual(2);
      expect(new Set(recipients).size, `seed ${seed}`).toBe(recipients.length);
      // A lead held back goes back to the queue, never left claimed
      expect(base.tables.outreach_leads.filter((l) => l.status === 'processing'), `seed ${seed}`).toEqual([]);
      expect(base.tables.outreach_leads.filter((l) => l.status === 'sent').length).toBe(recipients.length);
    }
  });

  it('never sends a follow-up twice when another run sent it after this one read the queue', async () => {
    // The daily cron and an hourly batch can start in the same minute, each holding the same list of due follow-ups.
    // Here the other run starts and finishes between this run reading that list and claiming its first lead.
    const sentAt = '2026-12-12T17:00:00.123456+00:00';
    const due = [1, 2, 3].map((n): Row => ({ ...lead(n), status: 'sent', sent_at: sentAt }));
    const firstTouch = due.map((l, i): Row => ({ id: `f${i}`, lead_id: l.id, email: l.email, template: 'step-1-electrical', consent_basis: 'published_business_address', outcome: 'sent', created_at: sentAt }));
    const base = fakeSupabase({ outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }], outreach_suppressions: [], email_unsubscribes: [], outreach_leads: due, outreach_send_log: [seedRow, ...firstTouch] });
    const run = (admin: unknown) => runOutreachBatch(admin as Parameters<typeof runOutreachBatch>[0], { dryRun: false });
    let other: Promise<unknown> | null = null;
    const late = {
      ...base,
      from: (table: string) => {
        const builder = base.from(table);
        const { update, then } = builder;
        builder.update = (values) => {
          if (table === 'outreach_leads' && values.status === 'processing' && !other) {
            other = run(base);
            builder.then = ((resolve: never, reject: never) => other!.then(() => then.call(builder, resolve, reject))) as typeof then;
          }
          return update(values);
        };
        return builder;
      },
    };
    await run(late);
    expect(other).not.toBeNull();
    const recipients = brevo.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body).to[0].email as string);
    expect([...recipients].sort()).toEqual(due.map((l) => l.email));
    expect(base.tables.outreach_send_log.filter((r) => r.template === 'step-2-followup')).toHaveLength(3);
    expect(base.tables.outreach_leads.map((l) => l.status)).toEqual(['sent', 'sent', 'sent']);
  });

  it(`never email one address twice, in ${TRIALS} random interleavings`, async () => {
    for (let seed = 1; seed <= TRIALS; seed++) {
      brevo.mockClear();
      const { recipients } = await overlap({ outreach_leads: Array.from({ length: 4 }, (_, i) => lead(i + 1)), outreach_send_log: [seedRow] }, seed);
      expect(new Set(recipients).size, `seed ${seed}`).toBe(recipients.length);
      expect(recipients.length).toBeLessThanOrEqual(4);
    }
  });
});

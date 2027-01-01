// Outreach reliability: cap/warm-up counting from the send log, the stranded-claim reaper, suppression of a
// claimed lead, and manual reply marking. fetch is replaced, so nothing is ever sent.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as batch } from '@/app/api/cron/outreach/route';
import { CLAIM_TTL_MS, outreachScoreboard, runOutreachBatch } from '@/lib/outreach';
import { markReply } from '@/lib/outreach-reply';
import { suppress } from '@/lib/suppressions';

const CRON = 'c'.repeat(40);
type Row = Record<string, unknown>;
const NOW = new Date('2026-12-17T18:00:00Z'); // Thursday noon in Saskatchewan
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
const seedRow: Row = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' };
const logRow = (id: string, extra: Row = {}): Row => ({
  id,
  lead_id: `old-${id}`,
  email: `${id}@old.ca`,
  template: 'step-1-intro',
  consent_basis: 'published_business_address',
  outcome: 'sent',
  created_at: NOW.toISOString(),
  ...extra,
});
const db = (leads: Row[], extra: Record<string, Row[]> = {}, options = {}) =>
  fakeSupabase(
    {
      outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }],
      outreach_leads: leads,
      outreach_suppressions: [],
      email_unsubscribes: [],
      outreach_send_log: [seedRow],
      ...extra,
    },
    options,
  );
const run = (admin: unknown, opts: { dryRun?: boolean } = { dryRun: false }) =>
  runOutreachBatch(admin as Parameters<typeof runOutreachBatch>[0], opts);
const mark = (admin: unknown, input: { email?: unknown; classification?: unknown; note?: unknown }) =>
  markReply(admin as Parameters<typeof markReply>[0], input);

let brevo: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  brevo = vi.fn(async () => Response.json({ messageId: 'm1' }, { status: 201 }));
  vi.stubGlobal('fetch', (url: string, init: unknown) =>
    /statistics\/events|blockedContacts/.test(url) ? Promise.resolve(Response.json({})) : brevo(url, init),
  );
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

describe('cap and warm-up count the send log, not leads.sent_at', () => {
  it('a follow-up overwriting sent_at no longer erases the first send from today\'s cap', async () => {
    // One lead, sent step 1 today and step 2 today: sent_at holds only the latest, the log holds both.
    const admin = db([lead(1)], {
      outreach_settings: [{ sending_enabled: true, daily_cap: 2 }],
      outreach_send_log: [
        seedRow,
        logRow('a', { lead_id: 'l9', created_at: '2026-12-17T15:00:00Z' }),
        logRow('b', { lead_id: 'l9', template: 'step-2-followup', created_at: '2026-12-17T16:00:00Z' }),
      ],
    });
    expect(await run(admin)).toMatchObject({ sentToday: 2, sent: 0, reason: 'daily cap reached' });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('seed and refused rows do not count; attempted and uncertain do', async () => {
    const admin = db([lead(1)], {
      outreach_settings: [{ sending_enabled: true, daily_cap: 2 }],
      outreach_send_log: [
        seedRow,
        logRow('refused1', { outcome: 'refused' }),
        logRow('attempted1', { outcome: 'attempted' }),
        logRow('uncertain1', { outcome: 'uncertain' }),
      ],
    });
    expect(await run(admin)).toMatchObject({ sentToday: 2, sent: 0, reason: 'daily cap reached' });
    const roomy = db([lead(1)], {
      outreach_settings: [{ sending_enabled: true, daily_cap: 2 }],
      outreach_send_log: [seedRow, logRow('refused1', { outcome: 'refused' }), logRow('attempted1', { outcome: 'attempted' })],
    });
    expect(await run(roomy)).toMatchObject({ sentToday: 1, sent: 1 });
  });

  it('warm-up weeks advance on log rows even when no lead row carries those sent_at times', async () => {
    // Seven earlier days (sending runs every day) at half the week-1 cap or better, only in the log: week 2. Its cap is
    // 75, but totalRamp in lib/sending-domains.json holds every sender together at 30 until its own clean days are in.
    vi.setSystemTime('2026-12-24T18:00:00Z'); // a week on, so seven counted days fit after countSendsFrom
    const days = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
    const rows = days.flatMap((day, d) => Array.from({ length: 15 }, (_, i) => logRow(`w${d}-${i}`, { created_at: `${day}T18:00:00Z` })));
    const admin = db([lead(1)], {
      outreach_settings: [{ sending_enabled: true, daily_cap: 250 }],
      outreach_send_log: [seedRow, ...rows],
    });
    expect(await run(admin, { dryRun: true })).toMatchObject({ week: 2, dailyCap: 30 });
  });

  it('the domain cap counts attempted and uncertain sends too, never seed rows', async () => {
    const leads = [lead(1, { email: 'person1@bigshop.ca' })];
    const admin = db(leads, {
      outreach_send_log: [
        seedRow,
        logRow('d1', { email: 'a@bigshop.ca', outcome: 'uncertain' }),
        logRow('d2', { email: 'b@bigshop.ca', outcome: 'attempted' }),
      ],
    });
    expect(await run(admin)).toMatchObject({ sent: 0, domainSkipped: 1 });
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('stranded claims are healed from send-log proof', () => {
  const stale = new Date(NOW.getTime() - CLAIM_TTL_MS - 60_000).toISOString();
  const claimed = (n: number, extra: Row = {}) => lead(n, { status: 'processing', sent_at: stale, ...extra });

  it('no log row means nothing was sent: back to pending, then sent normally in the same run', async () => {
    const admin = db([claimed(1)]);
    expect(await run(admin)).toMatchObject({ stuckProcessing: 1, reaped: 1, sent: 1 });
    expect(admin.tables.outreach_leads[0].status).toBe('sent');
    expect(brevo).toHaveBeenCalledTimes(1);
  });

  it('a sent log row restores sent; an attempted row becomes uncertain and is never resent', async () => {
    const admin = db([claimed(1), claimed(2), lead(3)], {
      outreach_send_log: [
        seedRow,
        logRow('s1', { lead_id: 'l1', email: 'shop1@co1.ca', outcome: 'sent', created_at: stale }),
        logRow('a2', { lead_id: 'l2', email: 'shop2@co2.ca', outcome: 'attempted', created_at: stale }),
      ],
    });
    expect(await run(admin)).toMatchObject({ stuckProcessing: 2, reaped: 2, sent: 1 });
    expect(admin.tables.outreach_leads.map((l) => l.status)).toEqual(['sent', 'uncertain', 'sent']);
    expect(brevo).toHaveBeenCalledTimes(1);
    expect(JSON.parse(brevo.mock.calls[0][1].body).to[0].email).toBe('shop3@co3.ca');
    // And it stays that way on the next run.
    await run(admin);
    expect(brevo).toHaveBeenCalledTimes(1);
    expect(admin.tables.outreach_leads[1].status).toBe('uncertain');
  });

  it('a refused follow-up claim goes back to sent with its earlier send time', async () => {
    const admin = db([claimed(1)], {
      outreach_send_log: [
        seedRow,
        logRow('s1', { lead_id: 'l1', email: 'shop1@co1.ca', outcome: 'sent', created_at: '2026-12-12T18:00:00Z' }),
        logRow('r1', { lead_id: 'l1', email: 'shop1@co1.ca', template: 'step-2-followup', outcome: 'refused', created_at: stale }),
      ],
    });
    // Healed to 'sent'; step 2 is due again (5 days after step 1), so this run sends it.
    expect(await run(admin)).toMatchObject({ reaped: 1, sent: 1, byStep: { 1: 0, 2: 1, 3: 0 } });
  });

  it('a fresh claim is left alone, and a dry run reports stuck claims without writing', async () => {
    const fresh = db([lead(1, { status: 'processing', sent_at: new Date(NOW.getTime() - 60_000).toISOString() }), lead(2)]);
    expect(await run(fresh)).toMatchObject({ stuckProcessing: 0, reaped: 0, sent: 1 });
    expect(fresh.tables.outreach_leads[0].status).toBe('processing');

    brevo.mockClear();
    const admin = db([claimed(1), lead(2)]);
    expect(await run(admin, { dryRun: true })).toMatchObject({ stuckProcessing: 1, reaped: 0, wouldSend: 1 });
    expect(admin.tables.outreach_leads[0].status).toBe('processing');
    expect(admin.log.every((c) => c.op === 'select')).toBe(true);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('sends nothing when stranded claims cannot be read or healed', async () => {
    const unreadable = db([claimed(1), lead(2)], {}, {
      failOn: ({ table, filters }: { table: string; filters: [string, string, unknown][] }) =>
        table === 'outreach_leads' && filters.some((f) => f[0] === 'eq' && f[1] === 'status' && f[2] === 'processing') ? { message: 'down' } : null,
    });
    expect((await run(unreadable)).reason).toMatch(/stranded claims/);
    let updates = 0;
    const unhealable = db([claimed(1), lead(2)], {}, {
      failOn: ({ table, op }: { table: string; op: string }) =>
        table === 'outreach_leads' && op === 'update' && ++updates === 1 ? { message: 'down' } : null,
    });
    expect((await run(unhealable)).reason).toMatch(/could not be healed/);
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the scoreboard shows replied, processing and stuck claims', async () => {
    const admin = db([lead(1), claimed(2), lead(3, { status: 'replied' })]);
    const board = await outreachScoreboard(admin as Parameters<typeof outreachScoreboard>[0]);
    expect(board).toMatchObject({ queue: { pending: 1, processing: 1, replied: 1 }, stuckProcessing: 1 });
  });
});

describe('suppression reaches a claimed lead', () => {
  it('suppress() moves processing leads out of the queue', async () => {
    const admin = db([lead(1, { status: 'processing', sent_at: NOW.toISOString() })]);
    expect(await suppress(admin as Parameters<typeof suppress>[0], ['Shop1@CO1.ca'], 'unsubscribe', 'test')).toBe(true);
    expect(admin.tables.outreach_leads[0].status).toBe('unsubscribed');
  });

  it('an opt-out landing mid-send is not overwritten by the sender', async () => {
    const admin = db([lead(1)]);
    brevo.mockImplementation(async () => {
      await suppress(admin as Parameters<typeof suppress>[0], ['shop1@co1.ca'], 'unsubscribe', 'test');
      return Response.json({ messageId: 'm1' }, { status: 201 });
    });
    expect(await run(admin)).toMatchObject({ sent: 1 });
    // The email went out before the opt-out landed, but the lead stays unsubscribed and is never followed up.
    expect(admin.tables.outreach_leads[0].status).toBe('unsubscribed');
    expect(admin.tables.outreach_send_log.at(-1)).toMatchObject({ outcome: 'sent' });
  });
});

describe('manual reply marking', () => {
  it('interested ends the sequence as replied, stores the class, and sends nothing', async () => {
    const admin = db([lead(1, { status: 'sent', sent_at: '2026-12-12T18:00:00Z' })]);
    expect(await mark(admin, { email: ' Shop1@CO1.ca ', classification: 'interested', note: 'Asked for pricing' })).toMatchObject({
      ok: true, leadFound: true, status: 'replied', recorded: true, suppressed: false,
    });
    expect(admin.tables.outreach_leads[0]).toMatchObject({ status: 'replied', reply_classification: 'interested', reply_note: 'Asked for pricing' });
    expect(admin.tables.outreach_leads[0].replied_at).toBe(NOW.toISOString());
    expect(brevo).not.toHaveBeenCalled();
    // No follow-up after a reply, even with step-1 log proof and the gap passed.
    admin.tables.outreach_send_log.push(logRow('s1', { lead_id: 'l1', email: 'shop1@co1.ca', created_at: '2026-12-12T18:00:00Z' }));
    expect(await run(admin)).toMatchObject({ sent: 0 });
    expect(brevo).not.toHaveBeenCalled();
  });

  it.each([
    ['not_interested', 'dnc', 'unsubscribed'],
    ['unsubscribe', 'unsubscribe', 'unsubscribed'],
    ['bounce', 'hard_bounce', 'bounced'],
  ])('%s suppresses the address and ends the sequence', async (classification, reason, status) => {
    const admin = db([lead(1, { status: 'sent', sent_at: '2026-12-12T18:00:00Z' })]);
    expect(await mark(admin, { email: 'shop1@co1.ca', classification })).toMatchObject({ ok: true, status, suppressed: true, recorded: true });
    expect(admin.tables.outreach_suppressions).toMatchObject([{ email: 'shop1@co1.ca', reason, source: 'manual_reply' }]);
    expect(admin.tables.outreach_leads[0]).toMatchObject({ status, reply_classification: classification });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('a negative class suppresses even an address with no lead; a positive one changes nothing', async () => {
    const admin = db([]);
    expect(await mark(admin, { email: 'gone@elsewhere.ca', classification: 'not_interested' })).toMatchObject({ ok: true, leadFound: false, suppressed: true });
    expect(admin.tables.outreach_suppressions).toMatchObject([{ email: 'gone@elsewhere.ca', reason: 'dnc' }]);
    expect(await mark(admin, { email: 'who@elsewhere.ca', classification: 'interested' })).toMatchObject({ ok: false, leadFound: false });
    expect(admin.tables.outreach_suppressions).toHaveLength(1);
  });

  it('rejects a bad class or address without changing anything', async () => {
    const admin = db([lead(1, { status: 'sent' })]);
    for (const input of [
      { email: 'shop1@co1.ca', classification: 'maybe' },
      { email: 'shop1@co1.ca' },
      { email: 'not-an-address', classification: 'interested' },
      { classification: 'interested' },
      { email: 42, classification: 'interested' },
    ]) {
      expect((await mark(admin, input)).ok, JSON.stringify(input)).toBe(false);
    }
    expect(admin.tables.outreach_leads[0].status).toBe('sent');
    expect(admin.tables.outreach_suppressions).toHaveLength(0);
    expect(admin.log.every((c) => c.op === 'select')).toBe(true);
  });

  it('before the reply columns exist, marking still ends the sequence and says so', async () => {
    let updates = 0;
    const admin = db([lead(1, { status: 'sent', sent_at: '2026-12-12T18:00:00Z' })], {}, {
      failOn: ({ table, op }: { table: string; op: string }) =>
        table === 'outreach_leads' && op === 'update' && ++updates === 1 ? { code: '42703', message: 'column reply_classification does not exist' } : null,
    });
    const result = await mark(admin, { email: 'shop1@co1.ca', classification: 'out_of_office' });
    expect(result).toMatchObject({ ok: true, status: 'replied', recorded: false });
    expect(result.reason).toMatch(/migration/);
    expect(admin.tables.outreach_leads[0].status).toBe('replied');
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the cron route previews by default and marks only with dryRun false', async () => {
    const admin = db([lead(1, { status: 'sent', sent_at: '2026-12-12T18:00:00Z' })]);
    mocks.admin = admin;
    const post = (body: unknown, auth = `Bearer ${CRON}`) =>
      batch(new Request('https://site.test/api/cron/outreach', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) }));
    const reply = { email: 'shop1@co1.ca', classification: 'wrong_person' };
    expect(await (await post({ reply })).json()).toMatchObject({ ok: true, reply: { dryRun: true } });
    expect(admin.tables.outreach_leads[0].status).toBe('sent');
    expect((await post({ reply, dryRun: false }, 'Bearer wrong')).status).toBe(401);
    expect((await post({ reply: 'junk', dryRun: false })).status).toBe(400);
    expect(await (await post({ reply, dryRun: false })).json()).toMatchObject({ ok: true, reply: { ok: true, status: 'replied', recorded: true } });
    expect(admin.tables.outreach_leads[0]).toMatchObject({ status: 'replied', reply_classification: 'wrong_person' });
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('canonical migration file', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261220120000_outreach_canonical.sql', import.meta.url), 'utf8');

  it('is marked not applied, keeps sending off by default, and is idempotent', () => {
    expect(sql).toContain('NOT APPLIED');
    expect(sql).toContain('sending_enabled boolean not null default false');
    expect(sql).not.toMatch(/drop table|drop column|truncate/i);
    for (const table of ['outreach_leads', 'outreach_settings', 'outreach_suppressions', 'outreach_send_log']) {
      expect(sql).toContain(`create table if not exists public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it('indexes the send log by lead and adds the reply columns', () => {
    expect(sql).toContain('create index if not exists outreach_send_log_lead_id_idx on public.outreach_send_log (lead_id)');
    for (const column of ['reply_classification', 'replied_at', 'reply_note', 'consent_basis', 'consent_source', 'consent_found_on', 'relevance_note', 'refusal_checked']) {
      expect(sql).toContain(column);
    }
  });
});

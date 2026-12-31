// The 3-step sequence, lead scoring, A/B subjects, domain cap, holidays and the scoreboard.
// fetch is replaced, so nothing is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outreachScoreboard, runOutreachBatch } from '@/lib/outreach';
import { isFederalHoliday, openProvinces } from '@/lib/outreach-schedule';
import { ctaUrl, leadScore, maxStep, nextStep, templateFor, tradeOf, variantFor } from '@/lib/outreach-sequence';
import { fakeSupabase } from './helpers/fake-supabase';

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
const db = (leads: Row[], extra: Record<string, Row[]> = {}) =>
  fakeSupabase({
    outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }],
    outreach_leads: leads,
    outreach_suppressions: [],
    email_unsubscribes: [],
    outreach_send_log: [{ id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' }],
    ...extra,
  });
const run = (admin: unknown, opts: { dryRun?: boolean } = { dryRun: false }) =>
  runOutreachBatch(admin as Parameters<typeof runOutreachBatch>[0], opts);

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
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('sequence rules', () => {
  it('steps are due after their gap, never early, never stale, never past the cap', () => {
    const day = 86_400_000;
    const sent1 = [{ step: 1 as const, at: new Date(NOW.getTime() - 3 * day) }];
    expect(nextStep(sent1, NOW, 3)).toBeNull();
    expect(nextStep([{ step: 1, at: new Date(NOW.getTime() - 4 * day) }], NOW, 3)).toBe(2);
    expect(nextStep([{ step: 1, at: new Date(NOW.getTime() - 46 * day) }], NOW, 3)).toBeNull();
    const sent2 = [...sent1, { step: 2 as const, at: new Date(NOW.getTime() - 7 * day) }];
    expect(nextStep(sent2, NOW, 3)).toBe(3);
    expect(nextStep(sent2, NOW, 2)).toBeNull();
    expect(nextStep([], NOW, 3)).toBe(1);
    expect(maxStep({})).toBe(3);
    expect(maxStep({ OUTREACH_MAX_STEP: '1' })).toBe(1);
    expect(maxStep({ OUTREACH_MAX_STEP: 'banana' })).toBe(1);
  });

  it('trades normalize to the four core trades, copy and CTA follow the trade', () => {
    expect(tradeOf('Electrician')).toBe('electrical');
    expect(tradeOf('heating and cooling')).toBe('hvac');
    expect(tradeOf('roofing')).toBe('general');
    expect(templateFor(1, 'plumbing')).toBe('step-1-plumbing');
    expect(templateFor(2, 'plumbing')).toBe('step-2-followup');
    expect(ctaUrl('https://scopeiron.ca/', 1, 'electrical', 'b')).toContain('/free-calculators/200a-service-upgrade?');
    expect(ctaUrl('https://scopeiron.ca', 1, 'electrical', 'b')).toContain('utm_campaign=step1-electrical');
    expect(ctaUrl('https://scopeiron.ca', 1, 'electrical', 'b')).toContain('utm_content=subject-b');
    expect(variantFor('A@Shop.ca', 1)).toBe(variantFor('a@shop.ca', 1));
  });

  it('scoring puts express consent, core trades and named contacts first', () => {
    const strong = leadScore({ consent_basis: 'express_consent', trade: 'electrical', province: 'SK', contact_name: 'Sam', company_name: 'Shop', email: 'sam@shop.ca', consent_found_on: '2026-12-10' }, NOW);
    const weak = leadScore({ consent_basis: 'published_business_address', trade: 'roofing', province: 'ON', email: 'info@shop.ca', consent_found_on: '2026-01-01' }, NOW);
    expect(strong).toBeGreaterThan(weak + 50);
  });

  it('scoring ranks every province the same', () => {
    const lead = { consent_basis: 'express_consent', trade: 'plumbing', contact_name: 'Sam', company_name: 'Shop', email: 'sam@shop.ca', consent_found_on: '2026-12-10' };
    const scores = ['SK', 'AB', 'BC', 'MB', 'ON', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU', undefined].map((province) => leadScore({ ...lead, province }, NOW));
    expect(new Set(scores).size).toBe(1);
  });

  it('federal holidays are known, but sending runs through them by choice', () => {
    expect(isFederalHoliday('2026-12-25')).toBe(true);
    expect(isFederalHoliday('2026-04-03')).toBe(true); // Good Friday 2026
    expect(isFederalHoliday('2026-05-18')).toBe(true); // Victoria Day 2026
    expect(isFederalHoliday('2026-09-07')).toBe(true); // Labour Day 2026
    expect(isFederalHoliday('2026-12-17')).toBe(false);
    // skipFederalHolidays is off in outreach/warmup-schedule.json: Christmas Day at noon in Saskatchewan is open
    expect(openProvinces(new Date('2026-12-25T18:00:00Z'))).toContain('SK');
    expect(openProvinces(new Date('2026-12-25T18:00:00Z'))).not.toContain('QC');
  });
});

describe('sequence sending', () => {
  const sentLead = (n: number, daysAgo: number, extra: Row = {}) =>
    lead(n, { status: 'sent', sent_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(), ...extra });
  const logRow = (n: number, template: string, daysAgo: number): Row => ({
    id: `log${n}-${template}`,
    lead_id: `l${n}`,
    email: `shop${n}@co${n}.ca`,
    template,
    consent_basis: 'published_business_address',
    outcome: 'sent',
    created_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
  });

  it('sends step 2 when due, with trade copy and UTM link, and logs the step', async () => {
    const admin = db([sentLead(1, 5)], {
      outreach_send_log: [
        { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' },
        logRow(1, 'step-1-electrical', 5),
      ],
    });
    const summary = await run(admin);
    expect(summary).toMatchObject({ sent: 1, byStep: { 1: 0, 2: 1, 3: 0 } });
    const body = JSON.parse(brevo.mock.calls[0][1].body);
    expect(body.textContent).toContain('utm_campaign=step2-electrical');
    expect(body.textContent).toContain('Unsubscribe:');
    expect(admin.tables.outreach_send_log.at(-1)).toMatchObject({ template: 'step-2-followup', outcome: 'sent' });
    expect(admin.tables.outreach_leads[0]).toMatchObject({ status: 'sent' });
  });

  it.each([['Electrician', 'service upgrade'], ['Plumber', 'water heater'], ['Heating', 'furnace'], ['Carpentry', 'basement finishing'], ['Roofing', '']])('%s emails name the right job', async (trade, job) => {
    const seed = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' };
    await run(db([lead(1, { trade }), sentLead(2, 5, { trade })], { outreach_send_log: [seed, logRow(2, 'step-1-intro', 5)] }));
    expect(brevo).toHaveBeenCalledTimes(2);
    for (const [, init] of brevo.mock.calls) expect(JSON.parse(init.body).textContent).toMatch(new RegExp(`Price .*${job}.*: https`));
  });

  it('never follows up without log proof, before the gap, or after a reply moved the lead out of sent', async () => {
    const noLog = db([sentLead(1, 5)]);
    expect(await run(noLog)).toMatchObject({ sent: 0 });
    const early = db([sentLead(1, 2)], {
      outreach_send_log: [
        { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' },
        logRow(1, 'step-1-electrical', 2),
      ],
    });
    expect(await run(early)).toMatchObject({ sent: 0 });
    const replied = db([sentLead(1, 5, { status: 'replied' })], {
      outreach_send_log: [
        { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' },
        logRow(1, 'step-1-electrical', 5),
      ],
    });
    expect(await run(replied)).toMatchObject({ sent: 0 });
    expect(brevo).not.toHaveBeenCalled();
  });

  // Production, Dec 2026: 30 leads got step 1 on one day, and the follow-up read took only the 12 oldest 'sent'
  // rows before checking which were due. A finished sequence stays 'sent', so those 12 would hold every slot forever.
  const seedRow: Row = { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' };
  const finished = (n: number): { lead: Row; log: Row[] } => ({
    lead: sentLead(n, 5, { created_at: `2026-11-${String(n).padStart(2, '0')}` }),
    log: [logRow(n, 'step-1-electrical', 20), logRow(n, 'step-2-followup', 15), logRow(n, 'step-3-breakup', 5)],
  });

  it('a due follow-up is found behind more finished sequences than one run ranks', async () => {
    const done = Array.from({ length: 12 }, (_, i) => finished(i + 1));
    const due = sentLead(13, 5, { created_at: '2026-12-01' });
    const admin = db([...done.map((d) => d.lead), due], { outreach_send_log: [seedRow, ...done.flatMap((d) => d.log), logRow(13, 'step-1-electrical', 5)] });
    const summary = await run(admin);
    expect(summary).toMatchObject({ sent: 1, byStep: { 1: 0, 2: 1, 3: 0 } });
    expect(admin.tables.outreach_send_log.at(-1)).toMatchObject({ lead_id: 'l13', template: 'step-2-followup', outcome: 'sent' });
  });

  it('reads sent leads page by page, so a due follow-up past the first page is still sent', async () => {
    const done = Array.from({ length: 105 }, (_, i) => finished(i + 1));
    // Touched most recently, so it sorts after every finished sequence
    const due = sentLead(200, 4.5, { created_at: '2026-12-01' });
    const admin = db([...done.map((d) => d.lead), due], { outreach_send_log: [seedRow, ...done.flatMap((d) => d.log), logRow(200, 'step-1-electrical', 4.5)] });
    expect(await run(admin)).toMatchObject({ sent: 1, byStep: { 1: 0, 2: 1, 3: 0 } });
    expect(admin.tables.outreach_send_log.at(-1)).toMatchObject({ lead_id: 'l200', template: 'step-2-followup' });
    const sentReads = admin.log.filter((c) => c.table === 'outreach_leads' && c.op === 'select' && c.filters.some(([k, col, v]) => k === 'eq' && col === 'status' && v === 'sent'));
    expect(sentReads.length).toBe(2);
    expect(sentReads[0].filters.some(([k, col]) => k === 'lte' && col === 'sent_at')).toBe(true);
    expect(sentReads[0].filters.some(([k, col]) => k === 'gte' && col === 'sent_at')).toBe(true);
  });

  it('never follows up a sequence that is finished or stale, however many pages there are', async () => {
    const done = Array.from({ length: 12 }, (_, i) => finished(i + 1));
    const stale = sentLead(50, 46);
    const admin = db([...done.map((d) => d.lead), stale], { outreach_send_log: [seedRow, ...done.flatMap((d) => d.log), logRow(50, 'step-1-electrical', 46)] });
    expect(await run(admin)).toMatchObject({ sent: 0 });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('ranks the whole pending queue, not only the oldest rows', async () => {
    const older = Array.from({ length: 12 }, (_, i) => lead(i + 1, { trade: 'general', created_at: `2026-11-${String(i + 1).padStart(2, '0')}` }));
    const best = lead(13, { consent_basis: 'express_consent', contact_name: 'Sam', created_at: '2026-12-10' });
    const admin = db([...older, best]);
    expect(await run(admin)).toMatchObject({ sent: 3 });
    expect(admin.tables.outreach_send_log.slice(1).map((r) => r.lead_id)).toContain('l13');
    expect(admin.tables.outreach_send_log[1]).toMatchObject({ lead_id: 'l13' });
  });

  it('caps one domain at two emails a day', async () => {
    const leads = [1, 2, 3].map((n) => lead(n, { email: `person${n}@bigshop.ca` }));
    const summary = await run(db(leads));
    expect(summary).toMatchObject({ sent: 2, domainSkipped: 1 });
  });

  it('dry run reports byStep and sends nothing', async () => {
    const admin = db([lead(1), sentLead(2, 5)], {
      outreach_send_log: [
        { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' },
        logRow(2, 'step-1-electrical', 5),
      ],
    });
    expect(await run(admin, { dryRun: true })).toMatchObject({ wouldSend: 2, byStep: { 1: 1, 2: 1, 3: 0 } });
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('scoreboard', () => {
  it('counts queue, sends and follow-ups due without addresses', async () => {
    const admin = db([lead(1), lead(2, { trade: 'plumbing', province: 'AB' }), lead(3, { status: 'sent', sent_at: new Date(NOW.getTime() - 5 * 86_400_000).toISOString() })], {
      outreach_send_log: [
        { id: 'seed1', lead_id: 'seed', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' },
        { id: 'log3', lead_id: 'l3', email: 'shop3@co3.ca', template: 'step-1-electrical', consent_basis: 'published_business_address', outcome: 'sent', created_at: new Date(NOW.getTime() - 5 * 86_400_000).toISOString() },
      ],
      outreach_suppressions: [{ id: 's1', reason: 'complaint', created_at: '2026-12-16T18:00:00Z' }],
    });
    const board = await outreachScoreboard(admin as Parameters<typeof outreachScoreboard>[0]);
    expect(board).toMatchObject({
      seedReady: true,
      sendingEnabled: true,
      queue: { pending: 2, sent: 1 },
      pendingByTrade: { electrical: 1, plumbing: 1 },
      pendingByProvince: { SK: 1, AB: 1 },
      followUpsDue: 1,
      sends7d: 1,
      sendsByStep30d: { 1: 1, 2: 0, 3: 0 },
      complaints7d: 1,
    });
    expect(JSON.stringify(board)).not.toContain('@');
  });
});

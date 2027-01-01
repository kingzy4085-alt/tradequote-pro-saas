// The day 2 and day 5 reminders on an emailed proposal: when they go, everything that stops them, what
// the client and the contractor see, and the stop link. Dates are simulated; no email leaves this file.
// The database's own rules are in tests/proposal-follow-ups-db.test.ts.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type FakeOptions } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown, send: vi.fn(), require: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: () => null }));
vi.mock('@/lib/email', async (original) => ({ ...(await original<typeof import('@/lib/email')>()), sendEmail: mocks.send }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), requireApi: mocks.require }));

import vercel from '@/vercel.json';
import CompanyForm from '@/app/(app)/settings/company/company-form';
import { GET as runJob } from '@/app/api/cron/proposal-follow-ups/route';
import { GET as stopPage, POST as stop } from '@/app/api/email/stop-reminders/route';
import { PATCH as pause } from '@/app/api/proposals/[id]/follow-up/route';
import { GET as shareState } from '@/app/api/proposals/[id]/share/route';
import { isPublicPath } from '@/middleware';
import { publicBurstRule } from '@/lib/api-guard';
import { CompanyProfileSchema } from '@/lib/company';
import { hashPortalToken, newPortalToken, portalTokenFromSeed } from '@/lib/portal';
import { renderProposalReminder } from '@/lib/proposal-email';
import { followUpStatus, nextReminder, replyAddress, stopRemindersUrl, verifyStopToken, type FollowUp } from '@/lib/proposal-follow-ups';
import { unsubscribeToken } from '@/lib/trial-emails';

const SECRET = 'u'.repeat(40);
const SETTINGS = { CRON_SECRET: 'c'.repeat(40), UNSUBSCRIBE_SECRET: SECRET, BREVO_API_KEY: 'test_key', EMAIL_FROM: 'Scope Iron <no-reply@example.ca>', EMAIL_REPLY_TO: 'help@example.ca', BUSINESS_NAME: 'Scope Iron', BUSINESS_MAILING_ADDRESS: 'PO Box 1, Regina SK', NEXT_PUBLIC_SITE_URL: 'https://app.example.ca' };
const ALPHA = '11111111-1111-4111-8111-111111111111';
const BRAVO = '22222222-2222-4222-8222-222222222222';
const PROPOSAL = '7b0e7a52-6c5e-4d0e-9a55-0f6f3d2b9d11';
const SHARE = '33333333-3333-4333-8333-333333333333';
const SEED = 's'.repeat(43);

// Saskatchewan is UTC-6 all year. Emailed on Jan 1 at 14:00 there.
const EMAILED = '2027-01-01T20:00:00.000Z';
/** A time of day in January in Saskatchewan. */
const jan = (day: number, hour = 10, minute = 0) => new Date(Date.UTC(2027, 0, day, hour + 6, minute));

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const followUp = (over: Row = {}): Row => ({ share_id: SHARE, company_id: ALPHA, proposal_id: PROPOSAL, recipient: 'dana@client.ca', reply_to: 'pm@alpha.ca', link_seed: SEED, started_at: EMAILED, paused_at: null, stopped_reason: null, day2_claimed_at: null, day2_outcome: null, day5_claimed_at: null, day5_outcome: null, ...over });
const shareRow = (over: Row = {}): Row => ({ id: SHARE, proposal_id: PROPOSAL, company_id: ALPHA, token_hash: hashPortalToken(portalTokenFromSeed(SEED, SECRET)), created_at: EMAILED, expires_at: '2027-01-31T20:00:00.000Z', revoked_at: null, first_viewed_at: null, decided_at: null, decision: null, signer_name: null, decline_reason: null, ...over });
const proposalRow = (over: Row = {}): Row => ({ id: PROPOSAL, company_id: ALPHA, title: 'Panel upgrade', client_name: 'Dana', status: 'Sent', valid_until: null, ...over });
const companyRow = (over: Row = {}): Row => ({ id: ALPHA, name: 'Alpha Electric', province: 'SK', phone: '306-555-0100', email: 'office@alpha.ca', address: '9 Pole Rd, Regina SK', proposal_reminders: true, subscription_status: 'active', trial_ends_at: '2026-12-01T00:00:00Z', ...over });

function world(over: Partial<Tables> = {}, options: FakeOptions = {}) {
  const fake = fakeSupabase(
    { proposal_follow_ups: [followUp()], proposal_shares: [shareRow()], proposals: [proposalRow()], companies: [companyRow()], proposal_reminder_opt_outs: [], email_unsubscribes: [], outreach_suppressions: [], ...over } as Tables,
    { keys: { proposal_reminder_opt_outs: 'email' }, ...options },
  );
  mocks.admin = fake;
  return fake;
}

async function run(now: Date) {
  vi.setSystemTime(now);
  const res = await runJob(new Request('https://app.example.ca/api/cron/proposal-follow-ups', { headers: { authorization: `Bearer ${SETTINGS.CRON_SECRET}` } }));
  return { status: res.status, body: await res.json() };
}
const sentTo = () => mocks.send.mock.calls.map(([, email]) => email.to);
const row = (fake: ReturnType<typeof world>) => fake.tables.proposal_follow_ups[0];

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: jan(3) });
  for (const [key, value] of Object.entries(SETTINGS)) vi.stubEnv(key, value);
  mocks.send.mockReset().mockResolvedValue({ ok: true });
  mocks.require.mockReset();
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('which day', () => {
  const plan = (now: Date, over: Partial<FollowUp> = {}, province = 'SK', started = EMAILED) => nextReminder({ started_at: started, day2_claimed_at: null, day5_claimed_at: null, ...over }, province, now);

  it('is day 2 then day 5, counted in the company’s own days, from 9:00 to 16:59 there', () => {
    expect(plan(jan(1, 15))).toEqual({ day: 2, date: '2027-01-03', due: false });
    expect(plan(jan(2, 12))).toEqual({ day: 2, date: '2027-01-03', due: false });
    expect(plan(jan(3, 8, 59))).toEqual({ day: 2, date: '2027-01-03', due: false });
    expect(plan(jan(3, 9))).toEqual({ day: 2, date: '2027-01-03', due: true });
    expect(plan(jan(3, 16, 59))).toEqual({ day: 2, date: '2027-01-03', due: true });
    expect(plan(jan(3, 17))).toEqual({ day: 2, date: '2027-01-04', due: false });
    expect(plan(jan(4, 9))).toMatchObject({ day: 2, due: true });
    const done = { day2_claimed_at: jan(3).toISOString() };
    expect(plan(jan(3, 11), done)).toEqual({ day: 5, date: '2027-01-06', due: false });
    expect(plan(jan(6, 9), done)).toEqual({ day: 5, date: '2027-01-06', due: true });
  });

  it('drops a reminder that is more than a day late instead of sending it', () => {
    expect(plan(jan(4, 17))).toEqual({ day: 5, date: '2027-01-06', due: false });
    expect(plan(jan(7, 16))).toMatchObject({ day: 5, date: '2027-01-07', due: true });
    expect(plan(jan(7, 17))).toBeNull();
    expect(plan(jan(30))).toBeNull();
  });

  it('follows the province, not the server’s clock', () => {
    // 05:30 UTC on Jan 2 is still the evening of Jan 1 in Saskatchewan (UTC-6), and already Jan 2 in Ontario (UTC-5)
    const late = '2027-01-02T05:30:00Z';
    const noon = new Date('2027-01-03T18:00:00Z');
    expect(plan(noon, {}, 'SK', late)).toEqual({ day: 2, date: '2027-01-03', due: true });
    expect(plan(noon, {}, 'ON', late)).toEqual({ day: 2, date: '2027-01-04', due: false });
    // 14:30 UTC is 9:30 in Ontario and 8:30 in Saskatchewan
    expect(plan(new Date('2027-01-03T14:30:00Z'), {}, 'ON')).toMatchObject({ due: true });
    expect(plan(new Date('2027-01-03T14:30:00Z'), {}, 'SK')).toMatchObject({ due: false });
  });

  it('the schedule reaches working hours in every province on both days', () => {
    const hours = vercel.crons.filter((c) => c.path === '/api/cron/proposal-follow-ups').map((c) => Number(/^0 (\d+) \* \* \*$/.exec(c.schedule)![1]));
    expect(hours).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    // Other jobs add their own, so these stay together in one block
    const paths = vercel.crons.map((c) => c.path);
    expect(paths.slice(paths.indexOf('/api/cron/proposal-follow-ups')).slice(0, 12)).toEqual(Array(12).fill('/api/cron/proposal-follow-ups'));
    for (const province of ['BC', 'AB', 'SK', 'MB', 'ON', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU']) {
      for (const [month, day] of [[0, 3], [6, 3]]) {
        const started = new Date(Date.UTC(2027, month, day - 2, 18)).toISOString();
        const due = hours.filter((h) => plan(new Date(Date.UTC(2027, month, day, h, 30)), {}, province, started)?.due);
        expect(due.length, `${province} month ${month + 1}`).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

describe('the job', () => {
  it('sends day 2 and day 5 once each, whatever number of times it runs', async () => {
    const fake = world();
    for (const [day, hour] of [[1, 15], [2, 10], [3, 8]]) expect((await run(jan(day, hour))).body).toMatchObject({ sent: 0, ok: true });
    expect((await run(jan(3, 9))).body).toMatchObject({ sent: 1, ok: true });
    expect(row(fake)).toMatchObject({ day2_claimed_at: jan(3, 9).toISOString(), day2_outcome: 'sent', day5_claimed_at: null });
    for (const [day, hour] of [[3, 10], [4, 9], [5, 12], [6, 8]]) expect((await run(jan(day, hour))).body.sent, `Jan ${day}`).toBe(0);
    expect((await run(jan(6, 9))).body).toMatchObject({ sent: 1, ok: true });
    expect(row(fake)).toMatchObject({ day5_claimed_at: jan(6, 9).toISOString(), day5_outcome: 'sent' });
    for (const day of [6, 7, 8, 20]) expect((await run(jan(day, 11))).body.sent).toBe(0);
    expect(mocks.send.mock.calls.map(([, email]) => email.subject)).toEqual(['Your proposal from Alpha Electric: Panel upgrade', 'Following up: Panel upgrade']);
  });

  it('comes from the company, replies to the company, and carries the very link the client has', async () => {
    world();
    await run(jan(3));
    const [config, email] = mocks.send.mock.calls[0];
    const url = `https://app.example.ca/portal/${portalTokenFromSeed(SEED, SECRET)}`;
    expect(config).toEqual({ apiKey: 'test_key', from: 'Alpha Electric via Scope Iron <no-reply@example.ca>', replyTo: 'office@alpha.ca' });
    expect(email.to).toBe('dana@client.ca');
    for (const body of [email.text, email.html]) expect(body).toContain(url);
    // The mail app's own unsubscribe button stops this contractor only, never the general list
    expect(email.unsubscribeUrl).toBe(stopRemindersUrl('https://app.example.ca', ALPHA, 'dana@client.ca', SECRET));
    expect(JSON.stringify(email)).not.toContain('/api/email/unsubscribe');
  });

  it('replies to whoever emailed it when the company has no address, and to the company once it does', async () => {
    const fake = world({ companies: [companyRow({ email: null })] });
    await run(jan(3));
    fake.tables.companies[0].email = 'new@alpha.ca';
    await run(jan(6));
    expect(mocks.send.mock.calls.map(([config]) => config.replyTo)).toEqual(['pm@alpha.ca', 'new@alpha.ca']);
  });

  it('sends nothing at night', async () => {
    world();
    for (const hour of [0, 6, 8, 17, 20, 23]) await run(jan(3, hour));
    expect(mocks.send).not.toHaveBeenCalled();
  });

  const stopped: [string, Partial<Tables>][] = [
    ['signed', { proposals: [proposalRow({ status: 'Accepted' })], proposal_shares: [shareRow({ decided_at: EMAILED, decision: 'accepted' })] }],
    ['signed, before the proposal says so', { proposal_shares: [shareRow({ decided_at: EMAILED, decision: 'accepted' })] }],
    ['declined', { proposals: [proposalRow({ status: 'Declined' })], proposal_shares: [shareRow({ decided_at: EMAILED, decision: 'declined' })] }],
    ['marked Accepted by hand, signed on paper', { proposals: [proposalRow({ status: 'Accepted' })] }],
    ['back to Draft', { proposals: [proposalRow({ status: 'Draft' })] }],
    ['past its valid-until date', { proposals: [proposalRow({ valid_until: '2027-01-02' })] }],
    ['an expired link', { proposal_shares: [shareRow({ expires_at: '2027-01-02T00:00:00Z' })] }],
    ['a link that was turned off or replaced', { proposal_shares: [shareRow({ revoked_at: EMAILED })] }],
    ['a deleted proposal', { proposals: [] }],
    ['turned off for the company', { companies: [companyRow({ proposal_reminders: false })] }],
    ['a company whose trial has ended', { companies: [companyRow({ subscription_status: 'trialing', trial_ends_at: '2027-01-02T00:00:00Z' })] }],
    ['a company that cancelled', { companies: [companyRow({ subscription_status: 'canceled' })] }],
    ['paused', { proposal_follow_ups: [followUp({ paused_at: EMAILED })] }],
  ];
  it.each(stopped)('sends nothing when it is %s', async (_why, tables) => {
    const fake = world(tables);
    for (const day of [3, 4, 6, 7]) expect((await run(jan(day))).body).toMatchObject({ sent: 0, failed: 0, ok: true });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(row(fake)).toMatchObject({ day2_claimed_at: null, day5_claimed_at: null, stopped_reason: null });
  });

  it('still sends on the last day the prices are valid', async () => {
    world({ proposals: [proposalRow({ valid_until: '2027-01-03' })] });
    expect((await run(jan(3, 16))).body.sent).toBe(1);
  });

  it('a pause holds, and resuming sends only what is still due', async () => {
    const fake = world({ proposal_follow_ups: [followUp({ paused_at: EMAILED })] });
    await run(jan(3));
    row(fake).paused_at = null;
    expect((await run(jan(5))).body.sent).toBe(0);
    expect((await run(jan(6))).body.sent).toBe(1);
    expect(mocks.send.mock.calls[0][1].subject).toBe('Following up: Panel upgrade');
  });

  const lists: [string, Partial<Tables>, string][] = [
    ['the do-not-email list', { outreach_suppressions: [{ id: 1, email: 'dana@client.ca', domain: null }] }, 'do_not_email'],
    ['the do-not-email list, as a whole domain', { outreach_suppressions: [{ id: 1, email: null, domain: 'client.ca' }] }, 'do_not_email'],
    ['the marketing opt-out list', { email_unsubscribes: [{ email: 'Dana@Client.ca', scope: 'marketing' }] }, 'do_not_email'],
    ['this company’s own stop list', { proposal_reminder_opt_outs: [{ company_id: ALPHA, email: 'dana@client.ca' }] }, 'opted_out'],
  ];
  it.each(lists)('never emails someone on %s, and says why', async (_list, tables, reason) => {
    const fake = world(tables);
    expect((await run(jan(3))).body).toMatchObject({ sent: 0, held: 1, ok: true });
    expect(row(fake)).toMatchObject({ stopped_reason: reason, day2_claimed_at: null });
    await run(jan(6));
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('someone who stopped another contractor’s reminders still gets this one’s', async () => {
    world({ proposal_reminder_opt_outs: [{ company_id: BRAVO, email: 'dana@client.ca' }] });
    expect((await run(jan(3))).body.sent).toBe(1);
  });

  it.each(['outreach_suppressions', 'email_unsubscribes', 'proposal_reminder_opt_outs', 'proposal_shares', 'proposals'])('sends nothing when %s cannot be read, and tries again next hour', async (table) => {
    let broken = true;
    const fake = world({}, { failOn: (call) => (broken && call.table === table ? { code: '57014', message: 'timeout for dana@client.ca' } : null) });
    expect(await run(jan(3, 9))).toMatchObject({ status: 500, body: { sent: 0, failed: 1, ok: false } });
    expect(row(fake)).toMatchObject({ day2_claimed_at: null, stopped_reason: null });
    expect(JSON.stringify(logged.mock.calls)).not.toContain('dana');
    broken = false;
    expect((await run(jan(3, 10))).body.sent).toBe(1);
  });

  it('two runs at once send one email', async () => {
    world();
    vi.setSystemTime(jan(3));
    const both = await Promise.all([run(jan(3)), run(jan(3))]);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(both.map((r) => r.body.sent + r.body.alreadySent).sort()).toEqual([1, 1]);
  });

  it('looks again after the claim: signed in that moment means no email, and the claim is given back', async () => {
    const fake = world({}, {
      failOn: (call) => {
        if (call.op === 'update' && call.table === 'proposal_follow_ups') fake.tables.proposals[0].status = 'Accepted';
        return null;
      },
    });
    expect((await run(jan(3))).body).toMatchObject({ sent: 0, held: 1, ok: true });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(row(fake).day2_claimed_at).toBeNull();
  });

  it('never sends twice after a timeout: it may have arrived', async () => {
    const fake = world();
    for (const answer of [async () => ({ ok: false, error: 'timeout', kind: 'uncertain', uncertain: true }), async () => { throw new Error('socket hang up dana@client.ca'); }]) {
      mocks.send.mockReset().mockImplementationOnce(answer).mockResolvedValue({ ok: true });
      fake.tables.proposal_follow_ups = [followUp()];
      expect(await run(jan(3, 9))).toMatchObject({ status: 500, body: { sent: 0, failed: 1 } });
      expect((await run(jan(3, 10))).body.sent).toBe(0);
      expect(mocks.send).toHaveBeenCalledTimes(1);
      expect(row(fake)).toMatchObject({ day2_claimed_at: jan(3, 9).toISOString(), day2_outcome: 'uncertain' });
    }
    expect(JSON.stringify(logged.mock.calls)).not.toContain('dana');
  });

  it.each(['config', 'transient'])('gives the claim back and stops the run when nothing went out (%s), then sends next hour', async (kind) => {
    const second = { ...followUp(), share_id: '44444444-4444-4444-8444-444444444444' };
    const fake = world({ proposal_follow_ups: [followUp(), second], proposal_shares: [shareRow(), shareRow({ id: second.share_id })] });
    mocks.send.mockResolvedValueOnce({ ok: false, error: 'Brevo 429: slow down dana@client.ca', kind });
    expect(await run(jan(3, 9))).toMatchObject({ status: 500, body: { sent: 0, failed: 1 } });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(fake.tables.proposal_follow_ups.map((r) => r.day2_claimed_at)).toEqual([null, null]);
    expect(JSON.stringify(logged.mock.calls)).not.toContain('dana');
    expect((await run(jan(3, 10))).body.sent).toBe(2);
  });

  it('a refused address is not tried again for that reminder, and does not fail the run', async () => {
    const fake = world();
    mocks.send.mockResolvedValue({ ok: false, error: 'Brevo 400: invalid dana@client.ca', kind: 'recipient' });
    expect(await run(jan(3, 9))).toMatchObject({ status: 200, body: { sent: 0, refused: 1, ok: true } });
    await run(jan(3, 10));
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(row(fake).day2_outcome).toBe('refused');
    expect(JSON.stringify(logged.mock.calls)).not.toContain('dana');
  });

  it('sends only when the rebuilt link is exactly the live one', async () => {
    for (const over of [{ proposal_follow_ups: [followUp({ link_seed: 'x'.repeat(43) })] }, { proposal_shares: [shareRow({ token_hash: hashPortalToken(newPortalToken()) })] }]) {
      const fake = world(over);
      expect((await run(jan(3))).body).toMatchObject({ sent: 0, held: 1, ok: true });
      expect(row(fake).stopped_reason).toBe('no_link');
    }
    vi.stubEnv('UNSUBSCRIBE_SECRET', 'changed'.repeat(6));
    const fake = world();
    await run(jan(3));
    expect(row(fake).stopped_reason).toBe('no_link');
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('emailed again, the count restarts on the new link and the old one stays quiet', async () => {
    const seed = 'n'.repeat(43);
    const again = '44444444-4444-4444-8444-444444444444';
    world({
      proposal_follow_ups: [followUp(), followUp({ share_id: again, link_seed: seed, started_at: jan(3, 8).toISOString() })],
      proposal_shares: [shareRow({ revoked_at: jan(3, 8).toISOString() }), shareRow({ id: again, token_hash: hashPortalToken(portalTokenFromSeed(seed, SECRET)) })],
    });
    expect((await run(jan(3))).body.sent).toBe(0);
    expect((await run(jan(4))).body.sent).toBe(0);
    expect((await run(jan(5))).body.sent).toBe(1);
    expect(mocks.send.mock.calls[0][1].text).toContain(portalTokenFromSeed(seed, SECRET));
    expect((await run(jan(6))).body.sent).toBe(0);
    expect((await run(jan(8))).body.sent).toBe(1);
  });

  it('each company’s reminder uses its own name, address and setting', async () => {
    const other = '44444444-4444-4444-8444-444444444444';
    const job = '55555555-5555-4555-8555-555555555555';
    const fake = world({
      proposal_follow_ups: [followUp(), followUp({ share_id: other, company_id: BRAVO, proposal_id: job, recipient: 'lee@client.ca' })],
      proposal_shares: [shareRow(), shareRow({ id: other, company_id: BRAVO, proposal_id: job })],
      proposals: [proposalRow(), proposalRow({ id: job, company_id: BRAVO, title: 'Yard lights', client_name: 'Lee' })],
      companies: [companyRow(), companyRow({ id: BRAVO, name: 'Bravo Power', email: 'office@bravo.ca', address: null, phone: null })],
    });
    await run(jan(3));
    expect(sentTo()).toEqual(['dana@client.ca', 'lee@client.ca']);
    const [config, email] = mocks.send.mock.calls[1];
    expect(config).toMatchObject({ from: 'Bravo Power via Scope Iron <no-reply@example.ca>', replyTo: 'office@bravo.ca' });
    expect(JSON.stringify(email)).not.toMatch(/Alpha|Panel|Dana/);
    fake.tables.companies[1].proposal_reminders = false;
    await run(jan(6));
    expect(sentTo()).toEqual(['dana@client.ca', 'lee@client.ca', 'dana@client.ca']);
  });

  it('is quiet, not broken, before the database file is applied or without its own secret', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      world({}, { failOn: (call) => (call.table === 'proposal_follow_ups' ? { code, message: 'no such table' } : null) });
      expect(await run(jan(3))).toEqual({ status: 200, body: { ok: true, ready: false } });
    }
    world();
    vi.stubEnv('UNSUBSCRIBE_SECRET', '');
    expect(await run(jan(3))).toEqual({ status: 200, body: { ok: true, ready: false } });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('fails loudly when the list cannot be read or email is not set up', async () => {
    world({}, { failOn: (call) => (call.table === 'proposal_follow_ups' ? { code: '57014', message: 'timeout' } : null) });
    expect((await run(jan(3))).status).toBe(500);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('BREVO_API_KEY', '');
    world();
    expect(await run(jan(3))).toEqual({ status: 500, body: { ok: false, notConfigured: true } });
  });
});

describe('the emails', () => {
  const input = {
    company: { name: 'Alpha Electric', phone: '306-555-0100', email: 'office@alpha.ca', address: '9 Pole Rd, Regina SK' },
    proposal: { title: 'Panel upgrade', client_name: 'Dana', valid_until: '2027-01-18' },
    url: 'https://app.example.ca/portal/abc',
    stopUrl: 'https://app.example.ca/api/email/stop-reminders?c=1&e=2&t=3',
    sender: { business: 'Scope Iron', address: 'PO Box 1, Regina SK' },
  };

  it('day 2 is a short check that it arrived', () => {
    const email = renderProposalReminder({ day: 2, ...input });
    expect(email.subject).toBe('Your proposal from Alpha Electric: Panel upgrade');
    expect(email.text).toBe(
      [
        'Hello Dana,',
        '',
        'Just checking that you got our proposal, "Panel upgrade". You can read and sign it here. No account needed.',
        '',
        'Read and sign: https://app.example.ca/portal/abc',
        '',
        'Questions or changes? Reply to this email.',
        '',
        'Alpha Electric',
        '',
        'Alpha Electric · 9 Pole Rd, Regina SK · 306-555-0100 · office@alpha.ca',
        'Sent by Scope Iron for Alpha Electric',
        'Stop reminders from Alpha Electric: https://app.example.ca/api/email/stop-reminders?c=1&e=2&t=3',
      ].join('\n'),
    );
  });

  it('day 5 says it is the last one, how to decline, and how long the prices hold', () => {
    const email = renderProposalReminder({ day: 5, ...input });
    expect(email.subject).toBe('Following up: Panel upgrade');
    expect(email.text).toContain('Our proposal, "Panel upgrade", is still open. Prices are valid until Jan 18, 2027.');
    expect(email.text).toContain('Not going ahead? You can decline on the same page. This is our last reminder.');
    expect(renderProposalReminder({ day: 5, ...input, proposal: { ...input.proposal, valid_until: null } }).text).not.toContain('Prices');
  });

  it('always carry a mailing address: the company’s, or ours when it has none, never both', () => {
    for (const body of Object.values(renderProposalReminder({ day: 2, ...input })).slice(1)) {
      expect(body).toContain('9 Pole Rd, Regina SK');
      expect(body).not.toContain('PO Box 1');
    }
    for (const body of Object.values(renderProposalReminder({ day: 2, ...input, company: { name: 'Alpha Electric', address: '  ' } })).slice(1)) expect(body).toContain('Sent by Scope Iron for Alpha Electric · PO Box 1, Regina SK');
  });

  it('read properly without a title or a name, and cannot be given a header line or markup by either', () => {
    for (const day of [2, 5] as const) {
      const bare = renderProposalReminder({ day, ...input, proposal: { title: null, client_name: null, valid_until: null } });
      expect(bare.text).toMatch(/^Hello,\n/);
      expect(bare.text).not.toMatch(/null|undefined|""|,,/);
      const nasty = renderProposalReminder({ day, ...input, proposal: { title: 'Job\r\nBcc: evil@x.ca', client_name: '<img src=x onerror=alert(1)>', valid_until: null } });
      expect(nasty.subject).not.toMatch(/[\r\n]/);
      expect(nasty.html).not.toContain('<img');
    }
    expect(renderProposalReminder({ day: 5, ...input, proposal: { title: null, client_name: null, valid_until: null } }).text).toContain('Our proposal is still open.');
  });
});

describe('the stop link', () => {
  const url = () => stopRemindersUrl('https://app.example.ca', ALPHA, 'Dana@Client.ca', SECRET);
  const request = (to = url(), method = 'GET') => new Request(to, { method });

  it('opening it changes nothing: it shows the company and a button, because mail scanners open links', async () => {
    const fake = world();
    const res = await stopPage(request());
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('Stop reminders from Alpha Electric?');
    expect(html).toMatch(/<form method="post" action="\/api\/email\/stop-reminders\?c=/);
    expect(html).toContain('width=device-width');
    expect(fake.log.filter((l) => l.op !== 'select')).toEqual([]);
  });

  it('pressing it stops this company’s reminders to that address and nothing else', async () => {
    const fake = world({
      proposal_follow_ups: [followUp(), followUp({ share_id: 'other-client', recipient: 'lee@client.ca' }), followUp({ share_id: 'other-company', company_id: BRAVO })],
    });
    const res = await stop(request(url(), 'POST'));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Reminders are off');
    expect(fake.tables.proposal_reminder_opt_outs).toEqual([{ company_id: ALPHA, email: 'dana@client.ca' }]);
    expect(fake.tables.proposal_follow_ups.map((r) => r.stopped_reason)).toEqual(['opted_out', null, null]);
    expect(fake.tables.email_unsubscribes).toEqual([]);
    expect(fake.log.map((l) => l.table)).not.toContain('outreach_suppressions');
    await run(jan(3));
    expect(sentTo()).not.toContain('dana@client.ca');
  });

  it('works twice, and after the company or the proposal is gone', async () => {
    const fake = world({ proposal_reminder_opt_outs: [{ company_id: ALPHA, email: 'dana@client.ca' }] });
    expect((await stop(request(url(), 'POST'))).status).toBe(200);
    expect(fake.tables.proposal_reminder_opt_outs).toHaveLength(1);
    world({ companies: [], proposals: [], proposal_follow_ups: [] }, { failOn: (c) => (c.op === 'insert' ? { code: '23503', message: 'no such company' } : null) });
    expect((await stop(request(url(), 'POST'))).status).toBe(200);
    expect(await (await stopPage(request())).text()).toContain('Stop reminders from this company?');
  });

  it('says so when it could not be saved', async () => {
    world({}, { failOn: (c) => (c.op === 'insert' ? { code: '57014', message: 'timeout dana@client.ca' } : null) });
    const res = await stop(request(url(), 'POST'));
    expect(res.status).toBe(500);
    expect(await res.text()).toContain('We could not save that');
    expect(JSON.stringify(logged.mock.calls)).not.toContain('dana');
  });

  it('cannot be made up, moved to another company or address, or swapped with another kind of link', async () => {
    const fake = world();
    const token = new URL(url()).searchParams.get('t')!;
    const link = (c: string, e: string, t: string) => `https://app.example.ca/api/email/stop-reminders?c=${c}&e=${encodeURIComponent(e)}&t=${t}`;
    const bad = [link(BRAVO, 'dana@client.ca', token), link(ALPHA, 'lee@client.ca', token), link(ALPHA, 'dana@client.ca', 'A'.repeat(43)), link(ALPHA, 'dana@client.ca', ''), link("x'--", 'dana@client.ca', token), link(ALPHA, 'dana@client.ca', unsubscribeToken('dana@client.ca', SECRET)), 'https://app.example.ca/api/email/stop-reminders'];
    for (const to of bad) for (const handler of [stopPage, stop]) expect((await handler(request(to, handler === stop ? 'POST' : 'GET'))).status, to).toBe(400);
    expect(fake.log).toEqual([]);
    expect(verifyStopToken(ALPHA, 'DANA@client.ca', token, SECRET)).toBe(true);
    expect(verifyStopToken(ALPHA, 'dana@client.ca', token, 'another')).toBe(false);
    vi.stubEnv('UNSUBSCRIBE_SECRET', '');
    expect((await stop(request(link(ALPHA, 'dana@client.ca', token), 'POST'))).status).toBe(400);
  });

  it('needs no sign-in, unlike pausing, and is rate limited', () => {
    expect(isPublicPath('/api/email/stop-reminders')).toBe(true);
    expect(isPublicPath(`/api/proposals/${PROPOSAL}/follow-up`)).toBe(false);
    // Open to anyone, so it has the same limit as the unsubscribe link
    expect(publicBurstRule('/api/email/stop-reminders', 'POST')).toEqual(publicBurstRule('/api/email/unsubscribe', 'POST'));
  });
});

describe('the link itself', () => {
  it('is the same every time for one seed, and different for another seed or secret', () => {
    const token = portalTokenFromSeed(SEED, SECRET);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(portalTokenFromSeed(SEED, SECRET)).toBe(token);
    expect(new Set([token, SEED, portalTokenFromSeed('t'.repeat(43), SECRET), portalTokenFromSeed(SEED, 'other')]).size).toBe(4);
  });
});

describe('where replies go', () => {
  it('is the company, else the sender, and only an address the mail sender accepts', () => {
    expect(replyAddress(' office@alpha.ca ', 'pm@alpha.ca')).toBe('office@alpha.ca');
    expect(replyAddress(null, 'pm@alpha.ca')).toBe('pm@alpha.ca');
    expect(replyAddress('office@alpha', 'pm@alpha.ca')).toBe('pm@alpha.ca');
    expect(replyAddress('', undefined)).toBeNull();
  });
});

describe('what the contractor sees', () => {
  const state = (over: { proposal?: Row; company?: Row; share?: Row; canWrite?: boolean } = {}) =>
    ({ share: shareRow(over.share), proposal: proposalRow(over.proposal), company: companyRow(over.company), canWrite: over.canWrite ?? true }) as unknown as Parameters<typeof followUpStatus>[1];
  const show = (now: Date, f: Row = {}, over = {}) => followUpStatus(followUp(f) as unknown as FollowUp, state(over), now);

  it('follows the proposal along, in the company’s own days', () => {
    expect(show(jan(1, 15))).toEqual({ line: 'Emailed Jan 1 · Next reminder Jan 3', note: null, action: 'pause' });
    expect(show(jan(4), { day2_claimed_at: jan(3).toISOString(), day2_outcome: 'sent' }, { share: { first_viewed_at: jan(2, 20).toISOString() } })).toEqual({ line: 'Emailed Jan 1 · Opened Jan 2 · Reminder sent Jan 3 · Next reminder Jan 6', note: null, action: 'pause' });
    expect(show(jan(9), { day2_claimed_at: jan(3).toISOString(), day2_outcome: 'sent', day5_claimed_at: jan(6).toISOString(), day5_outcome: 'sent' })).toEqual({ line: 'Emailed Jan 1 · Reminder sent Jan 3 · Reminder sent Jan 6', note: null, action: null });
  });

  it('owns up when one may not have arrived', () => {
    expect(show(jan(4), { day2_claimed_at: jan(3).toISOString(), day2_outcome: 'refused' }).line).toContain('Reminder of Jan 3 could not be sent');
    for (const outcome of ['uncertain', null]) expect(show(jan(4), { day2_claimed_at: jan(3).toISOString(), day2_outcome: outcome }).line).toContain('Reminder of Jan 3 may not have arrived');
  });

  it('says why nothing more will go out', () => {
    expect(show(jan(2), { paused_at: EMAILED })).toMatchObject({ line: 'Emailed Jan 1', note: 'Reminders are paused for this proposal.', action: 'resume' });
    expect(show(jan(2), { stopped_reason: 'opted_out' })).toMatchObject({ note: expect.stringContaining('asked for no more reminders'), action: null });
    expect(show(jan(2), { stopped_reason: 'do_not_email' })).toMatchObject({ note: expect.stringContaining('do-not-email'), action: null });
    expect(show(jan(2), {}, { company: { proposal_reminders: false } })).toMatchObject({ note: expect.stringContaining('Settings > Company'), action: null });
    expect(show(jan(2), {}, { canWrite: false })).toMatchObject({ note: expect.stringContaining('on hold'), action: null });
    expect(show(jan(2), {}, { proposal: { status: 'Accepted' } })).toEqual({ line: 'Emailed Jan 1', note: null, action: null });
  });

  it('promises no reminder after the prices or the link run out', () => {
    // The date was extended after the email went out, and the old link keeps its own
    expect(show(jan(2), {}, { share: { expires_at: '2027-01-03T06:00:00Z' }, proposal: { valid_until: '2027-01-31' } })).toMatchObject({ line: 'Emailed Jan 1', action: null });
    expect(show(jan(2), {}, { proposal: { valid_until: '2027-01-02' } })).toMatchObject({ line: 'Emailed Jan 1', action: null });
  });
});

describe('the company setting', () => {
  const form = (reminders: boolean | null, canEdit = true) => renderToStaticMarkup(createElement(CompanyForm, { initial: { name: 'Alpha Electric', province: 'SK' }, reminders, canEdit }));
  const box = (html: string) => /<input id="proposal_reminders"[^>]*>/.exec(html)?.[0];

  it('is a checkbox showing what is saved, which only an owner or admin can change', () => {
    expect(box(form(true))).toContain('checked=""');
    expect(box(form(true))).not.toContain('disabled');
    expect(box(form(false))).not.toContain('checked');
    expect(box(form(true, false))).toContain('disabled=""');
  });

  it('is not shown before the database has it', () => {
    expect(form(null)).not.toMatch(/reminder/i);
  });

  it('saves only on or off', () => {
    expect(CompanyProfileSchema.parse({ proposal_reminders: false })).toEqual({ proposal_reminders: false });
    expect(CompanyProfileSchema.parse({ name: 'Alpha' })).toEqual({ name: 'Alpha' });
    for (const value of ['false', 0, null]) expect(CompanyProfileSchema.safeParse({ proposal_reminders: value }).success).toBe(false);
  });
});

describe('the routes behind the panel', () => {
  const signIn = (fake: ReturnType<typeof world>) => mocks.require.mockResolvedValue({ supabase: fake, user: { id: 'u1', email: 'pm@alpha.ca' }, company: { id: ALPHA, name: 'Alpha Electric', province: 'SK' }, role: 'project_manager', canWrite: true });
  const params = (id = PROPOSAL) => ({ params: Promise.resolve({ id }) });
  const patch = (body: unknown, id?: string) => pause(new Request('https://app.example.ca/x', { method: 'PATCH', body: JSON.stringify(body) }), params(id));

  it('pausing and resuming changes that proposal only', async () => {
    const fake = world({ proposal_follow_ups: [followUp(), followUp({ share_id: 'x', proposal_id: 'another' })] });
    signIn(fake);
    expect((await patch({ paused: true })).status).toBe(200);
    expect(mocks.require).toHaveBeenCalledWith({ minRank: 3, write: true });
    expect(fake.tables.proposal_follow_ups.map((r) => r.paused_at)).toEqual([jan(3).toISOString(), null]);
    expect((await patch({ paused: false })).status).toBe(200);
    expect(row(fake).paused_at).toBeNull();
  });

  it('refuses the wrong rank, a lapsed company, a bad body and a proposal with no reminders', async () => {
    const fake = world();
    signIn(fake);
    for (const body of [{}, { paused: 'yes' }, { paused: null }, null]) expect((await patch(body)).status).toBe(400);
    expect((await patch({ paused: true }, 'nope')).status).toBe(404);
    expect((await patch({ paused: true }, '00000000-0000-4000-8000-000000000001')).status).toBe(404);
    for (const status of [402, 403]) {
      mocks.require.mockResolvedValue(new Response('{}', { status }));
      expect((await patch({ paused: true })).status).toBe(status);
    }
    expect(row(fake).paused_at).toBeNull();
  });

  it('the panel gets the status line with the link’s state, and never the seed, the hash or the row id', async () => {
    const fake = world();
    signIn(fake);
    vi.setSystemTime(jan(2));
    const res = await shareState(new Request('https://app.example.ca/x'), params());
    const { data } = await res.json();
    expect(data).toMatchObject({ status: 'live', follow_up: { line: 'Emailed Jan 1 · Next reminder Jan 3', note: null, action: 'pause' } });
    expect(data.share).not.toHaveProperty('id');
    expect(fake.log.map((l) => l.columns).join()).not.toMatch(/link_seed|token_hash/);
  });

  it('the panel works as before for a copied link, no link, and a database without the new table', async () => {
    const state = async (fake: ReturnType<typeof world>) => {
      signIn(fake);
      const res = await shareState(new Request('https://app.example.ca/x'), params());
      expect(res.status).toBe(200);
      return (await res.json()).data;
    };
    expect(await state(world({ proposal_follow_ups: [] }))).toMatchObject({ status: 'live', follow_up: null });
    expect(await state(world({ proposal_shares: [] }))).toEqual({ status: 'none', share: null, follow_up: null });
    expect(await state(world({}, { failOn: (c) => (c.table === 'proposal_follow_ups' ? { code: 'PGRST205', message: 'no table' } : null) }))).toMatchObject({ status: 'live', follow_up: null });
    expect(logged).not.toHaveBeenCalled();
  });
});

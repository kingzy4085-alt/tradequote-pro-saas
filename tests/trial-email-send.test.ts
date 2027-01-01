// The trial emails end to end, on simulated days: the hourly job, the day 0 email at signup, and everything that
// must stop them. Everything is faked: no network, no real email, no database.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown, server: null as unknown, send: null as unknown, after: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseAdminClient: () => {
    if (!mocks.admin) throw new Error('no database');
    return mocks.admin;
  },
  createSupabaseServerClient: () => mocks.server,
}));
vi.mock('@/lib/email', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email')>()),
  sendEmail: (...args: unknown[]) => (mocks.send as (...a: unknown[]) => unknown)(...args),
}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => (mocks.after as (t: () => Promise<void>) => void)(task),
}));

import { GET as trialRoute } from '@/app/api/cron/trial-emails/route';
import { POST as onboarding } from '@/app/api/onboarding/route';
import { sendEmail, type EmailConfig, type OutgoingEmail, type SendResult } from '@/lib/email';
import { trialMailer } from '@/lib/trial-email-send';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Sunday noon in Saskatchewan; the trial ends at noon the next Sunday. */
const SIGNUP = Date.parse('2026-11-01T18:00:00Z');
const OWNER = 'owner@prairie.ca';
const COMPANY = 'c0001';
const USER_ID = 'user-1';

type Row = Record<string, unknown>;
const at = (ms: number) => new Date(ms).toISOString();

/** One trialing company, and a claim table that refuses a second claim on the same step, as the real one does. */
function world(tables: Record<string, Row[]> = {}, company: Row = {}, options: Parameters<typeof fakeSupabase>[1] = {}) {
  const all: Record<string, Row[]> = {
    trial_emails: [], email_unsubscribes: [], outreach_suppressions: [], estimates: [], proposals: [], crm: [], projects: [],
    company_users: [{ user_id: USER_ID, company_id: COMPANY, role: 'owner' }],
    ...tables,
  };
  all.companies = [
    {
      id: COMPANY, name: 'Prairie Electric', province: 'SK', created_at: at(SIGNUP), trial_ends_at: at(SIGNUP + 7 * DAY), subscription_status: 'trialing',
      company_users: [{ email: 'crew@prairie.ca', full_name: 'Sam', role: 'foreman' }, { email: OWNER, full_name: 'Jordan Smith', role: 'owner' }],
      get trial_emails() { return admin.tables.trial_emails.filter((r) => r.company_id === COMPANY); },
      ...company,
    },
  ];
  const admin = fakeSupabase(all, options);
  const from = admin.from;
  mocks.admin = Object.assign(admin, {
    from(table: string) {
      const query = from(table);
      const upsert = query.upsert;
      query.upsert = (row: Row) => {
        const taken = admin.tables.trial_emails.some((r) => r.company_id === row.company_id && r.step === row.step);
        return taken ? ({ select: async () => ({ data: [], error: null }) } as never) : upsert.call(query, row);
      };
      return query;
    },
  });
  return admin;
}

const sends = () => (mocks.send as ReturnType<typeof vi.fn>).mock.calls.map(([config, email]) => ({ config: config as EmailConfig, email: email as OutgoingEmail }));
const subjects = () => sends().map((s) => s.email.subject);
async function runAt(ms: number) {
  vi.setSystemTime(ms);
  const res = await trialRoute(new Request('https://app.test/api/cron/trial-emails', { headers: { authorization: 'Bearer cron-secret' } }));
  return { status: res.status, ...(await res.json()) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SIGNUP);
  for (const level of ['error', 'warn'] as const) vi.spyOn(console, level).mockImplementation(() => undefined);
  vi.stubEnv('CRON_SECRET', 'cron-secret');
  vi.stubEnv('BREVO_API_KEY', 'test-key');
  vi.stubEnv('EMAIL_FROM', 'Scope Iron Pro <hello@example.ca>');
  vi.stubEnv('EMAIL_REPLY_TO', 'someone-else@example.ca');
  vi.stubEnv('BUSINESS_NAME', 'Scope Iron');
  vi.stubEnv('BUSINESS_MAILING_ADDRESS', 'PO Box 1');
  vi.stubEnv('UNSUBSCRIBE_SECRET', 'u'.repeat(40));
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://app.test');
  vi.stubEnv('OPERATOR_EMAIL', '');
  mocks.send = vi.fn(async (): Promise<SendResult> => ({ ok: true }));
  mocks.after = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('a whole trial', () => {
  /** Every hour the schedule runs, for ten days. */
  async function wholeTrial(onHour: (ms: number) => void = () => undefined) {
    for (let ms = SIGNUP; ms < SIGNUP + 10 * DAY; ms += HOUR) {
      const hour = new Date(ms).getUTCHours();
      if (hour > 2 && hour < 14) continue;
      onHour(ms);
      expect((await runAt(ms)).status, at(ms)).toBe(200);
    }
  }

  it('four emails to the owner only, each once, from Kyle, with replies going to support', async () => {
    const admin = world({ estimates: [{ id: 1, company_id: COMPANY, title: 'Sample: Panel change' }] });
    await wholeTrial();
    expect(subjects()).toEqual(['Send me your price list', 'Want us to build your first estimate?', 'Your free trial ends Sunday', 'Last day of your free trial']);
    for (const { config, email } of sends()) {
      expect(config).toMatchObject({ from: 'Kyle at Scope Iron <hello@example.ca>', replyTo: 'support@scopeiron.ca' });
      expect(email.to).toBe(OWNER);
      expect(email.text).toContain('Hi Jordan,');
      expect(email.unsubscribeUrl).toMatch(/^https:\/\/app\.test\/api\/email\/unsubscribe\?e=owner%40prairie\.ca&t=/);
    }
    expect(admin.tables.trial_emails.map((r) => r.step)).toEqual(['welcome', 'check-in', 'ending', 'last-day']);
  });

  it('no check-in once they have an estimate of their own, and the reminder shows what they built', async () => {
    const other = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 90 + i, company_id: 'c0002', title: 'Theirs' }));
    world({
      estimates: [{ id: 1, company_id: COMPANY, title: 'Sample: Panel change' }, { id: 2, company_id: COMPANY, title: 'Shop rewire' }, { id: 3, company_id: COMPANY, title: 'Garage' }, ...other(5)],
      proposals: [{ id: 1, company_id: COMPANY, title: 'Sample: Panel change' }, { id: 2, company_id: COMPANY, title: 'Shop rewire' }],
      crm: [{ id: 1, company_id: COMPANY, title: 'Dana' }, ...other(2)],
      projects: [{ id: 1, company_id: COMPANY, title: 'Sample: Panel change' }],
    });
    await wholeTrial();
    expect(subjects()).toEqual(['Send me your price list', 'Your free trial ends Sunday', 'Last day of your free trial']);
    expect(sends()[1].email.text).toContain("So far you've made: 2 estimates, 1 proposal, 1 client.\n");
    expect(sends()[1].email.text).toContain('Keep going: https://app.test/settings/billing?continue=1');
  });

  it('subscribing on day 3 stops the rest', async () => {
    const admin = world();
    await wholeTrial((ms) => {
      if (ms === SIGNUP + 3 * DAY) admin.tables.companies[0].subscription_status = 'active';
    });
    expect(subjects()).toEqual(['Send me your price list', 'Want us to build your first estimate?']);
  });

  it('a trial extended on day 4 gets its reminders at the new end, with the new date', async () => {
    const admin = world({ estimates: [{ id: 2, company_id: COMPANY, title: 'Shop rewire' }] });
    const reminded: number[] = [];
    await wholeTrial((ms) => {
      if (ms === SIGNUP + 4 * DAY) admin.tables.companies[0].trial_ends_at = at(SIGNUP + 9 * DAY);
      if (sends().length > reminded.length) reminded.push(ms);
    });
    expect(subjects()).toEqual(['Send me your price list', 'Your free trial ends Tuesday', 'Last day of your free trial']);
    expect(sends()[2].email.text).toContain('Your free trial ends Tuesday, November 10 at 12:00 p.m. CST.');
    expect(reminded[1]).toBeGreaterThan(SIGNUP + 7 * DAY - HOUR);
  });

  it('the reminder still goes, without the list, when the counts cannot be read', async () => {
    world({}, {}, { failOn: ({ table }) => (table === 'crm' ? { message: 'down' } : null) });
    expect(await runAt(SIGNUP + 5 * DAY + HOUR)).toMatchObject({ status: 200, sent: 1 });
    expect(sends()[0].email.text).not.toMatch(/So far|haven't made/);
  });
});

describe('what stops them', () => {
  const LAST_DAY = SIGNUP + 6 * DAY + HOUR;

  it.each(['active', 'past_due', 'canceled', 'incomplete'])('a company that is %s', async (subscription_status) => {
    world({}, { subscription_status });
    expect(await runAt(LAST_DAY)).toMatchObject({ status: 200, checked: 0, sent: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each<[string, (admin: ReturnType<typeof world>) => void]>([
    ['they subscribe', (a) => void (a.tables.companies[0].subscription_status = 'active')],
    ['they cancel', (a) => void (a.tables.companies[0].subscription_status = 'canceled')],
    ['the account is closed', (a) => void (a.tables.companies.length = 0)],
    ['the trial is extended', (a) => void (a.tables.companies[0].trial_ends_at = at(SIGNUP + 20 * DAY))],
  ])('the job has read its list, then %s: nothing goes and the step stays unclaimed', async (_what, change) => {
    const admin: ReturnType<typeof world> = world({}, {}, {
      failOn: ({ table }) => {
        // The opt-out lists are read after the companies and before any send
        if (table === 'email_unsubscribes') change(admin);
        return null;
      },
    });
    expect(await runAt(LAST_DAY)).toMatchObject({ status: 200, checked: 1, sent: 0, skipped: 1, failed: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(admin.tables.trial_emails).toEqual([]);
  });

  it('a status that cannot be re-read is a failure, not a send', async () => {
    world({}, {}, { failOn: ({ table, filters }) => (table === 'companies' && filters.some(([, col]) => col === 'id') ? { message: 'down' } : null) });
    expect(await runAt(LAST_DAY)).toMatchObject({ status: 500, sent: 0, failed: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, Row[]>]>([
    ['the unsubscribe link', { email_unsubscribes: [{ email: OWNER, scope: 'marketing' }] }],
    ['a hard bounce', { outreach_suppressions: [{ email: OWNER, domain: null, reason: 'hard_bounce' }] }],
    ['a spam complaint', { outreach_suppressions: [{ email: OWNER, domain: null, reason: 'complaint' }] }],
    ['an old "not interested"', { outreach_suppressions: [{ email: OWNER, domain: null, reason: 'dnc' }] }],
    ['an outreach unsubscribe', { outreach_suppressions: [{ email: OWNER, domain: null, reason: 'unsubscribe' }] }],
    ['a block on their whole domain', { outreach_suppressions: [{ email: null, domain: 'prairie.ca', reason: 'dnc' }] }],
  ])('the do-not-email list: %s', async (_why, tables) => {
    const admin = world(tables, { company_users: [{ email: ' Owner@Prairie.ca ', full_name: 'Jordan', role: 'owner' }] });
    for (const ms of [SIGNUP + HOUR, SIGNUP + 2.5 * DAY, SIGNUP + 5 * DAY + HOUR, LAST_DAY]) expect(await runAt(ms)).toMatchObject({ status: 200, sent: 0, skipped: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(admin.tables.trial_emails).toEqual([]);
  });

  it('turning off alert emails, or a block on somebody else, does not', async () => {
    world({ email_unsubscribes: [{ email: OWNER, scope: 'alerts' }], outreach_suppressions: [{ email: 'other@elsewhere.ca', domain: null, reason: 'dnc' }, { email: null, domain: 'elsewhere.ca', reason: 'dnc' }] });
    expect(await runAt(LAST_DAY)).toMatchObject({ sent: 1, skipped: 0 });
  });

  it.each(['email_unsubscribes', 'outreach_suppressions'])('nothing goes to anyone while %s cannot be read', async (broken) => {
    const admin = world({}, {}, { failOn: ({ table }) => (table === broken ? { message: 'down' } : null) });
    expect((await runAt(LAST_DAY)).status).toBe(500);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(admin.tables.trial_emails).toEqual([]);
  });

  it('a step another run has claimed is left alone', async () => {
    const admin = world({}, { trial_emails: [] });
    admin.tables.trial_emails.push({ company_id: COMPANY, step: 'last-day' });
    expect(await runAt(LAST_DAY)).toMatchObject({ status: 200, sent: 0, alreadySent: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe('the sender', () => {
  it.each(['hello@example.ca', 'Scope Iron Pro <hello@example.ca>', ' "Scope Iron" <hello@example.ca> '])('puts Kyle on the sending address in %s', (from) => {
    vi.stubEnv('EMAIL_FROM', from);
    expect(trialMailer().config).toMatchObject({ from: 'Kyle at Scope Iron <hello@example.ca>', replyTo: 'support@scopeiron.ca' });
  });

  it('a broken sending address is refused before any request, not half-sent', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    vi.stubEnv('EMAIL_FROM', 'Evil <a@b.ca>\r\nBcc: x@y.ca');
    const { sendEmail: real } = await vi.importActual<{ sendEmail: typeof sendEmail }>('@/lib/email');
    expect(await real(trialMailer().config, { to: OWNER, subject: 'x', text: 'x', html: 'x' })).toMatchObject({ ok: false, kind: 'config' });
    expect(request).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('the day 0 email at signup', () => {
  // No operator address either, so the only email counted here is the customer's
  beforeEach(() => void vi.stubEnv('EMAIL_REPLY_TO', ''));
  const signUp = (body: Row = { action: 'create', fullName: 'Jordan Smith', companyName: 'Prairie Electric', province: 'SK' }) => {
    mocks.server = { auth: { getUser: async () => ({ data: { user: { id: USER_ID, email: OWNER } }, error: null }) }, rpc: async () => ({ data: true, error: null }), from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) };
    return onboarding(new Request('https://app.test/api/onboarding', { method: 'POST', body: JSON.stringify(body) }));
  };
  const queued = () => (mocks.after as ReturnType<typeof vi.fn>).mock.calls.map(([task]) => task as () => Promise<void>);

  it('goes only after signup has been answered, and the job does not repeat it', async () => {
    const admin = world();
    expect((await signUp()).status).toBe(200);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(queued()).toHaveLength(1);
    await queued()[0]();
    expect(subjects()).toEqual(['Send me your price list']);
    expect(sends()[0].email.to).toBe(OWNER);
    expect(admin.tables.trial_emails).toMatchObject([{ company_id: COMPANY, step: 'welcome', recipient: OWNER }]);
    expect(await runAt(SIGNUP + HOUR)).toMatchObject({ sent: 0, failed: 0 });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('is not for someone joining by invitation', async () => {
    world();
    expect((await signUp({ action: 'accept', fullName: 'Sam', token: 'a'.repeat(64) })).status).toBe(200);
    expect(queued()).toHaveLength(0);
  });

  it('respects the do-not-email list, and sends nothing if it cannot be read', async () => {
    world({ outreach_suppressions: [{ email: OWNER, domain: null, reason: 'dnc' }] });
    await signUp();
    await queued()[0]();
    world({}, {}, { failOn: ({ table }) => (table === 'outreach_suppressions' ? { message: 'down' } : null) });
    await signUp();
    await queued()[1]();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    ['after() refuses', () => (mocks.after = vi.fn(() => { throw new Error('outside a request scope'); }))],
    ['email is not configured', () => vi.stubEnv('BREVO_API_KEY', '')],
    ['the database is down', () => (mocks.admin = null)],
    ['the company cannot be read', () => world({}, {}, { failOn: ({ table }) => (table === 'companies' ? { message: 'down' } : null) })],
    ['the mail server throws', () => (mocks.send = vi.fn(async () => { throw new Error('mail down'); }))],
    ['the mail server refuses', () => (mocks.send = vi.fn(async () => ({ ok: false, error: 'Brevo 429: slow down', kind: 'transient', uncertain: false })))],
  ])('signup succeeds when %s', async (_what, breakIt) => {
    world();
    breakIt();
    const res = await signUp();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    for (const task of queued()) await expect(task()).resolves.toBeUndefined();
  });

  it('one that did not go at signup is sent by the next run', async () => {
    const admin = world();
    mocks.send = vi.fn(async () => ({ ok: false, error: 'Brevo 429: slow down', kind: 'transient', uncertain: false }));
    await signUp();
    await queued()[0]();
    expect(admin.tables.trial_emails).toEqual([]);
    mocks.send = vi.fn(async () => ({ ok: true }));
    expect(await runAt(SIGNUP + 13 * HOUR)).toMatchObject({ sent: 1 });
    expect(subjects()).toEqual(['Send me your price list']);
  });
});

// Cron reliability: auth fail-closed, partial failures reported as failures (never a
// clean 200), idempotent reruns, and the daily orchestrator judging internal jobs on
// their bodies. Everything is faked: no network, no real email, no database.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown, send: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: () => mocks.admin }));
vi.mock('@/lib/email', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email')>()),
  sendEmail: (...args: unknown[]) => (mocks.send as (...a: unknown[]) => unknown)(...args),
}));

import { GET as automationRoute } from '@/app/api/cron/automation/route';
import { GET as dailyRoute } from '@/app/api/cron/daily/route';
import { GET as digestRoute } from '@/app/api/cron/digest/route';
import { GET as jobCostsRoute } from '@/app/api/cron/job-costs/route';
import { GET as statusRoute } from '@/app/api/cron/status/route';
import { GET as trialRoute } from '@/app/api/cron/trial-emails/route';
import { checkAutomationHealth, runAutomationJob, runDigestJob, sendImmediateAlerts, type Db, type EmailSettings } from '@/lib/automation';
import { authorizedCron, cronSummaryFailed, internalCronFailed, isDryRun, requireCron } from '@/lib/cron';
import { dueStep } from '@/lib/trial-emails';
import type { Milestone } from '@/lib/first-win';

const SECRET = 'cron-secret-for-tests';
const req = (path: string, secret: string | null = SECRET) =>
  new Request(`https://app.test/api/cron/${path}`, secret ? { headers: { authorization: `Bearer ${secret}` } } : {});
const settings: EmailSettings = { config: { apiKey: 'k', from: 'a@b.ca' }, sender: { business: 'B', address: 'A' }, secret: 's', siteUrl: 'https://app.test' };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.stubEnv('CRON_SECRET', SECRET);
  vi.stubEnv('BREVO_API_KEY', 'test-key');
  vi.stubEnv('EMAIL_FROM', 'hello@example.ca');
  vi.stubEnv('BUSINESS_NAME', 'ScopeIron Inc.');
  vi.stubEnv('BUSINESS_MAILING_ADDRESS', 'PO Box 1');
  vi.stubEnv('UNSUBSCRIBE_SECRET', 'u'.repeat(40));
  vi.stubEnv('OPERATOR_EMAIL', 'ops@scopeiron.ca');
  vi.stubEnv('OUTREACH_DRY_RUN', '');
  vi.stubEnv('OUTREACH_ENABLED', '');
  mocks.send = vi.fn(async () => ({ ok: true }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('cron auth', () => {
  it('accepts only the exact bearer secret, whatever its length', () => {
    expect(authorizedCron(req('x'))).toBe(true);
    expect(authorizedCron(req('x', 'wrong'))).toBe(false);
    expect(authorizedCron(req('x', `${SECRET}-extra`))).toBe(false);
    expect(authorizedCron(req('x', null))).toBe(false);
    expect(authorizedCron(new Request('https://app.test/x', { headers: { authorization: SECRET } }))).toBe(false);
    expect(authorizedCron(new Request('https://app.test/x', { headers: { authorization: `bearer ${SECRET}` } }))).toBe(false);
  });

  it('fails closed when the secret is missing or only whitespace', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(requireCron(req('x'))?.status).toBe(500);
    vi.stubEnv('CRON_SECRET', '   ');
    expect(requireCron(req('x', '   '))?.status).toBe(500);
    expect(() => authorizedCron(req('x', '   '))).toThrow(/blank/);
  });

  it('is a dry run unless every signal says exactly false', () => {
    const r = (q = '') => new Request(`https://app.test/x${q}`);
    expect(isDryRun(r(), undefined)).toBe(true);
    expect(isDryRun(r('?dryRun=false'), false)).toBe(false);
    expect(isDryRun(r('?dryRun=false'), true)).toBe(true);
    expect(isDryRun(r('?dryRun=true'), false)).toBe(true);
    expect(isDryRun(r(), 'false')).toBe(false);
    expect(isDryRun(r(), 0)).toBe(true);
  });
});

describe('partial-failure verdicts', () => {
  it('counts failed counts, out-of-time, truncation and missing config as failures', () => {
    for (const body of [{ failed: 1 }, { companiesFailed: 2 }, { outOfTime: true }, { truncated: true }, { alertsTruncated: 1 }, { runRecorded: false }, { notConfigured: true }, { healthy: false }]) {
      expect(cronSummaryFailed(body), JSON.stringify(body)).toBe(true);
    }
    for (const body of [{ failed: 0, sent: 3 }, { ready: false, reason: 'not applied' }, {}, null, undefined, 'ok']) {
      expect(cronSummaryFailed(body), JSON.stringify(body)).toBe(false);
    }
  });

  it('judges an internal call on status and body together', () => {
    expect(internalCronFailed(200, { failed: 0 })).toBe(false);
    expect(internalCronFailed(200, { failed: 1 })).toBe(true);
    expect(internalCronFailed(200, { notConfigured: true })).toBe(true);
    expect(internalCronFailed(200, { ready: false })).toBe(false); // events table not applied yet: nothing to do
    expect(internalCronFailed(503, { healthy: false })).toBe(true);
    expect(internalCronFailed(504, null)).toBe(true);
    expect(internalCronFailed(0, { skipped: 'out-of-time' })).toBe(true);
  });
});

describe('automation job honesty', () => {
  const sunday = () => new Date('2027-01-03T10:00:00Z'); // a Sunday, so housekeeping runs

  it('counts a housekeeping error or throw as a failed run', async () => {
    for (const rpc of [
      () => ({ data: null, error: { message: 'down' } }),
      () => { throw new Error('fetch failed'); },
    ]) {
      const db = fakeSupabase({ companies: [], automation_runs: [] }, { rpc: rpc as never });
      const summary = await runAutomationJob(db as unknown as Db, { now: sunday });
      expect(summary).toMatchObject({ failed: 1, housekeepingFailed: true, runRecorded: true });
      expect(db.tables.automation_runs[0]).toMatchObject({ job: 'automation', companies_failed: 1 });
    }
  });

  it('says so when the run itself could not be recorded', async () => {
    const db = fakeSupabase(
      { companies: [], automation_runs: [] },
      { failOn: ({ table, op }) => (table === 'automation_runs' && op === 'insert' ? { message: 'down' } : null) }
    );
    const summary = await runAutomationJob(db as unknown as Db, { now: () => new Date('2027-01-05T10:00:00Z') });
    expect(summary.runRecorded).toBe(false);
    expect(cronSummaryFailed(summary)).toBe(true);
  });

  it('the route answers 500 on a partial failure, with the counts', async () => {
    mocks.admin = fakeSupabase(
      {
        companies: [{ id: 'c1', province: 'SK', subscription_status: 'active', trial_ends_at: '2020-01-01T00:00:00Z', name: 'Co', company_users: [] }],
        automation_runs: [],
        alerts: [],
      },
      { rpc: (name: string) => (name === 'run_company_automation' ? { data: null, error: { message: 'boom' } } : { data: {}, error: null }) }
    );
    const res = await automationRoute(req('automation'));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ failed: 1, ok: 0, emailConfigured: true });
  });

  it('the route answers 500 when email is not configured, so safety mail cannot strand silently', async () => {
    vi.stubEnv('BREVO_API_KEY', '');
    mocks.admin = fakeSupabase({ companies: [], automation_runs: [], alerts: [] });
    const res = await automationRoute(req('automation'));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ emailConfigured: false, checked: 0 });
  });
});

describe('immediate safety sweep caps', () => {
  const alert = (i: number) => ({
    id: `a${i}`, company_id: 'c1', rule_key: 'safety.x', module: 'safety', record_id: `r${i}`,
    title: 'T', message: 'M', severity: 'critical', min_rank: 3, bucket: 'now',
    due_on: null, bucket_changed_at: '2027-01-05T00:00:00Z', resolved_at: null,
    immediate: true, emailed_at: null, no_email_reason: null, created_at: new Date().toISOString(),
  });

  it('flags truncation at the 100-alert cap instead of pretending the sweep finished', async () => {
    const db = fakeSupabase({
      alerts: Array.from({ length: 100 }, (_, i) => alert(i)),
      companies: [{ id: 'c1', name: 'Co' }],
      company_users: [],
      email_unsubscribes: [],
    });
    const summary = await sendImmediateAlerts(db as unknown as Db, settings, async () => ({ ok: true }));
    expect(summary.truncated).toBe(true);
    expect(cronSummaryFailed(summary)).toBe(true);
  });

  it('stops at its time budget and leaves the rest unclaimed for the next sweep', async () => {
    const db = fakeSupabase({ alerts: [alert(1)], companies: [{ id: 'c1', name: 'Co' }], company_users: [], email_unsubscribes: [] });
    const summary = await sendImmediateAlerts(db as unknown as Db, settings, async () => ({ ok: true }), { timeBudgetMs: -1 });
    expect(summary).toMatchObject({ outOfTime: true, sent: 0 });
    expect(db.tables.alerts[0].emailed_at).toBeNull();
  });
});

describe('digest and health honesty', () => {
  it('never records a negative companies_ok when the company list cannot be read', async () => {
    const db = fakeSupabase(
      { companies: [], automation_runs: [] },
      { failOn: ({ table }) => (table === 'companies' ? { message: 'down' } : null) }
    );
    const summary = await runDigestJob(db as unknown as Db, settings, async () => ({ ok: true }));
    expect(summary).toMatchObject({ companies: 0, companiesFailed: 1 });
    expect(db.tables.automation_runs[0]).toMatchObject({ job: 'digest', companies_ok: 0 });
  });

  it('flags a digest that ran before and then stopped, but not one that never ran', async () => {
    const now = new Date('2027-01-05T16:00:00Z');
    const row = (job: string, hoursAgo: number) => ({
      job, run_date: '2027-01-05', companies_ok: 1, companies_failed: 0, out_of_time: false,
      created_at: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(),
    });
    const send = async () => ({ ok: true as const });
    const never = fakeSupabase({ automation_runs: [row('automation', 1)] });
    expect(await checkAutomationHealth(never as unknown as Db, settings, send, { now })).toMatchObject({ healthy: true, lastDigestAt: null });
    const stopped = fakeSupabase({ automation_runs: [row('automation', 1), row('digest', 30)] });
    const health = await checkAutomationHealth(stopped as unknown as Db, settings, send, { now });
    expect(health.healthy).toBe(false);
    expect(health.problems.join(' ')).toMatch(/last digest run/);
  });

  it('an operator email that throws is a failed email, not a crashed health check', async () => {
    const db = fakeSupabase({ automation_runs: [] });
    const health = await checkAutomationHealth(db as unknown as Db, settings, async () => { throw new Error('smtp down'); }, { now: new Date('2027-01-05T16:00:00Z') });
    expect(health).toMatchObject({ healthy: false, operatorEmailed: false });
  });

  it('the digest route still answers with its counts when the health check is unhappy', async () => {
    mocks.admin = fakeSupabase({ companies: [], automation_runs: [], alerts: [] });
    const res = await digestRoute(req('digest'));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sent: 0, healthy: false, ok: true });
  });

  it('the status route answers 503, not a bare 500, when the check itself throws', async () => {
    mocks.admin = { from: () => { throw new Error('down'); } };
    const res = await statusRoute(req('status'));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ healthy: false, operatorEmailed: false });
  });
});

describe('job-costs route', () => {
  it('job-costs answers 500 when a company fails to reconcile', async () => {
    mocks.admin = fakeSupabase(
      { companies: [{ id: 'c1' }] },
      { rpc: () => ({ data: null, error: { message: 'boom' } }) }
    );
    const res = await jobCostsRoute(req('job-costs'));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ companies: 1, failed: 1, ok: false });
  });
});

describe('trial lifecycle', () => {
  const DAY = 86_400_000;
  const created = new Date('2026-11-01T18:00:00Z');
  const none = new Set<Milestone>();

  it('keys the ending notice to the real trial end, not the age', () => {
    // Extended trial: day 6, but it does not end tomorrow, so no ending notice.
    const extended = new Date(created.getTime() + 14 * DAY);
    expect(dueStep(created, extended, new Set(['welcome']), none, new Date(created.getTime() + 6 * DAY))?.id).not.toBe('ending');
    expect(dueStep(created, extended, new Set(['welcome']), none, new Date(created.getTime() + 13.5 * DAY))?.id).toBe('ending');
    // Shortened trial: ends tomorrow on day 2, so the warning still goes.
    const short = new Date(created.getTime() + 3 * DAY);
    expect(dueStep(created, short, new Set(['welcome']), none, new Date(created.getTime() + 2.5 * DAY))?.id).toBe('ending');
    // And nothing at all after the end, however the dates were moved.
    expect(dueStep(created, short, new Set(), none, new Date(created.getTime() + 3 * DAY))).toBeNull();
  });

  const companyRow = () => ({
    id: 'c0001', name: 'Co', created_at: new Date(Date.now() - 3_600_000).toISOString(),
    trial_ends_at: new Date(Date.now() + 6 * DAY).toISOString(), subscription_status: 'trialing',
    company_users: [{ email: 'owner@co.ca', full_name: 'Ann Lee', role: 'owner' }], trial_emails: [],
  });

  it('counts a claim error as a failure and answers 500', async () => {
    mocks.admin = fakeSupabase(
      { companies: [companyRow()], trial_emails: [], email_unsubscribes: [] },
      { failOn: ({ table, op }) => (table === 'trial_emails' && op === 'insert' ? { message: 'down' } : null) }
    );
    const res = await trialRoute(req('trial-emails'));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ checked: 1, sent: 0, failed: 1, ok: false });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('a send that throws keeps the claim (it may have gone), and the run reports the failure', async () => {
    mocks.send = vi.fn(async () => { throw new Error('network down'); });
    const admin = fakeSupabase({ companies: [companyRow()], trial_emails: [], email_unsubscribes: [] });
    mocks.admin = admin;
    const res = await trialRoute(req('trial-emails'));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ sent: 0, failed: 1 });
    expect(admin.tables.trial_emails).toHaveLength(1);
  });

  it('a clean run answers 200 and a rerun sends nothing twice', async () => {
    const admin = fakeSupabase({ companies: [companyRow()], trial_emails: [], email_unsubscribes: [] });
    mocks.admin = admin;
    const first = await trialRoute(req('trial-emails'));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ sent: 1, failed: 0, ok: true });
    // The claim row now exists; the joined trial_emails in a real read would show it.
    admin.tables.companies[0].trial_emails = [{ step: 'welcome' }];
    const second = await trialRoute(req('trial-emails'));
    expect(await second.json()).toMatchObject({ sent: 0, failed: 0 });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});

describe('the daily orchestrator', () => {
  const world = () =>
    fakeSupabase({
      companies: [], automation_runs: [], alerts: [],
      outreach_settings: [{ id: true, sending_enabled: false, daily_cap: 50 }],
      outreach_leads: [], outreach_suppressions: [], email_unsubscribes: [], outreach_send_log: [],
    });
  const internal = (bodies: Record<string, { status?: number; body: unknown }>) =>
    vi.stubGlobal('fetch', async (url: string) => {
      const path = Object.keys(bodies).find((p) => String(url).endsWith(p));
      const found = path ? bodies[path] : { body: {} };
      return Response.json(found.body as never, { status: found.status ?? 200 });
    });
  const clean = {
    '/api/cron/trial-emails': { body: { checked: 0, sent: 0, failed: 0, ok: true } },
    '/api/cron/digest': { body: { sent: 0, failed: 0, companiesFailed: 0, ok: true } },
    '/api/cron/job-costs': { body: { companies: 0, failed: 0, ok: true } },
    '/api/cron/events': { body: { ready: true, sent: 0, failed: 0, ok: true } },
    '/api/cron/status': { body: { healthy: true, problems: [] } },
  };

  it('answers ok only when every part is clean', async () => {
    mocks.admin = world();
    internal(clean);
    const res = await dailyRoute(req('daily'));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, failed: [] });
  });

  it('a 200 with failed counts inside is a failed daily run', async () => {
    mocks.admin = world();
    internal({ ...clean, '/api/cron/digest': { body: { sent: 2, failed: 1, companiesFailed: 0 } } });
    const res = await dailyRoute(req('daily'));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.failed).toContain('/api/cron/digest');
    expect(json.internalResults['/api/cron/digest']).toBe(200);
  });

  it('not-configured email and an unhealthy status both fail the run, and the rest still run', async () => {
    mocks.admin = world();
    internal({
      ...clean,
      '/api/cron/trial-emails': { body: { checked: 0, sent: 0, notConfigured: true } },
      '/api/cron/status': { status: 503, body: { healthy: false, problems: ['stale'] } },
    });
    const res = await dailyRoute(req('daily'));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.failed).toEqual(expect.arrayContaining(['/api/cron/trial-emails', '/api/cron/status']));
    expect(json.outreach).toMatchObject({ dryRun: true, sent: 0 });
  });

  it('an internal job that cannot be reached fails the run by name', async () => {
    mocks.admin = world();
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).endsWith('/api/cron/job-costs')) throw new Error('unreachable');
      return Response.json(clean[Object.keys(clean).find((p) => String(url).endsWith(p)) as keyof typeof clean].body as never);
    });
    const res = await dailyRoute(req('daily'));
    expect(res.status).toBe(500);
    expect((await res.json()).failed).toContain('/api/cron/job-costs');
  });
});

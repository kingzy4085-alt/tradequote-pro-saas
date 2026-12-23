// Digest/status cron dry-run safety (Lane AP). Fake transport only: global
// fetch is stubbed, so the Brevo sender records instead of sending, and the
// database is the in-memory stand-in. No real email, no production data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: () => mocks.admin }));

import { GET as digestGet, POST as digestPost } from '@/app/api/cron/digest/route';
import { GET as statusGet, POST as statusPost } from '@/app/api/cron/status/route';
import { companyToday } from '@/lib/alerts';

const nowIso = () => new Date().toISOString();
type Row = Record<string, unknown>;

function seed(over: { healthy?: boolean; alerts?: Row[] } = {}) {
  const tables: Record<string, Row[]> = {
    companies: [
      {
        id: 'c1', name: 'Alpha', province: 'SK', subscription_status: 'active', trial_ends_at: '2020-01-01T00:00:00Z',
        company_users: [
          { user_id: 'u-owner', email: 'owner@alpha.ca', role: 'owner' },
          { user_id: 'u-fore', email: 'foreman@alpha.ca', role: 'foreman' },
          { user_id: 'u-elec', email: 'elec@alpha.ca', role: 'electrician' },
        ],
      },
      {
        id: 'c2', name: 'Locked', province: 'SK', subscription_status: 'canceled', trial_ends_at: '2020-01-01T00:00:00Z',
        company_users: [{ user_id: 'u-locked', email: 'owner@locked.ca', role: 'owner' }],
      },
      {
        id: 'c3', name: 'Bravo', province: 'AB', subscription_status: 'active', trial_ends_at: '2020-01-01T00:00:00Z',
        company_users: [{ user_id: 'u-admin', email: 'admin@bravo.ca', role: 'admin' }],
      },
    ],
    alerts: over.alerts ?? [
      { id: 'a1', company_id: 'c1', immediate: true, emailed_at: null, no_email_reason: null, resolved_at: null, created_at: nowIso(), bucket_changed_at: nowIso() },
      { id: 'a2', company_id: 'c1', immediate: false, emailed_at: null, no_email_reason: null, resolved_at: null, created_at: nowIso(), bucket_changed_at: nowIso() },
      { id: 'a3', company_id: 'c3', immediate: false, emailed_at: null, no_email_reason: null, resolved_at: null, created_at: nowIso(), bucket_changed_at: nowIso() },
    ],
    digest_sends: [{ company_id: 'c1', user_id: 'u-owner', digest_date: companyToday('SK'), sent_at: nowIso() }],
    email_unsubscribes: [{ email: 'admin@bravo.ca', scope: 'alerts' }],
    automation_runs: over.healthy === false ? [] : [{ job: 'automation', run_date: companyToday('SK'), companies_ok: 3, companies_failed: 0, out_of_time: false, created_at: nowIso() }],
  };
  const db = fakeSupabase(tables);
  mocks.admin = db;
  return db;
}

const req = (path: string, init: RequestInit = {}, secret = 'cron-secret') =>
  new Request(`https://app.test/api/cron/${path}`, { ...init, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
const post = (path: string, body?: unknown) => req(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

let sentMail: { to: { email: string }[]; subject: string }[] = [];

beforeEach(() => {
  sentMail = [];
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    sentMail.push(JSON.parse(init.body));
    return new Response('{}', { status: 201 });
  });
  vi.stubEnv('CRON_SECRET', 'cron-secret');
  vi.stubEnv('BREVO_API_KEY', 'fake-key');
  vi.stubEnv('EMAIL_FROM', 'Scope Iron Pro <support@scopeiron.ca>');
  vi.stubEnv('BUSINESS_NAME', 'Scope Iron Pro');
  vi.stubEnv('BUSINESS_MAILING_ADDRESS', 'Moose Jaw, SK');
  vi.stubEnv('OPERATOR_EMAIL', 'ops@scopeiron.ca');
  vi.stubEnv('EMAIL_REPLY_TO', '');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('digest/status cron auth', () => {
  it('fails closed on a wrong secret and with no secret set, preview included', async () => {
    seed();
    expect((await digestGet(req('digest?dryRun=1', {}, 'wrong'))).status).toBe(401);
    expect((await statusPost(req('status', { method: 'POST' }, 'wrong'))).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await digestGet(req('digest?dryRun=1'))).status).toBe(500);
    expect((await statusGet(req('status?dryRun=1'))).status).toBe(500);
    expect(sentMail).toEqual([]);
  });
});

describe('digest preview', () => {
  it('GET ?dryRun=1 reports counts, sends nothing, writes no claim, leaks no addresses', async () => {
    const db = seed();
    const res = await digestGet(req('digest?dryRun=1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      dryRun: true, sent: 0, claimsWritten: 0, emailConfigured: true,
      companiesEligible: 2, eligibleMembers: 3, companiesWithOpenAlerts: 2,
      openAlerts: 3, pendingImmediateAlerts: 1, alreadyClaimedToday: 1, optedOutMembers: 1,
      wouldEmailUpperBound: 1, healthy: true, wouldEmailOperator: false, operatorEmailed: false,
    });
    expect(body.schedule.dailyCronRegina).toContain('America/Regina');
    expect(JSON.stringify(body)).not.toContain('@alpha.ca');
    expect(JSON.stringify(body)).not.toContain('@bravo.ca');
    expect(sentMail).toEqual([]);
    // Read-only: every database call was a select, and the seeded rows are untouched.
    expect(db.log.every((c) => c.op === 'select')).toBe(true);
    expect(db.tables.digest_sends).toHaveLength(1);
    expect(db.tables.alerts.every((a) => a.emailed_at === null)).toBe(true);
    expect(db.tables.automation_runs).toHaveLength(1);
  });

  it('POST defaults to a preview and disagreement stays a preview', async () => {
    seed();
    for (const request of [post('digest'), post('digest', {}), post('digest', { dryRun: true }), post('digest?dryRun=1', { dryRun: false })]) {
      const body = await (await digestPost(request)).json();
      expect(body.dryRun).toBe(true);
      expect(body.sent).toBe(0);
    }
    expect(sentMail).toEqual([]);
  });

  it('previews even when email is not configured', async () => {
    seed();
    vi.stubEnv('BREVO_API_KEY', '');
    const body = await (await digestGet(req('digest?dryRun=true'))).json();
    expect(body).toMatchObject({ dryRun: true, sent: 0, emailConfigured: false, eligibleMembers: 3 });
    expect(sentMail).toEqual([]);
  });

  it('bare GET stays the live daily call and labels itself dryRun:false', async () => {
    seed({ alerts: [] });
    const body = await (await digestGet(req('digest'))).json();
    expect(body).toMatchObject({ dryRun: false, sent: 0, healthy: true });
    const explicit = await (await digestGet(req('digest?dryRun=false'))).json();
    expect(explicit.dryRun).toBe(false);
    expect(sentMail).toEqual([]);
  });
});

describe('status preview and operator email', () => {
  it('GET ?dryRun=1 on an unhealthy system looks without emailing or recording', async () => {
    const db = seed({ healthy: false });
    const res = await statusGet(req('status?dryRun=1'));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({
      healthy: false, dryRun: true, operatorEmailed: false, wouldEmailOperator: true,
      operatorConfigured: true, operatorSource: 'OPERATOR_EMAIL', operatorAlertDedupe: 'once-per-utc-date',
    });
    expect(sentMail).toEqual([]);
    expect(db.log.every((c) => c.op === 'select')).toBe(true);
    expect(db.tables.automation_runs).toEqual([]);
  });

  it('POST defaults to a preview', async () => {
    seed({ healthy: false });
    const body = await (await statusPost(post('status'))).json();
    expect(body).toMatchObject({ dryRun: true, operatorEmailed: false, wouldEmailOperator: true });
    expect(sentMail).toEqual([]);
  });

  it('live status emails only the configured operator, once per UTC date sequentially', async () => {
    seed({ healthy: false });
    const first = await (await statusGet(req('status'))).json();
    expect(first).toMatchObject({ dryRun: false, operatorEmailed: true });
    const second = await (await statusGet(req('status'))).json();
    expect(second.operatorEmailed).toBe(false);
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0].to).toEqual([{ email: 'ops@scopeiron.ca' }]);
  });

  it('a malformed operator address means report-only, never a send attempt', async () => {
    seed({ healthy: false });
    vi.stubEnv('OPERATOR_EMAIL', 'not an address');
    const body = await (await statusGet(req('status'))).json();
    expect(body).toMatchObject({ dryRun: false, operatorConfigured: false, operatorEmailed: false });
    expect(sentMail).toEqual([]);
  });

  it('falls back only to the configured reply-to/support address and names the source', async () => {
    seed({ healthy: false });
    vi.stubEnv('OPERATOR_EMAIL', '');
    vi.stubEnv('EMAIL_REPLY_TO', 'support@scopeiron.ca');
    const body = await (await statusGet(req('status'))).json();
    expect(body).toMatchObject({ operatorConfigured: true, operatorSource: 'EMAIL_REPLY_TO', operatorEmailed: true });
    expect(sentMail[0].to).toEqual([{ email: 'support@scopeiron.ca' }]);
  });

  it('no operator configured at all: unhealthy still 503, nobody emailed', async () => {
    seed({ healthy: false });
    vi.stubEnv('OPERATOR_EMAIL', '');
    vi.stubEnv('EMAIL_REPLY_TO', '');
    const res = await statusGet(req('status'));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ operatorConfigured: false, operatorSource: 'none', operatorEmailed: false });
    expect(sentMail).toEqual([]);
  });
});

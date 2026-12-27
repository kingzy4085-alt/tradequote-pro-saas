// The worst case for every way outreach can start: the database switch is on, the keys are set and leads are waiting,
// but nobody plainly asked to send. Nothing may go out. The network is replaced, so a failure here never emails anyone.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));
vi.mock('@/lib/automation', () => ({ runAutomationJob: async () => null, emailSettings: () => null, sendImmediateAlerts: async () => null, sendWith: () => null }));

import { GET as daily } from '@/app/api/cron/daily/route';
import { POST as batch } from '@/app/api/cron/outreach/route';
import { runOutreachBatch } from '@/lib/outreach';

const CRON = 'c'.repeat(40);
const SWITCHES = ['OUTREACH_ENABLED', 'OUTREACH_DRY_RUN'] as const;
let brevo: ReturnType<typeof vi.fn>;
let admin: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-17T18:00:00Z') });
  admin = fakeSupabase({
    outreach_settings: [{ id: true, sending_enabled: true, daily_cap: 50 }],
    outreach_leads: [{ id: 'l1', email: 'a@shop.ca', province: 'SK', status: 'pending', created_at: '2026-12-01', sent_at: '', consent_basis: 'express_consent', consent_source: 'Asked by email', consent_found_on: '2026-12-01', relevance_note: 'They quote service upgrades', refusal_checked: true }],
    outreach_suppressions: [],
    email_unsubscribes: [],
    outreach_send_log: [{ id: 'seed1', consent_basis: 'seed_test', outcome: 'sent', created_at: '2026-12-17T17:00:00Z' }],
  });
  mocks.admin = admin;
  brevo = vi.fn(async (url: string) => Response.json(url.endsWith('/smtp/email') ? { messageId: 'm1' } : {}));
  vi.stubGlobal('fetch', async (url: string, init?: unknown) => (String(url).includes('brevo.com') ? brevo(String(url), init) : Response.json({})));
  for (const [k, v] of Object.entries({ BREVO_API_KEY: 'k', UNSUBSCRIBE_SECRET: 'u'.repeat(40), CRON_SECRET: CRON, BUSINESS_NAME: 'SIP', BUSINESS_MAILING_ADDRESS: '1 Test St' })) vi.stubEnv(k, v);
  for (const name of SWITCHES) vi.stubEnv(name, undefined as unknown as string); // really unset, not blank
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const sentEmails = () => brevo.mock.calls.filter(([url]) => String(url).endsWith('/smtp/email')).length;
const nothingSent = () => {
  expect(sentEmails()).toBe(0);
  expect(admin.tables.outreach_leads[0].status).toBe('pending');
};
const post = (body?: string, query = '') => batch(new Request(`https://site.test/api/cron/outreach${query}`, { method: 'POST', headers: { authorization: `Bearer ${CRON}` }, body }));
const runDaily = (query = '') => daily(new Request(`https://site.test/api/cron/daily${query}`, { headers: { authorization: `Bearer ${CRON}` } }));
const engine = (opts?: { dryRun?: boolean }) => runOutreachBatch(admin as unknown as Parameters<typeof runOutreachBatch>[0], opts);

describe('the batch function', () => {
  it('called with nothing, with the switches unset, only previews', async () => {
    expect(process.env.OUTREACH_ENABLED).toBeUndefined();
    expect(await engine()).toMatchObject({ dryRun: true, wouldSend: 1, sent: 0 });
    expect(await engine({})).toMatchObject({ dryRun: true, sent: 0 });
    nothingSent();
  });

  it('called with nothing only previews even when OUTREACH_ENABLED is true', async () => {
    vi.stubEnv('OUTREACH_ENABLED', 'true');
    expect(await engine()).toMatchObject({ dryRun: true, sent: 0 });
    nothingSent();
  });

  it('asked to send with OUTREACH_ENABLED unset, refuses', async () => {
    expect(await engine({ dryRun: false })).toMatchObject({ sent: 0, reason: 'OUTREACH_ENABLED is not set to true' });
    nothingSent();
  });

  it('sends only when asked, enabled and the database switch is on (so the tests above can fail)', async () => {
    vi.stubEnv('OUTREACH_ENABLED', 'true');
    expect(await engine({ dryRun: false })).toMatchObject({ sent: 1 });
    expect(sentEmails()).toBe(1);
  });
});

describe('the n8n route', () => {
  it('previews without a plain false, and refuses a plain false while OUTREACH_ENABLED is unset', async () => {
    for (const body of [undefined, '', '{}', 'junk', '{"dryRun":null}', '{"dryRun":0}', '{"dryRun":"no"}']) expect((await (await post(body)).json()).outreach, String(body)).toMatchObject({ dryRun: true, sent: 0 });
    expect((await (await post('{"dryRun":false}')).json()).outreach).toMatchObject({ sent: 0, reason: expect.stringContaining('OUTREACH_ENABLED') });
    nothingSent();
  });
});

describe('the daily job', () => {
  it('previews outreach while OUTREACH_DRY_RUN is unset or anything but false, even with OUTREACH_ENABLED true', async () => {
    vi.stubEnv('OUTREACH_ENABLED', 'true');
    for (const value of [undefined, '', '0', 'no', 'true', '1']) {
      vi.stubEnv('OUTREACH_DRY_RUN', value as string);
      expect((await (await runDaily()).json()).outreach, String(value)).toMatchObject({ dryRun: true, sent: 0 });
    }
    nothingSent();
  });

  it('refuses to send with OUTREACH_DRY_RUN false while OUTREACH_ENABLED is unset', async () => {
    vi.stubEnv('OUTREACH_DRY_RUN', 'false');
    expect((await (await runDaily()).json()).outreach).toMatchObject({ sent: 0, reason: expect.stringContaining('OUTREACH_ENABLED') });
    nothingSent();
  });
});

describe('the command-line script', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'outreach-closed-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(args: string[], over: Record<string, string> = {}) {
    const file = (n: string) => path.join(dir, n);
    writeFileSync(file('net.cjs'), `globalThis.fetch = async (url) => { require('node:fs').appendFileSync(${JSON.stringify(file('net.log'))}, url + '\\n'); return Response.json({ optedOut: false, sendingEnabled: true, messageId: 'm' }); };`);
    writeFileSync(file('leads.csv'), 'ShopName,Email,casl_basis,source,found_on,relevance,refusal_checked\nOne,one@x.ca,express_consent,Asked by email,2026-12-01,They quote service upgrades,yes\n');
    // A bare environment: only what Windows and Node need, plus keys. No switches.
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, USERPROFILE: dir, HOME: dir, OUTREACH_TRACKER_PATH: file('tracker.csv'), SUPPRESSION_PATH: file('suppressed.txt'), BREVO_API_KEY: 'k', UNSUBSCRIBE_SECRET: 'u'.repeat(40), BUSINESS_MAILING_ADDRESS: '1 Test St', ...over };
    const result = spawnSync(process.execPath, ['--require', file('net.cjs'), 'scripts/send-outreach.cjs', '--leads', file('leads.csv'), ...args], { encoding: 'utf8', env: env as unknown as NodeJS.ProcessEnv });
    return { ...result, requests: existsSync(file('net.log')) ? readFileSync(file('net.log'), 'utf8') : '', queue: readFileSync(file('leads.csv'), 'utf8') };
  }

  it('with no flags makes no request at all, even when OUTREACH_ENABLED is true', () => {
    for (const over of [{}, { OUTREACH_ENABLED: 'true' }] as Record<string, string>[]) {
      const r = run([], over);
      expect(r).toMatchObject({ status: 0, requests: '' });
      expect(r.stdout).toContain('DRY RUN');
      expect(r.queue).toContain('one@x.ca');
    }
  });

  it('with --send refuses before any request, even fully enabled: the desktop sender is retired', () => {
    for (const over of [{}, { OUTREACH_ENABLED: 'true' }] as Record<string, string>[]) {
      const r = run(['--send'], over);
      expect(r).toMatchObject({ status: 1, requests: '' });
      expect(r.stderr).toContain('no longer sends');
      expect(r.queue).toContain('one@x.ca');
    }
  });
});

it('only these files can email through Brevo, so a new sender has to be added here on purpose', () => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.posix.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|mjs|cjs|json|ps1)$/.test(e.name) && /api\.brevo\.com\/v3\/(smtp\/email|emailCampaigns)|smtp-relay\.brevo|api\.resend\.com/.test(readFileSync(p, 'utf8'))) found.push(p);
    }
  };
  for (const dir of ['app', 'components', 'lib', 'n8n', 'outreach', 'scripts']) walk(dir);
  // lib/email.ts is account mail to people who signed up: trial emails, alerts, proposals. It never reads outreach leads.
  // n8n/brevo-campaign-payload.json is a smoke-test template: dry run by default, and a live run sends to the seed
  // inboxes only. tests/n8n-brevo-template.test.ts runs its code and fails if that ever stops being true.
  // outreach/provider-history.cjs only lists past sends (GET) to rebuild the hand tracker; it cannot send.
  // tests/outreach-import-pipeline.test.ts checks that every request it makes is a GET.
  expect(found.sort()).toEqual(['lib/email.ts', 'lib/outreach.ts', 'n8n/brevo-campaign-payload.json', 'outreach/provider-history.cjs']);
});

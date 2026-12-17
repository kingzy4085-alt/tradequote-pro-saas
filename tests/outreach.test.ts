// Runs the real outreach scripts on throwaway files. The network is replaced inside the child process, so nothing is ever sent.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { GET as unsubscribe } from '@/app/api/email/unsubscribe/route';
import { unsubscribeUrl } from '@/lib/trial-emails';

const SECRET = 'u'.repeat(40);
const SITE = 'https://site.test';
const HEADER = 'ShopName,Email,casl_basis,source,found_on,relevance,refusal_checked';
const row = (lead: string) => `${lead},published_business_address,https://x.ca/contact,2026-12-01,They quote service upgrades,yes`;

// FAKE_NET: addresses the site says opted out, ones it can't answer for, and ones Brevo refuses
const FAKE_NETWORK = `
const fs = require('node:fs');
const plan = JSON.parse(process.env.FAKE_NET);
const later = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => later(fn, 0, ...args);
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ url: String(url), body: init?.body ? JSON.parse(init.body) : null }) + '\\n');
  if (u.origin === '${SITE}') {
    const e = u.searchParams.get('e');
    if (plan.checkFails?.includes(e)) return new Response('<html>old page</html>', { status: 200 });
    return Response.json({ optedOut: Boolean(plan.optedOut?.includes(e)), sendingEnabled: !plan.killSwitch });
  }
  if (u.href !== 'https://api.brevo.com/v3/smtp/email') throw new Error('unexpected request');
  if (plan.lockTracker) { fs.rmSync(plan.lockTracker); fs.mkdirSync(plan.lockTracker); }
  const targetEmail = JSON.parse(init.body).to[0].email;
  if (plan.timeout?.includes(targetEmail)) {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  }
  if (plan.refused?.includes(targetEmail)) return Response.json({ message: 'refused' }, { status: 400 });
  return Response.json({ messageId: 'm1' }, { status: 201 });
};
`;

let dir: string;
const file = (name: string) => path.join(dir, name);
const read = (name: string) => readFileSync(file(name), 'utf8');

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'outreach-test-'));
  writeFileSync(file('net.cjs'), FAKE_NETWORK);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function baseEnv(over: Record<string, string | undefined> = {}) {
  const env: Record<string, string | undefined> = {
    ...process.env,
    BREVO_API_KEY: 'test-key',
    OUTREACH_ENABLED: 'true',
    BUSINESS_MAILING_ADDRESS: '1 Test St & Co',
    UNSUBSCRIBE_SECRET: SECRET,
    UNSUBSCRIBE_MAILTO: '',
    EMAIL_FROM: 'Test <outreach@site.test>',
    EMAIL_REPLY_TO: 'hello@site.test',
    N8N_OUTREACH_WEBHOOK_URL: '',
    OUTREACH_SITE_URL: SITE,
    OUTREACH_TRACKER_PATH: file('tracker.csv'),
    SUPPRESSION_PATH: file('suppressed.txt'),
    FAKE_LOG: file('requests.log'),
    FAKE_NET: '{}',
    ...over,
  };
  return env as NodeJS.ProcessEnv;
}

function send(leads: string[], net: object = {}, over: Record<string, string> = {}, args: string[] = ['--send']) {
  writeFileSync(file('leads.csv'), `${[HEADER, ...leads.map(row)].join('\n')}\n`);
  const result = spawnSync(process.execPath, ['--require', file('net.cjs'), 'scripts/send-outreach.cjs', '--leads', file('leads.csv'), ...args], {
    encoding: 'utf8',
    env: baseEnv({ FAKE_NET: JSON.stringify(net), ...over }),
  });
  const requests: { url: string; body: any }[] = existsSync(file('requests.log')) ? read('requests.log').trim().split('\n').map((l) => JSON.parse(l)) : [];
  return { ...result, requests, emails: requests.filter((r) => r.url.includes('brevo')).map((r) => r.body) };
}

describe('send-outreach', () => {
  it('signs the same unsubscribe link as the app and sets the one-click headers', () => {
    const { emails, status } = send(['"A & <b>Sons</b>",Owner@Alpha.ca']);
    expect(status).toBe(0);
    const link = unsubscribeUrl(SITE, 'Owner@Alpha.ca', SECRET);
    expect(emails[0].headers).toEqual({ 'List-Unsubscribe': `<${link}>, <mailto:hello@site.test?subject=unsubscribe>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    expect(emails[0].textContent).toContain(link);
    expect(emails[0].textContent).toContain('1 Test St & Co');
    expect(emails[0].htmlContent).toContain('1 Test St &amp; Co');
    expect(emails[0].htmlContent).toContain('A &amp; &lt;b&gt;Sons&lt;/b&gt;');
    expect(emails[0].htmlContent).not.toContain('<b>Sons');
  });

  it('keeps only the leads that failed, and reports the failure', () => {
    const { emails, status } = send(['One,one@x.ca', 'Two,two@x.ca', 'Three,three@x.ca'], { refused: ['two@x.ca'] });
    expect(emails).toHaveLength(3);
    expect(status).toBe(1);
    expect(read('leads.csv')).toBe(`${HEADER}\n${row('Two,two@x.ca')}\n`);
    expect(read('tracker.csv')).toContain('"one@x.ca","Sent"');
    expect(read('tracker.csv')).not.toContain('two@x.ca');
  });

  it('never emails someone who unsubscribed', () => {
    const { emails } = send(['One,one@x.ca', 'Two,two@x.ca'], { optedOut: ['one@x.ca'] });
    expect(emails.map((e) => e.to[0].email)).toEqual(['two@x.ca']);
    expect(read('leads.csv')).toBe(`${HEADER}\n`);
    expect(read('tracker.csv')).toContain('"one@x.ca","Unsubscribed"');
  });

  it('sends nothing, and keeps the lead, when the opt-out check gives no clear answer', () => {
    const { emails, status } = send(['One,one@x.ca'], { checkFails: ['one@x.ca'] });
    expect(emails).toEqual([]);
    expect(status).toBe(1);
    expect(read('leads.csv')).toContain('one@x.ca');
  });

  it('skips tracked, unsubscribed and suppressed addresses without asking the site', () => {
    writeFileSync(file('tracker.csv'), 'Timestamp,Name,Email,Status\nx,One,one@x.ca,Sent\nx,Two,two@x.ca,Unsubscribed\n');
    writeFileSync(file('suppressed.txt'), 'three@x.ca\n');
    const { requests, status } = send(['One,one@x.ca', 'Two,TWO@x.ca', 'Three,three@x.ca']);
    expect(requests).toEqual([]);
    expect(status).toBe(0);
  });

  it('does not start if the tracker cannot be written', () => {
    mkdirSync(file('tracker.csv'));
    const { requests, status, stderr } = send(['One,one@x.ca']);
    expect(requests).toEqual([]);
    expect(status).toBe(1);
    expect(stderr).toContain('cannot write to the tracker');
  });

  it('stops if a sent email cannot be recorded, and suppresses that address', () => {
    const { emails, status } = send(['One,one@x.ca', 'Two,two@x.ca'], { lockTracker: file('tracker.csv') });
    expect(emails).toHaveLength(1);
    expect(status).toBe(1);
    expect(read('leads.csv')).toBe(`${HEADER}\n${row('Two,two@x.ca')}\n`);
    expect(read('suppressed.txt')).toContain('one@x.ca');
  });

  it.each([
    ['BREVO_API_KEY', { BREVO_API_KEY: '' }],
    ['UNSUBSCRIBE_SECRET', { UNSUBSCRIBE_SECRET: '' }],
    ['BUSINESS_MAILING_ADDRESS', { BUSINESS_MAILING_ADDRESS: ' ' }],
    ['OUTREACH_ENABLED', { OUTREACH_ENABLED: '' }],
    ['OUTREACH_ENABLED', { OUTREACH_ENABLED: 'false' }],
  ])('refuses to send without %s', (name, over) => {
    const { requests, status, stderr } = send(['One,one@x.ca'], {}, over);
    expect(requests).toEqual([]);
    expect(status).toBe(1);
    expect(stderr).toContain(name);
    expect(read('leads.csv')).toContain('one@x.ca');
  });

  it('holds timed-out leads out of the queue and does not resend them on the next run', () => {
    const first = send(['One,one@x.ca', 'Two,two@x.ca'], { timeout: ['one@x.ca'] });
    expect(first.emails.map((e) => e.to[0].email)).toEqual(['one@x.ca', 'two@x.ca']);
    expect(first.status).toBe(1);
    expect(read('leads.csv')).toBe(`${HEADER}\n`);
    expect(read('tracker.csv')).toContain('"one@x.ca","Uncertain"');
    expect(read('tracker.csv')).toContain('"two@x.ca","Sent"');

    // Re-running with the same tracker file must not resend one@x.ca
    writeFileSync(file('requests.log'), '');
    writeFileSync(file('leads.csv'), `${HEADER}\n${row('One,one@x.ca')}\n`);
    const second = spawnSync(process.execPath, ['--require', file('net.cjs'), 'scripts/send-outreach.cjs', '--send', '--leads', file('leads.csv')], {
      encoding: 'utf8',
      env: baseEnv({ FAKE_NET: JSON.stringify({}) }),
    });
    const secondRequests = existsSync(file('requests.log')) && read('requests.log').trim()
      ? read('requests.log').trim().split('\n').map((l) => JSON.parse(l))
      : [];
    const secondEmails = secondRequests.filter((r) => r.url.includes('brevo')).map((r) => r.body);
    expect(secondEmails).toEqual([]);
    expect(second.status).toBe(0);
    expect(read('leads.csv')).toBe(`${HEADER}\n`);
  });
  it('stops, and keeps the queue, when the kill switch is off', () => {
    const { emails, requests, status, stderr } = send(['One,one@x.ca', 'Two,two@x.ca'], { killSwitch: true });
    expect(emails).toEqual([]);
    expect(requests).toHaveLength(1);
    expect(status).toBe(1);
    expect(stderr).toContain('switched off');
    expect(read('leads.csv')).toBe(`${HEADER}\n${row('One,one@x.ca')}\n${row('Two,two@x.ca')}\n`);
  });

  it.each([[[]], [['--dry-run']], [['--send', '--dry-run']]])('previews unless told plainly to send: %j', (args) => {
    const { requests, status, stdout } = send(['One,one@x.ca'], {}, { BREVO_API_KEY: '', UNSUBSCRIBE_SECRET: '' }, args);
    expect(status).toBe(0);
    expect(stdout).toContain('Would send pitch to One');
    expect(requests).toEqual([]);
    expect(read('leads.csv')).toBe(`${HEADER}\n${row('One,one@x.ca')}\n`);
    expect(existsSync(file('tracker.csv'))).toBe(false);
  });
});

describe('proof of consent in the by-hand script', () => {
  it.each([
    ['no consent columns', 'ShopName,Email', 'One,one@x.ca'],
    ['an unknown basis', HEADER, 'One,one@x.ca,bought_list,https://x.ca,2026-12-01,Quotes upgrades,yes'],
    ['no source', HEADER, 'One,one@x.ca,express_consent,,2026-12-01,Quotes upgrades,yes'],
    ['no check for a refusal notice', HEADER, 'One,one@x.ca,express_consent,https://x.ca,2026-12-01,Quotes upgrades,'],
    ['no date', HEADER, 'One,one@x.ca,express_consent,https://x.ca,,Quotes upgrades,yes'],
    ['a date still to come', HEADER, 'One,one@x.ca,express_consent,https://x.ca,2999-01-01,Quotes upgrades,yes'],
    ['no reason it is relevant', HEADER, 'One,one@x.ca,express_consent,https://x.ca,2026-12-01,,yes'],
    ['a business relationship that has run out', HEADER, 'One,one@x.ca,existing_business_relationship,https://x.ca,2025-01-01,Quotes upgrades,yes'],
  ])('sends nothing and keeps the lead with %s', (_, header, line) => {
    writeFileSync(file('leads.csv'), `${header}\n${line}\n`);
    const result = spawnSync(process.execPath, ['--require', file('net.cjs'), 'scripts/send-outreach.cjs', '--send', '--leads', file('leads.csv')], { encoding: 'utf8', env: baseEnv() });
    expect(existsSync(file('requests.log'))).toBe(false);
    expect(result.stderr).toContain('1 left in the queue: no proof of consent');
    expect(read('leads.csv')).toBe(`${header}\n${line}\n`);
  });
});

describe('opt-out lookup on the unsubscribe route', () => {
  const ask = (link: string) => unsubscribe(new Request(`${link}&status=1`));
  beforeEach(() => void vi.stubEnv('UNSUBSCRIBE_SECRET', SECRET));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('answers yes for a marketing opt-out and no for everyone else', async () => {
    mocks.admin = fakeSupabase({ email_unsubscribes: [{ email: 'out@x.ca', scope: 'marketing' }, { email: 'alerts@x.ca', scope: 'alerts' }] });
    for (const [email, optedOut] of [['Out@x.ca', true], ['alerts@x.ca', false], ['new@x.ca', false]] as const) {
      const res = await ask(unsubscribeUrl(SITE, email, SECRET));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ optedOut, sendingEnabled: false });
    }
  });

  it('gives no answer for a forged link or when the list cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.admin = fakeSupabase({ email_unsubscribes: [] }, { failOn: () => ({ message: 'down' }) });
    for (const [secret, status] of [['wrong', 400], [SECRET, 500]] as const) {
      const res = await ask(unsubscribeUrl(SITE, 'a@x.ca', secret));
      expect(res.status).toBe(status);
      expect(await res.json()).not.toHaveProperty('optedOut');
    }
  });

  it('still shows people the confirmation page', async () => {
    const res = await unsubscribe(new Request(unsubscribeUrl(SITE, 'a@x.ca', SECRET)));
    expect(res.headers.get('content-type')).toContain('text/html');
  });
});

const hasPwsh = process.platform === 'win32' && spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).status === 0;

describe.skipIf(!hasPwsh)('run-outreach-autopilot', () => {
  const FILES = { RawSitesCsv: 'raw.csv', BatchCsv: 'batch.csv', LeadsCsv: 'leads.csv', OverflowCsv: 'overflow.csv', RejectedCsv: 'rejected.csv', LogFile: 'run.log' };
  const autopilot = (...args: string[]) =>
    spawnSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/run-outreach-autopilot.ps1', ...Object.entries(FILES).flatMap(([k, v]) => [`-${k}`, file(v)]), ...args], { encoding: 'utf8', env: baseEnv() });
  const emailsIn = (name: string) => [...read(name).matchAll(/[a-z0-9]+@x\.ca/g)].map((m) => m[0]);

  it('keeps queued leads first, then overflow, and loses none over the cap', () => {
    writeFileSync(file('leads.csv'), 'ShopName,Email,ContactName\nQ,queued@x.ca,Pat\nS,sent@x.ca,\n');
    writeFileSync(file('overflow.csv'), 'ShopName,Email\nO,over@x.ca\n');
    writeFileSync(file('batch.csv'), 'ShopName,Email\nN1,new1@x.ca\nN2,new2@x.ca\nB,blocked@x.ca\n');
    writeFileSync(file('tracker.csv'), 'Timestamp,Name,Email,Status\nx,S,sent@x.ca,Sent\n');
    writeFileSync(file('suppressed.txt'), '# no\nblocked@x.ca\n');
    for (let run = 0; run < 2; run++) {
      expect(autopilot('-SkipSend', '-MaxBatchSize', '2').status).toBe(0);
      expect(emailsIn('leads.csv')).toEqual(['queued@x.ca', 'over@x.ca']);
      expect(emailsIn('overflow.csv')).toEqual(['new1@x.ca', 'new2@x.ca']);
    }
    expect(read('leads.csv')).toContain('Pat');
    expect(read('run.log')).toContain('Website crawl is off');
  }, 60_000);

  it('a dry run previews the queue and leaves every queue file as it was', () => {
    writeFileSync(file('leads.csv'), 'ShopName,Email\nQ,queued@x.ca\n');
    writeFileSync(file('overflow.csv'), '');
    writeFileSync(file('batch.csv'), 'ShopName,Email\nN1,new1@x.ca\n');
    const before = ['leads.csv', 'overflow.csv', 'batch.csv'].map(read);
    const result = autopilot(); // no switches: a preview
    expect(result.status, result.stderr).toBe(0);
    expect(['leads.csv', 'overflow.csv', 'batch.csv'].map(read)).toEqual(before);
    expect(existsSync(file('rejected.csv'))).toBe(false);
    expect(read('run.log')).toContain('2 left in the queue: no proof of consent');
  }, 60_000);
});

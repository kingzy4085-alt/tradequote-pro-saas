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
  writeFileSync(file('leads.csv'), `${['ShopName,Email,casl_basis,source,found_on,relevance,refusal_checked', ...leads.map((l) => `${l},published_business_address,directory,2026-12-01,electrical contractor,yes`)].join('\n')}\n`);
  const result = spawnSync(process.execPath, ['--require', file('net.cjs'), 'scripts/send-outreach.cjs', '--leads', file('leads.csv'), ...args], {
    encoding: 'utf8',
    env: baseEnv({ FAKE_NET: JSON.stringify(net), ...over }),
  });
  const requests: { url: string; body: any }[] = existsSync(file('requests.log')) ? read('requests.log').trim().split('\n').map((l) => JSON.parse(l)) : [];
  return { ...result, requests, emails: requests.filter((r) => r.url.includes('brevo')).map((r) => r.body) };
}

describe('send-outreach (retired sender)', () => {
  it('refuses --send before any request, even fully configured: the site engine is the only sender', () => {
    const { requests, status, stderr } = send(['One,one@x.ca']);
    expect(requests).toEqual([]);
    expect(status).toBe(1);
    expect(stderr).toContain('no longer sends');
    expect(read('leads.csv')).toContain('one@x.ca');
  });

  it.each([[[]], [['--dry-run']], [['--send', '--dry-run']]])('previews unless told plainly to send: %j', (args) => {
    const { requests, status, stdout } = send(['One,one@x.ca'], {}, {}, args as string[]);
    expect(status).toBe(0);
    expect(stdout).toContain('Would send pitch to One');
    expect(requests).toEqual([]);
    expect(existsSync(file('tracker.csv'))).toBe(false);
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
    writeFileSync(file('leads.csv'), 'ShopName,Email,casl_basis,source,found_on,relevance,refusal_checked\nQ,queued@x.ca,published_business_address,directory,2026-12-01,electrical contractor,yes\n');
    writeFileSync(file('overflow.csv'), '');
    writeFileSync(file('batch.csv'), 'ShopName,Email,casl_basis,source,found_on,relevance,refusal_checked\nN1,new1@x.ca,published_business_address,directory,2026-12-01,electrical contractor,yes\n');
    const before = ['leads.csv', 'overflow.csv', 'batch.csv'].map(read);
    const result = autopilot(); // no switches: a preview
    expect(result.status, result.stderr).toBe(0);
    expect(['leads.csv', 'overflow.csv', 'batch.csv'].map(read)).toEqual(before);
    expect(existsSync(file('rejected.csv'))).toBe(false);
    expect(read('run.log')).toContain('Would send pitch to N1');
  }, 60_000);
});

// The lead import pipeline: finding the hand tracker, rebuilding it from provider history, recovering
// older prospects, and keeping one business to one sequence. Nothing here touches a real database or provider.
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fakeSupabase } from './helpers/fake-supabase';

const require = createRequire(import.meta.url);
const { COLUMNS, DEFAULT_TRACKER, assertLocal, checkRows, filterLeads, handledByHand, insideOneDrive, legacyTrackers, trackerCandidates, findTracker, reasonCounts } = require('../outreach/import-leads.cjs');
const { brevoKey, brevoRecipients, resendRecipients, trackerCsv } = require('../outreach/provider-history.cjs');
const { collect } = require('../outreach/rebuild-tracker.cjs');
const { recoverRows, toCsv } = require('../outreach/recover-prospects.cjs');
const { parseCsv } = require('../scripts/import-leads-to-supabase.cjs');

const tmp = () => mkdtempSync(path.join(tmpdir(), 'import-'));
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

describe('finding the hand tracker', () => {
  it('defaults to C:\\ScopeIron-Local, outside OneDrive, and takes a local override', () => {
    expect(DEFAULT_TRACKER).toBe('C:\\ScopeIron-Local\\outreach_tracker.csv');
    expect(trackerCandidates({}, [])).toEqual([DEFAULT_TRACKER]);
    expect(trackerCandidates({ OneDrive: 'C:\\Users\\kyle\\OneDrive' }, [])).toEqual([DEFAULT_TRACKER]);
    expect(trackerCandidates({ OUTREACH_TRACKER_PATH: 'D:\\work\\t.csv', OneDrive: 'C:\\Users\\kyle\\OneDrive' }, [])).toEqual(['D:\\work\\t.csv']);
  });

  it('refuses an override inside OneDrive unless it is forced', () => {
    const onedrive = { OneDrive: 'C:\\Users\\kyle\\OneDrive' };
    const inside = 'C:\\Users\\kyle\\OneDrive\\Desktop\\outreach_tracker.csv';
    expect(() => trackerCandidates({ ...onedrive, OUTREACH_TRACKER_PATH: inside }, [])).toThrow(/OUTREACH_TRACKER_PATH is inside OneDrive .*--allow-onedrive/);
    expect(trackerCandidates({ ...onedrive, OUTREACH_TRACKER_PATH: inside }, ['--allow-onedrive'])).toEqual([inside]);
    expect(trackerCandidates({ ...onedrive, OUTREACH_TRACKER_PATH: inside, OUTREACH_ALLOW_ONEDRIVE: '1' }, [])).toEqual([inside]);
    expect(() => trackerCandidates({ ...onedrive, OUTREACH_TRACKER_PATH: inside, OUTREACH_ALLOW_ONEDRIVE: 'yes' }, [])).toThrow(/inside OneDrive/);
    expect(() => assertLocal('x.csv', 'The output file', { OneDrive: process.cwd() }, [])).toThrow(/The output file is inside OneDrive/);
  });

  it('knows a OneDrive path by the OneDrive variables or by folder name, case and slashes aside', () => {
    const env = { OneDrive: 'C:\\Users\\kyle\\OneDrive', OneDriveCommercial: 'D:\\Sync\\Work' };
    expect(insideOneDrive('C:\\ScopeIron-Local\\outreach_tracker.csv', env)).toBe(false);
    expect(insideOneDrive('C:\\Users\\kyle\\OneDrive\\Desktop\\t.csv', env)).toBe(true);
    expect(insideOneDrive('c:/users/kyle/onedrive/t.csv', env)).toBe(true);
    expect(insideOneDrive('D:\\Sync\\Work\\t.csv', env)).toBe(true);
    expect(insideOneDrive('E:\\OneDrive - Acme Ltd\\t.csv', {})).toBe(true);
    expect(insideOneDrive('C:\\Users\\kyle\\OneDriveBackup\\t.csv', env)).toBe(false);
    expect(insideOneDrive('D:\\Sync\\Workshop\\t.csv', env)).toBe(false);
  });

  it('finds a tracker left on the old Desktop locations without reading it', () => {
    const home = tmp();
    expect(legacyTrackers({}, home)).toEqual([]);
    const old = path.join(home, 'OneDrive', 'Desktop', 'outreach_tracker.csv');
    mkdirSync(path.dirname(old), { recursive: true });
    writeFileSync(old, 'Timestamp,Name,Email,Status\r\n');
    expect(legacyTrackers({}, home)).toEqual([old]);
    rmSync(home, { recursive: true });
  });

  it('uses the first one that exists, and reports none when it is missing', () => {
    const dir = tmp();
    const onedrive = path.join(dir, 'OneDrive', 'Desktop', 'outreach_tracker.csv');
    const plain = path.join(dir, 'Desktop', 'outreach_tracker.csv');
    expect(findTracker([onedrive, plain])).toBeNull();
    mkdirSync(path.dirname(plain), { recursive: true });
    writeFileSync(plain, 'Timestamp,Name,Email,Status\r\n');
    expect(findTracker([onedrive, plain])).toBe(plain);
    mkdirSync(path.dirname(onedrive), { recursive: true });
    writeFileSync(onedrive, 'Timestamp,Name,Email,Status\r\n');
    expect(findTracker([onedrive, plain])).toBe(onedrive);
    rmSync(dir, { recursive: true });
  });
});

describe('one business, one sequence', () => {
  const lead = (email: string, company_name = '') => ({ email, company_name });
  const tables = () => ({
    email_unsubscribes: [],
    outreach_suppressions: [],
    outreach_leads: [{ email: 'owner@sparks.ca', company_name: 'Sparks Electric Ltd.' }, { email: 'shop@gmail.com', company_name: 'Bob the Plumber' }],
    outreach_send_log: [{ email: 'old@wired.ca' }],
  });

  it('drops other addresses at a business already queued or emailed, by domain or by name', async () => {
    const result = await filterLeads(fakeSupabase(tables()), [
      lead('info@sparks.ca'), // same company domain as a lead
      lead('hello@wired.ca'), // domain emailed before, though no longer a lead
      lead('old@wired.ca'), // the very address in the send log
      lead('sparks.electric.test@gmail.com', 'Sparks Electric'), // same company name
      lead('another@gmail.com', 'Prairie Heat'), // a free mailbox is not a business domain
      lead('new@prairie.ca', 'Prairie Power'),
    ]);
    expect(result.fresh.map((l: { email: string }) => l.email)).toEqual(['another@gmail.com', 'new@prairie.ca']);
    expect(result).toMatchObject({ optedOut: 0, known: 1, sameBusiness: 3 });
  });

  it('keeps only the first address per business in one file', async () => {
    const result = await filterLeads(fakeSupabase(tables()), [lead('a@newco.ca', 'NewCo'), lead('b@newco.ca', 'NewCo'), lead('x@gmail.com', 'NewCo Inc'), lead('y@gmail.com', 'Other Co')]);
    expect(result.fresh.map((l: { email: string }) => l.email)).toEqual(['a@newco.ca', 'y@gmail.com']);
    expect(result.sameBusiness).toBe(2);
  });

  it('treats a domain in the hand tracker as already emailed', async () => {
    const result = await filterLeads(fakeSupabase(tables()), [lead('info@byhand.ca')], new Set(['owner@byhand.ca']));
    expect(result).toMatchObject({ fresh: [], sameBusiness: 1 });
  });

  it('drops a second address found on a business website that is already a lead, but not on a shared directory', async () => {
    const db = fakeSupabase({
      ...tables(),
      outreach_leads: [
        { email: 'granite.test@shaw.ca', company_name: 'Granite Electric', consent_source: 'https://www.granite-electric.example/contact' },
        { email: 'a@one.ca', company_name: 'One', consent_source: 'https://ecas.ca/members' },
        { email: 'b@two.ca', company_name: 'Two', consent_source: 'https://ecas.ca/members' },
      ],
    });
    const result = await filterLeads(db, [
      { email: 'granite.office.test@gmail.com', company_name: 'Granite Electric Ltd (Moose Jaw)', consent_source: 'https://granite-electric.example/about' },
      { email: 'c@three.ca', company_name: 'Three', consent_source: 'https://ecas.ca/members' },
    ]);
    expect(result.fresh.map((l: { email: string }) => l.email)).toEqual(['c@three.ca']);
    expect(result.sameBusiness).toBe(1);
  });

  it('is idempotent: once imported, a second run finds nothing new', async () => {
    const db = fakeSupabase(tables());
    const first = await filterLeads(db, [lead('new@prairie.ca', 'Prairie Power')]);
    expect(first.fresh).toHaveLength(1);
    await db.from('outreach_leads').upsert(first.fresh, { onConflict: 'email', ignoreDuplicates: true });
    expect(await filterLeads(db, [lead('new@prairie.ca', 'Prairie Power')])).toMatchObject({ fresh: [], known: 1 });
  });

  it('pages through large tables instead of stopping at the first 1000 rows', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => ({ email: `p${i}@big${i}.ca`, company_name: `Shop ${i}` }));
    const result = await filterLeads(fakeSupabase({ ...tables(), outreach_leads: many }), [lead('x@big2400.ca')]);
    expect(result).toMatchObject({ fresh: [], sameBusiness: 1 });
  });
});

// A child process that sees a scratch home and OneDrive, never the real ones. Windows variable names
// ignore case and process.env can hold ONEDRIVE beside OneDrive, so every spelling is dropped first.
const childEnv = (dir: string, extra: Record<string, string>) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(onedrive.*|home|userprofile|outreach_.*)$/i.test(k))),
  HOME: dir,
  USERPROFILE: dir,
  OneDrive: path.join(dir, 'OneDrive'),
  ...extra,
});

describe('validation messages and the dry run', () => {
  const header = COLUMNS.join(',');
  const good = 'info@shop.ca,,Shop,electrical,SK,Regina,,https://shop.ca/contact,2026-12-20,published_business_address,They quote service upgrades and panel work,yes,pending';
  type Env = Record<string, string> | ((dir: string) => Record<string, string>);
  const run = (csv: string, args: string[] = [], env: Env = {}, setup: (dir: string) => void = () => {}) => {
    const dir = tmp();
    const file = path.join(dir, 'leads.csv');
    writeFileSync(file, csv);
    setup(dir);
    try {
      return { code: 0, out: execFileSync(process.execPath, ['outreach/import-leads.cjs', file, ...args], { env: childEnv(dir, { NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', OUTREACH_TRACKER_PATH: path.join(dir, 'missing.csv'), ...(typeof env === 'function' ? env(dir) : env) }), encoding: 'utf8', stdio: 'pipe' }) };
    } catch (err) {
      const e = err as { status: number; stdout: string; stderr: string };
      return { code: e.status, out: e.stdout + e.stderr };
    } finally {
      rmSync(dir, { recursive: true });
    }
  };

  it('names the missing columns and points at the template', () => {
    const { code, out } = run('email,province\r\nx@y.ca,SK\r\n');
    expect(code).toBe(1);
    expect(out).toMatch(/missing these columns: first_name, company_name.*leads-template\.csv/);
  });

  it('summarises refused rows by reason without printing addresses', () => {
    const { out } = run(`${header}\r\n${good.replace('SK', 'Ontario')}\r\n${good.replace('SK', 'ZZ').replace('info@', 'b@')}\r\n${good.replace(',yes,', ',no,').replace('info@', 'c@')}\r\n`);
    expect(out).toContain('Refused 3 of 3 rows');
    expect(out).toContain('2 × province is not a two-letter code');
    expect(out).toContain('No rows to import.');
    expect(out).not.toContain('@');
  });

  it('refuses --write before reaching the database when the hand tracker is missing', () => {
    const { code, out } = run(`${header}\r\n${good}\r\n`, ['--write']);
    expect(code).toBe(1);
    expect(out).toMatch(/--write is refused: the hand tracker \(looked in .*missing\.csv\) was not found/);
    expect(out).not.toMatch(/Imported/);
  });

  it('a preview without the tracker warns and then needs the database to finish', () => {
    const { code, out } = run(`${header}\r\n${good}\r\n`);
    expect(out).toMatch(/Not checked: the hand tracker .* was not found/);
    expect(code).toBe(1);
    expect(out).toMatch(/SUPABASE_SERVICE_ROLE_KEY are needed/);
  });

  it('refuses --write when the only tracker is on the old OneDrive Desktop, and moves nothing', () => {
    let old = '';
    const { code, out } = run(`${header}\r\n${good}\r\n`, ['--write'], {}, (dir) => {
      old = path.join(dir, 'OneDrive', 'Desktop', 'outreach_tracker.csv');
      mkdirSync(path.dirname(old), { recursive: true });
      writeFileSync(old, 'Timestamp,Name,Email,Status\r\n');
    });
    expect(code).toBe(1);
    expect(out).toMatch(/--write is refused: no tracker at .*missing\.csv, but an old one is at .*OneDrive.*Move it to .*nothing was moved or deleted/);
  });

  it('refuses a tracker override inside OneDrive before reading anything, unless --allow-onedrive', () => {
    const inside = (dir: string) => ({ OUTREACH_TRACKER_PATH: path.join(dir, 'OneDrive', 'outreach_tracker.csv') });
    const csv = `${header}\r\n${good}\r\n`;
    const refused = run(csv, [], inside);
    const forced = run(csv, ['--allow-onedrive'], inside);
    expect(refused.code).toBe(1);
    expect(refused.out).toMatch(/OUTREACH_TRACKER_PATH is inside OneDrive/);
    expect(refused.out).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(forced.out).not.toMatch(/inside OneDrive/);
    expect(forced.out).toMatch(/SUPABASE_SERVICE_ROLE_KEY are needed/);
  });

  it('counts reasons most common first', () => {
    expect(reasonCounts([{ reason: 'a' }, { reason: 'b' }, { reason: 'b' }])).toEqual(['2 × b', '1 × a']);
  });
});

describe('working files stay off OneDrive', () => {
  const cli = (script: string, args: string[], env: (dir: string) => Record<string, string>, setup: (dir: string) => void = () => {}) => {
    const dir = tmp();
    setup(dir);
    try {
      return { code: 0, out: execFileSync(process.execPath, [script, ...args], { env: childEnv(dir, { BREVO_API_KEY: '', RESEND_API_KEY: '', NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', ...env(dir) }), encoding: 'utf8', stdio: 'pipe' }) };
    } catch (err) {
      const e = err as { status: number; stdout: string; stderr: string };
      return { code: e.status, out: e.stdout + e.stderr };
    } finally {
      rmSync(dir, { recursive: true });
    }
  };

  it('the rebuild refuses a tracker path inside OneDrive', () => {
    const { code, out } = cli('outreach/rebuild-tracker.cjs', ['--write'], (dir) => ({ OUTREACH_TRACKER_PATH: path.join(dir, 'OneDrive', 'outreach_tracker.csv') }));
    expect(code).toBe(1);
    expect(out).toMatch(/OUTREACH_TRACKER_PATH is inside OneDrive/);
    expect(out).not.toMatch(/Created/);
  });

  it('the rebuild stops when an old tracker is on the OneDrive Desktop, before asking any provider', () => {
    const { code, out } = cli('outreach/rebuild-tracker.cjs', [], (dir) => ({ OUTREACH_TRACKER_PATH: path.join(dir, 'local', 'outreach_tracker.csv') }), (dir) => {
      mkdirSync(path.join(dir, 'OneDrive', 'Desktop'), { recursive: true });
      writeFileSync(path.join(dir, 'OneDrive', 'Desktop', 'outreach_tracker.csv'), 'Timestamp,Name,Email,Status\r\n');
    });
    expect(code).toBe(1);
    expect(out).toMatch(/an old one is at .*OneDrive.*nothing was moved or deleted/);
    expect(out).not.toMatch(/Neither BREVO_API_KEY nor RESEND_API_KEY/);
  });

  it('the recovery refuses an output file inside OneDrive before reading the database', () => {
    const { code, out } = cli('outreach/recover-prospects.cjs', ['x.csv'], () => ({ OneDrive: process.cwd() }));
    expect(code).toBe(1);
    expect(out).toMatch(/The output file is inside OneDrive/);
    expect(out).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
  });
});

describe('rebuilding the tracker from provider history', () => {
  it('unwraps a Brevo key stored as base64 JSON', () => {
    // Built from parts so the fixture is plainly fake and never looks like a stored key
    const plain = ['xkeysib', 'fake', 'one'].join('-');
    const wrapped = ['xkeysib', 'fake', 'two'].join('-');
    expect(brevoKey(plain)).toBe(plain);
    expect(brevoKey(Buffer.from(JSON.stringify({ value: wrapped })).toString('base64'))).toBe(wrapped);
    expect(brevoKey('')).toBeNull();
  });

  it('reads every 30-day window of Brevo send requests, page by page', async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string) => {
      urls.push(url);
      const offset = Number(new URL(url).searchParams.get('offset'));
      if (url.includes('startDate=2026-11-28') && offset === 0) return json({ events: Array.from({ length: 2500 }, (_, i) => ({ email: `r${i % 3}@a.ca`, date: '2026-12-01T10:00:00Z' })) });
      if (url.includes('startDate=2026-11-28') && offset === 2500) return json({ events: [{ email: 'Late@B.ca', date: '2026-12-20T10:00:00Z' }] });
      return json({ events: [] });
    };
    const sent = await brevoRecipients('k', { fetchImpl, now: new Date('2026-12-27T12:00:00Z') });
    expect([...sent]).toEqual([['r0@a.ca', '2026-12-01'], ['r1@a.ca', '2026-12-01'], ['r2@a.ca', '2026-12-01'], ['late@b.ca', '2026-12-20']]);
    expect(urls.filter((u) => u.includes('offset=0'))).toHaveLength(3);
    expect(urls.every((u) => u.includes('event=requests'))).toBe(true);
  });

  it('follows Resend pages until there are no more', async () => {
    const fetchImpl = async (url: string) => (url.includes('after=') ? json({ has_more: false, data: [{ id: '2', to: ['Two <two@b.ca>'], created_at: '2026-11-30 10:00' }] }) : json({ has_more: true, data: [{ id: '1', to: ['one@a.ca'], created_at: '2026-12-02 10:00' }] }));
    expect([...(await resendRecipients('k', { fetchImpl }))]).toEqual([['one@a.ca', '2026-12-02'], ['two@b.ca', '2026-11-30']]);
  });

  it('writes the desktop sender format, which the importer reads back', () => {
    const { csv, count } = trackerCsv([['Resend', new Map([['a@x.ca', '2026-12-01'], ['b@y.ca', '2026-12-02']])], ['Brevo', new Map([['a@x.ca', '2026-12-10']])]]);
    expect(count).toBe(2);
    expect(csv.split('\r\n')[0]).toBe('Timestamp,Name,Email,Status');
    expect(csv).toContain('2026-12-01,,a@x.ca,Sent (rebuilt from Resend history)');
    const dir = tmp();
    const file = path.join(dir, 'outreach_tracker.csv');
    writeFileSync(file, csv);
    expect([...handledByHand(file, path.join(dir, 'none.txt'))]).toEqual(['a@x.ca', 'b@y.ca']);
    rmSync(dir, { recursive: true });
  });

  it('stops rather than build a partial tracker when a provider cannot be read', async () => {
    const fetchImpl = async (url: string) => (url.includes('resend') ? json({}, 500) : json({ events: [] }));
    await expect(collect({ BREVO_API_KEY: 'xkeysib-a', RESEND_API_KEY: 're_a' }, { fetchImpl })).rejects.toThrow(/HTTP 500/);
    await expect(collect({}, { fetchImpl })).rejects.toThrow(/no history/);
  });
});

describe('recovering older prospects', () => {
  const prospect = (extra = {}) => ({ email: 'Info@Volt.ca', company_name: 'Volt Electric', province: 'sk', trade: 'electrical', source_url: 'https://volt.ca/contact', consent_basis: 'implied_conspicuous_publication', do_not_contact: false, evidence_note: 'Published on public electrical contractor site', ...extra });
  const pages: Record<string, string> = {
    'https://volt.ca/contact': '<p>Email: info&#64;volt.ca</p>',
    'https://gone.ca/contact': '<p>Call us</p>',
    'https://nosales.ca/contact': '<p>info@nosales.ca. No solicitation, please.</p>',
  };
  const readPage = async (url: string) => (pages[url] ?? '').toLowerCase().replace(/&#0*64;/g, '@');

  it('re-checks each address on its page today and writes rows the importer accepts', async () => {
    const { rows, skipped } = await recoverRows([
      prospect(),
      prospect({ email: 'a@gone.ca', company_name: 'Gone', source_url: 'https://gone.ca/contact' }),
      prospect({ email: 'info@nosales.ca', company_name: 'No Sales', source_url: 'https://nosales.ca/contact' }),
      prospect({ email: 'me@x.ca', company_name: 'Test', evidence_note: 'Resend sandbox recipient test' }),
      prospect({ email: 'p@x.ca', company_name: 'Express', consent_basis: 'express' }),
      prospect({ email: 'd@x.ca', company_name: 'DNC', do_not_contact: true }),
      prospect({ email: 'known@x.ca', company_name: 'Known' }),
    ], { knownEmails: new Set(['known@x.ca']), readPage, today: '2026-12-27' });
    expect(rows).toHaveLength(1);
    expect(skipped.map((s: { company: string; reason: string }) => `${s.company}: ${s.reason}`)).toEqual([
      'Gone: the address is no longer on its source page',
      'No Sales: the site asks not to be sent unsolicited email',
      'Test: a test record, not a prospect',
      'Express: consent basis "express" needs its own proof',
      'DNC: marked do-not-contact',
      'Known: already a lead or emailed, or listed twice',
    ]);
    const parsed = parseCsv(toCsv(rows));
    expect(Object.keys(parsed[0])).toEqual(COLUMNS);
    const { leads, refused } = checkRows(parsed);
    expect(refused).toEqual([]);
    expect(leads[0]).toMatchObject({ email: 'info@volt.ca', province: 'SK', consent_basis: 'published_business_address', consent_source: 'https://volt.ca/contact', consent_found_on: '2026-12-27', refusal_checked: true });
  });

  it('only checks the business site, and says when it cannot be loaded', async () => {
    const asked: string[] = [];
    const { skipped } = await recoverRows([prospect({ source_url: 'https://down.ca/contact' })], { readPage: async (u: string) => { asked.push(u); return ''; } });
    expect(asked).toEqual(['https://down.ca/contact', 'https://down.ca/', 'https://down.ca/contact-us']);
    expect(skipped[0].reason).toBe('the source page could not be loaded');
  });

  it('git keeps the recovered list out of the repository', () => {
    expect(() => execFileSync('git', ['check-ignore', '-q', 'outreach/recovered-leads.csv'])).not.toThrow();
  });
});

describe('the provider history reader cannot send email', () => {
  it('makes GET requests only, to list endpoints only', async () => {
    const calls: { url: string; method?: string; body?: unknown }[] = [];
    const fetchImpl = async (url: string, init: { method?: string; body?: unknown } = {}) => {
      calls.push({ url, method: init.method, body: init.body });
      return url.includes('resend') ? json({ has_more: false, data: [] }) : json({ events: [] });
    };
    await brevoRecipients('k', { fetchImpl, now: new Date('2026-12-27T00:00:00Z') });
    await resendRecipients('k', { fetchImpl });
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.method ?? 'GET').toBe('GET');
      expect(c.body).toBeUndefined();
      expect(c.url).toMatch(/^https:\/\/api\.brevo\.com\/v3\/smtp\/statistics\/events\?|^https:\/\/api\.resend\.com\/emails\?limit=/);
    }
    const source = require('node:fs').readFileSync('outreach/provider-history.cjs', 'utf8');
    expect(source).not.toMatch(/method\s*:|POST|smtp\/email|emails\/batch|emailCampaigns/);
  });
});

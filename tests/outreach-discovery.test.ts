// Prospect discovery from OpenStreetMap and each business's own site. Everything here runs on saved
// fixture pages through a fake fetch: no live network, database or provider. All addresses are fake.
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const d = require('../outreach/discover-leads.cjs');
const { checkRows } = require('../outreach/import-leads.cjs');
const { parseCsv } = require('../scripts/import-leads-to-supabase.cjs');

const FIX = path.join(__dirname, 'fixtures', 'discovery');
const fixture = (name: string) => readFileSync(path.join(FIX, name), 'utf8');
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const TODAY = new Date().toISOString().slice(0, 10);

type Route = { status?: number; body?: string; type?: string; url?: string };
const res = ({ status = 200, body = '', type = 'text/html; charset=utf-8', url }: Route, asked: string) =>
  ({ ok: status < 400, status, url: url ?? asked, headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? type : null) }, text: async () => body, json: async () => JSON.parse(body) }) as unknown as Response;

/** A fake web: Overpass answers by province, sites by exact URL, everything else 404. Logs every request. */
function fakeWeb(routes: Record<string, Route>, overpass: Record<string, unknown> = {}) {
  const log: string[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    log.push(url);
    if (url === OVERPASS) {
      const province = decodeURIComponent(String(init?.body)).match(/CA-([A-Z]{2})/)?.[1] ?? '';
      const answer = overpass[province];
      if (answer instanceof Error) throw answer;
      if (typeof answer === 'number') return res({ status: answer }, url);
      return res({ body: JSON.stringify(answer ?? { elements: [] }), type: 'application/json' }, url);
    }
    return res(routes[url] ?? { status: 404 }, url);
  };
  return { fetchImpl, log };
}

const emptyTables = () => ({ outreach_leads: [], outreach_send_log: [], outreach_prospects: [], outreach_suppressions: [], email_unsubscribes: [] });
const noWait = async () => {};
const site = (host: string, home: string, contact?: string, extra: Record<string, Route> = {}) => ({
  [`https://${host}/robots.txt`]: { status: 404 },
  [`https://${host}/`]: { body: home },
  ...(contact ? { [`https://${host}/contact`]: { body: contact } } : {}),
  ...extra,
});

describe('OpenStreetMap', () => {
  it('asks for all four trades with a website, inside one province', () => {
    const q = d.overpassQuery('SK');
    expect(q).toContain('"ISO3166-2"="CA-SK"');
    expect(q).toContain('^(electrician|plumber|hvac|carpenter|joiner|builder)$');
    expect(q).toContain('["office"~"^(construction_company)$"]');
    expect(d.overpassQuery('SK', ['plumbing'])).toContain('^(plumber)$');
    expect(d.overpassQuery('SK', ['plumbing'])).not.toContain('office');
    expect(q).toContain('^(website|contact:website)$');
    expect(q).toMatch(/out tags center;/);
    expect(d.PROVINCES).toEqual(['BC', 'AB', 'SK', 'MB', 'ON', 'NB', 'NS', 'PE', 'NL']);
    expect(d.PROVINCES).not.toContain('QC');
  });

  it('turns a saved Overpass answer into candidates, dropping what cannot be used', () => {
    const got = d.parseOverpass(JSON.parse(fixture('overpass-sk.json')), 'SK');
    expect(got.map((c: { company: string }) => c.company)).toEqual(['Granite Electric', 'Prairie Pipe Plumbing', 'North Wind Heating', 'Social Only Electric', 'Wood Works']);
    expect(got[0]).toMatchObject({ osmId: 'node/101', trade: 'electrical', province: 'SK', city: 'Regina', website: 'https://granite-electric.example/' });
    expect(got[1]).toMatchObject({ trade: 'plumbing', website: 'https://www.prairie-pipe.example/' });
    expect(got[2]).toMatchObject({ osmId: 'way/303', trade: 'hvac', website: 'https://northwind-hvac.example/' });
    // a Facebook page is not the business's own site
    expect(got[3].website).toBeNull();
  });

  it('never keeps a Quebec listing, even inside another province area', () => {
    const json = { elements: [{ type: 'node', id: 1, tags: { craft: 'electrician', name: 'Fleuve Électrique', website: 'fleuve.example', 'addr:province': 'QC' } }] };
    expect(d.parseOverpass(json, 'ON')).toEqual([]);
    expect(d.parseOverpass({ elements: [{ type: 'node', id: 2, tags: { craft: 'electrician', name: 'X', website: 'x.example' } }] }, 'QC')).toEqual([]);
  });

  it('normalises websites and refuses social and directory pages', () => {
    expect(d.normalizeWebsite('granite-electric.example')).toBe('https://granite-electric.example/');
    expect(d.normalizeWebsite('http://shop.example/about#top')).toBe('http://shop.example/about');
    expect(d.normalizeWebsite('https://a.example; https://b.example')).toBe('https://a.example/');
    for (const bad of ['', 'not a url', 'ftp://shop.example', 'https://www.facebook.com/shop', 'yellowpages.ca/bus/x', 'https://linktr.ee/shop', 'localhost']) expect(d.normalizeWebsite(bad)).toBeNull();
  });

  it('asks one province at a time with a pause, retries once when busy, and reports a province that fails', async () => {
    const waits: number[] = [];
    const sk = JSON.parse(fixture('overpass-sk.json'));
    let abTries = 0;
    const fetchImpl = async (url: string, init?: RequestInit) => {
      const province = decodeURIComponent(String(init?.body)).match(/CA-([A-Z]{2})/)?.[1];
      if (province === 'AB' && abTries++ === 0) return res({ status: 429 }, url);
      if (province === 'MB') return res({ status: 504 }, url);
      return res({ body: JSON.stringify(province === 'SK' ? sk : { elements: [] }), type: 'application/json' }, url);
    };
    const out = await d.fetchOverpass(['SK', 'AB', 'MB', 'QC'], { fetchImpl, wait: async (ms: number) => void waits.push(ms), pauseMs: 5000, retryMs: 30000 });
    expect(out.failed).toEqual(['MB']);
    expect(out.candidates).toHaveLength(5);
    // pause before AB, retry wait for AB, pause before MB, two failed tries for MB; QC is never asked
    expect(waits).toEqual([5000, 30000, 5000, 30000]);
  });
});

describe('reading a business’s own page', () => {
  it('finds mailto links, &#64; and [at] [dot] forms, and ignores scripts, images and placeholders', () => {
    const got = d.extractEmails(fixture('granite-home.html'));
    expect(got.sort()).toEqual(['info@granite-electric.example', 'owner.gmail.style@gmail.com', 'service@granite-electric.example'].sort());
    expect(got).not.toContain('hidden@granite-electric.example');
    expect(got.join(' ')).not.toMatch(/logo@2x|example\.com/);
    expect(d.extractEmails('<p>quotes (at) shop-co (dot) example</p>')).toEqual(['quotes@shop-co.example']);
    expect(d.extractEmails('<a href="mailto:Office@Shop.example?subject=Quote">Email</a>')).toEqual(['office@shop.example']);
  });

  it('reads only what a visitor sees', () => {
    expect(d.visibleText('<style>.a{}</style><script>var x="no solicitation"</script><p>Panel &amp; wiring</p><!-- no solicitation -->')).toBe('Panel & wiring');
  });

  it('needs two different trade words', () => {
    expect(d.tradeWords('Panel upgrades and new wiring for homes', 'electrical')).toEqual(['wiring', 'panel']);
    expect(d.tradeWords('We sell electrical supplies', 'electrical')).toEqual(['electrical']);
    expect(d.tradeWords('Furnace repair, heat pumps and ductwork', 'hvac')).toEqual(['furnace', 'heat pumps', 'ductwork']);
    expect(d.tradeWords('Drain cleaning, sewer camera, water heaters', 'plumbing')).toEqual(['drain', 'water heaters', 'sewer']);
  });

  it('picks the business’s own domain first, a role address first, and never another domain', () => {
    const own = ['granite-electric.example'];
    const f = (email: string, order = 0) => ({ email, url: 'https://granite-electric.example/', order });
    expect(d.pickEmail([f('pat@granite-electric.example'), f('info@granite-electric.example', 1), f('x@gmail.com')], own).pick.email).toBe('info@granite-electric.example');
    expect(d.pickEmail([f('granitesparky@gmail.com'), f('webdev@agency.example')], own).pick.email).toBe('granitesparky@gmail.com');
    expect(d.pickEmail([f('webdev@agency.example')], own).reason).toMatch(/another domain/);
    expect(d.pickEmail([], own).reason).toMatch(/no published email/);
    expect(d.pickEmail([f('noreply@granite-electric.example')], own).reason).toMatch(/another domain|no published/);
    expect(d.pickEmail([f('info@mail.granite-electric.example')], own).pick.email).toBe('info@mail.granite-electric.example');
  });
});

describe('robots.txt and the rate limit', () => {
  it('uses this crawler’s own group over *, the longest match, and Allow on a tie', () => {
    const rules = d.robotsRules('User-agent: *\nDisallow: /\n\nUser-agent: ScopeIronLeadCheck\nDisallow: /private\nAllow: /private/contact\nDisallow: /*.pdf$\n');
    expect(d.robotsAllows(rules, '/')).toBe(true);
    expect(d.robotsAllows(rules, '/private/x')).toBe(false);
    expect(d.robotsAllows(rules, '/private/contact')).toBe(true);
    expect(d.robotsAllows(rules, '/files/a.pdf')).toBe(false);
    expect(d.robotsAllows(rules, '/files/a.pdf.html')).toBe(true);
    const star = d.robotsRules('# comment\nUser-agent: Googlebot\nDisallow:\n\nUser-agent: *\nDisallow: /contact\nAllow: /contact-us\n');
    expect(d.robotsAllows(star, '/contact')).toBe(false);
    expect(d.robotsAllows(star, '/contact-us')).toBe(true);
    expect(d.robotsAllows(star, '/')).toBe(true);
    expect(d.robotsAllows(d.robotsRules('User-agent: *\nDisallow:\n'), '/contact')).toBe(true);
  });

  it('waits a second between requests to one site, not between sites, even with parallel workers', async () => {
    let t = 0;
    const waits: number[] = [];
    const limit = d.hostLimiter({ gapMs: 1000, now: () => t, wait: async (ms: number) => void waits.push(ms) });
    await Promise.all([limit('a.example'), limit('a.example'), limit('a.example'), limit('b.example')]);
    expect(waits).toEqual([1000, 2000]);
    t = 5000;
    await limit('a.example');
    expect(waits).toEqual([1000, 2000]);
  });

  it('fetches nothing robots.txt disallows, and skips a site whose robots.txt errors', async () => {
    const known = d.buildKnown(emptyTables());
    const opts = (fetchImpl: unknown) => ({ fetchImpl, limit: async () => {}, today: TODAY });
    const c = { company: 'Granite Electric', trade: 'electrical', province: 'SK', city: 'Regina', website: 'https://granite-electric.example/' };

    const blocked = fakeWeb({ 'https://granite-electric.example/robots.txt': { body: 'User-agent: *\nDisallow: /' } });
    expect((await d.qualify(c, known, opts(blocked.fetchImpl))).reason).toBe('robots.txt disallows these pages');
    expect(blocked.log).toEqual(['https://granite-electric.example/robots.txt']);

    const broken = fakeWeb({ 'https://granite-electric.example/robots.txt': { status: 503 } });
    expect((await d.qualify(c, known, opts(broken.fetchImpl))).reason).toMatch(/robots\.txt could not be read/);
    expect(broken.log).toHaveLength(1);

    const partial = fakeWeb({
      'https://granite-electric.example/robots.txt': { body: 'User-agent: *\nDisallow: /contact-us' },
      'https://granite-electric.example/': { body: fixture('granite-home.html') },
    });
    // a page it may not read could hold a notice, so the site is turned down
    expect((await d.qualify(c, known, opts(partial.fetchImpl))).reason).toMatch(/could not be ruled out/);
    expect(partial.log).not.toContain('https://granite-electric.example/contact-us');
    expect(partial.log.length).toBeLessThanOrEqual(4);
  });
});

describe('qualifying a site', () => {
  const c = { company: 'Granite Electric', trade: 'electrical', province: 'SK', city: 'Regina', website: 'https://granite-electric.example/' };
  const run = (routes: Record<string, Route>, tables = emptyTables(), byHand = new Set<string>()) => d.qualify(c, d.buildKnown(tables, byHand), { fetchImpl: fakeWeb(routes).fetchImpl, limit: async () => {}, today: TODAY });

  it('builds a row with the exact page, UTC date, and relevance from what the site says', async () => {
    const { row } = await run(site('granite-electric.example', fixture('granite-home.html'), fixture('granite-contact.html')));
    expect(row).toMatchObject({ email: 'info@granite-electric.example', company_name: 'Granite Electric', trade_category: 'electrical', province: 'SK', city: 'Regina', source: 'https://granite-electric.example/', found_on: TODAY, casl_basis: 'published_business_address', refusal_checked: 'yes', status: 'pending' });
    expect(row.relevance).toMatch(/^Granite Electric does electrical work in Regina, SK \(its site lists .*panel/);
  });

  it('turns down a site with a "no solicitation" notice on any page it reads', async () => {
    const { reason } = await run(site('granite-electric.example', fixture('granite-home.html'), fixture('refusal.html')));
    expect(reason).toBe('has a "no solicitation" notice');
  });

  it('turns down a site that does not show active trade work', async () => {
    const { reason } = await run(site('granite-electric.example', '<p>Granite Electric. Call us: info@granite-electric.example</p>'));
    expect(reason).toBe('site does not show active electrical work');
  });

  it('turns down an address already emailed by hand, and a suppressed domain', async () => {
    const routes = site('granite-electric.example', fixture('granite-home.html'));
    expect((await run(routes, emptyTables(), new Set(['info@granite-electric.example']))).reason).toMatch(/already emailed, queued, suppressed or in the tracker/);
    const t = { ...emptyTables(), outreach_suppressions: [{ email: null, domain: 'granite-electric.example' }] };
    expect((await run(routes, t)).reason).toBe('domain is suppressed');
  });

  it('turns down a site that does not load, and pages that are not HTML', async () => {
    expect((await run({ 'https://granite-electric.example/robots.txt': { status: 404 }, 'https://granite-electric.example/': { status: 500 } })).reason).toBe('site did not load');
    expect((await run({ 'https://granite-electric.example/robots.txt': { status: 404 }, 'https://granite-electric.example/': { body: '%PDF', type: 'application/pdf' } })).reason).toBe('site did not load');
  });
});

describe('de-duplication before anything is fetched', () => {
  const cand = (company: string, website: string | null, province = 'SK') => ({ company, trade: 'electrical', province, city: '', website });

  it('skips a business already known by website, domain, name or suppression, and one listed twice', () => {
    const tables = {
      outreach_leads: [{ email: 'info@known-site.example', company_name: 'Known Site Ltd', consent_source: 'https://known-site.example/contact' }],
      outreach_send_log: [{ email: 'office@sent-before.example' }],
      outreach_prospects: [{ email: null, email_domain: null, company_name: 'Old Prospect Electric Inc', source_url: 'https://old-prospect.example' }],
      outreach_suppressions: [{ email: null, domain: 'blocked.example' }],
      email_unsubscribes: [{ email: 'gone@unsubscribed.example' }],
    };
    const known = d.buildKnown(tables, new Set(['boss@by-hand.example']));
    const { fresh, skipped } = d.preDedupe(
      [
        cand('Known Site', 'https://www.known-site.example/'),
        cand('Sent Before', 'https://sent-before.example/'),
        cand('Old Prospect Electric', 'https://another.example/'),
        cand('Blocked', 'https://blocked.example/'),
        cand('Unsubscribed', 'https://unsubscribed.example/'),
        cand('By Hand', 'https://by-hand.example/'),
        cand('No Site', null),
        cand('Fresh One', 'https://fresh-one.example/'),
        cand('Fresh One Again', 'https://fresh-one.example/about'),
        cand('Fresh Two', 'https://fresh-two.example/'),
      ],
      known,
    );
    expect(fresh.map((c: { company: string }) => c.company)).toEqual(['Fresh One', 'Fresh Two']);
    expect(Object.fromEntries(skipped.map((s: { company: string; reason: string }) => [s.company, s.reason]))).toEqual({
      'Known Site': 'already a lead or prospect (same website)',
      'Sent Before': 'already emailed, queued or suppressed (same domain)',
      'Old Prospect Electric': 'already a lead or prospect (same name)',
      Blocked: 'already emailed, queued or suppressed (same domain)',
      Unsubscribed: 'already emailed, queued or suppressed (same domain)',
      'By Hand': 'already emailed, queued or suppressed (same domain)',
      'No Site': 'no usable website (missing, or a social or directory page)',
      'Fresh One Again': 'listed twice in OpenStreetMap',
    });
  });

  it('does not let a directory page (the source for several businesses) block anyone, or free mail block a domain', () => {
    const tables = {
      ...emptyTables(),
      outreach_leads: [
        { email: 'a@gmail.com', company_name: 'Alpha Electric', consent_source: 'https://members-directory.example/list' },
        { email: 'b@gmail.com', company_name: 'Beta Electric', consent_source: 'https://members-directory.example/list' },
      ],
    };
    const known = d.buildKnown(tables);
    expect(known.sites.has('members-directory.example')).toBe(false);
    expect(known.domains.has('gmail.com')).toBe(false);
    expect(d.preDedupe([cand('Gamma Electric', 'https://members-directory.example/')], known).fresh).toHaveLength(1);
  });

  it('takes provinces in turn so one batch covers them all', () => {
    const list = [cand('a1', 'https://a1.example', 'AB'), cand('a2', 'https://a2.example', 'AB'), cand('a3', 'https://a3.example', 'AB'), cand('s1', 'https://s1.example', 'SK')];
    expect(d.roundRobin(list).map((c: { company: string }) => c.company)).toEqual(['a1', 's1', 'a2', 'a3']);
  });
});

describe('the whole run', () => {
  const overpass = (province: string, n: number, crafts = ['electrician', 'plumber', 'hvac']) => ({
    elements: Array.from({ length: n }, (_, i) => ({ type: 'node', id: i + 1, tags: { craft: crafts[i % crafts.length], name: `${province} Trade ${i + 1}`, website: `${province.toLowerCase()}-trade-${i + 1}.example`, 'addr:city': 'Town' } })),
  });
  const pageFor = (craft: string, n: number, province: string) => {
    const words = { electrician: 'panel upgrades and wiring', plumber: 'drain cleaning and water heaters', hvac: 'furnace repair and heat pumps' }[craft];
    return `<html><body><h1>${province} Trade ${n}</h1><p>We do ${words}.</p><a href="mailto:info@${province.toLowerCase()}-trade-${n}.example">Email us</a></body></html>`;
  };
  const webFor = (provinces: Record<string, number>) => {
    const routes: Record<string, Route> = {};
    const crafts = ['electrician', 'plumber', 'hvac'];
    for (const [p, n] of Object.entries(provinces)) for (let i = 1; i <= n; i++) Object.assign(routes, site(`${p.toLowerCase()}-trade-${i}.example`, pageFor(crafts[(i - 1) % 3], i, p)));
    return routes;
  };

  it('stops at the limit, covers every province, and every row passes the importer’s rules', async () => {
    const { fetchImpl, log } = fakeWeb(webFor({ SK: 6, AB: 6 }), { SK: overpass('SK', 6), AB: overpass('AB', 6) });
    const out = await d.discover({ provinces: ['SK', 'AB', 'QC'], tables: emptyTables(), limit: 5, concurrency: 3, fetchImpl, wait: noWait, today: TODAY, pauseMs: 0, retryMs: 0 });
    expect(out.rows).toHaveLength(5);
    expect(new Set(out.rows.map((r: { province: string }) => r.province))).toEqual(new Set(['SK', 'AB']));
    expect(new Set(out.rows.map((r: { trade_category: string }) => r.trade_category)).size).toBeGreaterThan(1);
    const { leads, refused } = checkRows(parseCsv(require('../outreach/recover-prospects.cjs').toCsv(out.rows)));
    expect(refused).toEqual([]);
    expect(leads).toHaveLength(5);
    // QC is never asked for; no more than three pages and robots.txt per site
    expect(log.filter((u) => u === OVERPASS)).toHaveLength(2);
    const perHost = new Map<string, number>();
    for (const u of log.filter((x) => x !== OVERPASS)) perHost.set(new URL(u).host, (perHost.get(new URL(u).host) ?? 0) + 1);
    expect(Math.max(...perHost.values())).toBeLessThanOrEqual(4);
  });

  it('keeps one row per business when two sites publish the same address, and never takes another domain', async () => {
    const page = (email: string) => `<p>Panel upgrades and wiring. <a href="mailto:${email}">Email</a></p>`;
    const listing = (id: number, name: string, website: string) => ({ type: 'node', id, tags: { craft: 'electrician', name, website } });
    const shared = { ...site('alpha.example', page('sameboss@gmail.com')), ...site('beta.example', page('sameboss@gmail.com')) };
    const one = await d.discover({ provinces: ['SK'], tables: emptyTables(), fetchImpl: fakeWeb(shared, { SK: { elements: [listing(1, 'Alpha Electric', 'alpha.example'), listing(2, 'Beta Electric', 'beta.example')] } }).fetchImpl, wait: noWait, today: TODAY, pauseMs: 0, retryMs: 0, concurrency: 1 });
    expect(one.rows.map((r: { company_name: string }) => r.company_name)).toEqual(['Alpha Electric']);
    expect(one.results.find((r: { company: string }) => r.company === 'Beta Electric').reason).toBe('same business as another row in this batch');
    const agency = site('gamma.example', page('webdev@agency.example'));
    const none = await d.discover({ provinces: ['SK'], tables: emptyTables(), fetchImpl: fakeWeb(agency, { SK: { elements: [listing(3, 'Gamma Electric', 'gamma.example')] } }).fetchImpl, wait: noWait, today: TODAY, pauseMs: 0, retryMs: 0 });
    expect(none.rows).toEqual([]);
  });
});

describe('Quebec is refused by the importer', () => {
  it('names the reason', () => {
    const row = { email: 'info@shop.example', first_name: '', company_name: 'Shop', trade_category: 'electrical', province: 'QC', city: 'Laval', website: '', source: 'https://shop.example/contact', found_on: TODAY, casl_basis: 'published_business_address', relevance: 'They do electrical work in Laval', refusal_checked: 'yes', status: 'pending' };
    const { leads, refused } = checkRows([row]);
    expect(leads).toEqual([]);
    expect(refused).toEqual([{ row: 2, reason: 'Quebec is refused until the French copy exists' }]);
  });
});

describe('the command line refuses before any network call', () => {
  const cli = (args: string[], extra: (dir: string) => Record<string, string>, setup: (dir: string) => void = () => {}) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'discover-'));
    setup(dir);
    const env = {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(onedrive.*|home|userprofile|outreach_.*|next_public_supabase_url|supabase_service_role_key)$/i.test(k))),
      HOME: dir,
      USERPROFILE: dir,
      OneDrive: path.join(dir, 'OneDrive'),
      NEXT_PUBLIC_SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      ...extra(dir),
    };
    try {
      return { code: 0, out: execFileSync(process.execPath, ['--require', path.join(FIX, 'no-network.cjs'), 'outreach/discover-leads.cjs', ...args], { env, encoding: 'utf8', stdio: 'pipe' }), dir };
    } catch (err) {
      const e = err as { status: number; stdout: string; stderr: string };
      return { code: e.status, out: e.stdout + e.stderr, dir };
    } finally {
      rmSync(dir, { recursive: true });
    }
  };
  const tracker = (dir: string) => path.join(dir, 'local', 'outreach_tracker.csv');
  const suppressedFile = (dir: string) => path.join(dir, 'local', 'suppressed.txt');
  const withTracker = (dir: string) => {
    mkdirSync(path.dirname(tracker(dir)), { recursive: true });
    writeFileSync(tracker(dir), 'Timestamp,Name,Email,Status\r\n2026-12-01,,past@by-hand.example,Sent\r\n');
    writeFileSync(suppressedFile(dir), '');
  };

  it('refuses an output file inside OneDrive', () => {
    const { code, out } = cli(['--out', 'x.csv'], () => ({ OneDrive: process.cwd() }));
    expect(code).toBe(1);
    expect(out).toMatch(/The output file is inside OneDrive/);
  });

  it('refuses to overwrite an existing file', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'discover-out-'));
    const file = path.join(dir, 'batch.csv');
    writeFileSync(file, 'keep me');
    const again = cli(['--out', file], (h) => ({ OUTREACH_TRACKER_PATH: tracker(h) }), withTracker);
    expect(again.code).toBe(1);
    expect(again.out).toMatch(/already exists, so nothing was overwritten/);
    expect(readFileSync(file, 'utf8')).toBe('keep me');
    rmSync(dir, { recursive: true });
  });

  it('refuses Quebec and unknown provinces', () => {
    const { code, out } = cli(['--out', 'out.csv', '--provinces', 'SK,QC'], (dir) => ({ OUTREACH_TRACKER_PATH: tracker(dir), SUPPRESSION_PATH: suppressedFile(dir) }), withTracker);
    expect(code).toBe(1);
    expect(out).toMatch(/Not searched: QC/);
  });

  it('refuses without the hand tracker, and without a snapshot or database', () => {
    const noTracker = cli(['--out', 'out.csv'], (dir) => ({ OUTREACH_TRACKER_PATH: tracker(dir), SUPPRESSION_PATH: suppressedFile(dir) }));
    expect(noTracker.out).toMatch(/Nothing was searched: the hand tracker \(looked in .*\) was not found/);
    const empty = cli(['--out', 'out.csv'], (dir) => ({ OUTREACH_TRACKER_PATH: tracker(dir), SUPPRESSION_PATH: suppressedFile(dir) }), (dir) => {
      withTracker(dir);
      writeFileSync(tracker(dir), 'Timestamp,Name,Email,Status\r\n');
    });
    expect(empty.out).toMatch(/hand tracker .* is empty/);
    const wrongTrade = cli(['--out', 'out.csv', '--trades', 'carpenter,roofing'], () => ({}));
    expect(wrongTrade.out).toMatch(/Not a trade ScopeIron writes to: roofing/);
    const noData = cli(['--out', 'out.csv'], (dir) => ({ OUTREACH_TRACKER_PATH: tracker(dir), SUPPRESSION_PATH: suppressedFile(dir) }), withTracker);
    expect(noData.code).toBe(1);
    expect(noData.out).toMatch(/Give --snapshot <file>/);
    expect(existsSync(path.join(process.cwd(), 'out.csv'))).toBe(false);
  });

  it('refuses a snapshot that is missing a table', () => {
    const { code, out } = cli(['--out', 'out.csv', '--snapshot', 'SNAP'], (dir) => ({ OUTREACH_TRACKER_PATH: tracker(dir), SUPPRESSION_PATH: suppressedFile(dir) }), withTracker);
    expect(code).toBe(1);
    expect(out).toMatch(/ENOENT|no such file/);
    const dir = mkdtempSync(path.join(tmpdir(), 'discover-snap-'));
    const snap = path.join(dir, 's.json');
    writeFileSync(snap, 'Initialising...\n' + JSON.stringify({ rows: [{ snapshot: { outreach_leads: [] } }] }));
    expect(() => d.readSnapshot(snap)).toThrow(/no outreach_send_log list/);
    writeFileSync(snap, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify({ rows: [{ snapshot: emptyTables() }] }), 'utf16le')]));
    expect(d.readSnapshot(snap)).toEqual(emptyTables());
    rmSync(dir, { recursive: true });
  });
});

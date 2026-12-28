// Finds Canadian electrical, plumbing and HVAC contractors for review. It reads only: nothing is imported.
//   node outreach/discover-leads.cjs --snapshot <file>     (writes C:\ScopeIron-Local\discovered-leads-batch-1.csv)
//   node outreach/discover-leads.cjs --snapshot <file> --out C:\ScopeIron-Local\batch-2.csv --limit 50 --provinces SK,AB
// OpenStreetMap (Overpass API) only says a business exists and where its website is. The address and the
// CASL proof come only from the business's own site: robots.txt is honoured, one request a second per site,
// at most the home page, /contact and /contact-us. Quebec is left out until the French copy exists.
// Known businesses come from --snapshot (the output of outreach/discovery-snapshot.sql) or, with
// NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, from the database (reads only).
// Prints counts, company names and page URLs, never addresses. The CSV then goes through import-leads.cjs.
// Business listings © OpenStreetMap contributors, ODbL.
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { loadEnvLocal, parseCsv } = require('../scripts/import-leads-to-supabase.cjs');
const { FREE_MAIL, allRows, assertLocal, businessName, checkRows, domainOf, findTracker, handledByHand, siteOf } = require('./import-leads.cjs');
const { REFUSAL, toCsv } = require('./recover-prospects.cjs');

const USER_AGENT = 'ScopeIronLeadCheck/1.0 (+https://scopeiron.ca; support@scopeiron.ca)';
const ROBOTS_TOKEN = 'scopeironleadcheck';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const PROVINCES = ['BC', 'AB', 'SK', 'MB', 'ON', 'NB', 'NS', 'PE', 'NL'];
const CRAFTS = { electrician: 'electrical', plumber: 'plumbing', hvac: 'hvac' };
const DEFAULT_OUT = 'C:\\ScopeIron-Local\\discovered-leads-batch-1.csv';
const LIMIT = 100;
const PAGES = ['', '/contact', '/contact-us'];
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 15_000;
const TRADE_WORK = { electrical: 'electrical', plumbing: 'plumbing', hvac: 'heating and cooling' };
// Words that show the business does the trade now. Two different ones are needed.
const TRADE_WORDS = {
  electrical: ['electrical', 'electrician', 'wiring', 'rewiring', 'panel', 'panels', 'lighting', 'generator', 'generators', 'ev charger', 'service upgrade', 'breaker', 'breakers', 'outlets'],
  plumbing: ['plumbing', 'plumber', 'drain', 'drains', 'water heater', 'water heaters', 'sewer', 'backflow', 'pipes', 'piping', 'fixtures', 'sump pump'],
  hvac: ['hvac', 'furnace', 'furnaces', 'heating', 'air conditioning', 'boiler', 'boilers', 'heat pump', 'heat pumps', 'ventilation', 'ductwork', 'cooling', 'refrigeration'],
};
// Social and directory pages are not the business's own site, so they can't carry the proof
const NOT_OWN_SITE = /(^|\.)(facebook|fb|instagram|linkedin|twitter|x|yelp|google|goo|youtube|tiktok|yellowpages|homestars|bbb|houzz|kijiji|canada411|411|homeadvisor|angi|nextdoor|linktr)\.(com|ca|gl|be|ee|org)$/;
const ROLE_ORDER = ['info', 'office', 'admin', 'contact', 'service', 'sales', 'estimating', 'estimates', 'quotes', 'hello', 'mail'];
const NOT_A_CONTACT = /^(no-?reply|do-?not-?reply|postmaster|abuse|privacy|webmaster|careers|jobs|hr|resumes?|hiring|billing|accounts?payable|ap)$/;
const NOT_AN_ADDRESS = /\.(png|jpe?g|gif|svg|webp|ico|css|js)$/i;
const PLACEHOLDER = /(^|\.)(example\.(com|ca|org)|domain\.(com|ca)|email\.(com|ca)|yourdomain\.(com|ca)|sentry\.io|wixpress\.com|sentry-next\.wixpress\.com)$/;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const utcToday = (now = new Date()) => now.toISOString().slice(0, 10);

// ---------- OpenStreetMap ----------

/** One Overpass query per province: tradespeople with a website. */
function overpassQuery(province) {
  return `[out:json][timeout:180];
area["ISO3166-2"="CA-${province}"]["admin_level"="4"]->.p;
nwr(area.p)["craft"~"^(electrician|plumber|hvac)$"][~"^(website|contact:website)$"~"."];
out tags center;`;
}

/** A website as an https URL on the business's own host, or null for a social or directory page. */
function normalizeWebsite(value) {
  let raw = String(value || '').split(/[;\s]/)[0].trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) return null;
    if (NOT_OWN_SITE.test(url.hostname.toLowerCase().replace(/^www\./, ''))) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

/** Overpass elements as candidate businesses. Nothing outside the asked-for province, and never Quebec. */
function parseOverpass(json, province) {
  const out = [];
  for (const el of json?.elements ?? []) {
    const tags = el.tags ?? {};
    const trade = CRAFTS[tags.craft];
    const company = String(tags.name || '').trim();
    const stated = String(tags['addr:province'] || tags['addr:state'] || '').trim().toLowerCase();
    if (!trade || !company) continue;
    if (/^(qc|québec|quebec)$/.test(stated) || province === 'QC') continue;
    if (tags['disused:craft'] || tags['end_date']) continue;
    const website = normalizeWebsite(tags.website || tags['contact:website']);
    out.push({ osmId: `${el.type}/${el.id}`, company, trade, province, city: String(tags['addr:city'] || '').trim(), website, rawWebsite: tags.website || tags['contact:website'] || '' });
  }
  return out;
}

/** Asks Overpass for each province in turn, with a pause between, and one retry when it is busy. */
async function fetchOverpass(provinces, { fetchImpl = fetch, wait = sleep, pauseMs = 5000, retryMs = 30_000 } = {}) {
  const candidates = [];
  const failed = [];
  for (const [i, province] of provinces.entries()) {
    if (province === 'QC') continue;
    if (i) await wait(pauseMs);
    let res = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetchImpl(OVERPASS_URL, { method: 'POST', headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(overpassQuery(province))}` });
      } catch {
        res = null;
      }
      if (res && res.ok) break;
      if (attempt === 0) await wait(retryMs);
    }
    if (!res || !res.ok) {
      failed.push(province);
      continue;
    }
    candidates.push(...parseOverpass(await res.json(), province));
  }
  return { candidates, failed };
}

// ---------- What is already known ----------

const TABLES = ['outreach_leads', 'outreach_send_log', 'outreach_prospects', 'outreach_suppressions', 'email_unsubscribes'];

/** Reads a --snapshot file: the supabase CLI's output of discovery-snapshot.sql, or the tables object itself. */
function readSnapshot(file) {
  // PowerShell 5's > writes UTF-16, so read that too
  const bytes = fs.readFileSync(file);
  const text = bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString('utf16le') : bytes.toString('utf8');
  const start = text.indexOf('{');
  if (start < 0) throw new Error(`${file} is not a snapshot: no JSON found`);
  const parsed = JSON.parse(text.slice(start));
  const tables = parsed?.rows?.[0]?.snapshot ?? parsed?.rows?.[0]?.j ?? parsed;
  for (const t of TABLES) if (!Array.isArray(tables?.[t])) throw new Error(`${file} has no ${t} list, so nothing could be checked against it`);
  return tables;
}

/** The same tables, read from the database (selects only). */
async function readDatabase(supabase) {
  return {
    outreach_leads: await allRows(supabase, 'outreach_leads', 'email, company_name, consent_source'),
    outreach_send_log: await allRows(supabase, 'outreach_send_log', 'email'),
    outreach_prospects: await allRows(supabase, 'outreach_prospects', 'email, email_domain, company_name, source_url'),
    outreach_suppressions: await allRows(supabase, 'outreach_suppressions', 'email, domain'),
    email_unsubscribes: await allRows(supabase, 'email_unsubscribes', 'email'),
  };
}

/**
 * Every address, business domain, business name and business website already emailed, queued, prospected,
 * suppressed, unsubscribed or in the hand tracker. A website that is the source for several businesses is a
 * directory, not one business's site, so it doesn't block anyone.
 */
function buildKnown(tables, byHand = new Set()) {
  const lower = (v) => String(v || '').trim().toLowerCase();
  const emails = new Set([...byHand].map(lower));
  for (const t of TABLES) for (const r of tables[t]) if (r.email) emails.add(lower(r.email));
  const blockedDomains = new Set(tables.outreach_suppressions.map((r) => lower(r.domain)).filter(Boolean));
  const domains = new Set([...blockedDomains]);
  for (const e of emails) {
    const d = domainOf(e);
    if (d && !FREE_MAIL.has(d)) domains.add(d);
  }
  for (const r of tables.outreach_prospects) if (r.email_domain && !FREE_MAIL.has(lower(r.email_domain))) domains.add(lower(r.email_domain));
  const names = new Set();
  const owners = new Map();
  for (const r of [...tables.outreach_leads, ...tables.outreach_prospects]) {
    const name = businessName(r.company_name);
    if (name.length > 3) names.add(name);
    const site = siteOf(r.consent_source ?? r.source_url);
    if (site) owners.set(site, (owners.get(site) ?? new Set()).add(name || domainOf(lower(r.email))));
  }
  const sites = new Set([...owners].filter(([, who]) => who.size === 1).map(([site]) => site));
  return { emails, domains, blockedDomains, names, sites };
}

/** The same domain, or one inside the other (www.shop.ca and shop.ca). */
const sameDomain = (a, b) => !!a && !!b && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));

/** Drops businesses already known, before any of their pages is fetched, and businesses listed twice. */
function preDedupe(candidates, known) {
  const fresh = [];
  const skipped = [];
  const seenHosts = new Set();
  const seenNames = new Set();
  for (const c of candidates) {
    const host = siteOf(c.website);
    const name = businessName(c.company);
    const reason =
      !c.website ? 'no usable website (missing, or a social or directory page)'
      : known.sites.has(host) ? 'already a lead or prospect (same website)'
      : [...known.domains].some((d) => sameDomain(d, host)) ? 'already emailed, queued or suppressed (same domain)'
      : name.length > 3 && known.names.has(name) ? 'already a lead or prospect (same name)'
      : seenHosts.has(host) || (name.length > 3 && seenNames.has(name)) ? 'listed twice in OpenStreetMap'
      : null;
    if (reason) {
      skipped.push({ ...c, reason });
      continue;
    }
    seenHosts.add(host);
    if (name.length > 3) seenNames.add(name);
    fresh.push(c);
  }
  return { fresh, skipped };
}

// ---------- Polite fetching ----------

/** One request a second per site. Slots are reserved before waiting, so parallel workers can't share one. */
function hostLimiter({ gapMs = 1000, now = Date.now, wait = sleep } = {}) {
  const next = new Map();
  return async (host) => {
    const t = now();
    const at = Math.max(t, next.get(host) ?? 0);
    next.set(host, at + gapMs);
    if (at > t) await wait(at - t);
  };
}

/** The Allow and Disallow rules that apply to this crawler: its own group if there is one, else the * group. */
function robotsRules(text) {
  const groups = [];
  let current = null;
  let inAgents = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!inAgents) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      inAgents = true;
    } else {
      inAgents = false;
      if (current && (key === 'allow' || key === 'disallow')) current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && a && ROBOTS_TOKEN.startsWith(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

/** The longest matching rule wins; on a tie Allow wins. No matching rule means allowed. */
function robotsAllows(rules, pathname) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue;
    const pattern = r.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    const re = new RegExp(`^${pattern.endsWith('$') ? pattern : pattern.replace(/\$/g, '\\$')}`);
    if (re.test(pathname) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

/** GET one page as this crawler: text/html only, size and time capped. Never throws. */
async function getPage(url, { fetchImpl = fetch, limit }) {
  try {
    await limit(new URL(url).hostname.toLowerCase());
    const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = String(res.headers?.get?.('content-type') || '');
    if (!res.ok) return { url, status: res.status, body: null };
    const body = (await res.text()).slice(0, MAX_BYTES);
    return { url: res.url || url, status: res.status, type, body };
  } catch (err) {
    return { url, status: 0, body: null, error: String(err?.name || err) };
  }
}

/** robots.txt: a missing file allows all; a server error or no answer allows nothing (fail closed). */
async function robotsFor(origin, opts) {
  const page = await getPage(`${origin}/robots.txt`, opts);
  if (page.body !== null) return { ok: true, rules: robotsRules(page.body) };
  if (page.status >= 400 && page.status < 500) return { ok: true, rules: [] };
  return { ok: false, rules: [] };
}

// ---------- Reading a business's own site ----------

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&commat;/gi, '@')
    .replace(/&period;/gi, '.')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

/** The words a visitor sees: no scripts, styles, comments or tags. */
function visibleText(html) {
  return decodeEntities(String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Addresses shown on a page: mailto links and visible text, including "name [at] shop [dot] ca" and &#64; forms. */
function extractEmails(html) {
  const found = new Set();
  const add = (raw) => {
    let e = String(raw || '').trim().toLowerCase().replace(/^mailto:/, '').replace(/[.,;:]+$/, '');
    try {
      e = decodeURIComponent(e);
    } catch {
      /* keep as is */
    }
    e = e.split('?')[0];
    if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) return;
    if (NOT_AN_ADDRESS.test(e) || PLACEHOLDER.test(domainOf(e))) return;
    found.add(e);
  };
  for (const m of decodeEntities(String(html || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')).matchAll(/href\s*=\s*["']?\s*mailto:([^"'\s>]+)/gi)) add(m[1]);
  const text = visibleText(html).replace(/\s*[[(]\s*at\s*[\])]\s*/gi, '@').replace(/\s*[[(]\s*dot\s*[\])]\s*/gi, '.');
  for (const m of text.matchAll(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi)) add(m[0]);
  return [...found];
}

/** The trade words a site uses, by distinct word. */
function tradeWords(text, trade) {
  const lower = String(text || '').toLowerCase();
  return (TRADE_WORDS[trade] ?? []).filter((w) => new RegExp(`\\b${w.replace(/ /g, '\\s+')}\\b`).test(lower));
}

/**
 * The one address to use: on the business's own domain first, a free-mail address only when its own page
 * shows it, never someone else's domain. Role addresses (info@, office@) before people's names.
 */
function pickEmail(found, ownHosts) {
  const rank = (e) => {
    const local = e.split('@')[0];
    const i = ROLE_ORDER.indexOf(local);
    return i < 0 ? ROLE_ORDER.length : i;
  };
  const usable = found.filter((f) => !NOT_A_CONTACT.test(f.email.split('@')[0]));
  const own = usable.filter((f) => ownHosts.some((h) => sameDomain(domainOf(f.email), h)));
  const free = usable.filter((f) => FREE_MAIL.has(domainOf(f.email)));
  const pool = own.length ? own : free;
  if (!pool.length) return { reason: found.length ? 'only addresses on another domain, not the business’s own' : 'no published email address on the site' };
  return { pick: [...pool].sort((a, b) => rank(a.email) - rank(b.email) || a.order - b.order)[0] };
}

/** Checks one business on its own site and returns a lead row, or the reason it was turned down. */
async function qualify(c, known, { today, ...opts }) {
  const origin = new URL(c.website).origin;
  const robots = await robotsFor(origin, opts);
  if (!robots.ok) return { reason: 'robots.txt could not be read (server error), so the site was not read' };
  const pages = [];
  let blocked = 0;
  for (const p of PAGES) {
    const url = p ? `${origin}${p}` : c.website;
    if (!robotsAllows(robots.rules, new URL(url).pathname)) {
      blocked++;
      continue;
    }
    const page = await getPage(url, opts);
    if (page.body !== null && /html|text\/plain|^$/i.test(page.type || '')) pages.push(page);
  }
  if (!pages.length) return { reason: blocked === PAGES.length ? 'robots.txt disallows these pages' : 'site did not load' };
  const texts = pages.map((p) => visibleText(p.body));
  if (texts.some((t) => REFUSAL.test(t.toLowerCase()))) return { reason: 'has a "no solicitation" notice' };
  const words = tradeWords(texts.join(' '), c.trade);
  if (words.length < 2) return { reason: `site does not show active ${TRADE_WORK[c.trade]} work` };
  const ownHosts = [...new Set([siteOf(c.website), ...pages.map((p) => siteOf(p.url))].filter(Boolean))];
  const found = pages.flatMap((p, order) => extractEmails(p.body).map((email) => ({ email, url: p.url, order })));
  const { pick, reason } = pickEmail(found, ownHosts);
  if (!pick) return { reason };
  const domain = domainOf(pick.email);
  if (known.emails.has(pick.email)) return { reason: 'address already emailed, queued, suppressed or in the tracker' };
  if ([...known.blockedDomains].some((d) => sameDomain(d, domain))) return { reason: 'domain is suppressed' };
  if (!FREE_MAIL.has(domain) && [...known.domains].some((d) => sameDomain(d, domain))) return { reason: 'already emailed, queued or suppressed (same domain)' };
  const where = c.city ? `${c.city}, ${c.province}` : c.province;
  return {
    row: {
      email: pick.email,
      first_name: '',
      company_name: c.company,
      trade_category: c.trade,
      province: c.province,
      city: c.city,
      website: c.website,
      source: pick.url,
      found_on: today,
      casl_basis: 'published_business_address',
      relevance: `${c.company} does ${TRADE_WORK[c.trade]} work in ${where} (its site lists ${words.slice(0, 3).join(', ')}) and publishes this address for business enquiries`,
      refusal_checked: 'yes',
      status: 'pending',
    },
  };
}

/** Takes candidates a province at a time in turn, so one batch covers every province. */
function roundRobin(candidates) {
  const by = new Map();
  for (const c of candidates) by.set(c.province, [...(by.get(c.province) ?? []), c]);
  const lists = [...by.values()];
  const out = [];
  for (let i = 0; out.length < candidates.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/** The whole run, with every network call and clock injectable for tests. */
async function discover({ provinces = PROVINCES, tables, byHand = new Set(), limit = LIMIT, concurrency = 6, fetchImpl = fetch, wait = sleep, now = Date.now, today = utcToday(), pauseMs, retryMs, onProgress = () => {} }) {
  const known = buildKnown(tables, byHand);
  const { candidates, failed } = await fetchOverpass(provinces.filter((p) => p !== 'QC'), { fetchImpl, wait, pauseMs, retryMs });
  const { fresh, skipped } = preDedupe(candidates, known);
  const opts = { fetchImpl, limit: hostLimiter({ now, wait }), today };
  const queue = roundRobin(fresh);
  const rows = [];
  const results = [...skipped.map((s) => ({ ...s, stage: 'dedupe' }))];
  const seenEmails = new Set();
  const seenDomains = new Set();
  let next = 0;
  const worker = async () => {
    while (rows.length < limit && next < queue.length) {
      const c = queue[next++];
      const { row, reason } = await qualify(c, known, opts);
      if (row) {
        const d = domainOf(row.email);
        if (rows.length >= limit) results.push({ ...c, stage: 'site', reason: 'not needed: the batch was full' });
        else if (seenEmails.has(row.email) || (!FREE_MAIL.has(d) && seenDomains.has(d))) results.push({ ...c, stage: 'site', reason: 'same business as another row in this batch' });
        else {
          seenEmails.add(row.email);
          if (!FREE_MAIL.has(d)) seenDomains.add(d);
          rows.push(row);
          results.push({ ...c, stage: 'site', pass: true, source: row.source });
        }
      } else results.push({ ...c, stage: 'site', reason });
      onProgress(rows.length, next, queue.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  // The importer's own row rules, so nothing reaches review that it would refuse
  const { refused } = checkRows(parseCsv(toCsv(rows)));
  const bad = new Set(refused.map((r) => r.row - 2));
  const kept = rows.filter((_, i) => !bad.has(i));
  return { rows: kept, refused, results, candidates: candidates.length, failedProvinces: failed, notReached: queue.length - Math.min(next, queue.length) };
}

function counts(list) {
  const m = new Map();
  for (const r of list) m.set(r.reason, (m.get(r.reason) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([reason, n]) => `${n} × ${reason}`);
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const out = assertLocal(arg('--out') || DEFAULT_OUT, 'The output file');
  if (fs.existsSync(out)) throw new Error(`${out} already exists, so nothing was overwritten. Pick a new --out name.`);
  const limit = Number(arg('--limit') || LIMIT);
  if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT) throw new Error(`--limit must be 1 to ${LIMIT}`);
  const provinces = (arg('--provinces') || PROVINCES.join(',')).split(',').map((p) => p.trim().toUpperCase()).filter(Boolean);
  const unknown = provinces.filter((p) => !PROVINCES.includes(p));
  if (unknown.length) throw new Error(`Not searched: ${unknown.join(', ')}. Use any of ${PROVINCES.join(', ')} (Quebec is left out until the French copy exists).`);

  // The hand tracker is the only record of people emailed outside this system, so discovery refuses without it
  const tracker = findTracker();
  if (!tracker) throw new Error('The hand tracker was not found, so nothing could be checked against it. Rebuild it first (outreach/rebuild-tracker.cjs).');
  const byHand = handledByHand(tracker);

  let tables;
  const snapshot = arg('--snapshot');
  if (snapshot) tables = readSnapshot(snapshot);
  else {
    loadEnvLocal();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Give --snapshot <file> (from outreach/discovery-snapshot.sql), or set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    tables = await readDatabase(createClient(url, key, { auth: { persistSession: false } }));
  }
  console.log(`Known: ${tables.outreach_leads.length} leads, ${tables.outreach_send_log.length} sends, ${tables.outreach_prospects.length} prospects, ${tables.outreach_suppressions.length} suppressions, ${tables.email_unsubscribes.length} unsubscribes, ${byHand.size} hand-sent or ruled out.`);
  console.log(`Searching OpenStreetMap: ${provinces.join(', ')} (electrical, plumbing, HVAC). Business listings © OpenStreetMap contributors, ODbL.`);

  let last = 0;
  const res = await discover({
    provinces,
    tables,
    byHand,
    limit,
    onProgress: (found, done, total) => {
      if (done - last >= 25 || found >= limit) {
        last = done;
        console.log(`  checked ${done} of ${total} sites, ${found} qualified`);
      }
    },
  });
  if (res.failedProvinces.length) console.log(`Overpass did not answer for: ${res.failedProvinces.join(', ')}`);
  const site = res.results.filter((r) => r.stage === 'site');
  console.log(`\nOpenStreetMap listed ${res.candidates} businesses with a website.`);
  console.log(`Skipped before fetching anything: ${res.results.filter((r) => r.stage === 'dedupe').length}\n  ${counts(res.results.filter((r) => r.stage === 'dedupe')).join('\n  ')}`);
  console.log(`Sites read: ${site.length} (${site.filter((r) => r.pass).length} passed). Not reached because the batch was full: ${res.notReached}.`);
  const failedSites = site.filter((r) => !r.pass);
  if (failedSites.length) console.log(`Turned down:\n  ${counts(failedSites).join('\n  ')}`);
  if (res.refused.length) console.log(`Dropped by the importer's row rules: ${res.refused.length}`);
  if (!res.rows.length) return console.log('No rows qualified, so no file was written.');

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, toCsv(res.rows), { flag: 'wx' });
  console.log(`\n${res.rows.length} lead(s) written to ${out}:`);
  for (const r of res.rows) console.log(`  ${r.company_name} | ${r.trade_category} | ${r.city || '-'} | ${r.province} | ${r.source}`);
  console.log(`\nNothing was imported. Review the list, then preview with  node outreach/import-leads.cjs ${out}`);
}

module.exports = { PROVINCES, USER_AGENT, buildKnown, discover, extractEmails, fetchOverpass, hostLimiter, normalizeWebsite, overpassQuery, parseOverpass, pickEmail, preDedupe, qualify, readSnapshot, robotsAllows, robotsRules, roundRobin, tradeWords, visibleText };

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });

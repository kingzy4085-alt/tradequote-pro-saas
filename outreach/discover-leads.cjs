// Finds Canadian electrical, plumbing, HVAC and carpentry (framing, renovation, finishing) contractors for review. It reads only: nothing is imported.
//   node outreach/discover-leads.cjs --snapshot <file>     (writes C:\ScopeIron-Local\discovered-leads-batch-1.csv)
//   node outreach/discover-leads.cjs --snapshot <file> --out C:\ScopeIron-Local\batch-2.csv --limit 50 --provinces SK,AB --trades carpenter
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
const { SUPPRESSED, allRows, assertLocal, checkRows, findTracker, historyFiles } = require('./import-leads.cjs');
const { NO_HISTORY_FLAG, baseDomain, businessName, canonicalEmail, domainOf, historyError, isFreeMail, readHistory, readText, sameDomain, siteOf } = require('./known-contacts.cjs');
const { isNotOwnSite } = require('./own-site.cjs');
const { decodeEntities, refusesEmail, visibleText } = require('./refusal.cjs');
const { CORE_TRADES, TRADE_WORK, tradeWords, workLabel } = require('./trades.cjs');
const { toCsv } = require('./recover-prospects.cjs');

const USER_AGENT = 'ScopeIronLeadCheck/1.0 (+https://scopeiron.ca; support@scopeiron.ca)';
const ROBOTS_TOKEN = 'scopeironleadcheck';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const PROVINCES = ['BC', 'AB', 'SK', 'MB', 'ON', 'NB', 'NS', 'PE', 'NL'];
// OpenStreetMap has no framing or renovation tag. Those firms are listed as builders or construction companies,
// so they are looked at too, and kept only when their own site names carpentry, framing or renovation work.
const CRAFTS = { electrician: 'electrical', plumber: 'plumbing', hvac: 'hvac', carpenter: 'carpenter', joiner: 'carpenter', builder: 'carpenter' };
const OFFICES = { construction_company: 'carpenter' };
const DEFAULT_OUT = 'C:\\ScopeIron-Local\\discovered-leads-batch-1.csv';
const LIMIT = 100;
const PAGES = ['', '/contact', '/contact-us'];
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 15_000;
const ROLE_ORDER = ['info', 'office', 'admin', 'contact', 'service', 'sales', 'estimating', 'estimates', 'quotes', 'hello', 'mail'];
const NOT_A_CONTACT = /^(no-?reply|do-?not-?reply|postmaster|abuse|privacy|webmaster|careers|jobs|hr|resumes?|hiring|billing|accounts?payable|ap)$/;
const NOT_AN_ADDRESS = /\.(png|jpe?g|gif|svg|webp|ico|css|js)$/i;
const PLACEHOLDER = /(^|\.)(example\.(com|ca|org)|domain\.(com|ca)|email\.(com|ca)|yourdomain\.(com|ca)|sentry\.io|wixpress\.com|sentry-next\.wixpress\.com)$/;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const utcToday = (now = new Date()) => now.toISOString().slice(0, 10);

// ---------- OpenStreetMap ----------

/** One Overpass query per province: tradespeople with a website, for the trades asked for. */
function overpassQuery(province, trades = CORE_TRADES) {
  const tagged = (key, map) => {
    const values = Object.keys(map).filter((v) => trades.includes(map[v]));
    return values.length ? `  nwr(area.p)["${key}"~"^(${values.join('|')})$"][~"^(website|contact:website)$"~"."];\n` : '';
  };
  return `[out:json][timeout:180];
area["ISO3166-2"="CA-${province}"]["admin_level"="4"]->.p;
(
${tagged('craft', CRAFTS)}${tagged('office', OFFICES)});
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
    if (isNotOwnSite(url.hostname)) return null;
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
    const trade = CRAFTS[tags.craft] ?? OFFICES[tags.office];
    const company = String(tags.name || '').trim();
    const stated = String(tags['addr:province'] || tags['addr:state'] || '').trim().toLowerCase();
    if (!trade || !company) continue;
    if (/^(qc|québec|quebec)$/.test(stated) || province === 'QC') continue;
    // Quebec postal codes start with G, H or J
    if (/^[ghj]\d/i.test(String(tags['addr:postcode'] || '').trim())) continue;
    if (tags['disused:craft'] || tags['end_date']) continue;
    const website = normalizeWebsite(tags.website || tags['contact:website']);
    out.push({ osmId: `${el.type}/${el.id}`, company, trade, province, city: String(tags['addr:city'] || '').trim(), website, rawWebsite: tags.website || tags['contact:website'] || '' });
  }
  return out;
}

/** Asks Overpass for each province in turn, with a pause between, and one retry when it is busy. */
async function fetchOverpass(provinces, { trades = CORE_TRADES, fetchImpl = fetch, wait = sleep, pauseMs = 5000, retryMs = 30_000 } = {}) {
  const candidates = [];
  const failed = [];
  for (const [i, province] of provinces.entries()) {
    if (province === 'QC') continue;
    if (i) await wait(pauseMs);
    let res = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetchImpl(OVERPASS_URL, { method: 'POST', headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(overpassQuery(province, trades))}` });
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
    candidates.push(...parseOverpass(await res.json(), province).filter((c) => trades.includes(c.trade)));
  }
  return { candidates, failed };
}

// ---------- What is already known ----------

const TABLES = ['outreach_leads', 'outreach_send_log', 'outreach_prospects', 'outreach_suppressions', 'email_unsubscribes'];

/** Reads a --snapshot file: the supabase CLI's output of discovery-snapshot.sql, or the tables object itself. */
function readSnapshot(file) {
  const text = readText(file);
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
  const emails = new Set([...byHand].map(canonicalEmail));
  for (const t of TABLES) for (const r of tables[t]) if (r.email) emails.add(canonicalEmail(r.email));
  emails.delete('');
  const blockedDomains = new Set(tables.outreach_suppressions.map((r) => lower(r.domain)).filter(Boolean));
  const domains = new Set([...blockedDomains]);
  for (const e of emails) {
    const d = domainOf(e);
    if (d && !isFreeMail(d)) domains.add(baseDomain(d));
  }
  for (const r of tables.outreach_prospects) if (r.email_domain && !isFreeMail(lower(r.email_domain))) domains.add(baseDomain(r.email_domain));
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
  const free = usable.filter((f) => isFreeMail(domainOf(f.email)));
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
  let unread = 0;
  for (const p of PAGES) {
    const url = p ? `${origin}${p}` : c.website;
    if (!robotsAllows(robots.rules, new URL(url).pathname)) {
      blocked++;
      continue;
    }
    const page = await getPage(url, opts);
    if (isNotOwnSite(page.url)) return { reason: 'its website sends visitors to a directory or social page, not its own site' };
    if (page.body !== null && /html|text\/plain|^$/i.test(page.type || '')) pages.push(page);
    else if (page.status !== 404 && page.status !== 410) unread++;
  }
  if (!pages.length) return { reason: blocked === PAGES.length ? 'robots.txt disallows these pages' : 'site did not load' };
  const texts = pages.map((p) => visibleText(p.body));
  if (pages.some((p) => refusesEmail(p.body))) return { reason: 'has a "no solicitation" notice' };
  // Proof needs "no notice was found", which a page that wasn't read can't give, whatever the cause: only a page that doesn't exist (404 or 410) is fine
  if (unread || blocked) return { reason: 'one of its pages could not be read, so a "no solicitation" notice could not be ruled out' };
  const words = tradeWords(texts.join(' '), c.trade);
  if (words.length < 2) return { reason: `site does not show active ${TRADE_WORK[c.trade]} work` };
  const label = workLabel(c.trade, words);
  const ownHosts = [...new Set([siteOf(c.website), ...pages.map((p) => siteOf(p.url))].filter(Boolean))];
  const found = pages.flatMap((p, order) => extractEmails(p.body).map((email) => ({ email, url: p.url, order })));
  const { pick, reason } = pickEmail(found, ownHosts);
  if (!pick) return { reason };
  const domain = domainOf(pick.email);
  if (known.emails.has(canonicalEmail(pick.email))) return { reason: 'address already emailed, queued, suppressed or in the tracker' };
  if ([...known.blockedDomains].some((d) => sameDomain(d, domain))) return { reason: 'domain is suppressed' };
  if (!isFreeMail(domain) && [...known.domains].some((d) => sameDomain(d, domain))) return { reason: 'already emailed, queued or suppressed (same domain)' };
  // A site can move visitors to a new address, so the business is checked again under the one that answered
  if (ownHosts.some((h) => known.sites.has(h) || [...known.domains].some((d) => sameDomain(d, h)))) return { reason: 'already emailed, queued or suppressed (same website)' };
  const where = c.city ? `${c.city}, ${c.province}` : c.province;
  return {
    row: {
      email: pick.email,
      first_name: '',
      company_name: c.company,
      trade_category: c.trade,
      province: c.province,
      city: c.city,
      website: siteOf(pick.url) === siteOf(c.website) ? c.website : `${new URL(pick.url).origin}/`,
      source: pick.url,
      found_on: today,
      casl_basis: 'published_business_address',
      relevance: `${c.company} does ${label} work in ${where} (its site lists ${words.slice(0, 3).join(', ')}) and publishes this address for business enquiries`,
      refusal_checked: 'yes',
      status: 'pending',
    },
  };
}

/** Takes candidates in turn by province and trade, so one batch covers every province and all four trades. */
function roundRobin(candidates) {
  const by = new Map();
  for (const c of candidates) {
    const key = `${c.province}|${c.trade}`;
    by.set(key, [...(by.get(key) ?? []), c]);
  }
  const lists = [...by.values()];
  const out = [];
  for (let i = 0; out.length < candidates.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/** The whole run, with every network call and clock injectable for tests. */
async function discover({ provinces = PROVINCES, trades = CORE_TRADES, tables, byHand = new Set(), limit = LIMIT, concurrency = 6, fetchImpl = fetch, wait = sleep, now = Date.now, today = utcToday(), pauseMs, retryMs, onProgress = () => {} }) {
  const known = buildKnown(tables, byHand);
  const { candidates, failed } = await fetchOverpass(provinces.filter((p) => p !== 'QC'), { trades, fetchImpl, wait, pauseMs, retryMs });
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
        const d = baseDomain(domainOf(row.email));
        const key = canonicalEmail(row.email);
        if (rows.length >= limit) results.push({ ...c, stage: 'site', reason: 'not needed: the batch was full' });
        else if (seenEmails.has(key) || (!isFreeMail(d) && seenDomains.has(d))) results.push({ ...c, stage: 'site', reason: 'same business as another row in this batch' });
        else {
          seenEmails.add(key);
          if (!isFreeMail(d)) seenDomains.add(d);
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

  const trades = (arg('--trades') || CORE_TRADES.join(',')).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const notOurs = trades.filter((t) => !CORE_TRADES.includes(t));
  if (notOurs.length) throw new Error(`Not a trade ScopeIron writes to: ${notOurs.join(', ')}. Use any of ${CORE_TRADES.join(', ')}.`);

  // These files are the only record of people emailed outside this system, so discovery refuses without them, as the import does
  const past = readHistory(historyFiles(findTracker(), SUPPRESSED, process.argv.flatMap((a, i) => (a === '--history' && process.argv[i + 1] ? [process.argv[i + 1]] : []))), { noHistory: process.argv.includes(NO_HISTORY_FLAG) });
  if (past.problems.length) throw new Error(`Nothing was searched: ${historyError(past.problems)}`);
  const byHand = past.emails;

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
  console.log(`Searching OpenStreetMap: ${provinces.join(', ')} (${trades.join(', ')}). Business listings © OpenStreetMap contributors, ODbL.`);

  let last = 0;
  const res = await discover({
    provinces,
    trades,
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

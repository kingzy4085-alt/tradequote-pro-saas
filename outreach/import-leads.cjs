// Loads a lead CSV into outreach_leads. It previews by default; add --write to save.
//   node outreach/import-leads.cjs outreach/my-leads.csv
//   node outreach/import-leads.cjs outreach/my-leads.csv --write
// Prints counts and row numbers only, never addresses.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { loadEnvLocal, parseCsv } = require('../scripts/import-leads-to-supabase.cjs');
const { provinceTimezones } = require('./warmup-schedule.json');

const COLUMNS = ['email', 'first_name', 'company_name', 'trade_category', 'province', 'city', 'website', 'source', 'found_on', 'casl_basis', 'relevance', 'refusal_checked', 'status'];
const CASL_BASES = ['express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address'];
// The same rule as lib/outreach.ts
const RELATIONSHIP_DAYS = 180;
// A published or disclosed address older than this is stale data, not proof: re-check the source first.
const STALE_DAYS = 365;
const TRADES = { electrical: 'electrical', electrician: 'electrical', plumbing: 'plumbing', plumber: 'plumbing', hvac: 'hvac', heating: 'hvac', cooling: 'hvac', carpenter: 'carpenter', carpentry: 'carpenter', general: 'general', 'general contractor': 'general', '': null };
const CHUNK = 100;

/** Splits CSV rows into rows ready for the table and rows refused, each with the reason. Row 1 is the header. */
function checkRows(rows) {
  const leads = [];
  const refused = [];
  const seen = new Set();
  rows.forEach((r, i) => {
    const email = (r.email || '').toLowerCase();
    const province = (r.province || '').toUpperCase();
    const reason =
      r.status !== 'pending' ? 'status is not "pending"'
      : !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(email) ? 'email is not valid'
      : seen.has(email) ? 'email is repeated in this file'
      : province === 'QC' ? 'Quebec is refused until the French copy exists'
      : !Object.hasOwn(provinceTimezones, province) ? 'province is not a two-letter code'
      : !CASL_BASES.includes(r.casl_basis) ? `casl_basis is not one of ${CASL_BASES.join(', ')}`
      : !r.source || r.source.trim().length < 8 ? 'source is empty or too short to be proof'
      : r.casl_basis === 'published_business_address' && !/^https?:\/\//i.test(r.source.trim()) ? 'source must be the page URL where they publish the address'
      : !Object.hasOwn(TRADES, (r.trade_category || '').trim().toLowerCase()) ? 'trade_category is not electrical, plumbing, hvac, carpenter or general'
      : !/^\d{4}-\d{2}-\d{2}$/.test(r.found_on || '') || Number.isNaN(Date.parse(r.found_on)) || Date.parse(r.found_on) > Date.now() ? 'found_on is not a past date like 2027-01-15'
      : r.casl_basis === 'existing_business_relationship' && Date.now() - Date.parse(r.found_on) > RELATIONSHIP_DAYS * 86_400_000 ? `found_on is over ${RELATIONSHIP_DAYS} days ago, too old for an existing business relationship`
      : ['published_business_address', 'disclosed_business_address'].includes(r.casl_basis) && Date.now() - Date.parse(r.found_on) > STALE_DAYS * 86_400_000 ? `found_on is over ${STALE_DAYS} days ago: re-check the source and use today's date`
      : !r.relevance || r.relevance.trim().length < 15 ? 'relevance is too short: say why the email is about their work'
      : (r.refusal_checked || '').toLowerCase() !== 'yes' ? 'refusal_checked is not "yes": look for a "no solicitation" note first'
      : null;
    if (reason) return refused.push({ row: i + 2, reason });
    seen.add(email);
    leads.push({ email, contact_name: r.first_name || null, company_name: r.company_name || null, trade: TRADES[(r.trade_category || '').trim().toLowerCase()] ?? null, ...(r.personalized_line?.trim() ? { personalized_line: r.personalized_line.trim() } : {}), province, city: r.city || null, status: 'pending', consent_basis: r.casl_basis, consent_source: r.source, consent_found_on: r.found_on, relevance_note: r.relevance, refusal_checked: true });
  });
  return { leads, refused };
}

/** The subset of `values` found in a table column. Throws if the table can't be read, so nothing is imported unchecked. */
async function found(supabase, table, column, values, scope) {
  const hits = new Set();
  for (let i = 0; i < values.length; i += CHUNK) {
    let query = supabase.from(table).select(column).in(column, values.slice(i, i + CHUNK));
    if (scope) query = query.eq('scope', scope);
    const { data, error } = await query;
    if (error || !data) throw new Error(`${table} could not be read, so nothing was imported`);
    for (const row of data) hits.add(row[column]);
  }
  return hits;
}

// Free mailboxes are shared by many businesses, so their domain says nothing about who the business is
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.ca', 'outlook.com', 'outlook.ca', 'live.com', 'live.ca', 'msn.com', 'yahoo.com', 'yahoo.ca', 'icloud.com', 'me.com', 'aol.com', 'shaw.ca', 'telus.net', 'sasktel.net', 'mymts.net', 'xplornet.com', 'eastlink.ca', 'bell.net', 'rogers.com']);

// ScopeIron working files stay on this PC, outside OneDrive, so nothing with prospect addresses syncs to the cloud
const LOCAL_DIR = 'C:\\ScopeIron-Local';
const DEFAULT_TRACKER = `${LOCAL_DIR}\\outreach_tracker.csv`;

/** True when a path is inside a OneDrive folder: the OneDrive variables, or any folder named OneDrive or "OneDrive - <org>". */
function insideOneDrive(file, env = process.env) {
  const norm = (p) => String(p).replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  const raw = String(file);
  const target = norm(path.win32.isAbsolute(raw) || path.isAbsolute(raw) ? raw : path.resolve(raw));
  const roots = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter(Boolean).map(norm);
  if (roots.some((root) => target === root || target.startsWith(`${root}\\`))) return true;
  return target.split('\\').some((part) => /^onedrive( - .+)?$/.test(part));
}

/** Refuses a path inside OneDrive unless OUTREACH_ALLOW_ONEDRIVE=1 or --allow-onedrive says to. */
function assertLocal(file, what, env = process.env, argv = process.argv) {
  if (insideOneDrive(file, env) && env.OUTREACH_ALLOW_ONEDRIVE !== '1' && !argv.includes('--allow-onedrive')) {
    throw new Error(`${what} is inside OneDrive (${file}), so it was refused: ScopeIron working files stay in ${LOCAL_DIR}. Use a local path, or add --allow-onedrive (or set OUTREACH_ALLOW_ONEDRIVE=1) to use it anyway.`);
  }
  return file;
}

/**
 * Where the hand tracker is: C:\ScopeIron-Local\outreach_tracker.csv, or OUTREACH_TRACKER_PATH.
 * An override inside OneDrive is refused unless forced.
 */
function trackerCandidates(env = process.env, argv = process.argv) {
  if (env.OUTREACH_TRACKER_PATH) return [assertLocal(env.OUTREACH_TRACKER_PATH, 'OUTREACH_TRACKER_PATH', env, argv)];
  return [DEFAULT_TRACKER];
}

/**
 * Where the old desktop sender kept the tracker. These are never read or written now; finding one there
 * stops --write and the rebuild, so a tracker in OneDrive is moved deliberately rather than ignored.
 */
function legacyTrackers(env = process.env, home = os.homedir()) {
  const desktops = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial, path.join(home, 'OneDrive'), home].filter(Boolean).map((d) => path.join(d, 'Desktop', 'outreach_tracker.csv'));
  return [...new Set(desktops)].filter((file) => fs.existsSync(file));
}

/** The first tracker that exists, or null. */
function findTracker(candidates = trackerCandidates()) {
  return candidates.find((file) => fs.existsSync(file)) ?? null;
}

const SUPPRESSED = process.env.SUPPRESSION_PATH || path.join(__dirname, '..', 'data', 'suppressed_recipients.txt');

/** Addresses already emailed or ruled out by hand, whatever their status there. Most of them are not in the database. */
function handledByHand(tracker = findTracker(), suppressed = SUPPRESSED) {
  const emails = new Set();
  for (const file of [tracker, suppressed]) {
    if (!file || !fs.existsSync(file)) console.warn(`Not found, so it was not checked: ${file ?? `the hand tracker (looked in ${trackerCandidates().join(', ')})`}`);
    else for (const email of fs.readFileSync(file, 'utf8').match(/[^\s@,;"<>]+@[^\s@,;"<>]+/g) ?? []) emails.add(email.toLowerCase());
  }
  return emails;
}

/** Every row of a table, a page at a time. Throws if it can't be read, so nothing is imported unchecked. */
async function allRows(supabase, table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + 999);
    if (error || !data) throw new Error(`${table} could not be read, so nothing was imported`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

const domainOf = (email) => String(email || '').split('@')[1] || '';
const siteOf = (url) => { try { return new URL(String(url || '').trim()).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const businessName = (name) => String(name || '').toLowerCase().replace(/&/g, 'and').replace(/\b(ltd|inc|corp|corporation|limited|co|the)\b/g, '').replace(/[^a-z0-9]/g, '');

/**
 * Drops people who opted out, suppressed addresses and domains, anyone already emailed by hand or in the
 * table, and other addresses at a business that was already emailed or queued (same company domain,
 * name or website). Only the first address per business in the file is kept, so one business gets one sequence.
 */
async function filterLeads(supabase, leads, byHand = new Set()) {
  const emails = leads.map((l) => l.email);
  const unsubscribed = await found(supabase, 'email_unsubscribes', 'email', emails, 'marketing');
  const byEmail = await found(supabase, 'outreach_suppressions', 'email', emails);
  const byDomain = await found(supabase, 'outreach_suppressions', 'domain', [...new Set(emails.map(domainOf))]);
  const queued = await allRows(supabase, 'outreach_leads', 'email, company_name, consent_source');
  const logged = await allRows(supabase, 'outreach_send_log', 'email');
  const known = new Set([...queued, ...logged].map((r) => String(r.email || '').trim().toLowerCase()));
  for (const email of byHand) known.add(email);
  const businessDomains = new Set([...known].map(domainOf).filter((d) => d && !FREE_MAIL.has(d)));
  const businessNames = new Set(queued.map((r) => businessName(r.company_name)).filter((n) => n.length > 3));
  // A business's own website, as the page its address was found on. A host that is the source for
  // several businesses is a directory (an association list, a social site), not one business's site.
  const owners = new Map();
  for (const r of queued) {
    const site = siteOf(r.consent_source);
    const domain = domainOf(String(r.email || '').toLowerCase());
    if (site) owners.set(site, (owners.get(site) ?? new Set()).add(FREE_MAIL.has(domain) ? businessName(r.company_name) || domain : domain));
  }
  const businessSites = new Set([...owners].filter(([, who]) => who.size === 1).map(([site]) => site));

  const optedOut = leads.filter((l) => unsubscribed.has(l.email) || byEmail.has(l.email) || byDomain.has(domainOf(l.email)));
  const notOptedOut = leads.filter((l) => !optedOut.includes(l));
  const fresh = [];
  let knownCount = 0;
  let sameBusiness = 0;
  for (const lead of notOptedOut) {
    if (known.has(lead.email)) { knownCount++; continue; }
    const domain = domainOf(lead.email);
    const name = businessName(lead.company_name);
    const site = siteOf(lead.consent_source);
    if ((!FREE_MAIL.has(domain) && businessDomains.has(domain)) || (name.length > 3 && businessNames.has(name)) || (site && businessSites.has(site))) { sameBusiness++; continue; }
    fresh.push(lead);
    if (!FREE_MAIL.has(domain)) businessDomains.add(domain);
    if (name.length > 3) businessNames.add(name);
  }
  return { fresh, optedOut: optedOut.length, known: knownCount, sameBusiness };
}

/** Refusal reasons with their counts, most common first, for the end-of-run summary. */
function reasonCounts(refused) {
  const counts = new Map();
  for (const r of refused) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => `${count} × ${reason}`);
}

async function main() {
  const write = process.argv.includes('--write');
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) throw new Error('Give the CSV path: node outreach/import-leads.cjs outreach/my-leads.csv');
  if (!fs.existsSync(file)) throw new Error(`The CSV was not found: ${file}`);
  const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!rows.length) throw new Error('The CSV has a header but no rows.');
  const missing = COLUMNS.filter((c) => !(c in rows[0]));
  if (missing.length) throw new Error(`The CSV is missing these columns: ${missing.join(', ')}. Start from outreach/leads-template.csv.`);

  const { leads, refused } = checkRows(rows);
  for (const r of refused) console.log(`Row ${r.row} skipped: ${r.reason}`);
  if (refused.length) console.log(`Refused ${refused.length} of ${rows.length} rows:\n  ${reasonCounts(refused).join('\n  ')}`);
  if (!leads.length) return console.log('No rows to import.');

  // The hand tracker is the only record of people emailed outside this system. Writing without it
  // could email them again, so a real import refuses before it touches the database; a preview only warns.
  const tracker = findTracker();
  if (tracker) console.log(`Hand tracker: ${tracker}`);
  const legacy = tracker ? [] : legacyTrackers();
  if (write && legacy.length) throw new Error(`--write is refused: no tracker at ${trackerCandidates()[0]}, but an old one is at ${legacy.join(', ')}. Move it to ${trackerCandidates()[0]} (nothing was moved or deleted).`);
  if (write && (!tracker || !fs.existsSync(SUPPRESSED))) {
    throw new Error(`--write is refused: the ${tracker ? `suppression file (${SUPPRESSED})` : `hand tracker (looked in ${trackerCandidates().join(', ')})`} was not found. Put it there, or set OUTREACH_TRACKER_PATH / SUPPRESSION_PATH.`);
  }
  const byHand = handledByHand(tracker, SUPPRESSED);
  console.log(`Emailed or ruled out by hand: ${byHand.size} address(es).`);

  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.local');
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const { fresh, optedOut, known, sameBusiness } = await filterLeads(supabase, leads, byHand);
  console.log(`${rows.length} rows: ${fresh.length} new, ${optedOut} opted out or suppressed, ${known} already contacted or in the table, ${sameBusiness} at a business already emailed or queued, ${refused.length} refused.`);
  if (!write) return console.log('Preview only. Nothing was saved. Run again with --write to import the new ones.');
  if (!fresh.length) return console.log('Nothing new to import.');
  // ignoreDuplicates: a lead that is already there keeps its status, so a re-run never emails anyone twice
  const { error } = await supabase.from('outreach_leads').upsert(fresh, { onConflict: 'email', ignoreDuplicates: true });
  if (error) throw new Error(`Import failed, so nothing was saved: ${error.message}`);
  console.log(`Imported ${fresh.length} leads.`);
  // A record of the run, counts only, beside the other automation runs
  const { error: logError } = await supabase.from('automation_runs').insert({ run_date: new Date().toISOString().slice(0, 10), job: 'lead-import', companies_ok: fresh.length, companies_failed: refused.length, summary: { file: path.basename(file), rows: rows.length, imported: fresh.length, optedOut, known, sameBusiness, refused: refused.length } });
  if (logError) console.warn(`The leads were imported, but the run could not be recorded: ${logError.message}`);
}

module.exports = { CASL_BASES, COLUMNS, DEFAULT_TRACKER, FREE_MAIL, LOCAL_DIR, allRows, assertLocal, businessName, checkRows, domainOf, siteOf, filterLeads, handledByHand, insideOneDrive, legacyTrackers, trackerCandidates, findTracker, reasonCounts };

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });

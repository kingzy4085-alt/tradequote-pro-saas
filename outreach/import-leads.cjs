// Loads a lead CSV into outreach_leads. It previews by default; add --write to save.
//   node outreach/import-leads.cjs outreach/my-leads.csv
//   node outreach/import-leads.cjs outreach/my-leads.csv --write
//   Add  --history <file>  (repeatable) for any other record of past sends, such as a recovered provider export.
// Nobody emailed before is imported as new: every row is checked against leads, the send log, opt-outs and
// the send history kept outside the database. If any of those can't be read, --write refuses and names it.
// Prints counts and row numbers only, never addresses.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { loadEnvLocal, parseCsv } = require('../scripts/import-leads-to-supabase.cjs');
const { FREE_MAIL, NO_HISTORY_FLAG, businessName, canonicalEmail, contactIndex, domainOf, historyError, isFreeMail, readHistory, sameDomain, siteOf } = require('./known-contacts.cjs');
const { sharedSources, sourceProblem } = require('./own-site.cjs');
const { normalizeTrade } = require('./trades.cjs');
const { provinceTimezones } = require('./warmup-schedule.json');

const COLUMNS = ['email', 'first_name', 'company_name', 'trade_category', 'province', 'city', 'website', 'source', 'found_on', 'casl_basis', 'relevance', 'refusal_checked', 'status'];
const CASL_BASES = ['express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address'];
// The same rule as lib/outreach.ts
const RELATIONSHIP_DAYS = 180;
// A published or disclosed address older than this is stale data, not proof: re-check the source first.
const STALE_DAYS = 365;

/** Splits CSV rows into rows ready for the table and rows refused, each with the reason. Row 1 is the header. */
function checkRows(rows) {
  const leads = [];
  const refused = [];
  const seen = new Set();
  const rowOf = new Map();
  rows.forEach((r, i) => {
    const email = (r.email || '').toLowerCase();
    const province = (r.province || '').toUpperCase();
    const trade = normalizeTrade(r.trade_category);
    const key = canonicalEmail(email);
    const notTheirSite = sourceProblem({ email, source: r.source, website: r.website, basis: r.casl_basis });
    const reason =
      r.status !== 'pending' ? 'status is not "pending"'
      : !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(email) ? 'email is not valid'
      : seen.has(key) ? 'email is repeated in this file'
      : province === 'QC' ? 'Quebec is refused until the French copy exists'
      : !Object.hasOwn(provinceTimezones, province) ? 'province is not a two-letter code'
      : !CASL_BASES.includes(r.casl_basis) ? `casl_basis is not one of ${CASL_BASES.join(', ')}`
      : !r.source || r.source.trim().length < 8 ? 'source is empty or too short to be proof'
      : r.casl_basis === 'published_business_address' && !/^https?:\/\//i.test(r.source.trim()) ? 'source must be the page URL where they publish the address'
      : notTheirSite ? notTheirSite
      : trade === undefined ? 'trade_category is not electrical, plumbing, hvac, carpenter or general'
      : !/^\d{4}-\d{2}-\d{2}$/.test(r.found_on || '') || Number.isNaN(Date.parse(r.found_on)) || Date.parse(r.found_on) > Date.now() ? 'found_on is not a past date like 2027-01-15'
      : r.casl_basis === 'existing_business_relationship' && Date.now() - Date.parse(r.found_on) > RELATIONSHIP_DAYS * 86_400_000 ? `found_on is over ${RELATIONSHIP_DAYS} days ago, too old for an existing business relationship`
      : ['published_business_address', 'disclosed_business_address'].includes(r.casl_basis) && Date.now() - Date.parse(r.found_on) > STALE_DAYS * 86_400_000 ? `found_on is over ${STALE_DAYS} days ago: re-check the source and use today's date`
      : !r.relevance || r.relevance.trim().length < 15 ? 'relevance is too short: say why the email is about their work'
      : (r.refusal_checked || '').toLowerCase() !== 'yes' ? 'refusal_checked is not "yes": look for a "no solicitation" note first'
      : null;
    if (reason) return refused.push({ row: i + 2, reason });
    rowOf.set(key, i + 2);
    seen.add(key);
    leads.push({ email, contact_name: r.first_name || null, company_name: r.company_name || null, trade, ...(r.personalized_line?.trim() ? { personalized_line: r.personalized_line.trim() } : {}), province, city: r.city || null, status: 'pending', consent_basis: r.casl_basis, consent_source: r.source, consent_found_on: r.found_on, relevance_note: r.relevance, refusal_checked: true });
  });
  const shared = new Set(sharedSources(leads));
  for (const l of shared) refused.push({ row: rowOf.get(canonicalEmail(l.email)), reason: 'source is the same website for several businesses in this file, so it is a list, not their own website' });
  return { leads: leads.filter((l) => !shared.has(l)), refused: refused.sort((a, b) => a.row - b.row) };
}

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
 * Where the old desktop sender kept the tracker. They are never written. With no tracker in the new place, one here
 * stops --write and the rebuild, so it is moved deliberately. With one, historyFiles() reads both.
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

const realPath = (file) => { try { return fs.realpathSync.native(file); } catch { return path.resolve(file); } };

/**
 * The files holding everyone emailed or ruled out outside the database. An old tracker still on a Desktop is
 * read too, even once a new one exists: it may list people the rebuilt one doesn't.
 */
const historyFiles = (tracker = findTracker(), suppressed = SUPPRESSED, extra = [], legacy = legacyTrackers()) => [
  { file: tracker, what: 'the hand tracker', kind: 'tracker', lookedIn: tracker ?? trackerCandidates().join(', ') },
  { file: suppressed, what: 'the suppression file', kind: 'suppressed' },
  ...legacy.filter((file) => !tracker || realPath(file) !== realPath(tracker)).map((file) => ({ file, what: 'an old hand tracker', kind: 'old' })),
  ...extra.map((file) => ({ file, what: 'a --history file', kind: 'history' })),
];

/** Addresses already emailed or ruled out by hand, whatever their status there. It only warns, so it is for previews. */
function handledByHand(tracker = findTracker(), suppressed = SUPPRESSED) {
  const { emails, problems } = readHistory(historyFiles(tracker, suppressed, [], []));
  for (const p of problems) console.warn(`Not checked: ${p}`);
  return emails;
}

/**
 * Every row of a table, a page at a time. Throws if it can't be read, so nothing is imported unchecked.
 * Sorted by every column read, so no row can slip between two pages, and read until a page comes back
 * empty, so a server that caps its pages below 1000 can't end the list early.
 */
async function allRows(supabase, table, columns) {
  const rows = [];
  for (;;) {
    let query = supabase.from(table).select(columns);
    for (const column of columns.split(',')) query = query.order(column.trim());
    const { data, error } = await query.range(rows.length, rows.length + 999);
    if (error || !data) throw new Error(`${table} could not be read, so nothing was imported`);
    if (!data.length) return rows;
    rows.push(...data);
  }
}

/**
 * Drops people who opted out, suppressed addresses and domains, anyone ever emailed (a lead in any status, the
 * send log, or by hand), and other addresses at a business that was already emailed or queued (same company
 * domain, name or website). Addresses are compared in one spelling, so "Info+web@Shop.ca" is info@shop.ca.
 * Only the first address per business in the file is kept, so one business gets one sequence.
 * `reasons` counts what was dropped, without addresses.
 */
async function filterLeads(supabase, leads, byHand = new Set()) {
  const unsubscribes = await allRows(supabase, 'email_unsubscribes', 'email, scope');
  const suppressions = await allRows(supabase, 'outreach_suppressions', 'email, domain');
  const prospects = await allRows(supabase, 'outreach_prospects', 'email, do_not_contact');
  const queued = await allRows(supabase, 'outreach_leads', 'email, company_name, consent_source');
  const logged = await allRows(supabase, 'outreach_send_log', 'email');

  const indexOf = (emails) => { const index = contactIndex(); for (const e of emails) index.add(e); return index; };
  const unsubscribed = indexOf(unsubscribes.filter((r) => r.scope === 'marketing').map((r) => r.email));
  const suppressed = indexOf(suppressions.map((r) => r.email));
  const doNotContact = indexOf(prospects.filter((r) => r.do_not_contact).map((r) => r.email));
  const suppressedDomains = [...new Set(suppressions.map((r) => String(r.domain || '').trim().toLowerCase().replace(/^@/, '')).filter(Boolean))];
  const inTable = indexOf(queued.map((r) => r.email));
  const inLog = indexOf(logged.map((r) => r.email));
  const inHistory = indexOf(byHand);
  const business = indexOf([...queued, ...logged].map((r) => r.email).concat([...byHand]));
  const businessNames = new Set(queued.map((r) => businessName(r.company_name)).filter((n) => n.length > 3));
  // A business's own website, as the page its address was found on. A host that is the source for
  // several businesses is a directory (an association list, a social site), not one business's site.
  const owners = new Map();
  for (const r of queued) {
    const site = siteOf(r.consent_source);
    const domain = domainOf(canonicalEmail(r.email));
    if (site) owners.set(site, (owners.get(site) ?? new Set()).add(isFreeMail(domain) ? businessName(r.company_name) || domain : domain));
  }
  const businessSites = new Set([...owners].filter(([, who]) => who.size === 1).map(([site]) => site));

  const fresh = [];
  const reasons = {};
  const totals = { optedOut: 0, known: 0, sameBusiness: 0 };
  for (const lead of leads) {
    const domain = domainOf(canonicalEmail(lead.email));
    const name = businessName(lead.company_name);
    // Someone who came to us left their address on our site, so their source page isn't their website
    const cameToUs = ['express_consent', 'existing_business_relationship'].includes(lead.consent_basis);
    const site = cameToUs ? '' : siteOf(lead.consent_source);
    const drop =
      unsubscribed.hasEmail(lead.email) ? ['optedOut', 'unsubscribed from marketing email']
      : suppressed.hasEmail(lead.email) ? ['optedOut', 'address is on the suppression list']
      : suppressedDomains.some((d) => sameDomain(d, domain)) ? ['optedOut', 'domain is on the suppression list']
      : doNotContact.hasEmail(lead.email) ? ['optedOut', 'marked do-not-contact in the older prospect list']
      : doNotContact.hasDomain(domain) || doNotContact.hasDomain(site) ? ['optedOut', 'same business as one marked do-not-contact']
      : inTable.hasEmail(lead.email) ? ['known', 'already a lead (any status)']
      : inLog.hasEmail(lead.email) ? ['known', 'already in the send log']
      : inHistory.hasEmail(lead.email) ? ['known', 'already emailed or ruled out by hand (send history files)']
      : business.hasEmail(lead.email) ? ['known', 'same mailbox as another row in this file']
      : business.hasDomain(domain) || business.hasDomain(site) || businessSites.has(domain) ? ['sameBusiness', 'same business: its company domain was already emailed or queued']
      : name.length > 3 && businessNames.has(name) ? ['sameBusiness', 'same business: company name already queued']
      : site && businessSites.has(site) ? ['sameBusiness', 'same business: website already used by a lead']
      : null;
    if (drop) {
      totals[drop[0]]++;
      reasons[drop[1]] = (reasons[drop[1]] ?? 0) + 1;
      continue;
    }
    fresh.push(lead);
    business.add(lead.email);
    if (name.length > 3) businessNames.add(name);
    if (site && lead.consent_basis === 'published_business_address') businessSites.add(site);
  }
  return { fresh, ...totals, reasons };
}

/** Refusal reasons with their counts, most common first, for the end-of-run summary. */
function reasonCounts(refused) {
  const counts = new Map();
  for (const r of refused) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => `${count} × ${reason}`);
}

/** The CSV, any --history files, and whether the operator says no earlier sends exist. An unknown option stops the run. */
function parseArgs(argv) {
  const out = { file: undefined, history: [], noHistory: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--history') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('--history needs a file path after it');
      out.history.push(assertLocal(argv[++i], 'A --history file'));
    } else if (a === NO_HISTORY_FLAG) out.noHistory = true;
    else if (a.startsWith('--')) {
      if (!['--write', '--allow-onedrive'].includes(a)) throw new Error(`Unknown option: ${a}`);
    } else out.file ??= a;
  }
  return out;
}

async function main() {
  const write = process.argv.includes('--write');
  const { file, history, noHistory } = parseArgs(process.argv.slice(2));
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
  const past = readHistory(historyFiles(tracker, SUPPRESSED, history), { noHistory });
  if (write && past.problems.length) throw new Error(`--write is refused: ${historyError(past.problems)}`);
  for (const p of past.problems) console.warn(`Not checked: ${p}. A real import (--write) would be refused.`);
  if (noHistory) console.warn(`${NO_HISTORY_FLAG}: you confirmed nobody was emailed outside this system. Any history file that exists is still checked.`);
  for (const s of past.sources) console.log(`Checked against ${s.what}: ${s.count} address(es).`);
  const byHand = past.emails;

  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.local');
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const { fresh, optedOut, known, sameBusiness, reasons } = await filterLeads(supabase, leads, byHand);
  console.log(`${rows.length} rows: ${fresh.length} new, ${optedOut} opted out or suppressed, ${known} already contacted or in the table, ${sameBusiness} at a business already emailed or queued, ${refused.length} refused.`);
  const dropped = Object.entries(reasons).sort((a, b) => b[1] - a[1]);
  if (dropped.length) console.log(`Left out, by reason:\n  ${dropped.map(([reason, n]) => `${n} × ${reason}`).join('\n  ')}`);
  if (!write) return console.log('Preview only. Nothing was saved. Run again with --write to import the new ones.');
  if (!fresh.length) return console.log('Nothing new to import.');
  // ignoreDuplicates: a lead that is already there keeps its status, so a re-run never emails anyone twice
  const { error } = await supabase.from('outreach_leads').upsert(fresh, { onConflict: 'email', ignoreDuplicates: true });
  if (error) throw new Error(`Import failed, so nothing was saved: ${error.message}`);
  console.log(`Imported ${fresh.length} leads.`);
  // A record of the run, counts only, beside the other automation runs
  const { error: logError } = await supabase.from('automation_runs').insert({ run_date: new Date().toISOString().slice(0, 10), job: 'lead-import', companies_ok: fresh.length, companies_failed: refused.length, summary: { file: path.basename(file), rows: rows.length, imported: fresh.length, optedOut, known, sameBusiness, reasons, refused: refused.length } });
  if (logError) console.warn(`The leads were imported, but the run could not be recorded: ${logError.message}`);
}

module.exports = { CASL_BASES, COLUMNS, DEFAULT_TRACKER, FREE_MAIL, LOCAL_DIR, allRows, assertLocal, businessName, checkRows, domainOf, siteOf, filterLeads, handledByHand, historyFiles, parseArgs, SUPPRESSED, insideOneDrive, legacyTrackers, trackerCandidates, findTracker, reasonCounts };

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });

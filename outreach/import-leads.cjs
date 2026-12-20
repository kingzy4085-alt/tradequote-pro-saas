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

// Where scripts/send-outreach.cjs records the emails it sent by hand
const TRACKER = process.env.OUTREACH_TRACKER_PATH || path.join(os.homedir(), 'Desktop', 'outreach_tracker.csv');
const SUPPRESSED = process.env.SUPPRESSION_PATH || path.join(__dirname, '..', 'data', 'suppressed_recipients.txt');

/** Addresses already emailed or ruled out by hand, whatever their status there. Most of them are not in the database. */
function handledByHand(tracker = TRACKER, suppressed = SUPPRESSED) {
  const emails = new Set();
  for (const file of [tracker, suppressed]) {
    if (!fs.existsSync(file)) console.warn(`Not found, so it was not checked: ${file}`);
    else for (const email of fs.readFileSync(file, 'utf8').match(/[^\s@,;"<>]+@[^\s@,;"<>]+/g) ?? []) emails.add(email.toLowerCase());
  }
  return emails;
}

/** Drops people who opted out, suppressed addresses and domains, and anyone already emailed by hand or in the table. */
async function filterLeads(supabase, leads, byHand = new Set()) {
  const emails = leads.map((l) => l.email);
  const domainOf = (email) => email.split('@')[1];
  const unsubscribed = await found(supabase, 'email_unsubscribes', 'email', emails, 'marketing');
  const byEmail = await found(supabase, 'outreach_suppressions', 'email', emails);
  const byDomain = await found(supabase, 'outreach_suppressions', 'domain', [...new Set(emails.map(domainOf))]);
  const known = await found(supabase, 'outreach_leads', 'email', emails);
  for (const email of byHand) known.add(email);
  const optedOut = leads.filter((l) => unsubscribed.has(l.email) || byEmail.has(l.email) || byDomain.has(domainOf(l.email)));
  const fresh = leads.filter((l) => !optedOut.includes(l) && !known.has(l.email));
  return { fresh, optedOut: optedOut.length, known: leads.length - optedOut.length - fresh.length };
}

async function main() {
  const write = process.argv.includes('--write');
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) throw new Error('Give the CSV path: node outreach/import-leads.cjs outreach/my-leads.csv');
  const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  const missing = COLUMNS.filter((c) => rows[0] && !(c in rows[0]));
  if (missing.length) throw new Error(`The CSV is missing: ${missing.join(', ')}`);

  const { leads, refused } = checkRows(rows);
  for (const r of refused) console.log(`Row ${r.row} skipped: ${r.reason}`);
  if (!leads.length) return console.log('No rows to import.');

  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.local');
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const byHand = handledByHand();
  // The hand tracker is the only record of people emailed outside this system. Writing without it
  // could email them again, so a real import refuses; a preview only warns.
  if (write && (!fs.existsSync(TRACKER) || !fs.existsSync(SUPPRESSED))) {
    throw new Error('The hand tracker or suppression file was not found, so --write is refused. Find them (or set OUTREACH_TRACKER_PATH / SUPPRESSION_PATH) first.');
  }
  const { fresh, optedOut, known } = await filterLeads(supabase, leads, byHand);
  const domains = new Map();
  for (const l of fresh) domains.set(l.email.split('@')[1], (domains.get(l.email.split('@')[1]) ?? 0) + 1);
  const crowded = [...domains.values()].filter((n) => n > 2).length;
  if (crowded) console.log(`Note: ${crowded} domain(s) have over 2 addresses. The sender caps each domain at 2 a day.`);
  console.log(`${rows.length} rows: ${fresh.length} new, ${optedOut} opted out or suppressed, ${known} already contacted or in the table, ${refused.length} refused.`);
  if (!write) return console.log('Preview only. Run again with --write to import the new ones.');
  if (!fresh.length) return;
  // ignoreDuplicates: a lead that is already there keeps its status, so nobody is emailed twice
  const { error } = await supabase.from('outreach_leads').upsert(fresh, { onConflict: 'email', ignoreDuplicates: true });
  if (error) throw new Error(`Import failed: ${error.message}`);
  console.log(`Imported ${fresh.length} leads.`);
}

module.exports = { CASL_BASES, COLUMNS, checkRows, filterLeads, handledByHand };

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });

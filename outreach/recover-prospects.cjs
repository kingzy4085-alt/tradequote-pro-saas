// Turns the older outreach_prospects records into a lead CSV for review. It reads only: nothing is
// imported. Each address is re-checked on its source page today; the CSV then goes through
// outreach/import-leads.cjs (preview first, then --write once approved).
//   node outreach/recover-prospects.cjs                 (writes outreach/recovered-leads.csv, git-ignored)
//   node outreach/recover-prospects.cjs out.csv      (refused inside OneDrive unless --allow-onedrive)
// Prints counts, company names and reasons, never addresses.
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { loadEnvLocal } = require('../scripts/import-leads-to-supabase.cjs');
const { COLUMNS, assertLocal } = require('./import-leads.cjs');

// Only a conspicuously published business address carries over. Anything else needs its own proof.
const BASIS = { implied_conspicuous_publication: 'published_business_address' };
const TRADE_WORK = { electrical: 'electrical', plumbing: 'plumbing', hvac: 'heating and cooling', carpenter: 'carpentry', general: 'renovation and construction' };
const REFUSAL = /no (unsolicited|solicitation|solicitors|commercial (e-?mail|messages))|do not (send|e-?mail)( us)? (unsolicited|solicitations?|marketing|commercial)/;

const pageCandidates = (source) => {
  const urls = [source];
  try { const { origin } = new URL(source); urls.push(`${origin}/`, `${origin}/contact`, `${origin}/contact-us`); } catch {}
  return [...new Set(urls)];
};

/** Fetches a page as lowercase text with common address obfuscation undone, or '' if it can't be read. */
async function fetchPage(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ScopeIron-prospect-check/1.0; +https://scopeiron.ca)' }, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return '';
    return (await res.text()).slice(0, 2_000_000).toLowerCase().replace(/&#0*64;|&commat;|\s*\[at\]\s*|\s*\(at\)\s*/g, '@');
  } catch { return ''; }
}

/** Where the address is published today, or why it can't be used. */
async function recheck(email, source, readPage = fetchPage) {
  let reachable = false;
  for (const url of pageCandidates(source)) {
    const text = await readPage(url);
    if (!text) continue;
    reachable = true;
    if (REFUSAL.test(text)) return { reason: 'the site asks not to be sent unsolicited email' };
    if (text.includes(email)) return { url };
  }
  return { reason: reachable ? 'the address is no longer on its source page' : 'the source page could not be loaded' };
}

/** Lead CSV rows for the prospects that still qualify, and the reason each other one was left out. */
async function recoverRows(prospects, { knownEmails = new Set(), readPage = fetchPage, today = new Date().toISOString().slice(0, 10) } = {}) {
  const rows = [];
  const skipped = [];
  const seen = new Set();
  for (const p of prospects) {
    const email = String(p.email || '').trim().toLowerCase();
    const skip = (reason) => skipped.push({ company: p.company_name || '(no name)', reason });
    if (!email.includes('@')) { skip('no address'); continue; }
    if (knownEmails.has(email) || seen.has(email)) { skip('already a lead or listed twice'); continue; }
    if (p.do_not_contact) { skip('marked do-not-contact'); continue; }
    if (/\b(test|sandbox)\b/i.test(p.evidence_note || '')) { skip('a test record, not a prospect'); continue; }
    if (!BASIS[p.consent_basis]) { skip(`consent basis "${p.consent_basis}" needs its own proof`); continue; }
    if (!/^https?:\/\//i.test(p.source_url || '')) { skip('no source page to re-check'); continue; }
    if (!TRADE_WORK[p.trade]) { skip('trade is not one ScopeIron writes to'); continue; }
    const check = await recheck(email, p.source_url, readPage);
    if (check.reason) { skip(check.reason); continue; }
    seen.add(email);
    const province = String(p.province || '').toUpperCase();
    rows.push({
      email, first_name: '', company_name: p.company_name || '', trade_category: p.trade, province, city: '', website: new URL(check.url).origin,
      source: check.url, found_on: today, casl_basis: BASIS[p.consent_basis],
      relevance: `${p.company_name || 'This business'} does ${TRADE_WORK[p.trade]} work in ${province} and publishes this address for business enquiries`,
      refusal_checked: 'yes', status: 'pending',
    });
  }
  return { rows, skipped };
}

const cell = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const toCsv = (rows) => [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c] ?? '')).join(','))].join('\r\n') + '\r\n';

async function main() {
  const out = assertLocal(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(__dirname, 'recovered-leads.csv'), 'The output file');
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.local');
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data: prospects, error } = await supabase.from('outreach_prospects').select('email, company_name, province, trade, source_url, consent_basis, do_not_contact, evidence_note');
  if (error || !prospects) throw new Error('outreach_prospects could not be read');
  const { data: leads, error: leadError } = await supabase.from('outreach_leads').select('email');
  if (leadError || !leads) throw new Error('outreach_leads could not be read');
  const { rows, skipped } = await recoverRows(prospects, { knownEmails: new Set(leads.map((l) => String(l.email).toLowerCase())) });
  for (const s of skipped) console.log(`Left out ${s.company}: ${s.reason}`);
  for (const r of rows) console.log(`Ready for review: ${r.company_name} (${r.province})`);
  fs.writeFileSync(out, toCsv(rows));
  console.log(`${prospects.length} prospects: ${rows.length} written to ${out}, ${skipped.length} left out. Nothing was imported.`);
  console.log(`Next: review the companies, then preview with  node outreach/import-leads.cjs ${path.relative(process.cwd(), out)}`);
}

module.exports = { REFUSAL, recoverRows, recheck, toCsv };

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

function loadEnvLocal() {
  const envPath = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\r' && next === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++; }
      else if (ch === '\n' || ch === '\r') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }
  if (rows.length === 0) return [];
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).filter(r => r.some(c => c.trim())).map(r => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (r[idx] || '').trim(); });
    return obj;
  });
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
    process.exit(1);
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const root = path.join(__dirname, '..');

  // Load already-tried domains
  const triedDomains = new Set();
  const triedPath = path.join(root, 'contractors emails already tried.txt');
  if (fs.existsSync(triedPath)) {
    fs.readFileSync(triedPath, 'utf8')
      .split(/[,\r\n]+/)
      .map(d => d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
      .filter(Boolean)
      .forEach(d => triedDomains.add(d));
  }

  // Load rejected emails
  const rejectedEmails = new Set();
  const rejectedPath = path.join(root, 'sales', 'rejected-leads.csv');
  if (fs.existsSync(rejectedPath)) {
    for (const r of parseCsv(fs.readFileSync(rejectedPath, 'utf8'))) {
      if (r.Email) rejectedEmails.add(r.Email.toLowerCase());
    }
  }

  // Load personalized lines from prospect-research.csv keyed by lowercase company name
  const researchMap = new Map();
  const researchPath = path.join(root, 'sales', 'prospect-research.csv');
  if (fs.existsSync(researchPath)) {
    for (const r of parseCsv(fs.readFileSync(researchPath, 'utf8'))) {
      if (r.company) researchMap.set(r.company.toLowerCase(), r);
    }
  }

  const leadsMap = new Map();

  // 1. prospects-western-canada.csv
  const wcPath = path.join(root, 'sales', 'prospects-western-canada.csv');
  if (fs.existsSync(wcPath)) {
    for (const r of parseCsv(fs.readFileSync(wcPath, 'utf8'))) {
      const email = (r.email || '').toLowerCase();
      if (!email || !email.includes('@')) continue;
      const domain = email.split('@')[1];
      const research = researchMap.get((r.company || '').toLowerCase());
      const doNotContact = (research && research.do_not_contact === 'yes') || rejectedEmails.has(email);
      const alreadyTried = triedDomains.has(domain) || (r.status && r.status !== 'not contacted');
      leadsMap.set(email, {
        email,
        company_name: r.company || null,
        trade: r.focus || null,
        city: r.city || null,
        province: r.province || 'SK',
        personalized_line: research?.personalized_line || null,
        status: doNotContact ? 'unsubscribed' : alreadyTried ? 'sent' : 'pending',
      });
    }
  }

  // 2. western-canada-batch-2.csv
  const b2Path = path.join(root, 'sales', 'western-canada-batch-2.csv');
  if (fs.existsSync(b2Path)) {
    for (const r of parseCsv(fs.readFileSync(b2Path, 'utf8'))) {
      const email = (r.Email || '').toLowerCase();
      if (!email || !email.includes('@') || leadsMap.has(email)) continue;
      const domain = email.split('@')[1];
      const doNotContact = rejectedEmails.has(email);
      const alreadyTried = triedDomains.has(domain);
      leadsMap.set(email, {
        email,
        company_name: r.ShopName || null,
        trade: r.Trade || null,
        city: r.City || null,
        province: r.Province || 'SK',
        personalized_line: null,
        status: doNotContact ? 'unsubscribed' : alreadyTried ? 'sent' : 'pending',
      });
    }
  }

  const rows = Array.from(leadsMap.values());
  console.log(`Prepared ${rows.length} leads:`, rows.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {}));

  // Adds new leads only. Overwriting would put people already emailed back to 'pending' and email them again.
  const { error } = await supabase.from('outreach_leads').upsert(rows, { onConflict: 'email', ignoreDuplicates: true });
  if (error) {
    console.error('Upsert failed:', error);
    process.exit(1);
  }
  console.log('New leads imported into Supabase outreach_leads. Leads already there were left as they are.');
}

module.exports = { loadEnvLocal, parseCsv };

if (require.main === module) main();

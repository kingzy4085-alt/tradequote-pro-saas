// The outreach folder (templates, lead import, warm-up ramp), the job calculator pages and the credit on client documents.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { generateMetadata as toolMetadata } from '@/app/tools/[id]/page';
import JobCalculatorPage, { generateMetadata, generateStaticParams } from '@/app/free-calculators/[job]/page';
import { metadata as indexMetadata } from '@/app/free-calculators/page';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { metadata as toolsMetadata } from '@/app/tools/page';
import { FOUNDER } from '@/components/marketing/built-by';
import { JOB_TEMPLATES } from '@/components/marketing/job-templates';
import { buildQuote } from '@/components/marketing/quote-math';
import { CALCULATORS } from '@/lib/calc/registry';
import { loadTemplate, renderTemplate } from '@/lib/outreach-email';
import { openProvinces, perRun, warmup } from '@/lib/outreach-schedule';
import { PoweredBy } from '@/lib/print';
import { fakeSupabase } from './helpers/fake-supabase';

const require = createRequire(import.meta.url);
const { COLUMNS, checkRows, filterLeads, handledByHand } = require('../outreach/import-leads.cjs');
const { parseCsv } = require('../scripts/import-leads-to-supabase.cjs');
const read = (file: string) => readFileSync(file, 'utf8');

describe('warm-up ramp', () => {
  const days = (count: number, perDay: number, from = 1) => Array.from({ length: count }, (_, d) => Array(perDay).fill(`2027-01-${String(d + from).padStart(2, '0')}T18:00:00Z`)).flat();
  const now = new Date('2027-02-01T18:00:00Z');

  it('goes 30, 75, 150, then 250 a day for good', () => {
    expect(warmup([], now)).toEqual({ week: 1, cap: 30 });
    expect(warmup(days(6, 30), now)).toEqual({ week: 1, cap: 30 });
    const one = days(7, 30);
    const two = [...one, ...days(7, 75, 8)];
    const three = [...two, ...days(7, 150, 15)];
    expect(warmup(one, now)).toEqual({ week: 2, cap: 75 });
    expect(warmup(two, now)).toEqual({ week: 3, cap: 150 });
    expect(warmup(three, now)).toEqual({ week: 4, cap: 250 });
    expect(warmup([...three, ...days(10, 250, 22)], now)).toEqual({ week: 4, cap: 250 });
    expect([30, 75, 150, 250].map(perRun)).toEqual([3, 6, 11, 18]);
  });

  it('does not move ahead on a trickle, a pause or today', () => {
    expect(warmup(days(20, 2), now).week).toBe(1);
    expect(warmup(days(3, 30), new Date('2027-06-01T18:00:00Z')).week).toBe(1);
    expect(warmup(days(5, 30), new Date('2027-01-05T20:00:00Z')).week).toBe(1);
  });

  it('follows local business hours, with daylight saving', () => {
    // Every province and territory except Quebec, which waits for French outreach copy
    const open = openProvinces(new Date('2026-12-17T18:00:00Z'));
    expect(open).toHaveLength(12);
    expect(open).not.toContain('QC');
    // 2:30 in Saskatchewan all year; in Ontario 3:30 in winter and 4:30 in summer
    expect(openProvinces(new Date('2026-12-17T20:30:00Z'))).toEqual(expect.arrayContaining(['SK', 'ON']));
    const summer = openProvinces(new Date('2026-07-16T20:30:00Z'));
    expect(summer).toContain('SK');
    expect(summer).not.toContain('ON');
    // Every day of the week, by choice: noon on a Sunday in Saskatchewan is open
    expect(openProvinces(new Date('2026-12-20T18:00:00Z'))).toEqual(open);
    // Outside 8 to 4 everywhere: 10 p.m. in Saskatchewan, 11:30 p.m. in Newfoundland
    expect(openProvinces(new Date('2026-12-21T04:00:00Z'))).toEqual([]);
  });
});

describe('email templates', () => {
  const values = { GREETING: 'Hi Sam,', COMPANY_NAME: 'A & B Electric', BUSINESS_ADDRESS: 'PO Box 1', UNSUBSCRIBE_URL: 'https://site.test/u?e=a&t=b', CTA_URL: 'https://scopeiron.ca/free-calculators?utm_source=outreach', JOB: 'a furnace replacement', PRICE: '$299 CAD a month' };

  it.each(['step-1-intro', 'step-1-electrical', 'step-1-plumbing', 'step-1-hvac', 'step-1-carpenter', 'step-2-followup', 'step-3-breakup'] as const)('%s meets the anti-spam rules in text and HTML', (name) => {
    const t = loadTemplate(name);
    for (const body of [t.text, t.html]) {
      expect(body).toContain('{{UNSUBSCRIBE_URL}}');
      expect(body).toContain('{{BUSINESS_ADDRESS}}');
      // One business name in the signature and the sender line; the app keeps its own name, Scope Iron Pro
      expect(body).toMatch(/Kyle(<br>|\n)Scope Iron(<\/p>|\n)/);
      expect(body).toContain('Sent by Scope Iron, {{BUSINESS_ADDRESS}}');
      expect(body).not.toContain('Ingzys');
      // One link to click, and its words say what opens. A bare address in the signature is a second link nobody can track
      expect(body.match(/\{\{CTA_URL\}\}/g)).toHaveLength(1);
      expect(body).not.toMatch(/https?:\/\/(www\.)?scopeiron\.ca|>scopeiron\.ca</);
      expect(body.replaceAll('{{JOB}}', values.JOB)).toMatch(/(Price|Open) [a-z0-9 ]+(: \{\{CTA_URL\}\}|<\/a>)/i);
      // Contact details beside the mailing address: the public inbox, never a personal one
      expect(body).toContain('{{BUSINESS_ADDRESS}}, support@scopeiron.ca');
      expect(body).not.toMatch(/\b(book|schedule|hop on|jump on|quick) (a |an )?(call|demo|meeting)\b|act now|limited time|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b[A-Z]\d[A-Z] ?\d[A-Z]\d\b/i);
    }
    // The same words in both versions
    const words = (s: string) => s.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/:? ?\{\{CTA_URL\}\}/g, ' ').split(/\s+/).filter((w) => /^[A-Za-z]{4,}/.test(w));
    const said = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/: \{\{(CTA|UNSUBSCRIBE)_URL\}\}/g, '').match(/[\w$'{}@]+/g);
    expect(said(t.html)).toEqual(said(t.text));
    expect(t.html.match(/href="[^"]*"/g)).toEqual(['href="{{CTA_URL}}"', 'href="{{UNSUBSCRIBE_URL}}"']);
    expect(t.html.match(/\{\{BUSINESS_ADDRESS\}\}/g)).toHaveLength(1);
    expect(new Set(words(t.html))).toEqual(new Set(words(t.text).filter((w) => w !== 'Unsubscribe:').concat('Unsubscribe')));
    const out = renderTemplate(t, values);
    expect(out.html).toContain('href="https://site.test/u?e=a&amp;t=b"');
    expect(out.text).toContain('https://site.test/u?e=a&t=b');
    expect(`${out.subject}${out.text}${out.html}`).not.toContain('{{');
  });

  it('the electrical email gives the same trade as the website', () => {
    expect(FOUNDER.role).toMatch(/^Electrician\b/);
    const t = loadTemplate('step-1-electrical');
    for (const body of [t.text, t.html]) expect(body).toContain("I'm Kyle, an electrician in Saskatchewan.");
  });

  it.each(['step-1-intro', 'step-1-electrical', 'step-1-plumbing', 'step-1-hvac', 'step-1-carpenter'] as const)('%s asks one question, before the link', (name) => {
    const t = loadTemplate(name);
    for (const body of [t.text, t.html]) {
      const words = body.replace(/\{\{\w+\}\}/g, (key) => (key === '{{CTA_URL}}' ? 'LINK' : 'x'));
      expect(words.match(/\?/g)).toHaveLength(1);
      expect(words.indexOf('?')).toBeLessThan(words.indexOf('LINK'));
    }
  });

  it('does not fill placeholders inside lead details, or send with a blank address', () => {
    const t = loadTemplate('step-1-intro');
    expect(renderTemplate(t, { ...values, GREETING: 'Hi {{BUSINESS_ADDRESS}}' }).text).toContain('Hi {{BUSINESS_ADDRESS}}');
    expect(renderTemplate(t, { ...values, COMPANY_NAME: 'A\r\nBcc: x@y.ca' }).subject).not.toMatch(/[\r\n]/);
    expect(() => renderTemplate(t, { ...values, BUSINESS_ADDRESS: ' ' })).toThrow(/BUSINESS_ADDRESS/);
  });
});

describe('lead import', () => {
  const row = (extra = {}) => ({ email: 'Info@Shop.ca', first_name: '', company_name: 'Shop', trade_category: 'electrical', province: 'sk', city: 'Regina', website: '', source: 'https://shop.ca', found_on: '2026-12-01', casl_basis: 'published_business_address', relevance: 'They quote service upgrades', refusal_checked: 'yes', status: 'pending', ...extra });

  it('the template has the agreed columns, and its examples never import', () => {
    const csv = read('outreach/leads-template.csv');
    expect(csv.split(/\r?\n/)[0]).toBe('email,first_name,company_name,trade_category,province,city,website,source,found_on,casl_basis,relevance,refusal_checked,status');
    const rows = parseCsv(csv);
    expect(Object.keys(rows[0])).toEqual(COLUMNS);
    expect(rows.map((r: { province: string }) => r.province)).toEqual(['SK', 'AB']);
    expect(checkRows(rows).leads).toEqual([]);
    // Set to pending, they would pass every other check
    expect(checkRows(rows.map((r: object) => ({ ...r, status: 'pending' }))).refused).toEqual([]);
  });

  it('refuses a row with no consent basis, source, province or valid email, and repeats', () => {
    const { leads, refused } = checkRows([row(), row(), row({ email: 'nope' }), row({ email: 'b@c.ca', casl_basis: '' }), row({ email: 'b@c.ca', source: '' }), row({ email: 'b@c.ca', province: 'Ontario' }), row({ email: 'b@c.ca', province: 'constructor' }), row({ email: 'b@c.ca', found_on: '' }), row({ email: 'b@c.ca', found_on: '2999-01-01' }), row({ email: 'b@c.ca', relevance: '' }), row({ email: 'b@c.ca', refusal_checked: 'no' })]);
    expect(leads).toEqual([{ email: 'info@shop.ca', contact_name: null, company_name: 'Shop', trade: 'electrical', province: 'SK', city: 'Regina', status: 'pending', consent_basis: 'published_business_address', consent_source: 'https://shop.ca', consent_found_on: '2026-12-01', relevance_note: 'They quote service upgrades', refusal_checked: true }]);
    expect(refused.map((r: { row: number }) => r.row)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(JSON.stringify(refused)).not.toContain('@');
    expect(checkRows([row({ casl_basis: 'existing_business_relationship', found_on: '2025-01-01' })]).refused[0].reason).toMatch(/too old/);
  });

  const leads = ['new@a.ca', 'out@b.ca', 'trial-only@c.ca', 'sup@d.ca', 'any@blocked.ca', 'known@e.ca'].map((email) => ({ email }));
  const tables = () => ({
    email_unsubscribes: [{ email: 'out@b.ca', scope: 'marketing' }, { email: 'trial-only@c.ca', scope: 'trial' }],
    outreach_suppressions: [{ email: 'sup@d.ca', domain: null }, { email: null, domain: 'blocked.ca' }],
    outreach_leads: [{ email: 'known@e.ca' }],
  });

  it('drops marketing opt-outs, suppressed addresses and domains, and known leads', async () => {
    const result = await filterLeads(fakeSupabase(tables()), leads);
    expect(result).toEqual({ fresh: [{ email: 'new@a.ca' }, { email: 'trial-only@c.ca' }], optedOut: 3, known: 1, sameBusiness: 0, reasons: { 'unsubscribed from marketing email': 1, 'address is on the suppression list': 1, 'domain is on the suppression list': 1, 'already a lead (any status)': 1 } });
  });

  it('drops people emailed by hand, who may not be in the database', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'leads-'));
    const tracker = path.join(dir, 'tracker.csv');
    const suppressed = path.join(dir, 'suppressed.txt');
    writeFileSync(tracker, 'Timestamp,Name,Email,Status\r\n2026-12-01,"A, B",New@a.ca,Sent\r\n');
    writeFileSync(suppressed, '# note\ntrial-only@c.ca\n');
    const byHand = handledByHand(tracker, suppressed);
    rmSync(dir, { recursive: true });
    expect([...byHand]).toEqual(['new@a.ca', 'trial-only@c.ca']);
    expect(await filterLeads(fakeSupabase(tables()), leads, byHand)).toMatchObject({ fresh: [], optedOut: 3, known: 3, sameBusiness: 0 });
  });

  it('imports nothing if a list cannot be read', async () => {
    for (const table of ['email_unsubscribes', 'outreach_suppressions', 'outreach_prospects', 'outreach_leads', 'outreach_send_log']) {
      await expect(filterLeads(fakeSupabase(tables(), { failOn: (c) => (c.table === table ? { message: 'down' } : null) }), leads)).rejects.toThrow(table);
    }
  });

  it('the README offers no way in that skips the check against past sends', () => {
    // The old SQL and n8n route could not see who was emailed by hand
    expect(read('outreach/README.md')).not.toMatch(/insert into public\.outreach_leads/i);
    expect(read('scripts/import-leads-to-supabase.cjs')).not.toMatch(/upsert|createClient/);
  });

  it('git keeps real lead lists out of the public repository', () => {
    const ignored = (file: string) => { try { execFileSync('git', ['check-ignore', '-q', file]); return true; } catch { return false; } };
    expect(ignored('outreach/my-leads.csv')).toBe(true);
    expect(ignored('outreach/leads-template.csv')).toBe(false);
  });
});

describe('job calculator pages', () => {
  it('every public calculator page has its own title and description', async () => {
    const metas = [toolsMetadata, indexMetadata, ...(await Promise.all(generateStaticParams().map((p) => generateMetadata({ params: Promise.resolve(p) })))), ...(await Promise.all(CALCULATORS.map((c) => toolMetadata({ params: Promise.resolve({ id: c.id }) }))))];
    expect(new Set(metas.map((m) => m.title)).size).toBe(metas.length);
    expect(new Set(metas.map((m) => m.description)).size).toBe(metas.length);
  });

  it('cover the eight jobs with checked prices, for Canada, at lengths search results show in full', () => {
    expect(JOB_PAGES.map((j) => j.slug)).toEqual(['200a-service-upgrade', 'ev-charger-installation', 'panel-change', 'pot-light-retrofit', 'furnace-replacement', 'heat-pump-installation', 'water-heater-replacement', 'basement-finishing']);
    for (const j of JOB_PAGES) {
      expect(JOB_TEMPLATES.map((t) => t.id)).toContain(j.templateId);
      expect(j.title).toMatch(/Canada/);
      expect(j.title.length).toBeLessThanOrEqual(60);
      expect(j.description).toMatch(/Canadian (electrical contractors|electricians|plumbers|HVAC contractors|contractors)/);
      expect(j.description.length, j.slug).toBeLessThanOrEqual(180);
      for (const id of j.related) expect(CALCULATORS.map((c) => c.id), id).toContain(id);
    }
  });

  it('charge Manitoba RST on the whole price of electrical work, but not on a basement finish', () => {
    const tax = (templateId: string) => buildQuote({ templateId, region: 'MB', markupPct: 15 });
    for (const j of JOB_PAGES.slice(0, 4)) expect(tax(j.templateId), j.slug).toMatchObject({ taxPct: 12, taxNote: undefined });
    expect(tax('basement-finish').taxPct).toBe(5);
    expect(buildQuote({ templateId: 'panel-change', region: 'BC', markupPct: 15 }).taxNote).toMatch(/already include/);
  });

  it('sizes an 800 sq ft basement as a basement, not as an 800 m2 house', async () => {
    const quote = buildQuote({ templateId: 'basement-finish', region: 'SK', markupPct: 20, size: 800 });
    const electrical = quote.parts.find((p) => p.label === 'Electrical')!;
    expect(Object.fromEntries(electrical.lines.map((l) => [l.code, l.quantity]))).toEqual({
      'NMD90-14-2': 240, 'BOX-DEVICE': 24, 'REC-15A-TR': 16, 'SW-SP': 4, 'POT-4IN': 16, PLATE: 20, 'BKR-AFCI-15A': 3, 'SMOKE-CO-AC': 1,
    });
    // It was $39,234 with tax when the wiring calculator read square feet as square metres
    expect(quote.totals.total).toBeGreaterThan(27000);
    expect(quote.totals.total).toBeLessThan(30000);
    expect(renderToStaticMarkup(await JobCalculatorPage({ params: Promise.resolve({ job: 'basement-finishing' }) }))).not.toContain('Sized by the');
  });

  it('never feeds square feet to a calculator that wants metres', () => {
    for (const t of JOB_TEMPLATES) for (const p of t.parts) {
      if (!p.calc) continue;
      const f = CALCULATORS.find((c) => c.id === p.calc!.id)!.fields.find((x) => x.key === p.calc!.scaleKey)!;
      expect(`${f.label} ${f.unit ?? ''}`, `${t.id} ${p.label}`).toContain(t.scale.unit);
    }
  });

  it('show real engine prices for all 13 provinces and territories', async () => {
    for (const { slug } of JOB_PAGES) {
      const html = renderToStaticMarkup(await JobCalculatorPage({ params: Promise.resolve({ job: slug }) }));
      expect(html.match(/<th scope="row"/g)).toHaveLength(13);
      expect(html).not.toMatch(/NaN|undefined|\$0</);
      expect(html).not.toContain('role="radiogroup"');
    }
  });
});

it('estimates and proposals carry a small credit that does not leak the client link', () => {
  const html = renderToStaticMarkup(PoweredBy());
  expect(html).toContain('Powered by Scope Iron Pro');
  expect(html).toMatch(/href="https:\/\/scopeiron\.ca"[^>]*rel="noopener noreferrer"/);
  for (const page of ['app/portal/[token]', 'app/print/proposal/[id]', 'app/print/estimate/[id]']) expect(read(`${page}/page.tsx`)).toContain('<PoweredBy />');
});

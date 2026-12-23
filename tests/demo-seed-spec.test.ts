// Guard for docs/demo-seed-spec.md, the downstream demo-seed extension spec.
// Spec only: this pack builds no seed code and runs no seed. The guard pins
// the Lane BD (PR #142) figures, the seed graph and its table/field names,
// and the idempotency / labelling / tenant / signed-record / wipe rules, so
// the implementer cannot quietly drift from the spec. The do-not-claim block
// lists the banned phrases, so it is stripped before the banned-claim scan.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/demo-seed-spec.md', 'utf8');
const publishable = doc.replace(
  /<!-- guard:do-not-claim:start -->[\s\S]*?<!-- guard:do-not-claim:end -->/,
  '',
);

const cents = (x: number) => Math.round(x * 100) / 100;
const money = (x: number) =>
  `$${x.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

describe('demo seed spec: fixed facts', () => {
  it('states the exact offer, trades, region, and public contact', () => {
    for (const text of [
      '$299 CAD/month for the whole crew',
      '7-day trial, no credit card',
      'electrical, plumbing, HVAC, and general carpenter',
      'Saskatchewan/Alberta first',
      'support@scopeiron.ca',
      'https://scopeiron.ca',
      'faceless, asynchronous, self-serve',
      'dated reference prices',
      '2026-11',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('the only subscription price is $299, with no tax qualifier on it', () => {
    const monthly = [...publishable.matchAll(/\$(\d[\d,]*(?:\.\d{2})?)\s*(?:CAD)?\s*\/\s*month/g)].map(
      (m) => m[1],
    );
    expect(monthly.length).toBeGreaterThan(0);
    expect(new Set(monthly)).toEqual(new Set(['299']));
    expect(publishable).not.toMatch(
      /\$299[^\n]{0,40}(plus tax|tax included|\+ ?GST|\+ ?PST)/i,
    );
    expect(doc).toContain('not Scope Iron Pro');
  });

  it('the only email anywhere is the public support address, and there is no phone number', () => {
    const emails = publishable.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    expect(new Set(emails)).toEqual(new Set(['support@scopeiron.ca']));
    expect(publishable).not.toMatch(/\b(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/);
  });

  it('is a spec only: no seed code, no seed run, no data created', () => {
    for (const text of [
      'specification only',
      'creates no data, runs no seed',
      'nothing here is implemented yet',
      'PR #142',
      'PR #98',
      'docs/demo-story.md',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});

describe('demo seed spec: pinned figures reconcile', () => {
  // Lane BD thread, recomputed here; every figure must appear in the spec.
  const material = 1068.73;
  const hours = 8.58;
  const rate = 109;
  const labour = cents(hours * rate);
  const beforeTax = cents(cents(material + labour) * 1.2);
  const proposalTotal = cents(beforeTax * 1.11);
  const coBeforeTax = cents(cents(180 + cents(2 * rate)) * 1.2);
  const coTotal = cents(coBeforeTax * 1.11);
  const revisedBeforeTax = cents(beforeTax + coBeforeTax);
  const revisedTotal = cents(revisedBeforeTax + cents(beforeTax * 0.11) + cents(coBeforeTax * 0.11));
  const draw = cents(revisedBeforeTax * 0.5);
  const holdback = cents(draw * 0.1);
  const drawTax = cents(draw * 0.11);
  const invoiceDue = cents(draw + drawTax - holdback);
  const actualLabour = cents(9.5 * 44.03);
  const actualCost = cents(1150 + actualLabour);
  const margin = cents(revisedBeforeTax - actualCost);
  const marginPct = Math.round((margin / revisedBeforeTax) * 10000) / 100;

  it('estimate, proposal, change order, and revised contract match BD', () => {
    expect(labour).toBe(935.22);
    expect(beforeTax).toBe(2404.74);
    expect(proposalTotal).toBe(2669.26);
    expect(coBeforeTax).toBe(477.6);
    expect(coTotal).toBe(530.14);
    expect(revisedBeforeTax).toBe(2882.34);
    expect(revisedTotal).toBe(3199.4);
    for (const x of [material, beforeTax, proposalTotal, coBeforeTax, coTotal, revisedBeforeTax, revisedTotal]) {
      expect(doc, money(x)).toContain(money(x));
    }
    expect(doc).toContain('8.58 h');
    expect(doc).toContain('24 circuits');
    expect(doc).toContain('20% markup');
  });

  it('draw, holdback, invoice, and job-costing margin match BD', () => {
    expect(draw).toBe(1441.17);
    expect(holdback).toBe(144.12);
    expect(drawTax).toBe(158.53);
    expect(invoiceDue).toBe(1455.58);
    expect(actualLabour).toBe(418.29);
    expect(actualCost).toBe(1568.29);
    expect(margin).toBe(1314.05);
    expect(marginPct).toBe(45.59);
    for (const x of [draw, holdback, drawTax, invoiceDue, actualLabour, actualCost, margin]) {
      expect(doc, money(x)).toContain(money(x));
    }
    expect(doc).toContain('45.59%');
    expect(doc).toContain('9.50 h');
    expect(doc).toMatch(/must not\s+call it profit/);
  });
});

describe('demo seed spec: seed graph and code citations', () => {
  it('names every table in dependency order with registry fields', () => {
    const tables = [
      '`crm`',
      '`employees`',
      '`estimates`',
      '`proposals`',
      '`proposal_shares`',
      '`projects`',
      '`change_orders`',
      '`progress_billing`',
      '`invoices`',
      '`receivables`',
      '`timecards`',
      '`tailgate_logs`',
      '`job_costing`',
    ];
    let last = -1;
    for (const table of tables) {
      const at = doc.indexOf(table);
      expect(at, table).toBeGreaterThan(last);
      last = at;
    }
    // Cited in prose before the graph table, so presence only, not order.
    expect(doc).toContain('`estimate_items`');
    expect(doc).toContain('`job_cost_entries`');
    for (const field of [
      'client_name',
      'hourly_cost',
      'labour_rate',
      'markup_percentage',
      'tax_percentage',
      'estimate_id',
      'proposal_id',
      'contract_value',
      'material_cost',
      'labour_hours',
      'markup_pct',
      'amount_billed',
      'holdback_percent',
      'holdback_pct',
      'invoice_id',
      'employee_id',
      'work_date',
      'regular_hours',
      'signatures',
      'category',
      'margin_pct',
    ]) {
      expect(doc, field).toContain(field);
    }
  });

  it('cites the code the shapes come from and flags unverified semantics', () => {
    for (const text of [
      'lib/starter-estimate.ts',
      'lib/first-win.ts',
      'SAMPLE_PREFIX',
      'lib/modules.ts',
      'lib/records.ts',
      'lib/timecards.ts',
      'lib/billing-math.ts',
      'lib/job-cost.ts',
      'lib/roles.ts',
      'recalc_job_cost',
      'systemStatuses',
      'deleteBlock',
      'acb856d',
    ]) {
      expect(doc, text).toContain(text);
    }
    // Contract-value tax semantics and the margin formula are verify-first,
    // never asserted from memory.
    expect(doc).toContain('must verify from the migrations');
    expect(doc).toContain('never adjust a');
  });
});

describe('demo seed spec: idempotency, labelling, tenant, signed, wipe rules', () => {
  it('pins deterministic lookup, zero-duplicate re-run, and resume', () => {
    for (const text of [
      'Deterministic lookup',
      'company_id, table, exact Sample title',
      'Re-run creates zero duplicates',
      'Partial-failure resume',
      'resumes at the first',
      'never silently corrected',
      'per-company lock',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('pins Sample labelling and the fictional client only', () => {
    for (const text of [
      'Sample: Panel change',
      'Sample: add two circuits',
      'Sample Client',
      'Demo Tech',
      'Prairie Current Electric',
      'contact fields stay empty',
      'fictional demo data',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('pins tenant isolation, owner/admin gate, and company-name echo', () => {
    for (const text of [
      'Seed only into the requesting company',
      'owner/admin only',
      "Never Kyle's production company by default",
      'echoing the',
      'exact company name',
      'no background, cron, signup-hook',
      'Kyle approves that',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('requires the legitimate signing flow, never direct status', () => {
    for (const text of [
      'legitimate flow, never direct status',
      'not by writing `status` directly',
      'synthetic mark',
      'No email is sent at any step',
      'share-link tokens',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('pins delete-only-sample reset and the proof-data wipe rule', () => {
    for (const text of [
      'delete-only-sample',
      'reverse dependency order',
      'scoped cleanup path',
      'not a general delete bypass',
      'counts deleted per',
      'wiped after final signed-in proof',
      'before any outreach seed',
      'Reseed = reset, then seed',
    ]) {
      expect(doc, text).toContain(text);
    }
  });

  it('covers empty vs existing data, audit entry, and failure modes', () => {
    for (const text of [
      'Empty company',
      'Existing real data',
      'exact-title collision',
      'one audit entry',
      'append-only table',
      'fail closed',
      'zero writes',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});

describe('demo seed spec: acceptance and rollout', () => {
  it('maps signed-in proof S01-S10 to the seeded figures', () => {
    for (let i = 1; i <= 10; i++) {
      const id = `S${String(i).padStart(2, '0')}`;
      expect(doc, id).toContain(id);
    }
    for (const text of [
      'no\n hand-created record',
      'off by a',
      'dedicated demo company',
      'production deploy on scopeiron.ca',
      'preview success is only',
    ]) {
      expect(doc.replace(/\s+/g, ' '), text).toContain(text.replace(/\s+/g, ' '));
    }
  });
});

describe('demo seed spec: banned claims absent outside the do-not-claim block', () => {
  it('has no guarantees, superlatives, invented proof, or call/demo funnel', () => {
    for (const banned of [
      /guarantee/i,
      /#1\b/,
      /\bbest\b/i,
      /\bfastest\b/i,
      /\bcheapest\b/i,
      /trusted by/i,
      /testimonial/i,
      /book a (demo|call)/i,
      /schedule a call/i,
      /talk to sales/i,
      /plus tax/i,
      /tax included/i,
      /founding (price|pricing|member)/i,
      /limited[- ]time/i,
      /increase profit/i,
      /save \d+ hours/i,
    ]) {
      expect(publishable, String(banned)).not.toMatch(banned);
    }
  });

  it('names no trades beyond the four core trades', () => {
    for (const banned of [
      /\broofing\b/i,
      /\blandscaping\b/i,
      /\bpainting contractors?\b/i,
      /\bdrywall contractors?\b/i,
      /\bconcrete contractors?\b/i,
    ]) {
      expect(publishable, String(banned)).not.toMatch(banned);
    }
  });
});

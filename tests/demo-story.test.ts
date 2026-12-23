// Guard for docs/demo-story.md, the canonical fictional demo story.
// Docs only: this pack creates no data and authorizes no post. The guard pins
// the numeric thread so screenshots/proof batches cannot drift from the doc,
// and keeps copy inside the fixed facts. The do-not-claim block lists the
// banned phrases, so it is stripped before the banned-claim scan.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync('docs/demo-story.md', 'utf8');
const publishable = doc.replace(
  /<!-- guard:do-not-claim:start -->[\s\S]*?<!-- guard:do-not-claim:end -->/,
  '',
);

const cents = (x: number) => Math.round(x * 100) / 100;

describe('demo story: fixed facts', () => {
  it('states the exact offer, trades, region, and public contact', () => {
    for (const text of [
      '$299 CAD/month for the whole crew',
      '7-day trial, no credit card',
      'electrical, plumbing, HVAC, and general carpenter',
      'Saskatchewan/Alberta first',
      'support@scopeiron.ca',
      'https://scopeiron.ca',
      'faceless, asynchronous, self-serve',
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
    // Contractor quote taxes are distinguished from the subscription.
    expect(doc).toContain("not Scope Iron Pro");
    expect(doc).toContain('5% GST + 6% PST');
  });

  it('the only email anywhere is the public support address, and there is no phone number', () => {
    const emails = publishable.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    expect(new Set(emails)).toEqual(new Set(['support@scopeiron.ca']));
    expect(publishable).not.toMatch(/\b(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/);
  });

  it('labels the company, client, and records as fictional demo/sample data', () => {
    for (const text of [
      'fictional demo company',
      'Prairie Current Electric',
      'Sample Client',
      'Sample: Panel change',
      'dated reference prices',
      '2026-11',
      "Kyle's exact approval",
    ]) {
      expect(doc, text).toContain(text);
    }
    expect(doc).toMatch(/not a real business, not a customer/);
  });

  it('cites the code the starting numbers come from and flags the gaps', () => {
    for (const text of [
      'lib/starter-estimate.ts',
      'components/marketing/job-templates.ts',
      'lib/costbook/catalog-electrical.ts',
      'lib/costbook/tax.ts',
      'lib/billing-math.ts',
      'PR #98',
      'PR #139',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});

describe('demo story: numeric thread reconciles', () => {
  // Pinned inputs from the doc; every derived figure is recomputed here and
  // must appear in the doc, so editing a number without the arithmetic fails.
  const lines: [qty: number, reference: number, hoursPerUnit: number][] = [
    [1, 339.0, 5.5],
    [11, 14.97, 0.1],
    [5, 14.75, 0.1],
    [4, 90.57, 0.15],
    [1, 32.95, 0.15],
    [1, 32.95, 0.15],
    [4, 5.97, 0.025],
    [3, 4.91, 0.02],
    [6, 0.59, 0.07],
  ];
  const material = cents(
    lines.reduce((s, [qty, ref]) => s + cents(qty * cents(ref * 1.02)), 0),
  );
  const hours = cents(lines.reduce((s, [qty, , h]) => s + qty * h, 0));
  const rate = 109;
  const labour = cents(hours * rate);
  const subtotal = cents(material + labour);
  const markup = cents(subtotal * 0.2);
  const beforeTax = cents(subtotal + markup);
  const tax = cents(beforeTax * 0.11);
  const proposalTotal = cents(beforeTax + tax);

  const coBeforeTax = cents(cents(180 + cents(2 * rate)) * 1.2);
  const coTax = cents(coBeforeTax * 0.11);
  const coTotal = cents(coBeforeTax + coTax);

  const revisedBeforeTax = cents(beforeTax + coBeforeTax);
  const revisedTax = cents(tax + coTax);
  const revisedTotal = cents(revisedBeforeTax + revisedTax);

  const draw = cents(revisedBeforeTax * 0.5);
  const holdback = cents(draw * 0.1);
  const drawTax = cents(draw * 0.11);
  const invoiceDue = cents(draw + drawTax - holdback);

  const actualLabour = cents(9.5 * 44.03);
  const actualCost = cents(1150 + actualLabour);
  const margin = cents(revisedBeforeTax - actualCost);
  const marginPct = Math.round((margin / revisedBeforeTax) * 10000) / 100;

  const money = (x: number) =>
    `$${x.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  it('takeoff lines price to the pinned material and hours', () => {
    expect(material).toBe(1068.73);
    expect(hours).toBe(8.58);
    for (const [qty, ref] of lines) {
      expect(doc, `unit for ${ref}`).toContain(money(cents(ref * 1.02)));
      expect(doc, `line for ${ref}`).toContain(money(cents(qty * cents(ref * 1.02))));
    }
    expect(doc).toContain(money(material));
    expect(doc).toContain('8.58 h');
  });

  it('estimate and signed proposal totals reconcile', () => {
    expect(labour).toBe(935.22);
    expect(subtotal).toBe(2003.95);
    expect(markup).toBe(400.79);
    expect(beforeTax).toBe(2404.74);
    expect(tax).toBe(264.52);
    expect(cents(beforeTax * 0.05) + cents(beforeTax * 0.06)).toBe(tax);
    expect(proposalTotal).toBe(2669.26);
    for (const x of [labour, subtotal, markup, beforeTax, tax, proposalTotal]) {
      expect(doc, money(x)).toContain(money(x));
    }
  });

  it('change order and revised contract reconcile', () => {
    expect(coBeforeTax).toBe(477.6);
    expect(coTax).toBe(52.54);
    expect(coTotal).toBe(530.14);
    expect(revisedBeforeTax).toBe(2882.34);
    expect(revisedTax).toBe(317.06);
    expect(cents(revisedBeforeTax * 0.11)).toBe(revisedTax);
    expect(revisedTotal).toBe(3199.4);
    for (const x of [coBeforeTax, coTax, coTotal, revisedBeforeTax, revisedTax, revisedTotal]) {
      expect(doc, money(x)).toContain(money(x));
    }
  });

  it('progress draw, holdback, invoice, and receivable reconcile', () => {
    expect(draw).toBe(1441.17);
    expect(holdback).toBe(144.12);
    expect(drawTax).toBe(158.53);
    expect(invoiceDue).toBe(1455.58);
    expect(cents(revisedBeforeTax - draw)).toBe(draw);
    for (const x of [draw, holdback, drawTax, invoiceDue]) {
      expect(doc, money(x)).toContain(money(x));
    }
    expect(doc).toContain('10% holdback');
    expect(doc).toContain('holdback receivable');
  });

  it('timecards and job-costing margin reconcile', () => {
    expect(cents(5.5 + 4.0)).toBe(9.5);
    expect(actualLabour).toBe(418.29);
    expect(actualCost).toBe(1568.29);
    expect(margin).toBe(1314.05);
    expect(marginPct).toBe(45.59);
    for (const x of [actualLabour, actualCost, margin]) {
      expect(doc, money(x)).toContain(money(x));
    }
    expect(doc).toContain('45.59%');
    expect(doc).toMatch(/must not\s+call it profit/);
  });
});

describe('demo story: shot list and frame rules', () => {
  it('maps all ten AX shots S01-S10 to demo records', () => {
    for (let i = 1; i <= 10; i++) {
      const id = `S${String(i).padStart(2, '0')}`;
      expect(doc, id).toContain(`| ${id} |`);
    }
  });

  it('states what must never be in frame and the reset/reseed steps', () => {
    for (const text of [
      'Never in frame',
      'Proof/test records',
      'share-link tokens',
      'Reset / reseed',
      'idempotent',
      'dedicated demo company',
    ]) {
      expect(doc, text).toContain(text);
    }
  });
});

describe('demo story: banned claims absent outside the do-not-claim block', () => {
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

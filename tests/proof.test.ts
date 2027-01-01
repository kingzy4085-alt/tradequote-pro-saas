// The free quote check, the founding group and the customer words slot.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import QuoteCheckPage from '@/app/free-calculators/quote-check/page';
import FoundingPage from '@/app/founding/page';
import { POST } from '@/app/api/leads/route';
import sitemap from '@/app/sitemap';
import { JOB_TEMPLATES } from '@/components/marketing/job-templates';
import { Testimonials } from '@/components/marketing/testimonials';
import { buildBreakdown, BreakdownSchema } from '@/lib/breakdown';
import { MARKETING_CONSENT_WORDING } from '@/lib/consent';
import { FOUNDING_OFFER } from '@/lib/plan';
import { PROVINCES } from '@/lib/provinces';
import { checkQuote, usualParts, type QuoteCheckInput } from '@/lib/quote-check';
import { TESTIMONIALS } from '@/lib/testimonials';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const base: QuoteCheckInput = { province: 'SK', trade: 'electrical', materials: 1000, hours: 10, hourCost: 50, price: 2000, tax: 220, wantMarginPct: 25 };
const found = (patch: Partial<QuoteCheckInput>, id: string) => checkQuote({ ...base, ...patch }).findings.find((f) => f.id === id);

it('the subscription has no tax added, in the wording or at checkout, except through the one switch', () => {
  for (const file of ['app/(app)/settings/billing/page.tsx', 'app/electrical/page.tsx', 'app/founding/page.tsx', 'app/legal/terms/page.tsx', 'app/pricing/pricing-view.tsx', 'app/welcome/page.tsx', 'components/marketing/leak-calculator.tsx', 'components/marketing/trust.tsx']) {
    expect(readFileSync(file, 'utf8'), file).not.toMatch(/plus (applicable )?tax|exclude applicable tax|Iron Pro, before tax|plus GST/i);
  }
  const checkout = readFileSync('app/api/billing/checkout/route.ts', 'utf8');
  expect(checkout).toContain('const taxIds = salesTaxAdded() ? await ownTaxIds(stripe) : null;');
  expect(checkout).toContain('automatic_tax: { enabled: !!taxIds }');
  expect(checkout).not.toMatch(/AUTOMATIC_TAX|tax_rates|tax_id_collection/);
});

describe('the quote check', () => {
  it('passes a sound Saskatchewan quote: 25% margin and 11% tax', () => {
    const r = checkQuote(base);
    expect(r).toMatchObject({ labour: 500, cost: 1500, left: 500, marginPct: 25, priceNeeded: 2000, taxDue: 220, taxGap: 0 });
    expect(r.findings.map((f) => [f.id, f.level])).toEqual([['margin', 'ok'], ['tax', 'ok'], ['holdback', 'check']]);
  });

  it('says how far short a thin or losing price is', () => {
    expect(found({ price: 1800, tax: 198 }, 'margin')).toMatchObject({ level: 'fix', title: '$200.00 short of the margin you want' });
    expect(found({ price: 1200, tax: 132 }, 'margin')?.title).toBe('This quote loses $300.00');
  });

  it('catches GST-only tax in Saskatchewan, and does not flag it in Alberta', () => {
    expect(found({ tax: 100 }, 'tax')).toMatchObject({ level: 'fix', title: 'Sales tax looks $120.00 low' });
    expect(found({ tax: 100, province: 'AB' }, 'tax')?.level).toBe('ok');
    expect(found({ tax: 220, province: 'AB' }, 'tax')?.title).toBe('Sales tax looks $120.00 high');
  });

  it('quotes holdback only for the Acts we have read, and warns when it is more than the profit', () => {
    expect(found({}, 'holdback')?.title).toContain('$200.00');
    expect(found({ materials: 1400 }, 'holdback')?.detail).toContain('more than the $100.00 the job leaves');
    expect(found({ province: 'QC' }, 'holdback')?.detail).toMatch(/not read the lien Act/);
  });

  it('never gives NaN, for any province or for empty boxes', () => {
    for (const p of PROVINCES) for (const price of [0, 2000]) expect(JSON.stringify(checkQuote({ ...base, province: p.code, price, materials: 0, hours: 0 }))).not.toMatch(/NaN|null|Infinity/);
  });

  it('knows the usual parts of every job, and sees them in a pasted list', () => {
    for (const t of JOB_TEMPLATES) {
      const parts = usualParts(t.id, 'nothing here');
      expect(parts.length, t.id).toBeGreaterThan(1);
      expect(parts.every((p) => !p.seen), t.id).toBe(true);
    }
    const seen = usualParts('service-200a', '200A loadcentre, 1\nMeter socket\nbreakers x 16\n2/0 RW90 wire');
    expect(seen.filter((p) => !p.seen).map((p) => p.id)).toEqual(['ground', 'conduit', 'fittings']);
  });

  it('shows the whole answer before the email box, and says the list is not sent', () => {
    const out = html(createElement(QuoteCheckPage));
    expect(out.indexOf('What we found')).toBeGreaterThan(0);
    expect(out.indexOf('What we found')).toBeLessThan(out.indexOf('data-testid="email-breakdown"'));
    expect(out).toContain('sample numbers');
    expect(out).toContain('stays on your device');
  });

  it('emails figures and part names only: a pasted list is dropped, and a made-up part is refused', () => {
    const body = { kind: 'quote-check', ...base, job: 'panel-change', missing: ['ground'], list: 'Client: Jo Smith' };
    const parsed = BreakdownSchema.parse(body);
    expect(JSON.stringify(parsed)).not.toContain('Jo Smith');
    expect(buildBreakdown(parsed).notes.join(' ')).toContain('Ground wire and rods');
    expect(BreakdownSchema.safeParse({ ...body, missing: ['http://evil.test'] }).success).toBe(false);
    expect(BreakdownSchema.safeParse({ ...body, job: 'roof' }).success).toBe(false);
  });
});

describe('the founding group', () => {
  const closed = { ...FOUNDING_OFFER };
  const apply = { name: 'Ann', company: 'Co', email: 'ann@co.ca', founding: { trade: 'electrical', province: 'SK', now: 'A spreadsheet' } };
  const hooks: string[] = [];
  const post = (body: unknown) => POST(new Request('https://app.test/api/leads', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify(body) }));
  let admin: ReturnType<typeof fakeSupabase>;
  beforeEach(() => {
    hooks.length = 0;
    mocks.admin = admin = fakeSupabase({ leads: [] }, { rpc: () => ({ data: true, error: null }) });
    vi.stubEnv('N8N_LEAD_WEBHOOK_URL', 'https://n8n.test/hook');
    vi.stubGlobal('fetch', async (url: string | URL) => (hooks.push(String(url)), new Response('{}')));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    Object.assign(FOUNDING_OFFER, closed);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('when closed: no page, no sitemap entry, no applications', async () => {
    Object.assign(FOUNDING_OFFER, { enabled: false });
    expect(() => html(createElement(FoundingPage))).toThrow();
    expect(sitemap().some((s) => s.url.endsWith('/founding'))).toBe(false);
    expect((await post(apply)).status).toBe(404);
    expect(admin.tables.leads).toEqual([]);
  });

  it('is open on the owner terms, with no countdown, and saves who applied', async () => {
    expect(FOUNDING_OFFER).toMatchObject({ enabled: false, percentOff: 0, spots: 25, priceLockMonths: 12, guaranteeDays: 30 });
    // Closed for now: the sitemap leaves the page out
    expect(sitemap().some((s) => s.url.endsWith('/founding'))).toBe(false);
    const saved = { ...FOUNDING_OFFER };
    let out: string;
    try {
      Object.assign(FOUNDING_OFFER, { enabled: true });
      expect(sitemap().some((s) => s.url.endsWith('/founding'))).toBe(true);
      out = html(createElement(FoundingPage)).replace(/<!-- -->/g, '');
    } finally {
      Object.assign(FOUNDING_OFFER, saved);
    }
    expect(out).toContain('$299 CAD a month for the whole company, locked for your first 12 paid months');
    expect(out).toContain('30-day money-back guarantee');
    expect(out).toContain('support@scopeiron.ca');
    expect(out).not.toMatch(/spots left|only \d+|hurry|book a|phone number|promo code|% off|for life/i);
    const terms = readFileSync('app/legal/terms/page.tsx', 'utf8');
    expect(terms).toContain('Founding offer');
    expect(terms).toContain('money-back guarantee');
    expect(terms).not.toMatch(/plus (applicable )?tax|plus GST/i);
    // Closed: a founding application is refused and nothing is saved
    expect((await post(apply)).status).toBe(404);
    expect(admin.tables.leads ?? []).toEqual([]);
    Object.assign(FOUNDING_OFFER, { enabled: true });
    try {
      expect((await post(apply)).status).toBe(200);
    } finally {
      Object.assign(FOUNDING_OFFER, saved);
    }
    expect(admin.tables.leads[0]).toMatchObject({ email: 'ann@co.ca', data: { source: 'founding', trade: 'electrical', province: 'SK', consent: { marketing: false, wording: null } } });
    expect(hooks).toEqual([]);
  });

  it('starts automated follow-up only for a ticked box', async () => {
    const { founding: _f, ...plain } = apply;
    await post(plain);
    expect(hooks).toEqual([]);
    await post({ ...plain, marketing: true });
    expect(hooks).toEqual(['https://n8n.test/hook']);
    expect(admin.tables.leads[1]).toMatchObject({ data: { consent: { marketing: true, wording: MARKETING_CONSENT_WORDING } } });
  });
});

describe('customer words', () => {
  const entry = { quote: 'Sample words', name: 'Sample person', company: 'Sample Co', place: 'Regina, SK', trade: 'electrical', permission: { given: '2027-01-15', kept: 'email in the support inbox' } };

  it('shows nothing while there are none, and never one without written permission', () => {
    expect(TESTIMONIALS).toEqual([]);
    expect(html(createElement(Testimonials))).toBe('');
    expect(html(createElement(Testimonials, { list: [{ ...entry, permission: { given: '', kept: '' } }] }))).toBe('');
    expect(html(createElement(Testimonials, { list: [entry] }))).toContain('Sample Co');
  });
});

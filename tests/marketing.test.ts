// The public marketing site: routing in middleware, the sitemap, and that the demo's figures are the
// cost engine's own. Nothing here touches the database.
import { NextRequest } from 'next/server';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sitemap from '@/app/sitemap';
import robots from '@/app/robots';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import PricingView from '@/app/pricing/pricing-view';
import { metadata as toolsMetadata } from '@/app/tools/page';
import manifest from '@/app/manifest';
import WelcomePage from '@/app/welcome/page';
import FreeCalculatorsPage from '@/app/free-calculators/page';
import { metadata as plumbingMetadata } from '@/app/plumbing/page';
import { metadata as hvacMetadata } from '@/app/hvac/page';
import { metadata as carpenterMetadata } from '@/app/general-carpenter/page';
import { TRADE_PAGES, TradePage } from '@/components/marketing/trade-page';
import { calculatorsForGroup } from '@/lib/calc/registry';
import { FOUNDING_OFFER } from '@/lib/plan';
import { JOB_TEMPLATES } from '@/components/marketing/job-templates';
import { HoldbackLedger } from '@/components/marketing/product-visuals';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { buildQuote } from '@/components/marketing/quote-math';
import { invoiceTotals } from '@/lib/billing-math';
import { CALCULATORS } from '@/lib/calc/registry';
import { CORE_ITEMS, REGIONS, billingRate, priceTakeoff, salesTax, toEstimateLines } from '@/lib/costbook';
import { estimateTotals } from '@/lib/estimate-math';
import { isMarketingPath, isPublicPath, middleware } from '@/middleware';

const request = (path: string, cookie?: string) => new NextRequest(`https://app.test${path}`, cookie ? { headers: { cookie } } : undefined);

describe('marketing routing', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abcd.supabase.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    // Any call to Supabase would be a bug for these paths
    vi.stubGlobal('fetch', async () => {
      throw new Error('Supabase must not be called');
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('rewrites a signed-out visit to / to the landing page and keeps the URL', async () => {
    const res = await middleware(request('/'));
    expect(res.headers.get('x-middleware-rewrite')).toBe('https://app.test/welcome');
    expect(res.headers.get('location')).toBeNull();
  });

  it('does not rewrite / for a signed-in visitor', async () => {
    const jwt = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'u1', exp: 4_000_000_000 })).toString('base64url')}.sig`;
    const session = JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4_000_000_000, user: { id: 'u1', email: 'a@b.ca' } });
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ id: 'u1', email: 'a@b.ca', aud: 'authenticated' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const res = await middleware(request('/', `sb-abcd-auth-token=${encodeURIComponent(session)}`));
    expect(res.headers.get('x-middleware-rewrite')).toBeNull();
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it.each(['/', '/welcome', '/demo', '/tools', '/tools/heat-loss', '/free-calculators', '/free-calculators/panel-change', '/pricing', '/about', '/electrical', '/plumbing', '/hvac', '/general-carpenter', '/support'])('%s renders with no Supabase settings', async (path) => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    const res = await middleware(request(path));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next') === '1' || res.headers.get('x-middleware-rewrite') === 'https://app.test/welcome').toBe(true);
  });

  it('keeps every other path protected', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ message: 'no' }), { status: 401, headers: { 'content-type': 'application/json' } }));
    expect((await middleware(request('/estimates'))).headers.get('location')).toContain('/login?next=');
    expect((await middleware(request('/api/modules/rfis'))).status).toBe(401);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect((await middleware(request('/estimates'))).status).toBe(500);
    expect((await middleware(request('/toolsmith'))).status).toBe(500);
    for (const p of ['/', '/estimates', '/tools-admin', '/demo-data', '/welcome/x']) expect(isMarketingPath(p) && p !== '/welcome').toBe(false);
    expect(isPublicPath('/')).toBe(false);
    expect(isPublicPath('/tools/heat-loss')).toBe(true);
  });
});

describe('sitemap and robots', () => {
  it('lists every public page and every calculator', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://site.test');
    const urls = sitemap().map((s) => s.url);
    for (const p of ['', '/electrical', '/plumbing', '/hvac', '/general-carpenter', '/demo', '/tools', '/pricing', '/about', '/support', '/legal/privacy', '/legal/terms']) expect(urls).toContain(`https://site.test${p}`);
    for (const j of JOB_PAGES) expect(urls).toContain(`https://site.test/free-calculators/${j.slug}`);
    for (const c of CALCULATORS) expect(urls).toContain(`https://site.test/tools/${c.id}`);
    expect(new Set(urls).size).toBe(urls.length);
    const rules = robots().rules as { allow: string[]; disallow: string };
    expect(rules.disallow).toBe('/');
    for (const p of ['/$', '/demo', '/tools', '/free-calculators', '/electrical', '/plumbing', '/hvac', '/general-carpenter', '/pricing', '/about', '/support']) expect(rules.allow).toContain(p);
    vi.unstubAllEnvs();
  });
});

describe('the quote builder and demo use the real engine', () => {
  it('every template uses real catalog codes', () => {
    for (const t of JOB_TEMPLATES) for (const l of [...t.parts.flatMap((p) => p.lines), ...(t.option?.choices.flatMap((c) => c.lines) ?? [])]) expect(CORE_ITEMS[l.code], `${t.id} ${l.code}`).toBeDefined();
  });

  it('a template that names a calculator drives a real field of it, and the calculator sizes that part', () => {
    for (const t of JOB_TEMPLATES) {
      for (const part of t.parts) {
        if (!part.calc) continue;
        const calc = CALCULATORS.find((c) => c.id === part.calc!.id);
        expect(calc, `${t.id}: ${part.calc.id}`).toBeDefined();
        expect(calc!.fields.map((f) => f.key), `${t.id}: ${part.calc.id} has no field ${part.calc.scaleKey}`).toContain(part.calc.scaleKey);
        // Otherwise the template quietly falls back to its typical lines
        const sized = buildQuote({ templateId: t.id, region: t.defaultRegion, markupPct: t.defaultMarkup }).parts.find((p) => p.label === part.label);
        expect(sized?.calcName, `${t.id}: ${part.label}`).toBe(calc!.name);
      }
    }
  });

  it.each(JOB_TEMPLATES.map((t) => [t.id, t] as const))('%s totals equal estimateTotals for the same lines', (_id, t) => {
    for (const region of REGIONS.slice(0, 4).map((r) => r.code)) {
      const q = buildQuote({ templateId: t.id, region, markupPct: 22 });
      const lines = toEstimateLines(priceTakeoff(q.parts.flatMap((p) => p.lines), { region }));
      const tax = salesTax(q.province, { trade: t.trade }).total;
      expect(q.totals).toEqual(estimateTotals(lines, billingRate(t.labourClass, q.province), 22, tax));
      expect(q.taxPct).toBe(tax);
      // Shown lines add up to the Materials row, and the rows to the total, to the cent
      const c = (x: number) => Math.round(x * 100);
      expect(c(q.rows.reduce((s, r) => s + r.material, 0))).toBe(c(q.totals.material));
      expect(c(q.totals.material) + c(q.totals.labour) + c(q.totals.markup)).toBe(c(q.totals.beforeTax));
      expect(c(q.totals.beforeTax) + c(q.totals.tax)).toBe(c(q.totals.total));
      // Client prices add up to the price before tax
      expect(Math.round(q.rows.reduce((s, r) => s + r.sell, 0) * 100)).toBe(Math.round(q.totals.beforeTax * 100));
      expect(q.rows.length).toBeGreaterThan(0);
    }
  });

  it('edits flow through: markup, rate, size and quantity', () => {
    const base = buildQuote({ templateId: 'pot-light-retrofit', region: 'ON', markupPct: 0 });
    const more = buildQuote({ templateId: 'pot-light-retrofit', region: 'ON', markupPct: 0, size: base.template.scale.max });
    expect(more.rows[0].line.quantity).toBeGreaterThan(base.rows[0].line.quantity);
    expect(buildQuote({ templateId: 'pot-light-retrofit', region: 'ON', markupPct: 50 }).totals.markup).toBeGreaterThanOrEqual(base.totals.markup);
    const zeroed = buildQuote({ templateId: 'pot-light-retrofit', region: 'ON', markupPct: 0, qty: { 0: 0 } });
    expect(zeroed.rows[0].line.quantity).toBe(0);
    expect(zeroed.rows.length).toBe(base.rows.length);
    expect(zeroed.rows[0]).toMatchObject({ material: 0, sell: 0 });
    expect(zeroed.rows[1].material).toBe(base.rows[1].material);
    expect(buildQuote({ templateId: 'nope', region: 'zz', markupPct: Number.NaN, labourRate: Number.NaN }).totals.total).toBeGreaterThanOrEqual(0);
  });
});

describe('what a visitor sees adds up', () => {
  const amounts = (html: string) => [...html.replace(/<[^>]+>/g, ' ').matchAll(/\$([\d,]+\.\d\d)/g)].map((m) => Math.round(Number(m[1].replace(/,/g, '')) * 100));
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

  it('the homepage quote: shown lines plus the folded ones equal Materials, and the rows equal the total', () => {
    const html = renderToStaticMarkup(createElement(QuoteBuilder, { compact: true })).replace(/<!-- -->/g, '');
    const lines = amounts(html.slice(html.indexOf('data-testid="qb-lines"'), html.indexOf('data-testid="qb-totals"')));
    expect(lines).toHaveLength(6); // five lines and the amount on the "Show the other" button
    const [material, , labour, markup, beforeTax, tax, total] = amounts(html.slice(html.indexOf('data-testid="qb-totals"')));
    expect(sum(lines)).toBe(material);
    expect(material + labour + markup).toBe(beforeTax);
    expect(beforeTax + tax).toBe(total);
  });

  it('the progress billing card shows each draw, and the columns add up', () => {
    const html = renderToStaticMarkup(createElement(HoldbackLedger)).replace(/<!-- -->/g, '');
    expect(html).toContain('Draw amount');
    const [contract] = amounts(html);
    const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((m) => amounts(m[0])).filter((r) => r.length);
    expect(rows).toHaveLength(4);
    for (const col of [0, 1, 2]) expect(sum(rows.slice(0, 3).map((r) => r[col]))).toBe(rows[3][col]);
    expect(rows[3][0]).toBe(contract);
    // What the app would invoice: tax on the full draw, less the holdback
    for (const [amount, holdback, due] of rows.slice(0, 3)) {
      const bill = invoiceTotals([{ amount: amount / 100 }], salesTax('SK', { trade: 'carpentry' }).total, 10);
      expect([holdback, due]).toEqual([Math.round(bill.holdback * 100), Math.round(bill.total * 100)]);
    }
  });

  it('the homepage and pricing page say who built it, and claim no customers', () => {
    for (const page of [WelcomePage, PricingView]) {
      const html = renderToStaticMarkup(createElement(page)).replace(/<!-- -->/g, '');
      expect(html).toContain('Built by a journeyman electrician who has worked across every sector the trade has to offer');
      expect(html).toContain('Kyle Ingalls');
      expect(html).not.toMatch(/testimonial|trusted by|contractors love|<blockquote|\d+ (customers|contractors)/i);
      expect(html).not.toMatch(/when open|0% off|multi-trade/i);
    }
  });

  it('the homepage leaves the founding offer out while it is closed', () => {
    expect(FOUNDING_OFFER.enabled).toBe(false);
    const html = renderToStaticMarkup(createElement(WelcomePage)).replace(/<!-- -->/g, '');
    expect(html).toContain('data-testid="offer-strip"');
    expect(html).not.toMatch(/founding companies|money-back guarantee/i);
  });

  it('the homepage has one primary button above the fold, a true offer strip and the price anchored', () => {
    const saved = { ...FOUNDING_OFFER };
    Object.assign(FOUNDING_OFFER, { enabled: true });
    let html: string;
    try {
      html = renderToStaticMarkup(createElement(WelcomePage)).replace(/<!-- -->/g, '');
    } finally {
      Object.assign(FOUNDING_OFFER, saved);
    }
    const hero = html.slice(0, html.indexOf('data-testid="start-steps"'));
    expect(hero.match(/data-testid="hero-primary"/g)).toHaveLength(1);
    expect(hero).toContain('Quote it once. Get it signed. Know it paid.');
    expect(hero).toContain('General Carpenter · 10 calculators');
    expect(html).toContain('data-testid="proof-strip"');
    expect(html).toContain('support@scopeiron.ca');
    expect(html).not.toContain('fewer calculators');
    expect(hero).toContain('voice note');
    const strip = hero.slice(hero.indexOf('data-testid="offer-strip"'));
    expect(strip).toContain('No per-user fees');
    expect(strip).toContain('First 25 founding companies: 12-month price lock + 30-day money-back guarantee');
    expect(strip).not.toMatch(/spots left|hurry|onboarding/i);
    expect(html).toContain('data-testid="price-anchor"');
    expect(html).toContain('44 minutes a week');
    for (const id of ['replaces', 'device-mockups', 'loto-mockup', 'founder-contact']) expect(html).toContain(`data-testid="${id}"`);
    expect(html).not.toMatch(/1-on-1|one-on-one|locked for 12 months/i);
  });

  it('the homepage leads with the four trades, the calculator wedge and verifiable proof', () => {
    const html = renderToStaticMarkup(createElement(WelcomePage)).replace(/<!-- -->/g, '');
    for (const trade of ['Electrical', 'Plumbing', 'HVAC', 'General Carpenter']) expect(html).toContain(trade);
    expect(html).toContain('data-testid="trade-chips"');
    expect(html).toContain('Run the calculator, build the estimate, get it signed');
    expect(html).toContain('data-testid="proof-strip"');
    expect(html).toContain('40 calculators');
    expect(html).toContain('data-testid="mobile-cta"');
    expect(html).not.toMatch(/fewer calculators|use it too|deepest today/i);
  });

  it('the pricing page sells all four trades, with the price and the trial beside each other', () => {
    const html = renderToStaticMarkup(createElement(PricingView)).replace(/<!-- -->/g, '');
    expect(html).not.toMatch(/multi-trade|command center|>LOTO<|>Permits</i);
    expect(html).toContain('Quote, bill and track trade work for');
    expect(html).toContain('electrical, plumbing, HVAC and general carpenter work');
    expect(html).not.toContain('track electrical work');
    const card = html.slice(html.indexOf('id="pricing"'), html.indexOf('</section>', html.indexOf('id="pricing"')));
    for (const text of ['$299', 'CAD / month', '7-day free trial', 'No credit card']) expect(card).toContain(text);
    for (const j of JOB_PAGES) expect(html).toContain(`href="/free-calculators/${j.slug}"`);
  });

  it('marketing pages offer a skip link and name all four trades in metadata', () => {
    for (const page of [WelcomePage, PricingView]) {
      const html = renderToStaticMarkup(createElement(page)).replace(/<!-- -->/g, '');
      expect(html).toContain('Skip to main content');
      expect(html).toContain('id="main-content"');
    }
    expect(String(toolsMetadata.description)).toContain('electrical, plumbing, HVAC and general carpenter');
    expect(String(toolsMetadata.description)).not.toMatch(/roofing|drywall/);
    expect(manifest().description).toContain('plumbing, HVAC and general carpenter');
    const pricing = renderToStaticMarkup(createElement(PricingView)).replace(/<!-- -->/g, '');
    expect(pricing).toContain('Built for electrical, plumbing, HVAC and general carpenter contractors');
  });
});

describe('the four trade hero pages and calculator-to-trial linking', () => {
  const tradeHtml = () => TRADE_PAGES.map((config) => renderToStaticMarkup(createElement(TradePage, { config })).replace(/<!-- -->/g, ''));

  it('each new trade page is Canada-wide, labels SK/AB as sample prices, lists its 10 calculators and carries the true offer', () => {
    for (const [i, config] of TRADE_PAGES.entries()) {
      const html = tradeHtml()[i];
      expect(html).toContain('across Canada');
      expect(html).not.toMatch(/starting in Saskatchewan/i);
      // The SK and AB columns stay, honestly labelled as sample baseline reference prices
      expect(html).toContain('two sample provinces');
      expect(html).toContain('Saskatchewan and Alberta baseline reference prices');
      expect(html).toContain('7 days free, no credit card');
      expect(html).toContain('$299 CAD a month for the whole crew');
      expect(html).toContain('href="/signup"');
      expect(html).toContain('data-testid="mobile-cta"');
      expect(html).toContain('env(safe-area-inset-bottom)');
      const calcs = calculatorsForGroup(config.calcGroup);
      expect(calcs).toHaveLength(10);
      for (const c of calcs) expect(html).toContain(`href="/tools/${c.id}"`);
      // Cross-links to the other three trades, electrical included
      for (const slug of ['electrical', 'plumbing', 'hvac', 'general-carpenter'].filter((x) => x !== config.slug)) {
        expect(html).toContain(`href="/${slug}"`);
      }
      expect(html).toContain('BreadcrumbList');
    }
  });

  it('trade page metadata names the trade and Canada, with canonical and social card', () => {
    for (const [meta, slug] of [[plumbingMetadata, '/plumbing'], [hvacMetadata, '/hvac'], [carpenterMetadata, '/general-carpenter']] as const) {
      expect(String(meta.title)).toContain('across Canada');
      expect(String(meta.title)).not.toMatch(/Saskatchewan|Alberta/);
      expect(String(meta.description)).toContain('10 free calculators');
      expect(meta.alternates?.canonical).toBe(slug);
      expect(meta.openGraph?.url).toBe(slug);
    }
  });

  it('no public page claims a 14-day trial, a demo call or tax on top of the plan price', () => {
    const pages = [
      renderToStaticMarkup(createElement(WelcomePage)),
      renderToStaticMarkup(createElement(PricingView)),
      renderToStaticMarkup(createElement(FreeCalculatorsPage)),
      ...tradeHtml(),
    ].join(' ').replace(/<!-- -->/g, '');
    expect(pages).not.toMatch(/14-day|14 days free|book a (demo|call)|demo call|plus tax/i);
    expect(pages).not.toMatch(/testimonial|trusted by|contractors love/i);
  });

  it('the free calculators index links to the trial and to every trade page', () => {
    const html = renderToStaticMarkup(createElement(FreeCalculatorsPage)).replace(/<!-- -->/g, '');
    expect(html).toContain('href="/signup"');
    expect(html).toContain('7 days free, no credit card');
    for (const slug of ['electrical', 'plumbing', 'hvac', 'general-carpenter']) expect(html).toContain(`href="/${slug}"`);
  });

  it('the homepage sticky bar keeps its safe-area padding', () => {
    const html = renderToStaticMarkup(createElement(WelcomePage)).replace(/<!-- -->/g, '');
    const bar = html.slice(html.indexOf('data-testid="mobile-cta"') - 400, html.indexOf('data-testid="mobile-cta"'));
    expect(bar).toContain('env(safe-area-inset-bottom)');
  });
});

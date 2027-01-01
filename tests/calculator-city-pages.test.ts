// City x trade calculator pages: the data matrix, the first batch, and the wiring that makes
// each page reachable (public prefix, sitemap) and measurable (one trial-CTA placement per page).
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CITIES, CITY_TRADES, CITY_TRADE_PAGES, FIRST_BATCH_PAGES, FIRST_BATCH_SLUGS, NEXT_PAGES, cityPagesForJob, cityPlacement, cityPriceBasis, getCityTradePage } from '@/app/free-calculators/cities';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { REGIONS } from '@/lib/costbook';
import CityCalculatorPage from '@/app/free-calculators/city/[slug]/page';
import { PermitSection } from '@/app/free-calculators/permit-section';
import QuoteBuilder from '@/components/marketing/quote-builder';
import sitemap from '@/app/sitemap';

describe('the city x trade matrix', () => {
  it('is every city times the four trades, with unique slugs', () => {
    expect(CITY_TRADES.map((t) => t.slug)).toEqual(['electrical', 'plumbing', 'hvac', 'general-carpenter']);
    expect(CITY_TRADE_PAGES.length).toBe(CITIES.length * 4);
    expect(new Set(CITY_TRADE_PAGES.map((p) => p.slug)).size).toBe(CITY_TRADE_PAGES.length);
  });

  it('excludes Quebec cities until French copy exists', () => {
    expect(CITIES.some((c) => c.province === 'QC')).toBe(false);
    expect(CITY_TRADE_PAGES.some((p) => /montreal|quebec/.test(p.slug))).toBe(false);
  });

  it('uses only city regions the cost book already prices', () => {
    const codes = new Set(REGIONS.map((r) => r.code));
    for (const c of CITIES) {
      expect(codes.has(c.regionCode)).toBe(true);
      expect(REGIONS.find((r) => r.code === c.regionCode)?.province).toBe(c.province);
    }
  });

  it('points each trade at a real flagship job page of that trade', () => {
    for (const t of CITY_TRADES) expect(JOB_PAGES.some((j) => j.slug === t.jobSlug)).toBe(true);
  });
});

describe('the first batch', () => {
  it('has the 8 pages plus any next page with facts, each resolvable to a city and a trade, with unique copy fields', () => {
    expect(FIRST_BATCH_PAGES.length).toBe(8 + NEXT_PAGES.filter((p) => p.permit).length);
    for (const p of FIRST_BATCH_PAGES) {
      const found = getCityTradePage(p.slug);
      expect(found).not.toBeNull();
      expect(found!.page.slug).toBe(`${found!.city.slug}-${found!.trade.slug}`);
      expect(p.title).toContain(found!.city.name);
      expect(p.heading).toContain(found!.city.name);
      expect(p.intro.length).toBeGreaterThan(80);
    }
    expect(new Set(FIRST_BATCH_PAGES.map((p) => p.intro)).size).toBe(FIRST_BATCH_PAGES.length);
    expect(new Set(FIRST_BATCH_PAGES.map((p) => p.title)).size).toBe(FIRST_BATCH_PAGES.length);
  });

  it('makes no invented local claims and never says plus tax', () => {
    for (const p of FIRST_BATCH_PAGES) {
      const text = `${p.title} ${p.description} ${p.intro}`;
      expect(text).not.toMatch(/plus (applicable )?tax|plus GST|plus PST/i);
      expect(text).not.toMatch(/\d+\s?% of|\$\d[\d,]*\s+(average|typical) (cost|price)/i);
    }
  });

  it('never claims a local price the cost book does not have', () => {
    const basis = (slug: string) => cityPriceBasis(CITIES.find((c) => c.slug === slug)!);
    for (const slug of ['calgary', 'edmonton', 'regina', 'winnipeg']) expect(basis(slug)).toContain('the same as for the rest of');
    for (const c of CITIES) expect(cityPriceBasis(c)).toContain('based on the hard-cost index in the Altus 2026 Canadian Cost Guide');
    expect(basis('toronto')).toContain('Toronto start about 1% above the Ontario figure');
    expect(basis('hamilton')).toContain('Hamilton start about 1% below the Ontario figure');
    for (const p of FIRST_BATCH_PAGES) expect(`${p.description} ${p.intro}`).not.toMatch(/pricing region|national average|own (pricing|prices)|\u2014/i);
  });

  it('names the one job the page prices, and is linked from the index and that job page', () => {
    for (const p of FIRST_BATCH_PAGES) {
      const { trade } = getCityTradePage(p.slug)!;
      const job = JOB_PAGES.find((j) => j.slug === trade.jobSlug)!;
      expect(p.heading.startsWith(job.heading)).toBe(true);
      expect(cityPagesForJob(trade.jobSlug).map((c) => c.page.slug)).toContain(p.slug);
    }
    expect(readFileSync('app/free-calculators/page.tsx', 'utf8')).toContain('/free-calculators/city/${p.slug}');
    expect(readFileSync('app/free-calculators/[job]/page.tsx', 'utf8')).toContain('/free-calculators/city/${c.page.slug}');
  });

  it('gives every page its own trial-CTA placement, in the calc-city- namespace', () => {
    for (const slug of FIRST_BATCH_SLUGS) expect(cityPlacement(slug)).toBe(`calc-city-${slug}`);
    expect(new Set(FIRST_BATCH_SLUGS.map(cityPlacement)).size).toBe(FIRST_BATCH_PAGES.length);
  });

  it('is in the sitemap, and unrendered matrix pages are not', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://site.test');
    const urls = sitemap().map((s) => s.url);
    for (const slug of FIRST_BATCH_SLUGS) expect(urls).toContain(`https://site.test/free-calculators/city/${slug}`);
    const unrendered = CITY_TRADE_PAGES.map((p) => p.slug).filter((s) => !FIRST_BATCH_SLUGS.includes(s));
    for (const slug of unrendered.slice(0, 5)) expect(urls).not.toContain(`https://site.test/free-calculators/city/${slug}`);
  });
});

describe('the page template wiring', () => {
  const page = readFileSync('app/free-calculators/city/[slug]/page.tsx', 'utf8');

  it('embeds the locked quote builder on the city region and wires the placement', () => {
    expect(page).toContain('initialRegion={city.regionCode}');
    expect(page).toContain('placement={placement}');
    expect(page).toContain('cityPlacement(page.slug)');
    expect(page).toContain('dynamicParams = false');
  });

  it('states the trial terms the plan backs: 7 days free, no credit card, CAD a month', () => {
    expect(page).toContain('7 days free, no credit card');
    expect(page).toContain('{planPriceMonthly()} for the whole crew');
    expect(page).not.toMatch(/plus (applicable )?tax/i);
  });
});

describe('whose prices the calculator says it opens on', () => {
  const text = (initialRegion: string) => renderToStaticMarkup(createElement(QuoteBuilder, { initialTemplate: 'service-200a', initialRegion, locked: true })).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');

  it('names the province for labour, and for materials when the city shares them (Calgary)', () => {
    expect(text('AB-CALGARY')).toContain('Labour starts at a typical electrician rate for Alberta.');
    expect(text('AB-CALGARY')).toMatch(/dated baselines \([^)]+\) for Alberta\./);
  });

  it('names the city for materials only when they differ (Toronto)', () => {
    expect(text('ON-TORONTO')).toContain('Labour starts at a typical electrician rate for Ontario.');
    expect(text('ON-TORONTO')).toMatch(/dated baselines \([^)]+\) for Toronto\./);
  });

  it('names the province for both on a province page', () => {
    for (const r of REGIONS.filter((x) => x.code === x.province)) {
      expect(text(r.code)).toContain(`electrician rate for ${r.name}.`);
      expect(text(r.code)).toMatch(new RegExp(`dated baselines \\([^)]+\\) for ${r.name}\\.`));
    }
  });
});

describe('permit facts', () => {
  // Placeholder values, for the test only. Real ones go in cities.ts after someone reads the official page.
  const permit = { issuedBy: 'TEST ISSUER', fee: 'TEST FEE $98,765', rule: 'TEST RULE', sourceUrl: 'https://permits.example.test/page', checked: '2026-01-01' };

  it('shows every fact, the source link and the warning to confirm', () => {
    const html = renderToStaticMarkup(createElement(PermitSection, { cityName: 'Testville', permit }));
    for (const x of ['Permits in Testville', permit.issuedBy, permit.fee, permit.rule, `href="${permit.sourceUrl}"`, permit.checked, 'Confirm with whoever issues it before you quote', 'not included in the price']) expect(html).toContain(x);
  });

  it('renders no section when a page has no facts', () => {
    expect(renderToStaticMarkup(createElement(PermitSection, { cityName: 'Testville' }))).toBe('');
  });

  it('puts the section on the page only when that page has facts, and never moves the total', async () => {
    const page = FIRST_BATCH_PAGES[0];
    const saved = page.permit;
    const render = async () => renderToStaticMarkup(await CityCalculatorPage({ params: Promise.resolve({ slug: page.slug }) }));
    const total = (html: string) => html.match(/data-testid="qb-total">([^<]+)</)![1];
    try {
      page.permit = undefined;
      const without = await render();
      page.permit = permit;
      const withFacts = await render();
      expect(without).not.toContain('data-testid="permit-facts"');
      expect(withFacts).toContain('data-testid="permit-facts"');
      expect(total(withFacts)).toBe(total(without));
    } finally {
      page.permit = saved;
    }
  });

  it('only ships complete facts with an https source and a real date', () => {
    for (const p of FIRST_BATCH_PAGES) {
      if (!p.permit) continue;
      for (const v of Object.values(p.permit)) expect(v.trim(), p.slug).not.toBe('');
      expect(p.permit.sourceUrl).toMatch(/^https:\/\//);
      expect(p.permit.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(JSON.stringify(p.permit)).not.toMatch(/TEST|TODO|TBD|example|placeholder/i);
    }
  });
});

describe('the next six pages', () => {
  it('are exactly the approved ones, with their own copy and no local price claims', () => {
    expect(NEXT_PAGES.map((p) => p.slug)).toEqual(['vancouver-electrical', 'vancouver-plumbing', 'toronto-general-carpenter', 'winnipeg-electrical', 'saskatoon-general-carpenter', 'ottawa-general-carpenter']);
    const all = [...new Map([...FIRST_BATCH_PAGES, ...NEXT_PAGES].map((p) => [p.slug, p])).values()];
    expect(all.length).toBe(14);
    for (const key of ['title', 'description', 'heading', 'intro'] as const) expect(new Set(all.map((p) => p[key])).size, key).toBe(14);
    for (const p of NEXT_PAGES) {
      const city = CITIES.find((c) => c.slug === p.citySlug)!;
      const trade = CITY_TRADES.find((t) => t.slug === p.tradeSlug)!;
      expect(p.slug).toBe(`${city.slug}-${trade.slug}`);
      for (const text of [p.title, p.description, p.heading, p.intro]) expect(text).toContain(city.name);
      expect(p.heading.startsWith(JOB_PAGES.find((j) => j.slug === trade.jobSlug)!.heading)).toBe(true);
      expect(p.intro.length).toBeGreaterThan(80);
      expect(`${p.title} ${p.description} ${p.intro}`).not.toMatch(/\$|plus (applicable )?tax|pricing region|average|local price|own (pricing|prices)|guarantee|\u2014/i);
      expect(cityPlacement(p.slug)).toMatch(/^[a-z0-9-]{1,60}$/);
    }
  });

  it('stay off the site until their permit facts are in', () => {
    const urls = sitemap().map((s) => s.url);
    for (const p of NEXT_PAGES) {
      expect(getCityTradePage(p.slug) !== null, p.slug).toBe(Boolean(p.permit));
      expect(urls.some((u) => u.endsWith(`/city/${p.slug}`)), p.slug).toBe(Boolean(p.permit));
    }
  });
});

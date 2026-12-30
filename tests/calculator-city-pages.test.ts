// City x trade calculator pages: the data matrix, the first batch, and the wiring that makes
// each page reachable (public prefix, sitemap) and measurable (one trial-CTA placement per page).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CITIES, CITY_TRADES, CITY_TRADE_PAGES, FIRST_BATCH_PAGES, FIRST_BATCH_SLUGS, cityPlacement, getCityTradePage } from '@/app/free-calculators/cities';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { REGIONS } from '@/lib/costbook';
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
  it('has 8 pages, each resolvable to a city and a trade, with unique copy fields', () => {
    expect(FIRST_BATCH_PAGES.length).toBe(8);
    for (const p of FIRST_BATCH_PAGES) {
      const found = getCityTradePage(p.slug);
      expect(found).not.toBeNull();
      expect(found!.page.slug).toBe(`${found!.city.slug}-${found!.trade.slug}`);
      expect(p.title).toContain(found!.city.name);
      expect(p.heading).toContain(found!.city.name);
      expect(p.intro.length).toBeGreaterThan(80);
    }
    expect(new Set(FIRST_BATCH_PAGES.map((p) => p.intro)).size).toBe(8);
    expect(new Set(FIRST_BATCH_PAGES.map((p) => p.title)).size).toBe(8);
  });

  it('makes no invented local claims and never says plus tax', () => {
    for (const p of FIRST_BATCH_PAGES) {
      const text = `${p.title} ${p.description} ${p.intro}`;
      expect(text).not.toMatch(/plus (applicable )?tax|plus GST|plus PST/i);
      expect(text).not.toMatch(/\d+\s?% of|\$\d[\d,]*\s+(average|typical) (cost|price)/i);
    }
  });

  it('gives every page its own trial-CTA placement, in the calc-city- namespace', () => {
    for (const slug of FIRST_BATCH_SLUGS) expect(cityPlacement(slug)).toBe(`calc-city-${slug}`);
    expect(new Set(FIRST_BATCH_SLUGS.map(cityPlacement)).size).toBe(8);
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
    expect(page).toContain('CAD a month for the whole crew');
    expect(page).not.toMatch(/plus (applicable )?tax/i);
  });
});

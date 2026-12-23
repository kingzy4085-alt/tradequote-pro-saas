// Supplier prices in the calculators, estimates and assistant: the order prices are used in, the off switch, and what the public endpoint gives away.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown, opened: 0 }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => (mocks.opened++, mocks.admin), createSupabaseServerClient: () => null }));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/tools/vendor-prices/route';
import { middleware } from '@/middleware';
import { priceDraft } from '@/lib/ai-estimate';
import { runAssistantTool } from '@/lib/assistant';
import { getRegion, priceItem, priceTakeoff, referenceCost } from '@/lib/costbook';
import { buildEstimateLines, confidenceHint, priceSourceLabel } from '@/lib/estimate-helpers';
import { VENDOR_PRICE_MAX_AGE_DAYS, loadVendorPrices, loadVendorPricesDetailed } from '@/lib/vendor-price-store';
import { BASELINE_VENDOR } from '@/lib/vendor-prices';

const CITY = 'ON-TORONTO';
const CODE = 'PANEL-200A';
const local = referenceCost(CODE, CITY)!;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const row = (extra: Record<string, unknown> = {}) => ({ item_code: CODE, region_code: CITY, vendor: 'Secret Supply', unit_cost: String(local * 1.1), unit: 'ea', observed_at: daysAgo(3), ...extra });
const stock = (...rows: Record<string, unknown>[]) => {
  mocks.admin = fakeSupabase({ regional_vendor_prices: rows });
};
const near = (x: number) => Math.round(x * 1e4) / 1e4;

beforeEach(() => {
  mocks.opened = 0;
  stock(row());
  vi.stubEnv('VENDOR_PRICES_ENABLED', 'true');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the order prices are used in', () => {
  const vendorPrices = [{ itemCode: CODE, unitCost: 321, asOf: '2026-12-14' }];
  const companyPrices = [{ itemCode: CODE, unitCost: 99 }];

  it('is the saved price, then the supplier, then the reference', () => {
    expect(priceItem(CODE, { region: 'ON', companyPrices, vendorPrices })).toMatchObject({ materialUnitCost: 99, priceSource: 'company' });
    const vendor = priceItem(CODE, { region: 'ON', vendorPrices })!;
    expect(vendor).toMatchObject({ materialUnitCost: 321, priceSource: 'vendor', confidence: null });
    expect(vendor.note).toContain('2026-12-14');
    expect(priceItem(CODE, { region: 'ON' })).toMatchObject({ priceSource: 'reference' });
  });

  it('changes nothing when there are no supplier prices', () => {
    const line = [{ code: CODE, description: 'Panel', quantity: 2, unit: 'ea' }];
    for (const region of ['ON', 'BC', 'SK']) expect(priceTakeoff(line, { region, vendorPrices: [] })).toEqual(priceTakeoff(line, { region }));
    expect(buildEstimateLines(line, 'ON', [], [])).toEqual(buildEstimateLines(line, 'ON', []));
  });

  it('keeps the labour hours and adds unrecoverable PST the same way as a reference price', () => {
    expect(priceItem(CODE, { region: 'BC', vendorPrices })!.labourHoursPerUnit).toBe(priceItem(CODE, { region: 'BC' })!.labourHoursPerUnit);
    expect(priceItem(CODE, { region: 'BC', vendorPrices })!.materialUnitCost).toBeCloseTo(321 * 1.07, 2);
  });

  it('labels a supplier price and reaches AI drafts', () => {
    expect(priceSourceLabel('vendor')).toBe('Supplier price');
    expect(confidenceHint('vendor', null)).toContain('Confirm');
    const draft = { summary: 's', trade: 'electrical', assumptions: [], exclusions: [], questions_for_client: [], lines: [{ code: CODE, description: 'Panel', quantity: 1, unit: 'ea' }] };
    expect(priceDraft(draft, { province: 'ON', vendorPrices }).lines[0]).toMatchObject({ priceSource: 'vendor', materialUnitCost: 321 });
  });
});

describe('reading supplier prices', () => {
  it('never opens the database while switched off', async () => {
    for (const off of ['', 'false', '0', 'yes', '1']) {
      vi.stubEnv('VENDOR_PRICES_ENABLED', off);
      expect(await loadVendorPrices(CITY)).toEqual([]);
    }
    expect(mocks.opened).toBe(0);
  });

  it('takes the middle price when several suppliers sell it, dated by the oldest', async () => {
    stock(row({ unit_cost: local }), row({ vendor: 'B', unit_cost: local * 1.1, observed_at: daysAgo(9) }), row({ vendor: 'C', unit_cost: local * 1.3 }));
    expect(await loadVendorPrices(CITY)).toEqual([{ itemCode: CODE, unitCost: near(local * 1.1), asOf: daysAgo(9).slice(0, 10) }]);
  });

  it('prefers the city over its province, and uses the province when the city has none', async () => {
    const provincial = referenceCost(CODE, 'ON')!;
    stock(row({ region_code: 'ON', vendor: 'P', unit_cost: provincial, observed_at: daysAgo(1) }), row());
    expect((await loadVendorPrices(CITY))[0].unitCost).toBe(near(local * 1.1));
    stock(row({ region_code: 'ON', unit_cost: provincial }));
    expect((await loadVendorPrices(CITY))[0].unitCost).toBe(near(provincial));
    expect(await loadVendorPrices('BC')).toEqual([]);
  });

  it('ignores stale, baseline, wrong-unit, unknown and far-off prices', async () => {
    stock(row({ observed_at: daysAgo(VENDOR_PRICE_MAX_AGE_DAYS + 1) }), row({ vendor: BASELINE_VENDOR }), row({ unit: 'box' }), row({ item_code: 'GONE' }), row({ unit_cost: local * 2 }), row({ unit_cost: 0 }), row({ unit_cost: 'x' }));
    expect(await loadVendorPrices(CITY)).toEqual([]);
  });

  it('falls back to no supplier prices when the read fails', async () => {
    mocks.admin = fakeSupabase({}, { failOn: () => ({ message: 'down' }) });
    expect(await loadVendorPrices(CITY)).toEqual([]);
  });
});

describe('the public endpoint', () => {
  const get = (region: string) => GET(new Request(`https://site.test/api/tools/vendor-prices?region=${region}`));

  it('gives one price per item and never the supplier', async () => {
    const res = await get(CITY);
    const text = await res.text();
    expect(Object.keys(JSON.parse(text).prices[0]).sort()).toEqual(['asOf', 'itemCode', 'unitCost']);
    expect(text).not.toContain('Secret Supply');
  });

  it('is empty and briefly cached while switched off, and refuses an unknown region', async () => {
    vi.stubEnv('VENDOR_PRICES_ENABLED', '');
    const res = await get(CITY);
    expect(await res.json()).toEqual({ prices: [], region: CITY, provinceFallback: false, truncated: false });
    expect(res.headers.get('cache-control')).toContain('s-maxage=60');
    expect((await get('ON-NOWHERE')).status).toBe(400);
    expect(mocks.opened).toBe(0);
  });

  it('is open to signed-out visitors without touching their session, and only that exact path is', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    const through = await middleware(new NextRequest('https://site.test/api/tools/vendor-prices?region=ON', { headers: { cookie: 'sb-x-auth-token=y' } }));
    expect(through.headers.get('x-middleware-next')).toBe('1');
    expect(through.headers.get('set-cookie')).toBeNull();
    expect((await middleware(new NextRequest('https://site.test/api/tools/vendor-prices/x'))).status).toBe(500);
  });
});

describe('the assistant', () => {
  const region = getRegion('ON').code;
  const ask = (company: Record<string, unknown>[] = []) =>
    runAssistantTool({ supabase: fakeSupabase({ material_price_book: company }) as never, role: 'owner', companyId: 'c1', province: 'ON' }, 'lookup_costs', { query: CODE }).then((r) => JSON.parse(r.content).items.find((i: { code: string }) => i.code === CODE));

  it('says a price came from a supplier, until the company has its own', async () => {
    stock(row({ region_code: region, unit_cost: referenceCost(CODE, region)! }));
    const item = await ask();
    expect(item).toMatchObject({ priceSource: 'vendor', asOf: daysAgo(3).slice(0, 10) });
    expect(item.source).toContain('supplier');
    expect(await ask([{ company_id: 'c1', item_code: CODE, unit_cost: 50 }])).toMatchObject({ priceSource: 'company', unitCost: 50 });
  });
});

describe('vendor price provenance on read', () => {
  it('ignores future-dated, malformed and wrong-trade rows without losing the good ones', async () => {
    stock(
      row({ observed_at: new Date(Date.now() + 7 * 86_400_000).toISOString() }),
      row({ vendor: 'Broken', observed_at: 'not-a-date' }),
      row({ vendor: 'EECOL Electric', item_code: 'PEX-1/2', unit: 'ft', unit_cost: String(referenceCost('PEX-1/2', CITY)!) }),
      row()
    );
    expect(await loadVendorPrices(CITY)).toEqual([{ itemCode: CODE, unitCost: near(local * 1.1), asOf: daysAgo(3).slice(0, 10) }]);
  });

  it('names the province fallback and refuses an unknown region instead of pricing it as Ontario', async () => {
    const provincial = referenceCost(CODE, 'ON')!;
    stock(row({ region_code: 'ON', unit_cost: provincial }));
    const load = await loadVendorPricesDetailed(CITY);
    expect(load.provinceFallback).toBe(true);
    expect(load.prices[0]).toMatchObject({ scope: 'province', regionCode: 'ON', vendorCount: 1 });
    expect(load.prices[0].ageDays).toBeGreaterThanOrEqual(2);
    expect(await loadVendorPrices('MARS')).toEqual([]);
    expect((await loadVendorPricesDetailed('MARS')).regionCode).toBeNull();
  });

  it('counts one vendor once in the median, however its name is written', async () => {
    stock(row({ vendor: 'RONA', unit_cost: local, observed_at: daysAgo(1) }), row({ vendor: 'Rona inc.', unit_cost: local * 1.3, observed_at: daysAgo(5) }), row({ vendor: 'The Home Depot', unit_cost: local * 1.1, observed_at: daysAgo(2) }));
    // RONA's newest row stands for RONA; the median of RONA and Home Depot, not of three rows
    const prices = await loadVendorPrices(CITY);
    expect(prices[0].unitCost).toBe(near((local + local * 1.1) / 2));
  });
});

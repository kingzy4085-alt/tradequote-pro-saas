// The estimate editor's pricing bar: the four trades, the province and city, the supplier, the 2026 tax
// reference, and how those choices reach the calculators, supplier prices and the AI draft and assistant.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => '/' }));

import EstimateEditor from '@/app/(app)/estimates/[id]/estimate-editor';
import { GET } from '@/app/api/tools/vendor-prices/route';
import CalculatorPanel from '@/components/estimates/calculator-panel';
import PricingBar from '@/components/estimates/pricing-bar';
import { buildUserContent, readDraftContext, readScopeForm, MAX_CALCULATIONS } from '@/lib/ai-estimate';
import { SYSTEM_PROMPT, runAssistantTool } from '@/lib/assistant';
import { CALCULATORS, CALC_TRADE_GROUPS, calculatorsForGroup, tradeGroupOf } from '@/lib/calc/registry';
import { REGIONS, referenceCost } from '@/lib/costbook';
import { headlineTax, taxReference } from '@/lib/costbook/tax';
import { resolveJobRegion } from '@/lib/estimate-helpers';
import { provinceName } from '@/lib/provinces';
import { SUPPLIERS, suppliersForTrade, vendorIsSupplier } from '@/lib/suppliers';
import { loadVendorPrices } from '@/lib/vendor-price-store';

const CITY = 'ON-TORONTO';
const CODE = 'PANEL-200A';
const local = referenceCost(CODE, CITY)!;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const row = (vendor: string, factor: number) => ({ item_code: CODE, region_code: CITY, vendor, unit_cost: String(local * factor), unit: 'ea', observed_at: daysAgo(2) });
const near = (x: number) => Math.round(x * 1e4) / 1e4;

beforeEach(() => {
  mocks.admin = fakeSupabase({ regional_vendor_prices: [row('The Home Depot', 1.1), row('RONA inc.', 0.9), row('Westburne', 1.2)] });
  vi.stubEnv('VENDOR_PRICES_ENABLED', 'true');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the four trade groups', () => {
  it('put every calculator in exactly one of Electrical, Plumbing, HVAC and General', () => {
    expect(CALC_TRADE_GROUPS).toEqual(['electrical', 'plumbing', 'hvac', 'general']);
    const counted = CALC_TRADE_GROUPS.reduce((n, g) => n + calculatorsForGroup(g).length, 0);
    expect(counted).toBe(CALCULATORS.length);
    for (const g of CALC_TRADE_GROUPS) expect(calculatorsForGroup(g).length, g).toBeGreaterThan(0);
  });

  it('files the building trades and site work under General', () => {
    for (const t of ['carpentry', 'concrete', 'drywall', 'insulation', 'roofing', 'painting', 'flooring', 'general'] as const) expect(tradeGroupOf(t)).toBe('general');
    expect(tradeGroupOf('hvac')).toBe('hvac');
  });

  it('shows only the chosen trade in the calculator picker', () => {
    for (const g of CALC_TRADE_GROUPS) {
      const html = renderToStaticMarkup(createElement(CalculatorPanel, { region: 'MB', trade: g, supplier: null, prices: [], onNeedPrices: () => {}, onAdd: () => {} }));
      for (const c of CALCULATORS) {
        if (tradeGroupOf(c.trade) === g) expect(html, c.id).toContain(`value="${c.id}"`);
        else expect(html, c.id).not.toContain(`value="${c.id}"`);
      }
    }
  });
});

describe('the pricing bar', () => {
  const bar = (region: string, supplier: string | null = null) =>
    renderToStaticMarkup(createElement(PricingBar, { region, onRegion: () => {}, trade: 'electrical', onTrade: () => {}, supplier: supplier as never, onSupplier: () => {} }));

  it('has the four trade buttons, every province, its cities and the suppliers', () => {
    const html = bar('MB-WINNIPEG', 'eecol');
    for (const label of ['Electrical', 'Plumbing', 'HVAC', 'General Carpenter']) expect(html).toContain(label);
    expect(html).toContain('aria-pressed="true"');
    for (const p of ['Alberta', 'Quebec', 'Nunavut']) expect(html).toContain(p);
    expect(html).toContain('Manitoba (all)');
    expect(html).toContain('Winnipeg');
    for (const s of SUPPLIERS) expect(html).toContain(s.name);
    expect(html).toContain('5% GST + 7% RST = 12%');
  });

  it('never calls a reference price a supplier price', () => {
    // Nothing has loaded in a static render, which is the no-synced-prices case
    expect(bar('MB', 'home-depot')).toContain('No synced Home Depot prices for Manitoba yet');
  });

  it('is always open in the editor with the calculators showing', () => {
    const html = renderToStaticMarkup(
      createElement(EstimateEditor, {
        estimate: { id: 'e1', title: 'Bid', status: 'Draft', labour_rate: 0, markup_percentage: 15, tax_percentage: 5 },
        initialItems: [],
        statuses: ['Draft'],
        proposal: null,
        province: 'SK',
        canWrite: true,
      } as never)
    );
    expect(html).toContain('data-testid="pricing-bar"');
    expect(html).toContain('id="calc-pick"');
    expect(html).toContain('Electrical calculator');
  });

  it('is not shown once the proposal is with the client', () => {
    const html = renderToStaticMarkup(
      createElement(EstimateEditor, {
        estimate: { id: 'e1', title: 'Bid', status: 'Draft', labour_rate: 0, markup_percentage: 15, tax_percentage: 5 },
        initialItems: [],
        statuses: ['Draft'],
        proposal: { id: 'p1', status: 'Sent' },
        province: 'SK',
        canWrite: true,
      } as never)
    );
    expect(html).not.toContain('data-testid="pricing-bar"');
  });

  it('keeps a job region in another province, and falls back to the company region for nonsense', () => {
    expect(resolveJobRegion('BC-VANCOUVER', 'MB')).toBe('BC-VANCOUVER');
    expect(resolveJobRegion('bc-vancouver', 'MB')).toBe('BC-VANCOUVER');
    expect(resolveJobRegion('XX-NOWHERE', 'MB')).toBe('MB');
    expect(resolveJobRegion(null, 'AB')).toBe('AB');
  });
});

describe('suppliers', () => {
  it('lists the five outfitters, with the electrical distributors only under Electrical', () => {
    expect(SUPPLIERS.map((s) => s.name)).toEqual(['Home Depot', 'RONA', 'Home Hardware', 'EECOL Electric', 'Westburne']);
    expect(suppliersForTrade('electrical')).toHaveLength(5);
    expect(suppliersForTrade('plumbing').map((s) => s.id)).toEqual(['home-depot', 'rona', 'home-hardware']);
  });

  it('matches the free-text vendor names a sync writes', () => {
    for (const v of ['The Home Depot', 'homedepot.ca', 'Home Depot Canada', 'home-depot']) expect(vendorIsSupplier(v, 'home-depot'), v).toBe(true);
    expect(vendorIsSupplier('EECOL', 'eecol')).toBe(true);
    expect(vendorIsSupplier('RONA inc.', 'rona')).toBe(true);
    for (const v of ['Home', 'Home Hardware', 'Secret Supply', '']) expect(vendorIsSupplier(v, 'home-depot'), v).toBe(false);
  });

  it('narrows synced prices to the chosen supplier, and keeps the middle price without one', async () => {
    expect(await loadVendorPrices(CITY)).toEqual([{ itemCode: CODE, unitCost: near(local * 1.1), asOf: daysAgo(2).slice(0, 10) }]);
    expect((await loadVendorPrices(CITY, { supplier: 'rona' }))[0].unitCost).toBe(near(local * 0.9));
    expect((await loadVendorPrices(CITY, { supplier: 'westburne' }))[0].unitCost).toBe(near(local * 1.2));
    expect(await loadVendorPrices(CITY, { supplier: 'eecol' })).toEqual([]);
  });

  it('takes a supplier on the public endpoint without giving away any supplier name', async () => {
    const res = await GET(new Request(`https://site.test/api/tools/vendor-prices?region=${CITY}&supplier=rona`));
    const text = await res.text();
    expect(JSON.parse(text).prices).toEqual([{ itemCode: CODE, unitCost: near(local * 0.9), asOf: daysAgo(2).slice(0, 10) }]);
    expect(text).not.toMatch(/rona|depot|westburne/i);
    expect((await GET(new Request(`https://site.test/api/tools/vendor-prices?region=${CITY}&supplier=costco`))).status).toBe(400);
  });
});

describe('the 2026 sales tax reference', () => {
  it('has the headline rates', () => {
    const expected: Record<string, number> = { ON: 13, NS: 14, NB: 15, NL: 15, PE: 15, SK: 11, BC: 12, MB: 12, QC: 14.975, AB: 5, NT: 5, NU: 5, YT: 5 };
    for (const [p, total] of Object.entries(expected)) expect(headlineTax(p).total, p).toBe(total);
    expect(headlineTax('QC').label).toBe('5% GST + 9.975% QST = 14.975%');
    expect(headlineTax('MB').label).toBe('5% GST + 7% RST = 12%');
    expect(headlineTax('ON').label).toBe('13% HST');
  });

  it('is written into the assistant prompt, which no longer says it has no supplier pricing', () => {
    const ref = taxReference(provinceName);
    expect(ref).toContain('Nova Scotia 14%');
    expect(ref).toContain('Saskatchewan 5% GST + 6% PST = 11%');
    expect(ref).toContain('Alberta, Yukon, Northwest Territories, Nunavut (5% GST)');
    expect(SYSTEM_PROMPT).toContain(ref);
    expect(SYSTEM_PROMPT).not.toMatch(/do not have live supplier pricing/);
    expect(SYSTEM_PROMPT).toContain('never present a reference price as that supplier');
  });
});

describe('the AI draft and assistant use the editor choices', () => {
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    f.append('scope', 'Basement: 12 pot lights');
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return f;
  };

  it('reads region, trade, supplier and calculator results, and drops what it does not know', async () => {
    const calcs = Array.from({ length: MAX_CALCULATIONS + 3 }, (_, i) => ({ calculator: `Calc ${i}`, results: ['Volts: 120', 'Drop: 2%'] }));
    const input = await readScopeForm(form({ region: 'mb-winnipeg', trade: 'hvac', supplier: 'rona', calculations: JSON.stringify(calcs) }));
    expect(input.context).toMatchObject({ region: 'MB-WINNIPEG', trade: 'hvac', supplier: 'rona' });
    expect(input.context!.calculations).toHaveLength(MAX_CALCULATIONS);
    expect(readDraftContext(form({ region: 'MARS', trade: 'welding', supplier: 'costco', calculations: '{oops' }))).toBeUndefined();
  });

  it('tells the model the job region, tax, trade, supplier and calculator results', async () => {
    const input = await readScopeForm(form({ region: 'MB-WINNIPEG', trade: 'electrical', supplier: 'eecol', calculations: JSON.stringify([{ calculator: 'Voltage drop', results: ['Drop: 2.1%'] }]) }));
    const text = (buildUserContent(input, 'MB').at(-1) as { text: string }).text;
    expect(text).toContain('Winnipeg');
    expect(text).toContain('5% GST + 7% RST = 12%');
    expect(text).toContain('EECOL Electric');
    expect(text).toContain('Voltage drop: Drop: 2.1%');
    expect(text).toContain('do not add them again');
  });

  it('leaves the request unchanged when the editor sends nothing', async () => {
    const input = await readScopeForm(form({}));
    expect(input.context).toBeUndefined();
    expect((buildUserContent(input, 'ON').at(-1) as { text: string }).text).toBe('Job location: ON, Canada.\n\nScope of work:\nBasement: 12 pot lights\n\nDraft the estimate.');
  });

  it('prices and taxes the assistant lookup for the job region and supplier', async () => {
    const tc = { supabase: fakeSupabase({ material_price_book: [] }) as never, role: 'owner' as const, companyId: 'c1', province: 'MB' };
    const out = JSON.parse((await runAssistantTool(tc, 'lookup_costs', { query: CODE, region: CITY, supplier: 'rona' })).content);
    expect(out.region).toBe(REGIONS.find((r) => r.code === CITY)!.name);
    expect(out.salesTax.province).toBe('ON');
    expect(out.supplier).toBe('RONA');
    expect(out.items.find((i: { code: string }) => i.code === CODE)).toMatchObject({ priceSource: 'vendor', source: 'synced RONA price, not a quote' });

    const none = JSON.parse((await runAssistantTool(tc, 'lookup_costs', { query: CODE, region: CITY, supplier: 'eecol' })).content);
    expect(none.supplierNote).toContain('No synced EECOL Electric prices');
    expect(none.items.find((i: { code: string }) => i.code === CODE).priceSource).toBe('reference');

    expect((await runAssistantTool(tc, 'lookup_costs', { query: CODE, region: 'MARS' })).isError).toBe(true);
    expect((await runAssistantTool(tc, 'run_calculator', { id: CALCULATORS[0].id, supplier: 'costco' })).isError).toBe(true);
  });
});

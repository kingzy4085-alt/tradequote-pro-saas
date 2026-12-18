// Worked examples for the calculators recovered from the standalone engine, and the checks that stop calculators,
// trades, provinces or cost codes going missing again without a test failing.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CALCULATORS, runCalculator } from '@/lib/calc/registry';
import { CORE_ITEMS } from '@/lib/costbook/codes';
import { REGIONS } from '@/lib/costbook/regions';
import { salesTax } from '@/lib/costbook/tax';

const v = (id: string, input = {}) => runCalculator(id, input)!.values;
const DIR = join(process.cwd(), 'lib', 'calc', 'calculators');

describe('nothing is left out', () => {
  it('registers every calculator exported by a module on disk', async () => {
    const listed = new Set<unknown>(CALCULATORS);
    let found = 0;
    for (const file of readdirSync(DIR)) {
      const mod = (await import(join(DIR, file))) as Record<string, unknown>;
      for (const [name, x] of Object.entries(mod)) {
        if (!x || typeof x !== 'object' || typeof (x as { run?: unknown }).run !== 'function') continue;
        found++;
        expect(listed.has(x), `${file}: ${name}`).toBe(true);
      }
    }
    expect(found).toBe(CALCULATORS.length);
  });

  it('covers the four trades and the building work under General', () => {
    expect([...new Set(CALCULATORS.map((c) => c.trade))].sort()).toEqual(['carpentry', 'concrete', 'drywall', 'electrical', 'flooring', 'hvac', 'insulation', 'plumbing', 'roofing']);
  });

  it('names only cost codes that exist, so no takeoff line is silently dropped', () => {
    for (const file of readdirSync(DIR)) {
      for (const [, code] of readFileSync(join(DIR, file), 'utf8').matchAll(/\bcore\(\s*'([^']+)'/g)) expect(CORE_ITEMS[code], `${file}: ${code}`).toBeDefined();
    }
  });

  it('charges the right tax in all 13 provinces and territories, and prices each one', () => {
    const expected: Record<string, number> = { AB: 5, BC: 5, SK: 11, MB: 5, ON: 13, QC: 14.975, NB: 15, NS: 14, PE: 15, NL: 15, YT: 5, NT: 5, NU: 5 };
    for (const [p, total] of Object.entries(expected)) {
      expect(salesTax(p).total, p).toBe(total);
      expect(REGIONS.find((r) => r.code === p)?.materialFactor, p).toBeGreaterThan(0);
    }
    expect(salesTax('MB', { trade: 'plumbing' }).total).toBe(12);
  });
});

describe('recovered calculators', () => {
  it('deck: 20 ft at 16 in = 16 joists; 26 rows x 20 ft + 10% = 572 ft', () => {
    expect(v('deck-framing')).toMatchObject({ joists: 16, decking_ft: 572, footings: 4, area_sqft: 240 });
  });
  it('roof: (14 + 1.5) x 1.118 = 17.33 ft rafters, 21 pairs; 1,386 sq ft + 10% = 48 sheets', () => {
    expect(v('roof-framing')).toMatchObject({ rafters: 42, rafter_length_ft: 17.33, sheathing_sheets: 48 });
    expect(v('roof-framing', { trusses: true })).toMatchObject({ rafters: 0, trusses: 21 });
  });
  it('radiant loop: 900 sq ft at 12 in + 10% = 990 ft in 4 loops', () => {
    expect(v('radiant-loop')).toMatchObject({ tube_ft: 990, loops: 4 });
  });
  it('heat pump backup: 48,000 - 36,000 x 62% = 25,680 BTU/h = 7.53 kW, never negative', () => {
    expect(v('heat-pump-backup')).toMatchObject({ deficit_btuh: 25680, backup_kw: 7.53 });
    expect(v('heat-pump-backup', { heatLoss: 10000 }).backup_kw).toBe(0);
  });
  it('furnace: 62,000 / 0.96 = 64,583 BTU/h, so 80K; warns above the catalog', () => {
    expect(v('furnace-sizing')).toMatchObject({ input_btuh: 64583, furnace_input_btuh: 80000 });
    expect(runCalculator('furnace-sizing', { heatLoss: 200000 })!.warnings.join(' ')).toMatch(/above the largest/);
  });
});

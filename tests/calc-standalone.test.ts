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

  it('covers all eleven trades', () => {
    expect([...new Set(CALCULATORS.map((c) => c.trade))].sort()).toEqual(['carpentry', 'concrete', 'drywall', 'electrical', 'flooring', 'general', 'hvac', 'insulation', 'painting', 'plumbing', 'roofing']);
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
  it('stairs: 108 in at 7.5 = 14 risers of 7.714 in, 13 treads', () => {
    expect(v('stair-stringer')).toMatchObject({ risers: 14, riser_in: 7.714, treads: 13, total_run_in: 133.25, stringers: 4 });
  });
  it('roof: (14 + 1.5) x 1.118 = 17.33 ft rafters, 21 pairs; 1,386 sq ft + 10% = 48 sheets', () => {
    expect(v('roof-framing')).toMatchObject({ rafters: 42, rafter_length_ft: 17.33, sheathing_sheets: 48 });
    expect(v('roof-framing', { trusses: true })).toMatchObject({ rafters: 0, trusses: 21 });
  });
  it('retaining wall: 7 courses x 40 blocks + 5% = 294', () => {
    expect(v('retaining-wall')).toMatchObject({ courses: 7, blocks: 294 });
    expect(runCalculator('retaining-wall', { heightFt: 5 })!.warnings.join(' ')).toMatch(/engineer/);
  });
  it('load amperage: 10 kW at 240 V = 41.67 A; 100 kW at 600 V three-phase, 0.9 pf = 106.92 A', () => {
    expect(v('load-amperage').amps).toBe(41.67);
    expect(v('load-amperage', { kw: 100, volts: '600', phase: '3', pf: 0.9 }).amps).toBe(106.92);
  });
  it('radiant loop: 900 sq ft at 12 in + 10% = 990 ft in 4 loops', () => {
    expect(v('radiant-loop')).toMatchObject({ tube_ft: 990, loops: 4 });
  });
  it('grease: 3 x 24 x 20 x 14 / 231 x 75% = 65.5 gal, over 2 min = 33 gpm', () => {
    expect(v('grease-interceptor')).toMatchObject({ volume_us_gal: 65.5, flow_gpm: 33 });
  });
  it('cooling: (24,000 + 9,100 + 1,000) x 1.22 = 41,602 BTU/h', () => {
    expect(v('cooling-load')).toMatchObject({ sensible_btuh: 34100, total_btuh: 41602, nominal_tons: 3.5 });
  });
  it('heat pump backup: 48,000 - 36,000 x 62% = 25,680 BTU/h = 7.53 kW, never negative', () => {
    expect(v('heat-pump-backup')).toMatchObject({ deficit_btuh: 25680, backup_kw: 7.53 });
    expect(v('heat-pump-backup', { heatLoss: 10000 }).backup_kw).toBe(0);
  });
  it('furnace: 62,000 / 0.96 = 64,583 BTU/h, so 80K; warns above the catalog', () => {
    expect(v('furnace-sizing')).toMatchObject({ input_btuh: 64583, furnace_input_btuh: 80000 });
    expect(runCalculator('furnace-sizing', { heatLoss: 200000 })!.warnings.join(' ')).toMatch(/above the largest/);
  });
  it('baseboard: 45,000 / 550 = 82 ft, 4.5 gpm', () => {
    expect(v('baseboard-radiation')).toMatchObject({ baseboard_ft: 82, sections: 11, flow_gpm: 4.5 });
  });
  it('duct velocity: 400 CFM in 10 in round = 733.4 ft/min', () => {
    expect(v('duct-velocity').velocity_fpm).toBe(733.4);
  });
});

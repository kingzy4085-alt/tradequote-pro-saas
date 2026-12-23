// Calculator -> priced estimate lines -> save/reload shape -> proposal readiness, plus the defaults
// audit: which of the 40 calculators price anything before the contractor types, and honest $0 wording.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CalcResultView } from '@/components/calc/calculator-form';
import { CALCULATORS, defaultInput, getCalculator, runCalculator } from '@/lib/calc/registry';
import { calcDisclaimer, trimNumber } from '@/lib/calc/common';
import { CATALOG } from '@/lib/costbook';
import { addedNote, buildEstimateLines, isLabourOnlyLine, isPricePendingLine, proposalReadiness } from '@/lib/estimate-helpers';
import { EstimateLinesSchema, estimateTotals, roundedLine } from '@/lib/estimate-math';

const defaultsBuilt = (id: string) => {
  const calc = getCalculator(id)!;
  return buildEstimateLines(calc.run(defaultInput(calc)).takeoff, 'SK', []);
};

describe('defaults audit (SK, no company or supplier prices)', () => {
  it('38 of 40 produce a takeoff; only the two code-book-entry calculators produce none', () => {
    const none = CALCULATORS.filter((c) => c.run(defaultInput(c)).takeoff.length === 0).map((c) => c.id);
    // Conductor check and box fill deliberately embed no ampacity/volume tables: the contractor
    // types the figure from their own code book, and picks a size/box before anything prices.
    expect(none.sort()).toEqual(['box-fill', 'conductor-size']);
  });

  it('names the calculators whose default takeoff has no priced material yet', () => {
    const unpricedOnly = CALCULATORS.filter((c) => {
      const built = defaultsBuilt(c.id);
      return built.priced.length > 0 && built.priced.every((l) => l.materialUnitCost === 0);
    }).map((c) => c.id);
    // No catalog item honestly prices oxygen-barrier tube, deck stock or a backup heater, so these
    // stay price-pending for the contractor's own cost instead of borrowing a look-alike price.
    expect(unpricedOnly.sort()).toEqual(['deck-framing', 'heat-pump-backup', 'radiant-loop']);
    for (const id of unpricedOnly) expect(defaultsBuilt(id).unpriced).toBeGreaterThan(0);
  });

  it('no default line is a $0 "calculated" figure hiding a missing price', () => {
    for (const c of CALCULATORS) {
      for (const l of defaultsBuilt(c.id).priced) {
        expect(l.priceSource === 'line' && l.materialUnitCost === 0, `${c.id}: ${l.description}`).toBe(false);
      }
    }
  });

  it('labour-only lines are not counted as missing a price', () => {
    const drywall = defaultsBuilt('drywall');
    expect(drywall.labourOnly).toBe(2);
    expect(drywall.unpriced).toBe(0);
    expect(addedNote(drywall, 'Saskatchewan', 'Drywall')).toMatch(/labour only/);
    expect(addedNote(drywall, 'Saskatchewan', 'Drywall')).not.toMatch(/no price yet/);
    // Formwork carries hours but its material cost is genuinely still to enter
    const footing = defaultsBuilt('concrete-footing-wall');
    expect(footing.unpriced).toBe(1);
    expect(footing.priced.filter(isPricePendingLine).map((l) => l.description)).toEqual(['Formwork, footing and wall, both faces']);
    expect(footing.priced.some(isLabourOnlyLine)).toBe(false);
  });
});

describe('pricing precedence and honesty', () => {
  const item = CATALOG[0];
  const takeoff = [{ code: item.code, description: item.description, quantity: 2, unit: item.unit }];

  it('company beats synced supplier beats regional reference', () => {
    const vendor = [{ itemCode: item.code, unitCost: 321, asOf: '2026-12-14' }];
    expect(buildEstimateLines(takeoff, 'SK', [{ itemCode: item.code, unitCost: 99 }], vendor).priced[0]).toMatchObject({ priceSource: 'company', materialUnitCost: 99 });
    expect(buildEstimateLines(takeoff, 'SK', [], vendor).priced[0]).toMatchObject({ priceSource: 'vendor', materialUnitCost: 321 });
    expect(buildEstimateLines(takeoff, 'SK', []).priced[0].priceSource).toBe('reference');
  });

  it('a line own figure prices as calculated, and no figure stays pending at $0', () => {
    const built = buildEstimateLines(
      [
        { description: 'Own figure', quantity: 1, unit: 'ea', materialUnitCost: 12.5 },
        { description: 'No figure', quantity: 1, unit: 'ea' },
      ],
      'SK',
      []
    );
    expect(built.priced[0]).toMatchObject({ priceSource: 'line', materialUnitCost: 12.5 });
    expect(built.priced[1]).toMatchObject({ priceSource: 'none', materialUnitCost: 0 });
    expect(built.unpriced).toBe(1);
  });
});

describe('calculator to estimate to save/reload', () => {
  it('priced lines survive the items payload and a reload with identical totals', () => {
    const result = runCalculator('residential-wiring-takeoff', {})!;
    const built = buildEstimateLines(result.takeoff, 'SK', []);
    expect(built.lines.length).toBeGreaterThan(0);
    expect(built.unpriced).toBe(0);
    // What the hub PUTs to /api/estimates/:id/items, parsed by the same schema the route uses
    const payload = EstimateLinesSchema.parse(JSON.parse(JSON.stringify({ items: built.lines })));
    const before = estimateTotals(built.lines, 110, 15, 11);
    const after = estimateTotals(payload.items, 110, 15, 11);
    expect(after.total).toBe(before.total);
    expect(after.material).toBe(before.material);
    expect(after.labourHours).toBe(before.labourHours);
    // Reloaded rows come back as stored numbers; rounding them again changes nothing
    const reloaded = payload.items.map(roundedLine);
    expect(estimateTotals(reloaded, 110, 15, 11).total).toBe(before.total);
    expect(proposalReadiness(payload.items, after.total, 110)).toEqual({ block: null, confirm: [] });
  });

  it('tax and labour rate carried from the hub price the same estimate the editor shows', () => {
    const built = defaultsBuilt('ev-charger-circuit');
    const totals = estimateTotals(built.lines, 125, 0, 11); // SK: 5% GST + 6% PST
    expect(totals.tax).toBe(Math.round(totals.beforeTax * 11) / 100);
    expect(totals.labour).toBe(Math.round(totals.labourHours * 125 * 100) / 100);
  });
});

describe('proposal readiness', () => {
  const priced = { description: 'Panel', quantity: 1, unit: 'ea', material_unit_cost: 500, labour_hours_per_unit: 2 };

  it('blocks an empty or $0 estimate', () => {
    expect(proposalReadiness([], 0, 110).block).toMatch(/at least one line/);
    expect(proposalReadiness([{ ...priced, material_unit_cost: 0, labour_hours_per_unit: 0 }], 0, 110).block).toMatch(/totals \$0/);
  });

  it('names $0 lines and unrated labour, but not labour-only lines', () => {
    const r = proposalReadiness(
      [priced, { description: 'Deck joist', quantity: 10, unit: 'ea', material_unit_cost: 0, labour_hours_per_unit: 0 }, { description: 'Hang drywall (labour only)', quantity: 100, unit: 'sqft', material_unit_cost: 0, labour_hours_per_unit: 0.012 }],
      900,
      0
    );
    expect(r.block).toBeNull();
    expect(r.confirm.join(' ')).toMatch(/Deck joist/);
    expect(r.confirm.join(' ')).not.toMatch(/Hang drywall/);
    expect(r.confirm.join(' ')).toMatch(/no labour rate/);
  });
});

describe('disclaimer and float display', () => {
  it('only electrical calculators carry the CEC disclaimer', () => {
    expect(calcDisclaimer('electrical')).toMatch(/summary of the CEC/);
    for (const trade of ['plumbing', 'hvac', 'carpentry', 'concrete', 'drywall', undefined]) {
      expect(calcDisclaimer(trade)).not.toMatch(/CEC/);
    }
    const plumbing = runCalculator('toilet-replacement', {})!;
    const html = renderToStaticMarkup(createElement(CalcResultView, { result: plumbing, trade: 'plumbing' }));
    expect(html).not.toContain('CEC');
    expect(html).toContain('plumbing code');
  });

  it('trims float dust without touching real decimals', () => {
    expect(trimNumber(0.30000000000000004)).toBe('0.3');
    expect(trimNumber(5.625)).toBe('5.625');
    expect(trimNumber(0.025)).toBe('0.025');
    expect(trimNumber(12)).toBe('12');
  });
});

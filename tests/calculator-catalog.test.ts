// The lock on calculators/catalog.ts: four trades, ten calculators each, and the whole app reads that file.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CALCULATORS_PER_TRADE, CALCULATOR_CATALOG, CALCULATOR_TRADES } from '@/calculators/catalog';
import CalculatorHub from '@/components/estimates/calculator-hub';
import CalculatorPanel from '@/components/estimates/calculator-panel';
import { CALCULATORS, CALC_TRADE_GROUPS, calculatorsForGroup, defaultInput, getCalculator, tradeGroupOf } from '@/lib/calc/registry';
import { PROVINCES } from '@/lib/provinces';

describe('the calculator catalog', () => {
  it('has exactly four trades: electrical, plumbing, HVAC and general', () => {
    expect([...CALCULATOR_TRADES]).toEqual(['electrical', 'plumbing', 'hvac', 'general']);
    expect(Object.keys(CALCULATOR_CATALOG).sort()).toEqual([...CALCULATOR_TRADES].sort());
  });

  it('has exactly ten calculators per trade, each in its own trade, none twice', () => {
    expect(CALCULATORS_PER_TRADE).toBe(10);
    for (const t of CALCULATOR_TRADES) {
      expect(CALCULATOR_CATALOG[t], t).toHaveLength(10);
      for (const c of CALCULATOR_CATALOG[t]) expect(tradeGroupOf(c.trade), c.id).toBe(t);
    }
    const ids = CALCULATORS.map((c) => c.id);
    expect(ids).toHaveLength(40);
    expect(new Set(ids).size).toBe(40);
  });

  it('is the only list the app uses', () => {
    expect([...CALC_TRADE_GROUPS]).toEqual([...CALCULATOR_TRADES]);
    for (const t of CALCULATOR_TRADES) expect(calculatorsForGroup(t).map((c) => c.id)).toEqual(CALCULATOR_CATALOG[t].map((c) => c.id));
    expect(getCalculator('paint')).toBeUndefined();
    expect(getCalculator('scaffold-rental')).toBeUndefined();
    expect(readFileSync('lib/calc/registry.ts', 'utf8')).not.toMatch(/from '\.\/calculators\//);
  });

  it('every calculator answers on its defaults, and most price materials or labour', () => {
    let priced = 0;
    for (const c of CALCULATORS) {
      const r = c.run(defaultInput(c));
      expect(r.summary.length, c.id).toBeGreaterThan(0);
      if (r.takeoff.length) priced++;
    }
    expect(priced).toBeGreaterThanOrEqual(36);
  });
});

describe('calculators on the Estimates page', () => {
  it('a dropdown of the trade’s ten calculators', () => {
    for (const t of CALCULATOR_TRADES) {
      const html = renderToStaticMarkup(createElement(CalculatorPanel, { region: 'SK', trade: t, supplier: null, prices: [], onNeedPrices: () => {}, onAdd: () => {} }));
      expect(html).toContain('data-testid="calc-pick"');
      expect(html.match(/<option value="[a-z0-9-]+">/g) ?? []).toHaveLength(10);
    }
  });

  it('trade buttons and a dropdown with every province and territory', () => {
    const html = renderToStaticMarkup(createElement(CalculatorHub, { province: 'SK', canWrite: true }));
    expect(html).toContain('data-testid="calculator-hub"');
    for (const label of ['Electrical', 'Plumbing', 'HVAC', 'General Carpenter']) expect(html).toContain(label);
    expect(PROVINCES).toHaveLength(13);
    for (const p of PROVINCES) expect(html).toContain(`<option value="${p.code}"`);
  });

  it('shows on the Estimates list and hands its lines to the new estimate', () => {
    expect(readFileSync('components/module-page.tsx', 'utf8')).toMatch(/slug === 'estimates' && !formOpen && <CalculatorHub/);
    expect(readFileSync('app/(app)/estimates/[id]/estimate-editor.tsx', 'utf8')).toContain('calcHandoffKey(estimate.id)');
    const hub = readFileSync('components/estimates/calculator-hub.tsx', 'utf8');
    expect(hub).toContain('/items`');
    expect(hub).toContain('tax_percentage: salesTaxFor(jobProvince, trade).total');
    expect(readFileSync('app/(app)/pipeline/page.tsx', 'utf8')).toContain('>Calculators</ButtonLink>');
    expect(readFileSync('app/(app)/page.tsx', 'utf8')).not.toContain('/estimates?new=1');
  });
});

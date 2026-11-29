import { describe, expect, it } from 'vitest';
import {
  estimateTotals,
  lineSellPrice,
  EstimateLineSchema,
  type EstimateLine,
} from '@/lib/estimate-math';

describe('estimateTotals', () => {
  it('computes material, labour, markup, tax, and total with fractional quantities', () => {
    const items: EstimateLine[] = [
      {
        description: 'Teck90 cable pull',
        quantity: 1.5,
        unit: 'hr',
        material_unit_cost: 100.01,
        labour_hours_per_unit: 2,
      },
      {
        description: '4/0 bare copper ground',
        quantity: 2.25,
        unit: 'm',
        material_unit_cost: 10,
        labour_hours_per_unit: 0.5,
      },
    ];

    const res = estimateTotals(items, 85, 15, 5);
    expect(res.lines[0].material).toBe(150.02);
    expect(res.lines[0].hours).toBe(3);
    expect(res.lines[1].material).toBe(22.5);
    expect(res.lines[1].hours).toBe(1.125);
    expect(res.labourHours).toBe(4.13);
    expect(res.total).toBeGreaterThan(res.beforeTax);
    expect(res.total).toBe(Number((res.beforeTax + res.tax).toFixed(2)));
  });

  it('rounds tax and handles zero or empty lines cleanly', () => {
    const empty = estimateTotals([], 90, 20, 11);
    expect(empty.subtotal).toBe(0);
    expect(empty.markup).toBe(0);
    expect(empty.beforeTax).toBe(0);
    expect(empty.tax).toBe(0);
    expect(empty.total).toBe(0);

    const single: EstimateLine[] = [
      {
        description: 'Service call',
        quantity: 1,
        unit: 'ea',
        material_unit_cost: 10.01,
        labour_hours_per_unit: 0,
      },
    ];
    const taxRes = estimateTotals(single, 80, 0, 5.5);
    expect(taxRes.beforeTax).toBe(10.01);
    expect(taxRes.tax).toBe(0.55);
    expect(taxRes.total).toBe(10.56);
    expect(lineSellPrice(taxRes, 0)).toBe(10.01);
  });

  it('coerces and validates estimate lines via EstimateLineSchema', () => {
    const parsed = EstimateLineSchema.parse({
      description: '  Breaker panel  ',
      quantity: '2',
      unit: 'ea',
      material_unit_cost: '125.55',
      labour_hours_per_unit: '1.5',
    });
    expect(parsed.description).toBe('Breaker panel');
    expect(parsed.quantity).toBe(2);
    expect(parsed.material_unit_cost).toBe(125.55);
    expect(() =>
      EstimateLineSchema.parse({
        description: 'Negative qty',
        quantity: -1,
        unit: 'ea',
        material_unit_cost: 10,
        labour_hours_per_unit: 1,
      })
    ).toThrow();
  });
});

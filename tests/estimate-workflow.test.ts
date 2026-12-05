import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromCanonicalEstimateLines, toCanonicalEstimateLines } from '@/lib/estimate-workflow';
import type { EstimateLine } from '@/lib/estimate-math';

describe('canonical estimate line workflow', () => {
  it('uses the UUID header/line workflow restored for production, not the bigint legacy estimates table', () => {
    const migration = readFileSync('supabase/migrations/20261124070000_restore_production_uuid_workflow.sql', 'utf8');

    expect(migration).toContain("if v_estimate_id_type = 'bigint' then");
    expect(migration).toContain('public.estimate_headers');
    expect(migration).toContain('public.estimate_lines');
    expect(migration).toContain('estimate_totals(p_estimate uuid)');
    expect(migration).toContain('create_proposal_from_estimate(');
    expect(migration).toContain('p_estimate uuid');
  });

  it('stores material and labour separately and recombines them for editing', () => {
    const items: EstimateLine[] = [
      { description: 'MCC feeder', quantity: 2, unit: 'ea', material_unit_cost: 125, labour_hours_per_unit: 3.5 },
      { description: 'Permit', quantity: 1, unit: 'ea', material_unit_cost: 80, labour_hours_per_unit: 0 },
    ];

    const stored = toCanonicalEstimateLines(items, 95, 12);

    expect(stored.map(({ item_type, position, unit_cost, quantity, total }) => ({ item_type, position, unit_cost, quantity, total }))).toEqual([
      { item_type: 'material', position: 1, unit_cost: 125, quantity: 2, total: 280 },
      { item_type: 'labour', position: 1, unit_cost: 95, quantity: 7, total: 744.8 },
      { item_type: 'material', position: 2, unit_cost: 80, quantity: 1, total: 89.6 },
    ]);

    expect(fromCanonicalEstimateLines(stored).items).toEqual(items);
    expect(fromCanonicalEstimateLines(stored)).toMatchObject({ labourRate: 95, markup: 12 });
  });

  it('preserves empty-description price rows and treats a zero-quantity labour line safely', () => {
    const stored = toCanonicalEstimateLines(
      [{ description: '', quantity: 0, unit: 'ea', material_unit_cost: 5, labour_hours_per_unit: 2 }],
      100,
      0,
    );

    expect(stored).toHaveLength(2);
    expect(fromCanonicalEstimateLines(stored).items[0]).toMatchObject({
      quantity: 0,
      material_unit_cost: 5,
      labour_hours_per_unit: 0,
    });
  });
});

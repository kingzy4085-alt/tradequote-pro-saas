import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { changeOrderTotals } from '@/lib/billing-math';
import { withChangeOrderMoney } from '@/lib/project-money';

const read = (p: string) => readFileSync(p, 'utf8');

describe('money blockers', () => {
  it('CO $1 material displays $1.00, not $0.95', () => {
    expect(changeOrderTotals({ material_cost: 1, labour_hours: 0, labour_rate: 0, markup_pct: 0, tax_pct: 0 }).price).toBe(1);
  });
  it('CO money recomputes over drifted stored price', async () => {
    const fake = { rpc: async () => ({ data: [{ id: 'x', material_cost: 1, labour_hours: 0, labour_rate: 0, markup_pct: 0, tax_pct: 0, price: 0.95, tax: 0, total: 0.95 }], error: null }) };
    const out = await withChangeOrderMoney(fake as never, 'owner', [{ id: 'x' }]);
    expect('rows' in out && (out.rows[0] as { price: number }).price).toBe(1);
  });
  it('no native confirm in job other-cost, CO detail, invoice draft editors', () => {
    for (const f of ['app/(app)/job-costing/[project]/job-editor.tsx', 'app/(app)/change-orders/[id]/change-order-editor.tsx', 'app/(app)/invoices/[id]/invoice-editor.tsx'])
      expect(read(f)).not.toContain('window.confirm');
  });
  it('billed read live from invoices; budget syncs without clobbering typing', () => {
    expect(read('lib/job-cost.ts')).toContain("from('invoices')");
    expect(read('app/(app)/job-costing/[project]/job-editor.tsx')).toContain('budgetDirty');
  });
});

describe('job costing CO/budget/delete', () => {
  it('rollup reads approved COs and budget live; delete hidden approved CO/sent invoice', () => {
    expect(read('lib/job-cost.ts')).toContain("from('change_orders')");
    expect(read('lib/job-cost.ts')).toContain("from('job_costing')");
    expect(read('components/module-page.tsx')).toContain("slug === 'change-orders' && row.status === 'Approved'");
    expect(read('components/module-page.tsx')).toContain("slug === 'invoices' && row.status !== 'Draft'");
    expect(read('app/(app)/job-costing/[project]/job-editor.tsx')).toContain('submittedBudget');
  });
});

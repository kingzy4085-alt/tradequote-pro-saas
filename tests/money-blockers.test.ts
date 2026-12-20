import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { changeOrderTotals } from '@/lib/billing-math';
import { withChangeOrderMoney } from '@/lib/project-money';
import { loadRollup } from '@/lib/job-cost';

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

describe('job costing approved CO live read', () => {
  const job = { project_id: 'p1', status: 'On Track', budget: 81000, budget_labour_hours: 0, budget_labour: 30000, budget_material: 40000, budget_other: 11000, co_revenue: 0, co_cost: 0, co_labour_hours: 0, actual_cost: 5900, billed_amount: 0, paid_amount: 0 };
  const chain = (rows: unknown, error: unknown = null) => { const q: Record<string, unknown> = {}; for (const m of ['select','eq','in']) q[m] = () => q; q.then = (res: (v: unknown) => void) => res({ data: rows, error }); return q; };
  it('reads CO money via change_order_money, not revoked columns', async () => {
    const selects: string[] = [];
    const fake = {
      rpc: async (name: string) => name === 'job_cost_rollup' ? { data: [job], error: null }
        : { data: [{ id: 'co1', price: 2310, budget_cost: 2100, material_cost: 1100, labour_rate: 100 }], error: null },
      from: (t: string) => t === 'change_orders' ? { select: (c: string) => { selects.push(c); return chain([{ id: 'co1', project_id: 'p1', labour_hours: 10 }]); } }
        : t === 'job_costing' ? chain([{ project_id: 'p1', budget_labour_hours: 100, budget_labour: 30000, budget_material: 40000, budget_other: 11000 }])
        : chain([]),
    };
    const [j] = await loadRollup(fake as never, 'p1');
    expect(selects[0]).not.toMatch(/price|budget_cost|material_cost|labour_rate/);
    expect(j.co_revenue).toBe(2310); expect(j.co_cost).toBe(2100); expect(j.co_labour_hours).toBe(10);
    expect(j.budget).toBe(83100); expect(j.budget_labour_hours).toBe(100);
  });
  it('CO read failure keeps stored rollup, never zeroes it', async () => {
    const fake = {
      rpc: async () => ({ data: [{ ...job, co_revenue: 2310, co_cost: 2100, co_labour_hours: 10 }], error: null }),
      from: (t: string) => t === 'change_orders' ? chain(null, { message: 'permission denied' })
        : t === 'job_costing' ? chain([{ project_id: 'p1', budget_labour_hours: 100, budget_labour: 30000, budget_material: 40000, budget_other: 11000 }])
        : chain([]),
    };
    const [j] = await loadRollup(fake as never, 'p1');
    expect(j.co_revenue).toBe(2310); expect(j.budget).toBe(83100);
  });
});

import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction } from '@/lib/module-tools';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-20';
const row = (r: Record<string, unknown>) => ({ id: 'x', title: 'T', status: 'Current', ...r }) as never;

describe('money deep guards', () => {
  it('caps tax and holdback at 100%', () => {
    for (const slug of ['invoices', 'progress-billing', 'change-orders']) {
      const mod = getModule(slug)!;
      const bad = parseRecord(mod, { title: 'T', tax_pct: 101, holdback_pct: 101, holdback_percent: 101 }, 'create');
      expect(bad.ok).toBe(false);
    }
    expect(parseRecord(getModule('receivables')!, { title: 'T', amount: -5 }, 'create').ok).toBe(false);
  });

  it('invoice dates run forwards', () => {
    const mod = getModule('invoices')!;
    expect(parseRecord(mod, { title: 'T', issue_date: '2026-12-20', due_date: '2026-12-01' }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'T', issue_date: '2026-12-20', holdback_release_date: '2026-12-01' }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'T', issue_date: '2026-12-20', due_date: '2027-01-19' }, 'create').ok).toBe(true);
  });

  it('zero amount cannot move past first step', () => {
    expect(parseRecord(getModule('payables')!, { title: 'T', amount: 0, status: 'Approved' }, 'create').ok).toBe(false);
    expect(parseRecord(getModule('payables')!, { title: 'T', amount: 0, status: 'To Approve' }, 'create').ok).toBe(true);
  });

  it('payables approve/pay guards', () => {
    const tools = getModuleTools('payables')!;
    expect(runAction(tools, 'approve', row({ status: 'To Approve', vendor: '', amount: 100 }), {}, TODAY)).toHaveProperty('error');
    expect(runAction(tools, 'approve', row({ status: 'To Approve', vendor: 'Westburne', amount: 0 }), {}, TODAY)).toHaveProperty('error');
    expect(runAction(tools, 'approve', row({ status: 'To Approve', vendor: 'Westburne', amount: 100, notes: '' }), {}, TODAY)).toHaveProperty('patch');
  });

  it('receivables duplicate and no-due findings', () => {
    const tools = getModuleTools('receivables')!;
    const rows = [row({ id: '1', client_name: 'Acme', amount: 500, due_date: '2026-12-01' }), row({ id: '2', client_name: 'acme', amount: 500, due_date: '2026-12-01' }), row({ id: '3', client_name: 'Beta', amount: 10 })];
    const texts = tools.findings!(rows as never, TODAY).map((f) => f.text).join(' ');
    expect(texts).toMatch(/billed twice/);
    expect(texts).toMatch(/no due date/);
  });

  it('vendor prefer blocked on lapsed paperwork, sub papers must be future', () => {
    const vendors = getModuleTools('vendors')!;
    expect(runAction(vendors, 'prefer', row({ status: 'Approved', insurance_expiry: '2026-01-01' }), {}, TODAY)).toHaveProperty('error');
    const sub = getModuleTools('sub-compliance')!;
    expect(runAction(sub, 'papers', row({ status: 'Compliant' }), { liability: '2026-01-01', wcb: '2027-01-01' }, TODAY)).toHaveProperty('error');
    expect(sub.findings!([row({ status: 'Non-Compliant', liability_expiry: '2026-01-01', wcb_clearance_expiry: '2027-01-01' })] as never, TODAY).map((f) => f.text).join(' ')).toMatch(/Keep off site/);
  });

  it('PO late delivery finding and facts', () => {
    const tools = getModuleTools('purchase-orders')!;
    const rows = [row({ status: 'Issued', vendor: 'Westburne', amount: 100, required_date: '2026-12-01', project_id: 'p' })];
    expect(tools.findings!(rows as never, TODAY).map((f) => f.text).join(' ')).toMatch(/late/);
    expect(tools.facts!(rows[0] as never, TODAY).map((f) => f.text).join(' ')).toMatch(/late/);
  });
});

import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction } from '@/lib/module-tools';
import { relatedLinksFor } from '@/lib/related-links';
import { CREATE_START_STATUS, statusChoices, statusMoveAllowed } from '@/lib/status-guards';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-20';
const row = (r: Record<string, unknown>) => ({ id: 'x', title: 'T', status: 'Current', notes: '', ...r }) as never;

describe('money maximum-depth lane', () => {
  it('money records start at the beginning of their workflow', () => {
    expect(CREATE_START_STATUS).toMatchObject({
      invoices: 'Draft',
      'change-orders': 'Draft',
      receivables: 'Current',
      payables: 'To Approve',
      'purchase-orders': 'Draft',
    });
    for (const [slug, status] of [
      ['invoices', 'Paid'],
      ['change-orders', 'Sent'],
      ['receivables', 'Collected'],
      ['payables', 'Paid'],
      ['purchase-orders', 'Received'],
    ] as const) {
      expect(parseRecord(getModule(slug)!, { title: 'T', status, amount: 10 }, 'create').ok, slug).toBe(false);
    }
    expect(parseRecord(getModule('payables')!, { title: 'T', status: 'To Approve', amount: 10 }, 'create').ok).toBe(true);
    expect(parseRecord(getModule('purchase-orders')!, { title: 'PO-1', status: 'Draft', amount: 10 }, 'create').ok).toBe(true);
  });

  it('generic moves cannot jump money workflows', () => {
    // Invoices: no Draft -> Paid, void never comes back, paid only undoes to Sent
    expect(statusMoveAllowed('invoices', 'Draft', 'Paid')).toBe(false);
    expect(statusMoveAllowed('invoices', 'Draft', 'Sent')).toBe(true);
    expect(statusMoveAllowed('invoices', 'Overdue', 'Paid')).toBe(true);
    expect(statusMoveAllowed('invoices', 'Paid', 'Void')).toBe(false);
    expect(statusMoveAllowed('invoices', 'Paid', 'Sent')).toBe(true);
    expect(statusMoveAllowed('invoices', 'Void', 'Draft')).toBe(false);
    // Change orders: approved only reopens through the signed route
    expect(statusMoveAllowed('change-orders', 'Draft', 'Rejected')).toBe(false);
    expect(statusMoveAllowed('change-orders', 'Sent', 'Rejected')).toBe(true);
    expect(statusMoveAllowed('change-orders', 'Approved', 'Draft')).toBe(false);
    // Guarded/captured moves are workflow-button only
    expect(statusMoveAllowed('payables', 'To Approve', 'Paid')).toBe(false);
    expect(statusMoveAllowed('payables', 'Approved', 'Paid')).toBe(false);
    expect(statusMoveAllowed('payables', 'Approved', 'To Approve')).toBe(true);
    expect(statusMoveAllowed('purchase-orders', 'Draft', 'Issued')).toBe(false);
    expect(statusMoveAllowed('purchase-orders', 'Received', 'Closed')).toBe(true);
    expect(statusMoveAllowed('receivables', '30 Days', 'Current')).toBe(false);
    expect(statusMoveAllowed('receivables', 'Current', 'Collected')).toBe(false);
    expect(statusMoveAllowed('vendors', 'Approved', 'Preferred')).toBe(false);
    expect(statusMoveAllowed('job-costing', 'On Track', 'Closed')).toBe(false);
    expect(statusChoices('receivables', '30 Days')).toEqual(['30 Days']);
    expect(statusChoices('progress-billing', 'Invoiced')).toEqual(['Invoiced', 'Draft']);
  });

  it('a supplier cannot be created Preferred with lapsed paperwork', () => {
    const vendors = getModule('vendors')!;
    expect(parseRecord(vendors, { title: 'V', status: 'Preferred', insurance_expiry: '2020-01-01' }, 'create').ok).toBe(false);
    expect(parseRecord(vendors, { title: 'V', status: 'Approved', insurance_expiry: '2020-01-01' }, 'create').ok).toBe(true);
    expect(parseRecord(vendors, { title: 'V', status: 'Preferred', insurance_expiry: '2099-01-01' }, 'create').ok).toBe(true);
  });

  it('paid, collected and closed money records reopen with a reason', () => {
    const payables = getModuleTools('payables')!;
    const reopened = runAction(payables, 'reopen', row({ status: 'Paid' }), { what: 'Cheque bounced' }, TODAY);
    expect(reopened).toHaveProperty('patch');
    if ('patch' in reopened) {
      expect(reopened.patch.status).toBe('To Approve');
      expect(String(reopened.patch.notes)).toMatch(/Cheque bounced/);
    }
    const receivables = getModuleTools('receivables')!;
    expect(runAction(receivables, 'reopen', row({ status: 'Collected' }), { what: 'Paid twice' }, TODAY)).toHaveProperty('patch');
    // One that follows an invoice cannot reopen here
    expect(runAction(receivables, 'reopen', row({ status: 'Collected', invoice_id: 'inv-1' }), { what: 'x' }, TODAY)).toHaveProperty('error');
    const pos = getModuleTools('purchase-orders')!;
    const po = runAction(pos, 'reopen', row({ status: 'Closed' }), { what: 'Short shipment' }, TODAY);
    expect(po).toHaveProperty('patch');
    if ('patch' in po) expect(po.patch.status).toBe('Received');
  });

  it('money findings name past-due bills, unlinked spend and duplicate orders', () => {
    const payables = getModuleTools('payables')!;
    const billTexts = payables
      .findings!([row({ status: 'Approved', vendor: 'Westburne', amount: 100, due_date: '2026-12-01' })] as never, TODAY)
      .map((f) => f.text)
      .join(' ');
    expect(billTexts).toMatch(/past due/);
    expect(billTexts).toMatch(/no purchase order/);
    expect(billTexts).toMatch(/no job|on no job/);

    const pos = getModuleTools('purchase-orders')!;
    const poTexts = pos
      .findings!(
        [
          row({ id: '1', status: 'Issued', vendor: 'Westburne', amount: 500, project_id: 'p1', required_date: '2027-01-01' }),
          row({ id: '2', status: 'Issued', vendor: 'westburne', amount: 500, project_id: 'p1', required_date: '2027-01-01' }),
          row({ id: '3', status: 'Draft', vendor: 'EECOL', amount: 10, created_at: '2026-11-01' }),
        ] as never,
        TODAY,
      )
      .map((f) => f.text)
      .join(' ');
    expect(poTexts).toMatch(/ordered twice/);
    expect(poTexts).toMatch(/unissued/);

    const vendors = getModuleTools('vendors')!;
    expect(
      vendors.findings!([row({ status: 'Approved', phone: '306-555-0100', insurance_expiry: '2027-01-05' })] as never, TODAY).map((f) => f.text).join(' '),
    ).toMatch(/ending soon/);
    const sub = getModuleTools('sub-compliance')!;
    expect(
      sub
        .findings!([row({ status: 'Expiring', liability_expiry: '2027-01-05', wcb_clearance_expiry: '2027-06-01', safety_cert_verified: true })] as never, TODAY)
        .map((f) => f.text)
        .join(' '),
    ).toMatch(/ending soon/);
  });

  it('form checks warn before money lands nowhere', () => {
    expect(getModuleTools('payables')!.check!({ vendor: 'V', amount: 10, due_date: '2020-01-01' }, TODAY).join(' ')).toMatch(/already passed/);
    expect(getModuleTools('purchase-orders')!.check!({ vendor: 'V', amount: 10, required_date: '2020-01-01' }, TODAY).join(' ')).toMatch(/already passed/);
    expect(getModuleTools('receivables')!.check!({ client_name: 'C', amount: 10, due_date: '2020-01-01' }, TODAY).join(' ')).toMatch(/already passed/);
  });

  it('money records link to the job, its costing and each other', () => {
    const project = '11111111-1111-4111-8111-111111111111';
    const invoiceLinks = relatedLinksFor('invoices', { project_id: project, client_name: 'Acme' });
    expect(invoiceLinks.map((l) => l.href)).toContain(`/job-costing/${project}`);
    expect(invoiceLinks.map((l) => l.href)).toContain(`/progress-billing?project=${project}`);
    expect(invoiceLinks.map((l) => l.href)).toContain('/receivables?q=Acme');

    const billLinks = relatedLinksFor('payables', { project_id: project, vendor: 'Westburne', purchase_order_id: '22222222-2222-4222-8222-222222222222' });
    expect(billLinks.map((l) => l.href)).toContain('/vendors?q=Westburne');
    expect(billLinks.map((l) => l.href)).toContain('/purchase-orders?q=22222222-2222-4222-8222-222222222222');
    expect(billLinks.map((l) => l.href)).toContain(`/job-costing/${project}`);

    const drawLinks = relatedLinksFor('progress-billing', { project_id: project, invoice_id: 'inv-9' });
    expect(drawLinks.map((l) => l.href)).toContain('/invoices/inv-9');
    expect(drawLinks.map((l) => l.href)).toContain(`/change-orders?project=${project}`);

    const poLinks = relatedLinksFor('purchase-orders', { vendor: 'EECOL' });
    expect(poLinks.map((l) => l.href)).toContain('/payables?q=EECOL');
    const vendorLinks = relatedLinksFor('vendors', { title: 'Westburne' });
    expect(vendorLinks.map((l) => l.href)).toContain('/sub-compliance?q=Westburne');
    const subLinks = relatedLinksFor('sub-compliance', { title: 'Apex' });
    expect(subLinks.map((l) => l.href)).toContain('/vendors?q=Apex');
  });
});

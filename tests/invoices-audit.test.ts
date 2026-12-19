// The Invoices, Draws and Stripe module at its edges: who may call each route, a payment sent twice, what a
// client is asked for after a part payment, failed loads, and the live database's timestamp dates.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ page: null as unknown, api: null as unknown }));
vi.mock('@/lib/context', async (original) => ({ ...(await original<typeof import('@/lib/context')>()), getPageContext: async () => mocks.page, getContext: async () => mocks.api }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

import InvoicePage from '@/app/(app)/invoices/[id]/page';
import DrawPage from '@/app/(app)/invoices/draws/[id]/page';
import PrintInvoice from '@/app/print/invoice/[id]/page';
import { POST as checkout } from '@/app/api/billing/checkout/route';
import { POST as portal } from '@/app/api/billing/portal/route';
import { GET as exportInvoices } from '@/app/api/exports/invoices/route';
import { GET as exportPayments } from '@/app/api/exports/payments/route';
import { DELETE as deletePayment } from '@/app/api/invoice-payments/[id]/route';
import { GET as getPayments, POST as postPayment } from '@/app/api/invoices/[id]/payments/route';
import { GET as getInvoice, PUT as putInvoice } from '@/app/api/invoices/[id]/route';
import { POST as invoiceFromDraw } from '@/app/api/progress-billing/[id]/invoice/route';
import { POST as drawFromProject } from '@/app/api/projects/[id]/draw/route';
import { POST as invoiceFromProject } from '@/app/api/projects/[id]/invoice/route';
import { lessPartPayments } from '@/lib/dashboard';
import { formatValue } from '@/lib/format';

const INVOICE = '11111111-1111-4111-8111-111111111111';
const DRAW = '22222222-2222-4222-8222-222222222222';
const PAY = '33333333-3333-4333-8333-333333333333';
const company = { id: '44444444-4444-4444-8444-444444444444', name: 'Alpha Electric', province: 'SK', subscription_status: 'active', trial_ends_at: '2030-01-01', current_period_end: null };

const invoice = (extra: Record<string, unknown> = {}) => ({
  id: INVOICE, title: 'Draw #1', status: 'Sent', notes: null, invoice_number: 1001, project_id: null, client_id: null, client_name: 'Cargill', client_address: null, issue_date: '2026-11-01', due_date: '2026-12-01',
  tax_pct: 5, holdback_pct: 10, holdback_release_date: null, amount: 1000, gst: 50, holdback_amount: 100, total: 950, paid_at: null, lines: [{ type: 'free', description: 'Work', amount: 1000 }], ...extra,
});
const payment = (extra: Record<string, unknown> = {}) => ({ id: PAY, invoice_id: INVOICE, amount: 400, paid_on: '2026-11-20', method: 'Cheque', reference: null, note: null, created_at: '2026-11-20T00:00:00Z', ...extra });

type Tables = Parameters<typeof fakeSupabase>[0];
function signIn(role: string, tables: Tables = {}, options: Parameters<typeof fakeSupabase>[1] & { canWrite?: boolean } = {}) {
  const supabase = fakeSupabase({ companies: [company], invoices: [], invoice_payments: [], projects: [], crm: [], progress_billing: [], ...tables }, { keys: { invoice_payments: 'id' }, ...options });
  const result = { status: 'ok', ctx: { supabase, role, canWrite: options.canWrite ?? true, company, user: { id: 'u1', email: 'owner@alpha.ca' } } };
  mocks.page = result;
  mocks.api = result;
  return supabase;
}
const withId = (id: string) => ({ params: Promise.resolve({ id }) });
const send = (method: string, body?: unknown) => new Request('https://app.test/api', { method, body: body === undefined ? undefined : JSON.stringify(body) });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('who may call each route', () => {
  const good = { amount: 100, paid_on: '2026-11-20', method: 'EFT' };
  const admin: [string, boolean, () => Promise<Response>][] = [
    ['read an invoice', false, () => getInvoice(send('GET'), withId(INVOICE))],
    ['save an invoice', true, () => putInvoice(send('PUT', { title: 'x' }), withId(INVOICE))],
    ['list payments', false, () => getPayments(send('GET'), withId(INVOICE))],
    ['record a payment', true, () => postPayment(send('POST', good), withId(INVOICE))],
    ['delete a payment', true, () => deletePayment(send('DELETE'), withId(PAY))],
    ['invoice a draw', true, () => invoiceFromDraw(send('POST'), withId(DRAW))],
    ['invoice a project', true, () => invoiceFromProject(send('POST'), withId(DRAW))],
    ['export invoices', false, () => exportInvoices()],
    ['export payments', false, () => exportPayments()],
  ];
  const billing: typeof admin = [
    ['start checkout', false, () => checkout()],
    ['open the billing portal', false, () => portal()],
  ];

  it.each([...admin, ...billing])('%s needs a session and an owner or admin', async (_name, _write, call) => {
    mocks.api = { status: 'signed-out' };
    expect((await call()).status).toBe(401);
    for (const role of ['electrician', 'foreman', 'project_manager']) {
      signIn(role);
      expect((await call()).status, role).toBe(403);
    }
  });

  it('a project manager can make a draw, a foreman cannot', async () => {
    mocks.api = { status: 'signed-out' };
    expect((await drawFromProject(send('POST'), withId(DRAW))).status).toBe(401);
    signIn('foreman');
    expect((await drawFromProject(send('POST'), withId(DRAW))).status).toBe(403);
    signIn('project_manager');
    expect((await drawFromProject(send('POST'), withId(DRAW))).status).toBe(201);
  });

  it.each(admin)('a lapsed company: %s', async (_name, write, call) => {
    signIn('owner', { invoices: [invoice()] }, { canWrite: false });
    expect((await call()).status).toBe(write ? 402 : 200);
  });
});

describe('a payment sent twice is recorded once', () => {
  const body = { id: PAY, amount: 400, paid_on: '2026-11-20', method: 'Cheque' };

  it('when the first answer was lost and the form is sent again', async () => {
    const db = signIn('owner', { invoices: [invoice()] });
    expect((await postPayment(send('POST', body), withId(INVOICE))).status).toBe(201);
    const again = await postPayment(send('POST', body), withId(INVOICE));
    expect(again.status).toBe(200);
    expect((await again.json()).payments).toHaveLength(1);
    expect(db.tables.invoice_payments).toHaveLength(1);
  });

  it('when that payment was the last one, which the database refuses for another reason', async () => {
    let refuse = false;
    signIn('owner', { invoices: [invoice()] }, { failOn: (c) => (refuse && c.op === 'insert' ? { code: 'P0001', message: 'Nothing is left to pay on this invoice.' } : null) });
    await postPayment(send('POST', { ...body, amount: 950 }), withId(INVOICE));
    refuse = true;
    expect((await postPayment(send('POST', { ...body, amount: 950 }), withId(INVOICE))).status).toBe(200);
    const other = await postPayment(send('POST', { ...body, id: DRAW, amount: 950 }), withId(INVOICE));
    expect(other.status).toBeGreaterThanOrEqual(400);
    expect((await other.json()).error).toMatch(/Nothing is left to pay/);
  });

  it('but the same id with other figures is refused, not passed off as saved', async () => {
    signIn('owner', { invoices: [invoice()] });
    await postPayment(send('POST', body), withId(INVOICE));
    expect((await postPayment(send('POST', { ...body, amount: 500 }), withId(INVOICE))).status).toBe(409);
  });

  it('two real payments of the same amount both count', async () => {
    const db = signIn('owner', { invoices: [invoice()] });
    await postPayment(send('POST', body), withId(INVOICE));
    await postPayment(send('POST', { ...body, id: DRAW }), withId(INVOICE));
    expect(db.tables.invoice_payments).toHaveLength(2);
  });

  it('an id that is not one is refused', async () => {
    signIn('owner', { invoices: [invoice()] });
    expect((await postPayment(send('POST', { ...body, id: 'x' }), withId(INVOICE))).status).toBe(400);
  });
});

describe('the printed invoice', () => {
  const print = async () => renderToStaticMarkup(await PrintInvoice(withId(INVOICE)));

  it('asks for the balance once part of it is paid', async () => {
    signIn('owner', { invoices: [invoice()], invoice_payments: [payment()] });
    const html = await print();
    expect(html).toContain('Payments received');
    expect(html).toMatch(/Balance due \(CAD\)<\/dt><dd>\$550\.00/);
    expect(html).not.toContain('Amount due');
  });

  it('owes nothing once paid through its payments', async () => {
    signIn('owner', { invoices: [invoice({ status: 'Paid', paid_at: '2026-12-01' })], invoice_payments: [payment(), payment({ id: DRAW, amount: 550 })] });
    expect(await print()).toMatch(/Balance due \(CAD\)<\/dt><dd>\$0\.00/);
  });

  it('is unchanged with no payments', async () => {
    signIn('owner', { invoices: [invoice()] });
    const html = await print();
    expect(html).toMatch(/Amount due \(CAD\)<\/dt><dd>\$950\.00/);
    expect(html).not.toContain('Payments received');
  });

  it('does not print a wrong balance when the payments cannot be read', async () => {
    signIn('owner', { invoices: [invoice()] }, { failOn: (c) => (c.table === 'invoice_payments' ? { message: 'down' } : null) });
    await expect(print()).rejects.toThrow('Could not load this invoice.');
  });

  it('dates PAID as a date when the database keeps a timestamp', async () => {
    signIn('owner', { invoices: [invoice({ status: 'Paid', paid_at: '2026-12-18T00:00:00+00:00' })] });
    const html = await print();
    expect(html).toContain(`PAID ${formatValue('date', '2026-12-18')}`);
    expect(html).not.toContain('T00:00');
  });
});

describe('dates', () => {
  it('a timestamp at midnight shows as its own day, whatever the time zone', () => {
    expect(formatValue('date', '2026-12-18T00:00:00+00:00')).toBe(formatValue('date', '2026-12-18'));
    expect(formatValue('date', '2026-12-18 00:00:00+00')).toBe(formatValue('date', '2026-12-18'));
    expect(formatValue('date', 'soon')).toBe('soon');
  });
});

describe('a failed load is an error, not an empty page', () => {
  const failing = (table: string) => ({ failOn: (c: { table: string }) => (c.table === table ? { message: 'down' } : null) });

  it.each(['projects', 'crm'])('the invoice page without its %s', async (table) => {
    signIn('owner', { invoices: [invoice()] }, failing(table));
    await expect(InvoicePage(withId(INVOICE))).rejects.toThrow('Could not load this invoice.');
  });

  it.each(['projects', 'invoices'])('the draw page without its %s', async (table) => {
    signIn('owner', { progress_billing: [{ id: DRAW, title: 'Draw #1', status: 'Invoiced', invoice_id: INVOICE }] }, failing(table));
    await expect(DrawPage(withId(DRAW))).rejects.toThrow('Could not load this draw.');
  });
});

describe('the Command Center counts what is still owed', () => {
  const figures = { outstanding: 3000, overdue: 2000, overdue_count: 2, over_30: 1000, over_60: 1000, over_90: 0 };

  it('takes part payments off, by how late the invoice is', () => {
    const open = [
      { due_date: '2026-12-31', invoice_payments: [{ amount: 100.1 }] },
      { due_date: '2026-12-18', invoice_payments: [{ amount: '200.20' }, { amount: 50 }] },
      { due_date: '2026-10-01', invoice_payments: [{ amount: 900 }] },
      { due_date: null, invoice_payments: [{ amount: 10 }] },
      { due_date: '2026-10-01', invoice_payments: [] },
    ];
    expect(lessPartPayments(figures, open, '2026-12-19')).toEqual({ outstanding: 1739.7, overdue: 849.8, overdue_count: 2, over_30: 100, over_60: 100, over_90: 0 });
  });

  it('changes nothing without part payments', () => {
    expect(lessPartPayments(figures, [], '2026-12-19')).toEqual(figures);
  });
});

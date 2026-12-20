// Exports/reporting rules with fixture data only: formula injection, CAD money, file names,
// the 100,000-row cap, invoice/payment reconciliation, and restricted-money hydration.
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { csvCell, csvMoney, csvResponse, safeCsvFilename, toCsv } from '@/lib/csv';
import { EXPORT_MAX_PAGES, EXPORT_PAGE, INVOICE_EXPORT_HEADER, PAYMENT_EXPORT_HEADER, invoiceExportRows, paymentExportRows, readAllPages } from '@/lib/exports';
import { exportFileName, hydrateRestrictedMoney, readAllRows } from '@/lib/company-export';

describe('CSV safety and money', () => {
  it('guards pipe and full-width formula starts, not just = + - @', () => {
    for (const evil of ['|calc', '｜calc', '  |2+2', '\u00a0=1+1', '\ufeff@SUM(A1)']) {
      expect(csvCell(evil).startsWith("'"), evil).toBe(true);
    }
    expect(csvCell('Smith | Sons')).toBe('Smith | Sons');
  });

  it('writes CAD money to the cent as a plain number, credits keeping their minus', () => {
    expect(csvCell(csvMoney(1000))).toBe('1000.00');
    expect(csvCell(csvMoney(-125.5))).toBe('-125.50');
    expect(csvCell(csvMoney(Number.NaN))).toBe('');
    expect(toCsv(['Amount (CAD)'], [[csvMoney(0)]])).toBe('\ufeffAmount (CAD)\r\n0.00\r\n');
  });

  it('an empty export is a header row, never a blank file', () => {
    expect(toCsv(INVOICE_EXPORT_HEADER, [])).toBe(`\ufeff${INVOICE_EXPORT_HEADER.join(',')}\r\n`);
    expect(INVOICE_EXPORT_HEADER.filter((h) => h.includes('(CAD)'))).toHaveLength(7);
    expect(PAYMENT_EXPORT_HEADER).toContain('Amount (CAD)');
  });

  it('file names are safe, never hidden or empty, and capped with the extension kept', () => {
    expect(safeCsvFilename('../../etc/passwd.csv')).toBe('etc-passwd.csv');
    expect(safeCsvFilename('.hidden.csv')).toBe('hidden.csv');
    expect(safeCsvFilename('///')).toBe('export.csv');
    expect(safeCsvFilename(`${'a'.repeat(200)}.csv`)).toHaveLength(120);
    expect(safeCsvFilename(`${'a'.repeat(200)}.csv`).endsWith('.csv')).toBe(true);
    const res = csvResponse('a\r\n', 'invoices.csv', { 'X-Export-Rows': '3' });
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Export-Rows')).toBe('3');
  });
});

describe('the row cap', () => {
  const pager = (total: number) => async (from: number, to: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(to + 1, total) - from) }, (_, i) => from + i),
    error: null,
  });

  it('exactly 100,000 rows is a whole file; one more is too many, never a partial file', async () => {
    const cap = EXPORT_PAGE * EXPORT_MAX_PAGES;
    const exact = await readAllPages(pager(cap));
    expect('rows' in exact && exact.rows).toHaveLength(cap);
    expect(await readAllPages(pager(cap + 1))).toEqual({ tooMany: true });
    const small = await readAllPages(pager(3));
    expect('rows' in small && small.rows).toEqual([0, 1, 2]);
  });
});

describe('invoice and payment reconciliation', () => {
  const invoice = (over: Record<string, unknown>) => ({
    invoice_number: 'INV-1', client_name: '=Evil Co', issue_date: '2026-11-01', due_date: '2026-12-01',
    amount: 1000, gst: 110, holdback_amount: 100, total: 1010, status: 'Sent', invoice_payments: [], ...over,
  }) as never;

  it('Total = Subtotal + Tax - Holdback and Paid + Balance = Total on a part-paid invoice', () => {
    const [row] = invoiceExportRows([invoice({ invoice_payments: [{ amount: 400 }, { amount: '10.10' }] })]);
    const money = row.slice(4, 11).map((c) => (c as { number: number }).number);
    expect(money).toEqual([1000, 110, 100, 1010, 410.1, 410.1, 599.9]);
    expect(money[3]).toBeCloseTo(money[0] + money[1] - money[2], 2);
    expect(money[4] + money[6]).toBeCloseTo(money[3], 2);
    // The typed client name can never run as a formula
    expect(toCsv(INVOICE_EXPORT_HEADER, [row])).toContain("'=Evil Co");
  });

  it('a by-hand Paid invoice shows Paid apart from Payments Recorded, so the payments file still reconciles', () => {
    const [row] = invoiceExportRows([invoice({ status: 'Paid', invoice_payments: [{ amount: 400 }] })]);
    const money = row.slice(4, 11).map((c) => (c as { number: number }).number);
    expect(money[4]).toBe(1010); // Paid
    expect(money[5]).toBe(400); // Payments Recorded = the payments file total for this invoice
    expect(money[6]).toBe(0); // Balance
  });

  it('a Void invoice keeps its total and number, with no balance owed', () => {
    const [row] = invoiceExportRows([invoice({ status: 'Void' })]);
    const money = row.slice(4, 11).map((c) => (c as { number: number }).number);
    expect(money[3]).toBe(1010);
    expect(money[6]).toBe(0);
    expect(row[11]).toBe('Void');
  });

  it('payments carry CAD money and typed text stays text', () => {
    const rows = paymentExportRows([{ paid_on: '2026-11-05', amount: '250.5', method: 'EFT', reference: '@ref', note: null, invoice: { invoice_number: 'INV-1', client_name: 'Cargill' } }]);
    expect(toCsv(PAYMENT_EXPORT_HEADER, rows)).toContain('250.50');
    expect(toCsv(PAYMENT_EXPORT_HEADER, rows)).toContain("'@ref");
  });
});

describe('company export completeness guards', () => {
  const rpcClient = (fn: (name: string, args: Record<string, unknown>) => { data: unknown; error: { message: string } | null }) =>
    ({ rpc: async (name: string, args: Record<string, unknown>) => fn(name, args) }) as unknown as SupabaseClient;

  it('hydrates restricted money in batches and merges it onto the rows', async () => {
    const calls: number[] = [];
    const client = rpcClient((name, args) => {
      expect(name).toBe('project_money');
      const ids = args.p_ids as string[];
      calls.push(ids.length);
      return { data: ids.map((id) => ({ id, contract_value: 5000 })), error: null };
    });
    const rows = Array.from({ length: 501 }, (_, i) => ({ id: `id-${i}`, title: `Job ${i}` }));
    const result = await hydrateRestrictedMoney(client, 'projects', rows);
    expect(calls).toEqual([500, 1]);
    expect('rows' in result && result.rows[500]).toMatchObject({ title: 'Job 500', contract_value: 5000 });
  });

  it('fails whole when the money function errors or does not answer for a row', async () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect('error' in (await hydrateRestrictedMoney(rpcClient(() => ({ data: null, error: { message: 'refused' } })), 'timecards', rows))).toBe(true);
    expect('error' in (await hydrateRestrictedMoney(rpcClient(() => ({ data: [{ id: 'a', labour_cost: 10 }], error: null })), 'timecards', rows))).toBe(true);
    expect('error' in (await hydrateRestrictedMoney(rpcClient(() => ({ data: true, error: null })), 'change_orders', rows))).toBe(true);
    // A table with no restricted money is untouched and makes no call
    const untouched = await hydrateRestrictedMoney(rpcClient(() => { throw new Error('must not be called'); }), 'crm', rows);
    expect(untouched).toEqual({ rows });
  });

  it('a table read that stops short of its count is an error, not a short file', async () => {
    const short = {
      from: () => {
        const builder = {
          select: () => builder,
          order: () => builder,
          range: () => builder,
          then: (resolve: (r: unknown) => unknown) => resolve({ data: [], error: null, count: 5 }),
        };
        return builder;
      },
    } as unknown as SupabaseClient;
    expect('error' in (await readAllRows(short, { table: 'crm', columns: '*', order: ['id'] }))).toBe(true);
  });

  it('the file name uses the company province day, not the UTC day', () => {
    // 02:00 UTC on Jan 1 is still Dec 31 in Saskatchewan
    expect(exportFileName('Alpha Electric', new Date('2027-01-01T02:00:00Z'), 'SK')).toBe('Scope-Iron-Pro-alpha-electric-2026-12-31.json');
    expect(exportFileName('Alpha Electric', new Date('2027-01-01T02:00:00Z'))).toBe('Scope-Iron-Pro-alpha-electric-2027-01-01.json');
  });
});

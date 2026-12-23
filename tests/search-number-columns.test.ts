// Production keeps invoice_number and co_number as integers, where the repo's schema has text. Searching them
// with ilike fails there (42883), which blanked invoices and change orders from search. These pin the fallback.
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOT_TEXT_COLUMN_ERROR, numberSafeFilter, searchFilter, typedNumber } from '@/lib/search';

const mocks = vi.hoisted(() => ({ require: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), requireApi: mocks.require }));

import { GET } from '@/app/api/search/route';

describe('a record number typed into search', () => {
  it('reads the number out of the common ways people type it', () => {
    for (const q of ['1042', '#1042', 'INV 1042', 'inv-1042', 'Invoice #1042', 'CO-1042', 'no. 1042']) expect(typedNumber(q), q).toBe(1042);
    for (const q of ['Smith', '1042 Main St', '10.5', '12345678901']) expect(typedNumber(q), q).toBeNull();
  });

  it('matches number columns exactly and keeps text columns matching anywhere', () => {
    expect(numberSafeFilter(['title', 'invoice_number', 'client_name'], '#1042')).toBe('title.ilike.%#1042%,client_name.ilike.%#1042%,invoice_number.eq.1042');
    expect(numberSafeFilter(['title', 'co_number'], 'Panel')).toBe('title.ilike.%Panel%');
    // Still one condition per column, and nothing typed can add another
    expect(numberSafeFilter(['title', 'co_number'], '7,id.neq.0')).toBe(searchFilter(['title'], '7,id.neq.0'));
  });
});

describe('the database side', () => {
  it('ilike on an integer column fails with the error the route retries on, and an exact match works', async () => {
    const db = new PGlite();
    await db.exec(`create table inv_int (title text, invoice_number integer); insert into inv_int values ('Panel job', 1042);
                   create table inv_text (title text, invoice_number text); insert into inv_text values ('Panel job', '1042');`);
    await expect(db.query(`select 1 from inv_int where invoice_number ilike '%1042%'`)).rejects.toMatchObject({ code: NOT_TEXT_COLUMN_ERROR });
    // PostgREST sends eq values as untyped literals, so the same filter works on either schema
    for (const t of ['inv_int', 'inv_text']) expect((await db.query(`select title from ${t} where invoice_number = '1042'`)).rows).toHaveLength(1);
    await db.close();
  }, 30_000);
});

describe('GET /api/search', () => {
  let filters: Record<string, string[]>;

  beforeEach(() => {
    filters = {};
    const rows: Record<string, Record<string, unknown>[]> = {
      invoices: [{ id: 'i1', status: 'Sent', title: 'Panel job', invoice_number: 1042, client_name: 'Smith' }],
      change_orders: [{ id: 'c1', status: 'Approved', title: 'Extra circuit', co_number: 1042 }],
    };
    const from = (table: string) => {
      const q = {
        select: () => q,
        or: (f: string) => ((filters[table] ??= []).push(f), q),
        order: () => q,
        limit: async () => {
          const f = filters[table].at(-1)!;
          // Like Production: ilike on an integer column is an error; an exact match finds the row
          if (/(invoice_number|co_number)\.ilike/.test(f)) return { data: null, error: { code: NOT_TEXT_COLUMN_ERROR, message: 'operator does not exist: integer ~~* unknown' } };
          return { data: /_number\.eq\.1042/.test(f) ? rows[table] ?? [] : [], error: null };
        },
      };
      return q;
    };
    mocks.require.mockResolvedValue({ role: 'owner', canWrite: true, supabase: { from } });
  });

  it('finds invoices and change orders by number where the column is an integer', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await GET(new Request('http://localhost/api/search?q=1042'));
    const body = (await res.json()) as { groups: { slug: string; hits: { id: string; detail: string | null }[] }[] };
    const bySlug = Object.fromEntries(body.groups.map((g) => [g.slug, g.hits]));
    expect(bySlug.invoices?.map((h) => h.id)).toEqual(['i1']);
    expect(bySlug['change-orders']?.map((h) => h.id)).toEqual(['c1']);
    expect(bySlug.invoices?.[0].detail).toBe('1042');
    // It tried text first, then the exact match, and logged nothing as a failure
    const invoiceColumns = ['title', 'invoice_number', 'client_name', 'client_address'];
    expect(filters.invoices).toEqual([searchFilter(invoiceColumns, '1042'), numberSafeFilter(invoiceColumns, '1042')]);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('still searches by name when the number columns are integers', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await GET(new Request('http://localhost/api/search?q=Panel'));
    expect(res.status).toBe(200);
    expect(filters.invoices.at(-1)).toBe('title.ilike.%Panel%,client_name.ilike.%Panel%,client_address.ilike.%Panel%');
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

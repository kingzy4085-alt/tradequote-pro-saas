// The Estimates module end to end at its edges: what the screen shows against what the database stores,
// limits on rates, failed loads, who may call each route, and uploads the host will refuse.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { bootDb, type TestDb } from './helpers/db';

const mocks = vi.hoisted(() => ({ page: null as unknown, api: null as unknown }));
vi.mock('@/lib/context', async (original) => ({ ...(await original<typeof import('@/lib/context')>()), getPageContext: async () => mocks.page, getContext: async () => mocks.api }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

import EstimatePage from '@/app/(app)/estimates/[id]/page';
import PrintEstimate from '@/app/print/estimate/[id]/page';
import { AiScopeUpload } from '@/components/estimates/AiScopeUpload';
import { EstimateLinesSchema, estimateTotals, roundedLine, type EstimateLine } from '@/lib/estimate-math';
import { headerForSave } from '@/lib/estimate-helpers';
import { getModule } from '@/lib/modules';
import { MAX_UPLOAD_BYTES, tooBigToUpload } from '@/lib/upload-limits';
import { parseRecord } from '@/lib/validation';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const users = { owner: { id: id(1), email: 'owner@alpha.ca' }, crew: { id: id(2), email: 'crew@alpha.ca' }, other: { id: id(3), email: 'owner@bravo.ca' } };
type U = keyof typeof users;
let t: TestDb<U>;
let estimate: string;

beforeAll(async () => {
  t = await bootDb(users);
  await t.as('owner', `select public.create_company('Alpha Electric', 'SK', 'Olive')`);
  await t.as('other', `select public.create_company('Bravo Power', 'ON', 'Bob')`);
  await t.asSystem(`insert into public.company_users (company_id, user_id, role) select company_id, $1, 'electrician' from public.company_users where user_id = $2`, [users.crew.id, users.owner.id]);
  estimate = (await t.as<{ id: string }>('owner', `insert into public.estimates (title, status, labour_rate, markup_percentage, tax_percentage) values ('Shop', 'Draft', 97.35, 17.5, 11) returning id`))[0].id;
}, 120_000);
beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

const line = (quantity: number | string, material_unit_cost: number | string, labour_hours_per_unit: number | string): EstimateLine => ({ description: 'Line', quantity, unit: 'ea', material_unit_cost, labour_hours_per_unit });

describe('the total on screen is the total that is saved', () => {
  const saved = async (items: EstimateLine[]) => {
    const parsed = EstimateLinesSchema.parse({ items });
    await t.as('owner', `select public.save_estimate_items($1, $2::jsonb)`, [estimate, JSON.stringify(parsed.items)]);
    return Number((await t.as<{ total_amount: string }>('owner', `select total_amount from public.estimates where id = $1`, [estimate]))[0].total_amount);
  };

  it('for a price typed with a fraction of a cent', async () => {
    const items = [line(1000, 0.125, 0)];
    expect(estimateTotals(items, 97.35, 17.5, 11).total).toBe(await saved(items));
  });

  it('for more decimals than a quantity or hours can hold', async () => {
    const items = [line('1234.56789', '9.99', '0.12345'), line('0.3333333', '1500', '7.77777')];
    expect(estimateTotals(items, 97.35, 17.5, 11).total).toBe(await saved(items));
  });

  it('for two hundred mixed estimates', async () => {
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) {
      const items = Array.from({ length: 1 + Math.floor(r() * 5) }, () => line(r() * 200, r() * 90, r() * 3));
      expect(estimateTotals(items, 97.35, 17.5, 11).total, JSON.stringify(items)).toBe(await saved(items));
    }
  }, 60_000);

  it('for blank and zero boxes, and the same save twice changes nothing', async () => {
    expect(await saved([line('', '', '')])).toBe(0);
    const items = [line(2, 10, 1)];
    const once = await saved(items);
    const ids = await t.as('owner', `select id from public.estimate_items where estimate_id = $1`, [estimate]);
    expect(await saved(items)).toBe(once);
    expect(await t.as('owner', `select id from public.estimate_items where estimate_id = $1`, [estimate])).toEqual(ids);
  });

  it('shows each line the way it is stored', () => {
    expect(roundedLine(line('1.23456', '0.125', '0.0005'))).toMatchObject({ quantity: 1.235, material_unit_cost: 0.13, labour_hours_per_unit: 0.001 });
  });
});

describe('rates', () => {
  const mod = getModule('estimates')!;
  it.each([['labour_rate', -1], ['markup_percentage', -0.5], ['markup_percentage', 1001], ['tax_percentage', -5], ['tax_percentage', 101]])('refuses %s of %s', (key, value) => {
    const r = parseRecord(mod, { [key as string]: value }, 'update');
    expect(r.ok).toBe(false);
  });
  it('accepts zero and ordinary rates', () => {
    expect(parseRecord(mod, { labour_rate: 0, markup_percentage: 0, tax_percentage: 0 }, 'update').ok).toBe(true);
    expect(parseRecord(mod, { labour_rate: 125, markup_percentage: 17.5, tax_percentage: 14.975 }, 'update').ok).toBe(true);
  });
  it('saves a cleared rate as zero, so an old one cannot come back', () => {
    expect(headerForSave({ title: 'Shop', labour_rate: ' ', markup_percentage: '', tax_percentage: '5' })).toEqual({ title: 'Shop', labour_rate: '0', markup_percentage: '0', tax_percentage: '5' });
  });
});

describe('a failed load is never shown as an empty estimate', () => {
  // Saving from an editor that opened blank by mistake would replace the real lines with nothing
  const client = (broken: string) => ({
    from: (table: string) => {
      const answer = table === broken ? { data: null, error: { code: '57014', message: 'timeout' } } : { data: table === 'estimate_items' ? [] : table === 'estimates' ? { id: estimate, title: 'Shop' } : null, error: null };
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(answer).then(ok, no) };
      for (const m of ['select', 'eq', 'order', 'maybeSingle']) q[m] = () => q;
      return q;
    },
  });
  const open = (broken: string) => {
    mocks.page = { status: 'ok', ctx: { supabase: client(broken), role: 'owner', canWrite: true, company: { id: id(9), province: 'SK' } } };
    return { params: Promise.resolve({ id: estimate }) };
  };
  it.each(['estimate_items', 'estimates', 'proposals'])('in the editor, when %s cannot be read', async (table) => {
    await expect(EstimatePage(open(table))).rejects.toThrow('could not be loaded');
  });
  it('on the printed preview', async () => {
    await expect(PrintEstimate(open('estimate_items'))).rejects.toThrow('could not be loaded');
  });
});

describe('who can reach an estimate', () => {
  type Handler = (request: Request, args: { params: Promise<{ id: string; module: string }> }) => Promise<Response>;
  const args = () => ({ params: Promise.resolve({ id: estimate, module: 'estimates' }) });
  const request = (method: string) => new Request('http://localhost/api', { method, ...(method === 'GET' ? {} : { body: '{}' }) });
  async function routes(): Promise<[string, string, Handler][]> {
    const [items, convert, record, list, assemblies, assembly, starters, book, reference, starter, draft, voice, scope, fromTemplate] = await Promise.all([
      import('@/app/api/estimates/[id]/items/route'), import('@/app/api/estimates/[id]/convert/route'), import('@/app/api/modules/[module]/[id]/route'), import('@/app/api/modules/[module]/route'),
      import('@/app/api/assemblies/route'), import('@/app/api/assemblies/[id]/route'), import('@/app/api/assemblies/starters/route'), import('@/app/api/price-book/route'), import('@/app/api/price-book/reference/route'),
      import('@/app/api/starter-estimate/route'), import('@/app/api/ai/estimate/route'), import('@/app/api/ai/parse-voice/route'), import('@/app/api/ai/extract-scope/route'),
      import('@/app/api/estimates/from-template/route'),
    ]);
    return Object.entries({ items, convert, record, list, assemblies, assembly, starters, book, reference, starter, draft, voice, scope, fromTemplate }).flatMap(([name, mod]) =>
      ['GET', 'POST', 'PUT', 'DELETE'].flatMap((m): [string, string, Handler][] => (m in mod ? [[`${m} ${name}`, m, (mod as unknown as Record<string, Handler>)[m]]] : []))
    );
  }
  // Any database call fails the test: a refused caller must be turned away before one is made
  const untouched = { from: () => { throw new Error('database reached'); }, rpc: () => { throw new Error('database reached'); } };
  const as = (role: string, canWrite = true) => ({ status: 'ok', ctx: { supabase: untouched, role, canWrite, company: { id: id(9), province: 'SK' }, user: { id: id(1) } } });

  it('refuses a signed-out visitor, a crew member and, for changes, a lapsed company on every route', async () => {
    const all = await routes();
    expect(all.length).toBeGreaterThanOrEqual(18);
    for (const [name, method, handler] of all) {
      mocks.api = { status: 'signed-out' };
      expect((await handler(request(method), args())).status, `${name} signed out`).toBe(401);
      mocks.api = as('electrician');
      expect((await handler(request(method), args())).status, `${name} crew`).toBe(403);
      if (method === 'GET') continue;
      mocks.api = as('owner', false);
      expect((await handler(request(method), args())).status, `${name} lapsed`).toBe(402);
    }
  });

  it('keeps another company and the crew out in the database too', async () => {
    for (const who of ['other', 'crew'] as const) {
      expect(await t.as(who, `select id from public.estimates where id = $1`, [estimate]), who).toEqual([]);
      expect(await t.as(who, `select id from public.estimate_items where estimate_id = $1`, [estimate]), who).toEqual([]);
      await expect(t.as(who, `select public.save_estimate_items($1, '[]'::jsonb)`, [estimate]), who).rejects.toThrow(/not found/i);
      await expect(t.as(who, `select public.create_proposal_from_estimate($1)`, [estimate]), who).rejects.toThrow(/not found/i);
    }
  });
});

describe('uploads', () => {
  it('are checked against what the host accepts, which is 4.5 MB for the whole request', () => {
    expect(MAX_UPLOAD_BYTES).toBeLessThan(4_500_000);
    expect(tooBigToUpload([{ size: 2_500_000 }, { size: 2_500_000 }])).toBe(true);
    expect(tooBigToUpload([{ size: MAX_UPLOAD_BYTES }])).toBe(false);
  });
  it('only offer the file types the scope reader takes', () => {
    const html = renderToStaticMarkup(createElement(AiScopeUpload, {}));
    expect(html).not.toMatch(/\.docx?|\.txt/);
    expect(html).toContain('.pdf');
  });
});

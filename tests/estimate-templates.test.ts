// Estimate templates: the built-in jobs, the company's own, and the whole way from a new company to a proposal
// sent to a client. The routes are the real ones, on the real database rules. Only sign-in and the outgoing
// email are stand-ins.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bootDb, type TestDb } from './helpers/db';

const mocks = vi.hoisted(() => ({ server: null as unknown, send: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => null, createSupabaseServerClient: async () => mocks.server }));
vi.mock('@/lib/email', async (original) => ({ ...(await original<typeof import('@/lib/email')>()), sendEmail: (...a: unknown[]) => (mocks.send as (...x: unknown[]) => unknown)(...a) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));

import EstimateEditor from '@/app/(app)/estimates/[id]/estimate-editor';
import { GET as listAssemblies, POST as addAssembly } from '@/app/api/assemblies/route';
import { DELETE as deleteAssembly, PUT as putAssembly } from '@/app/api/assemblies/[id]/route';
import { POST as loadStarters } from '@/app/api/assemblies/starters/route';
import { POST as convert } from '@/app/api/estimates/[id]/convert/route';
import { GET as getItems, PUT as putItems } from '@/app/api/estimates/[id]/items/route';
import { POST as fromTemplate } from '@/app/api/estimates/from-template/route';
import { GET as getModuleRecord, PUT as putModuleRecord } from '@/app/api/modules/[module]/[id]/route';
import { POST as onboarding } from '@/app/api/onboarding/route';
import { POST as emailProposal } from '@/app/api/proposals/[id]/email/route';
import { POST as starterEstimate } from '@/app/api/starter-estimate/route';
import TemplatePicker from '@/components/estimates/template-picker';
import { JOB_TEMPLATES } from '@/components/marketing/job-templates';
import ModulePage from '@/components/module-page';
import { buildQuote } from '@/components/marketing/quote-math';
import { JOB_TEMPLATE_CATEGORY, STARTER_ASSEMBLIES, type Assembly } from '@/lib/assemblies';
import { billingRate, getItem, salesTax } from '@/lib/costbook';
import { proposalReadiness } from '@/lib/estimate-helpers';
import { estimateTotals, type EstimateLine } from '@/lib/estimate-math';
import { ESTIMATE_SEEDS, getSeed, seedLines } from '@/lib/estimate-templates';
import { isPermitLine } from '@/lib/industrial';
import { hashPortalToken } from '@/lib/portal';
import { PROVINCES } from '@/lib/provinces';
import { TRADES } from '@/lib/starter-estimate';

const seed = (id: string) => getSeed(id)!;
/** Parts the job needs that the cost book has no price for. */
const UNPRICED: Record<string, string[]> = {
  'service-200a': ['Service mast parts, overhead service only'],
  'hot-tub': ['50 A GFCI breaker or spa panel', 'Teck connectors', 'Flexible conduit and fittings at the hot tub'],
  'shop-garage': ['Teck connectors'],
};
/** What the seed comes to before tax for a company on the standard 15% markup and the province's suggested labour rate. */
const beforeTax = (id: string, province: string) => {
  const s = seed(id);
  return Math.round(estimateTotals(seedLines(s, province), billingRate(s.labourClass, province), 15, 0).total);
};

describe('the built-in templates', () => {
  it('are the six jobs asked for, each with its own id and a trade we sell to', () => {
    expect(ESTIMATE_SEEDS.map((s) => s.name)).toEqual(['200 A service upgrade', 'Panel swap', 'Basement rough-in', 'Hot tub circuit', 'EV charger install', 'Shop or garage wiring']);
    expect(new Set(ESTIMATE_SEEDS.map((s) => s.id)).size).toBe(ESTIMATE_SEEDS.length);
    for (const s of ESTIMATE_SEEDS) expect(TRADES.map((t) => t.id)).toContain(s.trade);
  });

  it('only use codes the cost book has, and public jobs that exist', () => {
    for (const s of ESTIMATE_SEEDS) {
      if ('job' in s) {
        // An unknown job would quietly fall back to the first one
        const job = JOB_TEMPLATES.find((t) => t.id === s.job);
        expect(job, s.id).toBeTruthy();
        expect(s.size).toBeGreaterThanOrEqual(job!.scale.min);
        expect(s.size).toBeLessThanOrEqual(job!.scale.max);
      } else for (const l of s.lines) if (!('hours' in l)) expect(getItem(l[0]), `${s.id} ${l[0]}`).toBeTruthy();
    }
  });

  it('price every cost book line in every province, and never leave one blank', () => {
    for (const s of ESTIMATE_SEEDS) {
      for (const { code } of PROVINCES) {
        const lines = seedLines(s, code);
        const unpriced = lines.filter((l) => !(Number(l.material_unit_cost) > 0) && !(Number(l.labour_hours_per_unit) > 0)).map((l) => l.description);
        // Only what the contractor has to price: the permit and the parts above
        expect(unpriced.filter((d) => !d.startsWith('Permit: ')), `${s.id} ${code}`).toEqual(UNPRICED[s.id] ?? []);
        expect(lines.filter(isPermitLine), `${s.id} ${code}`).toHaveLength(1);
        for (const l of lines) expect(l.description.trim() && l.unit.trim() && Number(l.quantity) > 0, `${s.id} ${code} ${l.description}`).toBeTruthy();
      }
    }
  });

  it('come to a sensible price before tax and permit: a slipped unit or quantity would land far outside', () => {
    // At 15% markup and the province's suggested labour rate, with the cost book checked 2026-11. The room around each is for the cost book's own updates.
    const expected: Record<string, [sk: number, on: number]> = {
      'service-200a': [4891, 4654],
      'panel-swap': [2305, 2194],
      'basement-rough-in': [2866, 2693],
      'hot-tub': [1312, 1247],
      'ev-charger': [2118, 2038],
      'shop-garage': [5152, 4885],
    };
    for (const s of ESTIMATE_SEEDS) {
      ['SK', 'ON'].forEach((province, i) => {
        const was = expected[s.id][i];
        expect(Math.abs(beforeTax(s.id, province) - was) / was, `${s.id} ${province}: ${beforeTax(s.id, province)}, was ${was}`).toBeLessThan(0.25);
      });
    }
  });

  it('match the public quote tools line for line, where the job is the same one', () => {
    for (const s of ESTIMATE_SEEDS) {
      if (!('job' in s)) continue;
      const quote = buildQuote({ templateId: s.job, region: 'AB', markupPct: 15, size: s.size });
      expect(seedLines(s, 'AB').filter((l) => !isPermitLine(l) && !UNPRICED[s.id]?.includes(l.description)), s.id).toEqual(quote.estimateLines);
    }
  });

  it('use the company’s own saved price and hours first', () => {
    const own = seedLines(seed('hot-tub'), 'SK', [{ itemCode: 'TECK90-6-3', unitCost: 20, labourHours: 0.2 }]);
    expect(own.find((l) => l.description.includes('Teck90'))).toMatchObject({ quantity: 15, material_unit_cost: 20, labour_hours_per_unit: 0.2 });
  });

  it('warn before the $0 lines go to a client', () => {
    for (const s of ESTIMATE_SEEDS) {
      const { block, confirm } = proposalReadiness(seedLines(s, 'SK'), 1000, 100);
      expect(block).toBeNull();
      const parts = [...(UNPRICED[s.id] ?? []), 'Permit: '];
      expect(confirm.join(' '), s.id).toContain(`${parts.length} line${parts.length === 1 ? ' has' : 's have'} no material cost`);
      // The warning names the first three
      for (const part of parts.slice(0, 3)) expect(confirm.join(' '), s.id).toContain(part);
    }
  });

  it('say nothing a client could read as a promise about code, safety or a pass', () => {
    for (const s of ESTIMATE_SEEDS) {
      const words = [s.name, s.blurb, s.scope, ...seedLines(s, 'SK').map((l) => l.description)].join(' ');
      // A note to the contractor would still be there once the line is priced
      expect(words, s.id).not.toMatch(/your price/i);
      expect(words, s.id).not.toMatch(/compl(y|ies|iant|iance)|up to code|meets? (the )?code|to code|certif|guarantee|approved|safe\b|passed/i);
      expect(s.scope, s.id).toContain('Not included: permit and inspection fees unless priced below, ');
      // A part that has its own line must not also be ruled out
      expect(s.scope, s.id).not.toMatch(/Teck connector|conduit|mast/);
    }
  });

  it('stay out of the public pickers and the demo, except the three that came from there', () => {
    const names = JOB_TEMPLATES.map((t) => t.name);
    for (const id of ['basement-rough-in', 'hot-tub', 'shop-garage']) {
      expect(JOB_TEMPLATES.some((t) => t.id === id)).toBe(false);
      expect(names).not.toContain(seed(id).name);
    }
  });
});

describe('where "Start from template" shows', () => {
  const page = (canWrite: boolean) => renderToStaticMarkup(createElement(ModulePage, { slug: 'estimates', canWrite, canDelete: canWrite }));

  it('at the top of Estimates for someone who can write, above the calculators and the list', () => {
    const html = page(true);
    expect(html).toContain('Start from template');
    expect(html.indexOf('Start from template')).toBeLessThan(html.indexOf('data-testid="calculator-hub"'));
    expect(page(false)).not.toContain('Start from template');
    expect(renderToStaticMarkup(createElement(ModulePage, { slug: 'invoices', canWrite: true, canDelete: true }))).not.toContain('Start from template');
  });

  it('lists every built-in job as a full-size button, one tap in', () => {
    const html = renderToStaticMarkup(createElement(TemplatePicker));
    expect(html).toMatch(/<details (?![^>]*open)/);
    expect(html).toMatch(/<summary[^>]*min-h-\[48px\]/);
    for (const s of ESTIMATE_SEEDS) expect(html).toContain(s.name);
    expect(html).toContain('Built in: Electrical');
    // Other trades get a heading once they have a template
    expect(html).not.toContain('Built in: Plumbing');
    expect(html.match(/<li/g)).toHaveLength(ESTIMATE_SEEDS.length);
    for (const button of html.match(/<button[^>]*>/g)!) expect(button).toContain('min-h-[48px]');
  });

  it('the pipeline’s New Estimate opens the form with the templates above it', () => {
    expect(readFileSync('app/(app)/pipeline/page.tsx', 'utf8')).toContain('<ButtonLink href="/estimates?new=1">+ New Estimate</ButtonLink>');
  });

  it('the editor offers Save as template, even once the lines are locked with a sent proposal', () => {
    const editor = (canWrite: boolean, status?: string) =>
      renderToStaticMarkup(
        createElement(EstimateEditor, {
          estimate: { id: 'e1', title: 'Hot tub', status: 'Draft', labour_rate: 100, markup_percentage: 15, tax_percentage: 11 },
          initialItems: [{ description: 'Cable', quantity: 1, unit: 'm', material_unit_cost: 5, labour_hours_per_unit: 0.1 }],
          statuses: ['Draft'],
          proposal: status ? { id: 'p1', status } : null,
          canWrite,
        })
      );
    expect(editor(true)).toContain('Save as template');
    expect(editor(true, 'Sent')).toContain('Save as template');
    expect(editor(true, 'Sent')).not.toContain('Save lines as assembly');
    expect(editor(false)).not.toContain('Save as template');
  });
});

const uid = (n: number) => `00000000-0000-4000-8000-000000000b0${n}`;
const USERS = {
  newcomer: { id: uid(1), email: 'new@shop.test' },
  owner: { id: uid(2), email: 'owner@one.test' },
  pm: { id: uid(3), email: 'pm@one.test' },
  foreman: { id: uid(4), email: 'foreman@one.test' },
  crew: { id: uid(5), email: 'crew@one.test' },
  rival: { id: uid(6), email: 'owner@two.test' },
  painter: { id: uid(7), email: 'mb@shop.test' },
  electricianMb: { id: uid(8), email: 'mbe@shop.test' },
};
type U = keyof typeof USERS;
let t: TestDb<U>;
let company: string;

// The test database is one connection that switches user per statement, so statements take turns
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(work: () => Promise<T>): Promise<T> => {
  const next = turn.then(work, work);
  turn = next.catch(() => {});
  return next;
};
const quote = (c: string) => `"${c.trim()}"`;
/** `name:table(a, b)` in a select list, as the database API reads it. The rows inside go through row security too. */
function embed(part: string): string {
  const [, alias, table, cols] = /^(\w+):(\w+)\((.*)\)$/s.exec(part)!;
  const obj = `json_build_object(${cols.split(',').map((c) => `'${c.trim()}', x.${quote(c)}`).join(', ')})`;
  if (table === 'companies') return `(select ${obj} from public.companies x where x.id = t.company_id) as ${quote(alias)}`;
  if (table === 'assembly_lines') return `(select coalesce(json_agg(${obj}), '[]'::json) from public.assembly_lines x where x.assembly_id = t.id) as ${quote(alias)}`;
  throw new Error(`No embed for ${table}`);
}
const columns = (list: string) => (list.match(/\s*\w+:\w+\([^)]*\)|[^,]+/g) ?? []).map((c) => c.trim()).filter(Boolean).map((c) => (c.includes('(') ? embed(c) : c === '*' ? 't.*' : `t.${quote(c)}`)).join(', ');

/** The database API as the routes call it, run as one signed-in user so row security and grants apply. */
function clientFor(who: U, failRpc?: string) {
  const run = (sql: string, params: unknown[]) =>
    inTurn(() => t.as<Record<string, unknown>>(who, sql, params)).then(
      (rows) => ({ data: rows, error: null }),
      (e: { code?: string; message: string }) => ({ data: null, error: { code: e.code, message: e.message } })
    );
  return {
    auth: { getUser: async () => ({ data: { user: USERS[who] }, error: null }) },
    async rpc(name: string, args: Record<string, unknown> = {}) {
      if (name === failRpc) return { data: null, error: { code: '22P02', message: 'broken for the test' } };
      const keys = Object.keys(args);
      const params = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
      const marks = keys.map((k, i) => `${k} => $${i + 1}${args[k] !== null && typeof args[k] === 'object' ? '::jsonb' : ''}`).join(', ');
      const { data, error } = await run(`select public.${name}(${marks}) as r`, params);
      return { data: data ? data[0].r : null, error };
    },
    from(table: string) {
      const params: unknown[] = [];
      const where: string[] = [];
      const order: string[] = [];
      let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
      let cols = '*';
      let values: Record<string, unknown> = {};
      let tail = '';
      let head = false;
      const exec = async () => {
        const filter = where.length ? ` where ${where.join(' and ')}` : '';
        if (head) {
          const { data, error } = await run(`select count(*)::int as n from public.${table} t${filter}`, params);
          return { data: null, error, count: data ? (data[0].n as number) : null };
        }
        const set = () => Object.entries(values).map(([k, v]) => [quote(k), `$${params.push(v)}`]);
        if (op === 'insert') {
          const pairs = set();
          return run(`insert into public.${table} as t (${pairs.map((p) => p[0]).join(', ')}) values (${pairs.map((p) => p[1]).join(', ')}) returning ${columns(cols)}`, params);
        }
        if (op === 'update') return run(`update public.${table} t set ${set().map((p) => p.join(' = ')).join(', ')}${filter} returning ${columns(cols)}`, params);
        if (op === 'delete') return run(`delete from public.${table} t${filter} returning t.id`, params);
        return run(`select ${columns(cols)} from public.${table} t${filter}${order.length ? ` order by ${order.join(', ')}` : ''}${tail}`, params);
      };
      const one = async () => {
        const r = await exec();
        return { ...r, data: r.data?.[0] ?? null };
      };
      const compare = (c: string, how: string, v: unknown) => (where.push(`t.${quote(c)} ${how} $${params.push(v)}`), b);
      const b = {
        select: (c: string, o?: { head?: boolean }) => ((cols = c), (head = !!o?.head), b),
        insert: (v: Record<string, unknown>) => ((op = 'insert'), (values = v), (cols = 'id'), b),
        // Without a select the API returns nothing, and may not be allowed to read the row back
        update: (v: Record<string, unknown>) => ((op = 'update'), (values = v), (cols = 'id'), b),
        delete: () => ((op = 'delete'), b),
        eq: (c: string, v: unknown) => compare(c, '=', v),
        neq: (c: string, v: unknown) => compare(c, '<>', v),
        like: (c: string, v: unknown) => compare(c, 'like', v),
        order: (c: string, o?: { ascending?: boolean }) => (order.push(`t.${quote(c)} ${o?.ascending === false ? 'desc' : 'asc'}`), b),
        limit: (n: number) => ((tail = ` limit ${n}`), b),
        maybeSingle: one,
        single: one,
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => exec().then(ok, bad),
      };
      return b;
    },
  };
}
const signIn = (who: U, failRpc?: string) => void (mocks.server = clientFor(who, failRpc));

type Json = { data?: any; error?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
const send = (method: string, body?: unknown) => new Request('https://app.test/api', { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
const answer = async (res: Response) => ({ status: res.status, json: (await res.json()) as Json });
const at = <P extends object>(params: P) => ({ params: Promise.resolve(params) });
const start = async (body: unknown) => answer(await fromTemplate(send('POST', body)));
const estimateRow = async (id: string) => (await inTurn(() => t.asSystem<Record<string, unknown>>('select * from public.estimates where id = $1', [id])))[0];
const estimateCount = async () => (await inTurn(() => t.asSystem<{ n: number }>('select count(*)::int n from public.estimates')))[0].n;
const itemsOf = async (id: string) => ((await answer(await getItems(send('GET'), at({ id })))).json.data as EstimateLine[]).map((l) => ({ description: l.description, quantity: Number(l.quantity), unit: l.unit, material_unit_cost: Number(l.material_unit_cost), labour_hours_per_unit: Number(l.labour_hours_per_unit) }));

beforeAll(async () => {
  for (const [k, v] of Object.entries({ BREVO_API_KEY: 'test-key', EMAIL_FROM: 'Scope Iron Pro <mail@app.test>', EMAIL_REPLY_TO: '', BUSINESS_NAME: 'Test Business', BUSINESS_MAILING_ADDRESS: '1 Test St', UNSUBSCRIBE_SECRET: 'x'.repeat(40), NEXT_PUBLIC_SITE_URL: 'https://app.test', OPERATOR_EMAIL: '' })) vi.stubEnv(k, v);
  mocks.send = vi.fn(async () => ({ ok: true }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  t = await bootDb(USERS);
  company = await t.createCompany('owner', 'One Electric', 'SK');
  await t.join('owner', 'pm', 'project_manager');
  await t.join('owner', 'foreman', 'foreman');
  await t.join('owner', 'crew', 'electrician');
  await t.createCompany('rival', 'Two Electric', 'AB');
}, 120_000);
afterAll(() => vi.unstubAllEnvs());

describe('a new company, from signing up to a proposal sent to the client', () => {
  it('goes the whole way on the real routes', async () => {
    signIn('newcomer');

    // 1. Set up the company. It starts on Ontario's 13%, not the database's 5%
    expect((await answer(await onboarding(send('POST', { action: 'create', fullName: 'Sam Lee', companyName: 'Lee Electric', province: 'ON', trade: 'electrical' })))).status).toBe(200);
    const [co] = await inTurn(() => t.asSystem<{ id: string; default_tax: string }>("select id, default_tax from public.companies where name = 'Lee Electric'"));
    expect(Number(co.default_tax)).toBe(13);
    // The sample estimate onboarding opens is still made, and doesn't get in the way
    expect((await answer(await starterEstimate(send('POST', { trade: 'electrical' })))).status).toBe(201);

    // 2. Start from the hot tub template
    const made = await start({ seed: 'hot-tub' });
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    const id = made.json.data.id as string;
    const est = await estimateRow(id);
    expect(est).toMatchObject({ company_id: co.id, title: 'Hot tub circuit', status: 'Draft', scope: seed('hot-tub').scope });
    expect(Number(est.tax_percentage)).toBe(13);
    expect(Number(est.labour_rate)).toBe(billingRate('electrician', 'ON'));
    const lines = await itemsOf(id);
    expect(lines).toEqual(seedLines(seed('hot-tub'), 'ON'));
    const before = estimateTotals(lines, Number(est.labour_rate), Number(est.markup_percentage), 13);
    expect(Number(est.total_amount)).toBeCloseTo(before.total, 2);

    // 3. A longer run, a price for the $0 lines, and who it is for
    const edited = lines.map((l) => (l.description.includes('Teck90') ? { ...l, quantity: 22 } : UNPRICED['hot-tub'].includes(l.description) ? { ...l, material_unit_cost: 180 } : isPermitLine(l) ? { ...l, material_unit_cost: 150 } : l));
    expect(proposalReadiness(lines, before.total, 100).confirm).toHaveLength(1);
    expect(proposalReadiness(edited, before.total, 100).confirm).toEqual([]);
    const header = await answer(await putModuleRecord(send('PUT', { title: 'Hot tub for the Nguyens', client_name: 'Pat Nguyen' }), at({ module: 'estimates', id })));
    expect(header.status, JSON.stringify(header.json)).toBe(200);
    const saved = await answer(await putItems(send('PUT', { items: edited }), at({ id })));
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);
    const after = estimateTotals(edited, Number(est.labour_rate), Number(est.markup_percentage), 13);
    expect(after.total).toBeGreaterThan(before.total);
    expect(saved.json.data.totals.total).toBeCloseTo(after.total, 2);

    // 4. The proposal carries the scope, the client and the price
    const proposal = await answer(await convert(send('POST'), at({ id })));
    expect(proposal.status, JSON.stringify(proposal.json)).toBe(201);
    const pid = proposal.json.data.id as string;
    const draft = (await answer(await getModuleRecord(send('GET'), at({ module: 'proposals', id: pid })))).json.data;
    expect(draft).toMatchObject({ status: 'Draft', client_name: 'Pat Nguyen', scope_of_work: seed('hot-tub').scope });
    expect(Number(draft.total_amount)).toBeCloseTo(after.total, 2);

    // 5. Emailing it marks it Sent first, as the page does, and the client's link opens it
    expect((await answer(await putModuleRecord(send('PUT', { status: 'Sent' }), at({ module: 'proposals', id: pid })))).status).toBe(200);
    const mailed = await answer(await emailProposal(send('POST', { email: 'pat@client.test' }), at({ id: pid })));
    expect(mailed.status, JSON.stringify(mailed.json)).toBe(201);
    expect(mailed.json.data.sent).toBe(true);
    const message = vi.mocked(mocks.send as ReturnType<typeof vi.fn>).mock.calls[0][1] as { to: string; text: string };
    expect(message.to).toBe('pat@client.test');
    expect(message.text).toContain(mailed.json.data.url);
    const token = String(mailed.json.data.url).split('/portal/')[1];
    const [{ view }] = await inTurn(() => t.asService<{ view: { state: string; proposal: { total_amount: number; scope_of_work: string } } }>('select public.portal_view($1) as view', [hashPortalToken(token)]));
    expect(view.state).toBe('open');
    expect(Number(view.proposal.total_amount)).toBeCloseTo(after.total, 2);
    expect((await answer(await getModuleRecord(send('GET'), at({ module: 'proposals', id: pid })))).json.data.status).toBe('Sent');
  });
});

describe('a new company’s starting sales tax', () => {
  const taxOf = async (name: string) => Number((await inTurn(() => t.asSystem<{ default_tax: string }>('select default_tax from public.companies where name = $1', [name])))[0].default_tax);

  it('follows the trade in Manitoba, and an unknown trade never stops setup', async () => {
    signIn('painter');
    expect((await onboarding(send('POST', { action: 'create', fullName: 'A', companyName: 'MB Carpentry', province: 'MB', trade: 'carpentry' }))).status).toBe(200);
    expect(await taxOf('MB Carpentry')).toBe(salesTax('MB', { trade: 'carpentry' }).total);
    signIn('electricianMb');
    expect((await onboarding(send('POST', { action: 'create', fullName: 'A', companyName: 'MB Electric', province: 'MB', trade: 'something else' }))).status).toBe(200);
    expect(await taxOf('MB Electric')).toBe(12);
  });

  it('that fails or hangs never stops setup', async () => {
    const before = mocks.server;
    const newcomer = (save: () => unknown) => ({
      auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'new@app.test' } } }) },
      rpc: async (name: string) => ({ data: name === 'create_company' ? '00000000-0000-4000-8000-000000000001' : true, error: null }),
      from: () => ({ update: () => ({ eq: save }) }),
    });
    const setUp = () => onboarding(send('POST', { action: 'create', fullName: 'A', companyName: 'Slow Electric', province: 'ON', trade: 'electrical' }));
    vi.useFakeTimers();
    try {
      mocks.server = newcomer(() => Promise.reject(new Error('connection lost')));
      expect((await setUp()).status).toBe(200);
      mocks.server = newcomer(() => new Promise(() => {}));
      const waiting = Promise.race([setUp().then((res) => res.status), new Promise((resolve) => setTimeout(resolve, 10_000, 'still waiting'))]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await waiting).toBe(200);
    } finally {
      vi.useRealTimers();
      mocks.server = before;
    }
  });

  it('leaves companies that already exist alone', async () => {
    expect(await taxOf('One Electric')).toBe(5);
  });
});

describe('POST /api/estimates/from-template', () => {
  it('uses the company’s rates and prices when it has them', async () => {
    await inTurn(() => t.as('owner', "update public.companies set default_labour_rate = 97.5, default_markup = 22 where id = $1", [company]));
    await inTurn(() => t.as('owner', "insert into public.material_price_book (item_code, unit_cost) values ('TECK90-6-3', 19.5)"));
    signIn('pm');
    const { status, json } = await start({ seed: 'hot-tub' });
    expect(status, JSON.stringify(json)).toBe(201);
    const est = await estimateRow(json.data.id);
    expect([Number(est.labour_rate), Number(est.markup_percentage), Number(est.tax_percentage)]).toEqual([97.5, 22, 5]);
    expect((await itemsOf(json.data.id)).find((l) => l.description.includes('Teck90'))!.material_unit_cost).toBe(19.5);
  });

  it('refuses a foreman, crew and an ended trial, and makes nothing', async () => {
    const before = await estimateCount();
    for (const who of ['foreman', 'crew'] as const) {
      signIn(who);
      expect((await start({ seed: 'hot-tub' })).status).toBe(403);
    }
    await inTurn(() => t.setLapsed(company, true));
    signIn('owner');
    expect((await start({ seed: 'hot-tub' })).status).toBe(402);
    await inTurn(() => t.setLapsed(company, false));
    expect(await estimateCount()).toBe(before);
  });

  it('refuses a template that does not exist, and anything else in the request', async () => {
    signIn('owner');
    for (const body of [{}, { seed: 'roof' }, { template: 'nope' }, { seed: 'hot-tub', labour_rate: 1 }, { seed: 'hot-tub', template: uid(1) }]) expect((await start(body)).status, JSON.stringify(body)).toBe(400);
    expect((await start({ template: '11111111-1111-4111-8111-111111111111' })).status).toBe(404);
  });

  it('leaves no empty estimate behind when the lines cannot be saved', async () => {
    const before = await estimateCount();
    signIn('owner', 'save_estimate_items');
    expect((await start({ seed: 'panel-swap' })).status).toBeGreaterThanOrEqual(400);
    expect(await estimateCount()).toBe(before);
  });
});

describe('a company’s own templates', () => {
  const lines: EstimateLine[] = [
    { description: 'Range circuit', quantity: 2, unit: 'ea', material_unit_cost: 88.25, labour_hours_per_unit: 1.5 },
    { description: 'Cable', quantity: 12.5, unit: 'm', material_unit_cost: 9.1, labour_hours_per_unit: 0.06 },
  ];
  const list = async () => (await answer(await listAssemblies())).json.data as Assembly[];
  let id: string;

  it('can be saved, and start an estimate at the saved costs and the company’s rates', async () => {
    signIn('pm');
    const made = await answer(await addAssembly(send('POST', { name: 'Our range job', category: JOB_TEMPLATE_CATEGORY, lines })));
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    id = made.json.data.id;
    const started = await start({ template: id });
    expect(started.status, JSON.stringify(started.json)).toBe(201);
    expect(await itemsOf(started.json.data.id)).toEqual(lines);
    const est = await estimateRow(started.json.data.id);
    expect(est).toMatchObject({ title: 'Our range job', status: 'Draft', company_id: company });
    expect([Number(est.labour_rate), Number(est.markup_percentage)]).toEqual([97.5, 22]);
  });

  it('do not stop an empty library from loading the starter assemblies', async () => {
    signIn('owner');
    expect((await answer(await loadStarters())).status).toBe(201);
    expect(await list()).toHaveLength(STARTER_ASSEMBLIES.length + 1);
    expect((await answer(await loadStarters())).status).toBe(409);
  });

  it('are invisible to another company, and an ordinary assembly is not a template', async () => {
    signIn('owner');
    const ordinary = (await list()).find((a) => a.category !== JOB_TEMPLATE_CATEGORY)!;
    expect((await start({ template: ordinary.id })).status).toBe(404);
    signIn('rival');
    expect(await list()).toEqual([]);
    const before = await estimateCount();
    expect((await start({ template: id })).status).toBe(404);
    expect((await putAssembly(send('PUT', { name: 'Taken', category: JOB_TEMPLATE_CATEGORY, lines }), at({ id }))).status).toBeGreaterThanOrEqual(400);
    expect((await deleteAssembly(send('DELETE'), at({ id }))).status).toBe(404);
    expect(await estimateCount()).toBe(before);
  });

  it('can be changed and deleted, and estimates made from them keep their lines', async () => {
    signIn('pm');
    const first = (await start({ template: id })).json.data.id as string;
    const changed = lines.map((l) => ({ ...l, quantity: 3 }));
    expect((await putAssembly(send('PUT', { name: 'Our range job', category: JOB_TEMPLATE_CATEGORY, lines: changed }), at({ id }))).status).toBe(200);
    expect(await itemsOf((await start({ template: id })).json.data.id)).toEqual(changed);
    expect((await deleteAssembly(send('DELETE'), at({ id }))).status).toBe(200);
    expect((await start({ template: id })).status).toBe(404);
    expect(await itemsOf(first)).toEqual(lines);
  });
});

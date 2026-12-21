// The workspace modules' totals, checks, steps and calculators: against the module registry, on worked
// examples, and through the real API code on the real database rules.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bootDb, type TestDb } from './helpers/db';

const mocks = vi.hoisted(() => ({ result: null as unknown, notified: [] as string[] }));
vi.mock('@/lib/context', () => ({ getContext: async () => mocks.result, getPageContext: async () => mocks.result }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => null, createSupabaseServerClient: () => null }));
vi.mock('@/lib/automation', async (original) => ({ ...(await original<typeof import('@/lib/automation')>()), notifyImmediateAlerts: async (id: string) => void mocks.notified.push(id) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { ActionForm, ModuleCalculator, ModuleSummary } from '@/components/module-tools';
import ModulePage from '@/components/module-page';
import { MODULES, getModule, type ModuleDef } from '@/lib/modules';
import { MODULE_TOOLS, actionsFor, getModuleTools, readAnswers, runAction, summarize, type Answers, type CalcResult, type ModuleAction, type ToolRow } from '@/lib/module-tools';
import { POST as moduleAction } from '@/app/api/modules/[module]/[id]/action/route';
import { GET as moduleSummary } from '@/app/api/modules/[module]/summary/route';
import { complianceStatus, cheapestRental, rentalSoFar, stockLevel } from '@/lib/module-tools/resources';
import { isContinuity, megohms, nextRevision } from '@/lib/module-tools/controls';
import { doubleBookings } from '@/lib/module-tools/field';
import { addMonthsTo, addWorkDays, nextNumber, repeats, rolled } from '@/lib/module-tools/types';
import { parseRecord } from '@/lib/validation';
import { ROLE_RANK, type Role } from '@/lib/roles';

const TODAY = '2026-12-16';
const SLUGS = Object.keys(MODULE_TOOLS);
const uid = (n: number) => `00000000-0000-4000-8000-0000000009${String(n).padStart(2, '0')}`;
const row = (extra: Record<string, unknown>): ToolRow => ({ id: uid(99), title: 'Sample', status: '', notes: null, ...extra }) as ToolRow;
const columns = (mod: ModuleDef) => new Set(['title', 'status', 'notes', ...mod.fields.map((f) => f.key)]);

/** A filled-in value for a field, of the kind its form would send. */
function sample(mod: ModuleDef, key: string): unknown {
  const f = mod.fields.find((x) => x.key === key)!;
  switch (f.type) {
    case 'number': case 'money': return 10;
    case 'date': return '2027-02-01';
    case 'select': return f.options![0];
    case 'boolean': return false;
    case 'project': case 'client': case 'uuid': case 'datetime': return null;
    case 'email': return 'sample@example.com';
    default: return 'Sample';
  }
}
const full = (mod: ModuleDef, status: string) => row({ ...Object.fromEntries(mod.fields.map((f) => [f.key, sample(mod, f.key)])), status });

/** Answers for a step: what the form starts with, or a plain value. */
function answersFor(action: ModuleAction, r: ToolRow): Answers {
  return Object.fromEntries((action.ask ?? []).map((f) => [f.key, f.initial?.(r, TODAY) || (f.type === 'number' || f.type === 'money' ? String(Math.max(1, f.min ?? 1)) : f.type === 'date' ? (f.key === 'off_rent_date' ? TODAY : '2027-02-01') : f.type === 'select' ? f.options![0] : 'Sample')]));
}

describe('every module’s tools fit the module', () => {
  it('covers every module that has no page of its own', () => {
    // These have their own editors, boards or record pages
    const own = ['timecards', 'estimates', 'proposals', 'change-orders', 'job-costing', 'progress-billing', 'invoices'];
    expect(MODULES.map((m) => m.slug).filter((s) => !own.includes(s)).sort()).toEqual([...SLUGS].sort());
  });

  it.each(SLUGS)('%s', (slug) => {
    const mod = getModule(slug)!;
    const tools = getModuleTools(slug)!;
    const known = columns(mod);
    // Sign-off records have no list steps: status comes from signatures on the detail page.
    if (['tailgate-logs', 'safety-inspections', 'loto-permits'].includes(slug)) expect(tools.actions, 'no list steps around sign-off').toEqual([]);
    else expect(tools.actions.length, 'has workflow steps').toBeGreaterThan(0);
    expect(new Set(tools.actions.map((a) => a.id)).size).toBe(tools.actions.length);
    if (tools.numbering) expect(known).toContain(tools.numbering.field);

    // Totals hold up with no records, sparse ones and full ones
    const sparse = mod.statuses.map((status, i) => row({ id: uid(i), status }));
    const rich = mod.statuses.map((status, i) => ({ ...full(mod, status), id: uid(i) }));
    for (const rows of [[], sparse, rich]) {
      const out = summarize(tools, rows, TODAY);
      expect(out.tiles.length).toBe(4);
      for (const t of out.tiles) {
        expect(`${t.value}${t.caption ?? ''}`).not.toMatch(/NaN|undefined|null|Infinity/);
        for (const s of t.statuses ?? []) expect(mod.statuses, t.label).toContain(s);
      }
      for (const f of out.findings) expect(f.text).not.toMatch(/NaN|undefined|null|Infinity/);
      for (const r of rows) for (const f of tools.facts?.(r, TODAY) ?? []) expect(f.text).not.toMatch(/NaN|undefined|null|Infinity/);
    }
    expect(tools.check?.({}, TODAY) ?? []).toBeInstanceOf(Array);

    // Each step starts from a real status and saves only columns the ordinary edit form could save
    for (const a of tools.actions) {
      for (const from of a.from) {
        expect(mod.statuses, `${a.id} from`).toContain(from);
        for (const r of [full(mod, from), row({ status: from })]) {
          if (a.when && !a.when(r)) continue;
          const read = readAnswers(a, answersFor(a, r));
          expect(read.ok, `${a.id}: ${JSON.stringify(read)}`).toBe(true);
          const result = runAction(tools, a.id, r, (read as { answers: Answers }).answers, TODAY);
          if ('error' in result) continue;
          for (const k of Object.keys(result.patch)) expect(known, `${a.id} saves ${k}`).toContain(k);
          const parsed = parseRecord(mod, result.patch, 'update');
          expect(parsed.ok, `${a.id} from ${from}: ${JSON.stringify(parsed)}`).toBe(true);
          if (parsed.ok) expect(Object.keys(parsed.data).sort(), `${a.id} loses a column`).toEqual(Object.keys(result.patch).sort());
        }
      }
    }

    // A calculator starts by asking, never with a wrong answer, and fills only real fields
    const calc = tools.calculator;
    if (calc) {
      const blank = calc.run(Object.fromEntries(calc.inputs.map((i) => [i.key, ''])), TODAY);
      expect(typeof blank === 'string' || !JSON.stringify(blank).match(/NaN|Infinity/)).toBe(true);
      const filled = calc.run(Object.fromEntries(calc.inputs.map((i) => [i.key, i.initial || (i.type === 'date' ? TODAY : i.type === 'select' ? i.options![0] : '10')])), TODAY);
      if (typeof filled !== 'string') {
        expect(JSON.stringify(filled)).not.toMatch(/NaN|undefined|Infinity/);
        for (const k of Object.keys(filled.fill ?? {})) expect(known).toContain(k);
        const parsed = parseRecord(mod, { title: 'Sample', ...filled.fill }, 'create');
        const needed = mod.fields.filter((f) => f.required).map((f) => f.key);
        if (!parsed.ok) expect(Object.keys(parsed.errors).every((k) => needed.includes(k)), JSON.stringify(parsed.errors)).toBe(true);
      }
    }
  });
});

describe('worked examples', () => {
  it('numbers carry on from the highest, keeping its shape', () => {
    expect(nextNumber([], 'RFI-001')).toBe('RFI-001');
    expect(nextNumber(['RFI-009', 'RFI-002', null], 'RFI-001')).toBe('RFI-010');
    expect(nextNumber(['PO-1001', '2000A breaker', 'Panel LP-2'], 'PO-1001')).toBe('PO-1002');
  });
  it('numbers with a year or job in them run on their last digits, newest style first', () => {
    expect(nextNumber(['RFI-2026-004', 'RFI-2026-003', 'RFI-2025-120'], 'RFI-001')).toBe('RFI-2026-005');
    expect(nextNumber(['24118-RFI-003'], 'RFI-001')).toBe('24118-RFI-004');
    expect(nextNumber(['PO-1009 Switchgear 2000A', 'PO-1008'], 'PO-1001')).toBe('PO-1010');
    expect(nextNumber(['SUB-004-R2', 'SUB-003'], 'SUB-001')).toBe('SUB-005');
  });
  it('RFIs number by job, purchase orders across the company', () => {
    const rows = [row({ id: uid(1), project_id: 'a', rfi_number: 'RFI-004' }), row({ id: uid(2), project_id: 'b', rfi_number: 'RFI-001' })];
    expect(summarize(getModuleTools('rfis')!, rows, TODAY).next!.byProject).toEqual({ a: 'RFI-005', b: 'RFI-002' });
    expect(summarize(getModuleTools('purchase-orders')!, [row({ title: 'PO-1007', project_id: 'a' })], TODAY).next).toEqual({ field: 'title', byProject: {}, otherwise: 'PO-1008' });
  });
  it('drawing revisions go A to B, Z to AA and 3 to 4', () => {
    expect([nextRevision('A'), nextRevision('Z'), nextRevision('3')]).toEqual(['B', 'AA', '4']);
  });
  it('insulation readings are read in any unit', () => {
    expect([megohms('500 MΩ'), megohms('2.5 GΩ'), megohms('>1000')]).toEqual([500, 2500, 1000]);
    expect(megohms('pending')).toBeNull();
    expect([megohms('0,5'), megohms('1,5 GΩ'), megohms('1,500'), megohms('800 Ω')]).toEqual([0.5, 1500, 1500, 0.0008]);
  });
  it('a low continuity reading is good, a low insulation reading is not', () => {
    const tools = getModuleTools('cable-testing')!;
    const ir = row({ status: 'Pass', cable_tag: 'F-12', reading: '550 MΩ' });
    const cont = row({ status: 'Pass', cable_tag: 'F-12', reading: '0.3 Ω' });
    expect([isContinuity(ir), isContinuity(cont), isContinuity(row({ title: 'F-12 continuity', reading: '0.2' }))]).toEqual([false, true, true]);
    expect(tools.facts!(cont, TODAY)).toEqual([]);
    expect(tools.facts!(row({ status: 'Pass', reading: '800 Ω' }), TODAY)).toHaveLength(1);
    expect(tools.summary([ir, cont], TODAY)[3].value).toBe('550 MΩ');
    expect(tools.findings!([ir, cont], TODAY)).toEqual([]);
  });
  it('a system typed two ways is one system, and nothing is called ready', () => {
    const found = getModuleTools('commissioning')!.findings!([row({ system_type: 'Fire Alarm', status: 'Passed' }), row({ system_type: 'fire alarm', status: 'Failed' }), row({ status: 'Failed' })], TODAY);
    expect(found.map((f) => f.text)).toEqual(['Fire Alarm: 1 of 2 recorded checks passed.', '1 failed check has no system entered.']);
  });
  it('only the lowest open quote for each request is waiting on a decision', () => {
    const q = (title: string, quoted_amount: number, status = 'Quoted') => row({ title, quoted_amount, status });
    const tile = (rows: ToolRow[]) => getModuleTools('rfq')!.summary(rows, TODAY)[2].value;
    expect(tile([q('Switchboard', 52000), q('switchboard', 50000), q('Lights', 1000)])).toBe('$51,000.00');
    expect(tile([q('Switchboard', 52000), q('Switchboard', 50000, 'Awarded')])).toBe('$0.00');
  });
  it('part payments come off what is owed', () => {
    const tiles = getModuleTools('receivables')!.summary([row({ status: '30 Days', amount: 10000, paid_so_far: 6000, due_date: '2026-11-30' })], TODAY);
    expect(tiles.map((x) => x.value)).toEqual(['$4,000.00', '$4,000.00', '$0.00', '$6,000.00']);
  });
  it('PST stays in the cost of the job', () => {
    const r = getModuleTools('payables')!.calculator!.run({ total: '1110', gst: '5', pst: '6' }, TODAY) as CalcResult;
    expect(r.fill).toEqual({ amount: '1060' });
  });
  it('cable runs are not spliced, conduit is joined', () => {
    const run = (kind: string, piece: string) => getModuleTools('purchase-orders')!.calculator!.run({ kind, runs: '4', length: '60', waste: '10', piece, price: '1' }, TODAY);
    expect((run('Cable', '100') as CalcResult).lines[1][1]).toBe('4');
    expect((run('Conduit', '100') as CalcResult).lines[1][1]).toBe('3');
    expect((run('Cable', '1') as CalcResult).lines[0][1]).toBe('264 m');
    expect(run('Cable', '50')).toMatch(/longer reel/);
  });
  it('the inspector is called with a full day left for corrections', () => {
    const r = getModuleTools('inspections')!.calculator!.run({ cover: '2026-12-18', notice: '2', slack: '1' }, TODAY) as CalcResult;
    expect(r.lines.map((l) => l[1])).toEqual(['2026-12-16', '2026-12-14']);
  });
  it('work done late counts in the year it was finished', () => {
    const r = row({ status: 'Complete', cost: 4000, due_date: '2025-12-29', notes: '2026-01-08: Complete, $4,000.00' });
    expect(getModuleTools('maintenance')!.summary([r], TODAY)[3].value).toBe('$4,000.00');
  });
  it('a past service never winds the odometer back', () => {
    const out = runAction(getModuleTools('fleet')!, 'serviced', row({ status: 'Operational', mileage: 50000 }), { km: '49000', next: '55000', when: '', what: '' }, TODAY);
    expect(out).toMatchObject({ patch: { mileage: 50000, next_service_km: 55000 } });
  });
  it('an expired ticket is not counted as ending soon', () => {
    const p = (ticket_expiry: string) => row({ status: 'Active', ticket_expiry });
    expect(getModuleTools('employees')!.summary([p('2026-03-01'), p('2027-01-10')], TODAY)[2]).toMatchObject({ value: '1', caption: '1 ticket already expired', tone: 'bad' });
  });
  it('a crew on two jobs the same day is caught, the next day is not', () => {
    const a = row({ id: uid(1), crew: 'Crew A', status: 'Scheduled', start_date: '2026-12-16', end_date: '2026-12-18' });
    const b = row({ id: uid(2), crew: 'crew a', status: 'Scheduled', start_date: '2026-12-18', end_date: '2026-12-19' });
    expect(doubleBookings([a, b])).toHaveLength(1);
    expect(doubleBookings([a, { ...b, start_date: '2026-12-19' }])).toHaveLength(0);
  });
  it('subcontractor paperwork decides the status', () => {
    const good = { wcb_clearance_expiry: '2027-12-01', liability_expiry: '2027-12-01' };
    expect(complianceStatus(good, TODAY)).toBe('Compliant');
    expect(complianceStatus({ ...good, wcb_clearance_expiry: '2026-12-15' }, TODAY)).toBe('Non-Compliant');
    expect(complianceStatus({ ...good, liability_expiry: '2027-01-10' }, TODAY)).toBe('Expiring');
    expect(complianceStatus({ liability_expiry: '2027-12-01' }, TODAY)).toBe('Non-Compliant');
  });
  it('rentals are billed the cheapest way and counted by the day', () => {
    expect(cheapestRental(6, { day: 100, week: 300, month: 900 })).toEqual({ months: 0, weeks: 1, days: 0, cost: 300 });
    expect(rentalSoFar(row({ status: 'On Rent', created_at: '2026-12-10T15:00:00Z', daily_rate: 100 }), TODAY)).toEqual({ days: 7, cost: 700 });
    expect(rentalSoFar(row({ status: 'Returned', created_at: '2026-12-10T15:00:00Z', off_rent_date: '2026-12-12', daily_rate: 100 }), TODAY)).toEqual({ days: 3, cost: 300 });
  });
  it('stock is low at the reorder point and out at zero', () => {
    const at = (quantity: unknown, reorder_point: unknown = 5) => stockLevel(row({ quantity, reorder_point }));
    expect([at(6), at(5), at(0), at(null), at(3, null)]).toEqual(['In Stock', 'Low', 'Out of Stock', null, 'In Stock']);
  });
  it('more cannot be taken off the shelf than is on it', () => {
    const tools = getModuleTools('warehouse-inventory')!;
    const r = row({ status: 'In Stock', quantity: 3, reorder_point: 1 });
    const a = tools.actions.find((x) => x.id === 'issue')!;
    expect(runAction(tools, 'issue', r, { ...answersFor(a, r), count: '4' }, TODAY)).toHaveProperty('error');
    expect((runAction(tools, 'issue', r, { ...answersFor(a, r), count: '2' }, TODAY) as { patch: Record<string, unknown> }).patch.quantity).toBe(1);
  });
  it('dates count working days and short months', () => {
    expect(addWorkDays('2026-12-18', 1)).toBe('2026-12-21');
    expect(addMonthsTo('2026-01-31', 1)).toBe('2026-02-28');
  });
  it('a long step log keeps what people wrote and the latest steps', () => {
    const notes = ['Bought used', ...Array.from({ length: 70 }, (_, i) => `2026-01-01: step ${i}`)].join('\n');
    const out = rolled(notes).split('\n');
    expect([out[0], out[1], out.at(-1), out.length]).toEqual(['Bought used', '2026-01-01: step 10', '2026-01-01: step 69', 61]);
  });
  it('the same bill entered twice is found whatever the capitals', () => {
    expect(repeats([row({ invoice_number: 'INV 12' }), row({ invoice_number: 'inv  12' })], 'invoice_number')).toHaveLength(1);
  });
  it('bad answers are refused with a message for the field', () => {
    const a: ModuleAction = { id: 'x', label: 'X', from: [''], ask: [{ key: 'n', label: 'Count', type: 'number', required: true, min: 1 }, { key: 'd', label: 'Date', type: 'date' }], apply: () => ({}), done: '' };
    expect(readAnswers(a, { n: '0', d: '2026-02-31' })).toEqual({ ok: false, errors: { n: 'Count must be at least 1', d: 'Pick a date' } });
    expect(readAnswers(a, 'nonsense')).toEqual({ ok: false, errors: { n: 'Count is required' } });
  });
});

// The real route code, sending each query to the test database as the signed-in user ----------------
const USERS = { owner: { id: uid(1), email: 'owner@one.test' }, elec: { id: uid(2), email: 'elec@one.test' }, other: { id: uid(3), email: 'owner@two.test' }, lapsed: { id: uid(4), email: 'owner@three.test' } };
type U = keyof typeof USERS;
let t: TestDb<U>;
let company: Record<'one' | 'two' | 'three', string>;

function clientFor(who: U, before?: () => Promise<unknown>) {
  return {
    from(table: string) {
      let op = 'select';
      let cols = '*';
      let values: Record<string, unknown> = {};
      let tail = '';
      const order: string[] = [];
      const params: unknown[] = [];
      const where: string[] = [];
      const exec = async () => {
        const filter = where.length ? ` where ${where.join(' and ')}` : '';
        let sql = `select ${cols} from public.${table}${filter}${order.length ? ` order by ${order.join(', ')}` : ''}${tail}`;
        if (op === 'update') {
          await before?.();
          sql = `update public.${table} set ${Object.entries(values).map(([k, v]) => `"${k}" = $${params.push(v)}`).join(', ')}${filter} returning ${cols}`;
        }
        try {
          return { data: await t.as<Record<string, unknown>>(who, sql, params), error: null };
        } catch (e) {
          return { data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } };
        }
      };
      const b = {
        select: (c: string) => ((cols = c), b),
        update: (v: Record<string, unknown>) => ((op = 'update'), (values = v), b),
        eq: (c: string, v: unknown) => (where.push(`"${c}" = $${params.push(v)}`), b),
        is: (c: string, _v: null) => (where.push(`"${c}" is null`), b),
        order: (c: string, o?: { ascending?: boolean }) => (order.push(`"${c}" ${o?.ascending === false ? 'desc' : 'asc'}`), b),
        range: (from: number, to: number) => ((tail = ` limit ${to - from + 1} offset ${from}`), b),
        maybeSingle: async () => { const r = await exec(); return r.error ? r : { data: r.data![0] ?? null, error: null }; },
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => exec().then(ok, bad),
      };
      return b;
    },
  };
}

function signIn(who: U, role: Role, id: string, canWrite = true, before?: () => Promise<unknown>) {
  mocks.result = { status: 'ok', ctx: { user: USERS[who], role, rank: ROLE_RANK[role], canWrite, company: { id, province: 'SK' }, supabase: clientFor(who, before) } };
}
const act = async (slug: string, id: string, action: string, answers: unknown = {}, seen: Record<string, unknown> = {}) => {
  const res = await moduleAction(new Request('http://x', { method: 'POST', body: JSON.stringify({ action, answers, ...seen }) }), { params: Promise.resolve({ module: slug, id }) });
  return { status: res.status, json: await res.json() };
};
const totals = async (slug: string, query = '') => {
  const res = await moduleSummary(new Request(`http://x/${query}`), { params: Promise.resolve({ module: slug }) });
  return { status: res.status, json: await res.json() };
};

async function insert(slug: string, values: Record<string, unknown>, who: U = 'owner'): Promise<Record<string, unknown>> {
  const keys = Object.keys(values);
  // returning * would trip rank-gated money columns (projects); read the row back as system instead
  const [made] = await t.as<Record<string, unknown>>(who, `insert into public.${getModule(slug)!.table} (${keys.map((k) => `"${k}"`).join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, keys.map((k) => values[k]));
  const [full] = await t.asSystem<Record<string, unknown>>(`select * from public.${getModule(slug)!.table} where id = $1`, [made.id]);
  return full;
}

describe('through the API on the real database rules', () => {
  beforeAll(async () => {
    t = await bootDb(USERS);
    company = { one: await t.createCompany('owner', 'Sample One'), two: await t.createCompany('other', 'Sample Two'), three: await t.createCompany('lapsed', 'Sample Three') };
    await t.join('owner', 'elec', 'electrician', 'Sample Electrician');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each(SLUGS)('%s: every step saves', async (slug) => {
    const mod = getModule(slug)!;
    const tools = getModuleTools(slug)!;
    signIn('owner', 'owner', company.one);
    let taken = 0;
    for (const a of tools.actions) {
      for (const from of a.from) {
        // Computed and linked columns are filled by the database; the rest as the form would
        const fields = Object.fromEntries(mod.fields.filter((f) => !f.computed && !['project', 'client', 'uuid', 'datetime'].includes(f.type)).map((f) => [f.key, sample(mod, f.key)]));
        const made = await insert(slug, { title: `Sample ${a.id} ${from}`, status: from, ...fields, ...(slug === 'equipment-rentals' && from === 'Called Off' ? { off_rent_date: TODAY } : {}) });
        const r = made as ToolRow;
        if (!actionsFor(tools, r).some((x) => x.id === a.id)) continue;
        const res = await act(slug, r.id, a.id, answersFor(a, r));
        if (res.status === 409) continue; // a step that refuses this example says why
        expect(res.status, `${a.id} from ${from}: ${JSON.stringify(res.json)}`).toBe(200);
        const [now] = await t.asSystem<Record<string, unknown>>(`select * from public.${mod.table} where id = $1`, [r.id]);
        expect(JSON.stringify(now), a.id).not.toBe(JSON.stringify(made));
        taken++;
      }
    }
    expect(taken, 'steps taken').toBeGreaterThanOrEqual(tools.actions.length > 1 ? 2 : tools.actions.length);
    const sum = await totals(slug);
    expect(sum.status).toBe(200);
    expect(sum.json.data.tiles).toHaveLength(4);
  });

  it('crew, another company and an ended subscription cannot take a step', async () => {
    const made = (await insert('rfis', { title: 'Sample question', status: 'Open' })) as ToolRow;
    const a = getModuleTools('rfis')!.actions.find((x) => x.from.includes('Open'))!;
    signIn('elec', 'electrician', company.one);
    const crew = await act('punch-list', uid(50), 'x');
    expect([403, 404, 409]).toContain(crew.status);
    signIn('elec', 'electrician', company.one);
    const bill = (await insert('payables', { title: 'Sample bill', status: getModule('payables')!.statuses[0] })) as ToolRow;
    expect((await act('payables', bill.id, getModuleTools('payables')!.actions[0].id)).status).toBe(403);
    expect((await totals('payables')).status).toBe(403);
    signIn('other', 'owner', company.two);
    expect((await act('rfis', made.id, a.id, answersFor(a, made))).status).toBe(404);
    expect((await totals('rfis')).json.data.tiles.every((x: { value: string }) => !/[1-9]/.test(x.value))).toBe(true);
    signIn('owner', 'owner', company.one, false);
    expect((await act('rfis', made.id, a.id, answersFor(a, made))).status).toBe(402);
  });

  it('the database refuses a lapsed company even if the app does not', async () => {
    const made = (await insert('rfis', { title: 'Sample question', status: 'Open' }, 'lapsed')) as ToolRow;
    await t.setLapsed(company.three, true);
    signIn('lapsed', 'owner', company.three);
    const a = getModuleTools('rfis')!.actions.find((x) => x.from.includes('Open'))!;
    const res = await act('rfis', made.id, a.id, answersFor(a, made));
    expect(res.status).not.toBe(200);
    const [now] = await t.asSystem<{ status: string }>('select status from public.rfis where id = $1', [made.id]);
    expect(now.status).toBe('Open');
  });

  it('a record someone else changed in between is not overwritten', async () => {
    const made = (await insert('warehouse-inventory', { title: 'Sample connector', quantity: 5, reorder_point: 1 })) as ToolRow;
    const a = getModuleTools('warehouse-inventory')!.actions.find((x) => x.id === 'issue')!;
    signIn('owner', 'owner', company.one, true, async () => {
      await t.asSystem('select pg_sleep(0.01)');
      await t.as('owner', 'update public.warehouse_inventory set quantity = 2 where id = $1', [made.id]);
    });
    const res = await act('warehouse-inventory', made.id, 'issue', { ...answersFor(a, made), count: '4' });
    expect(res.status).toBe(409);
    const [now] = await t.asSystem<{ quantity: unknown }>('select quantity from public.warehouse_inventory where id = $1', [made.id]);
    expect(Number(now.quantity)).toBe(2);
  });

  it('a step sent twice, or from an old screen, is refused and the record comes back', async () => {
    const made = (await insert('warehouse-inventory', { title: 'Sample wire nut', quantity: 100, reorder_point: 1 })) as ToolRow;
    const a = getModuleTools('warehouse-inventory')!.actions.find((x) => x.id === 'issue')!;
    signIn('owner', 'owner', company.one);
    const send = () => act('warehouse-inventory', made.id, 'issue', { ...answersFor(a, made), count: '30' }, { updated_at: made.updated_at });
    expect((await send()).status).toBe(200);
    const again = await send();
    expect(again.status).toBe(409);
    expect(Number(again.json.data.quantity)).toBe(70);
  });

  it('a part payment on an invoice comes off the receivables total', async () => {
    const before = await (signIn('owner', 'owner', company.one), totals('receivables'));
    const [inv] = await t.as<{ id: string }>('owner', `insert into public.invoices (title, client_name, tax_pct, holdback_pct, lines, status) values ('Sample invoice', 'Sample Client', 0, 0, $1, 'Draft') returning id`, [JSON.stringify([{ type: 'free', description: 'Sample work', amount: 10000 }])]);
    await t.as('owner', `update public.invoices set status = 'Sent' where id = $1`, [inv.id]);
    await t.as('owner', `insert into public.invoice_payments (invoice_id, amount, paid_on, method) values ($1, 6000, '2026-12-01', 'Cheque')`, [inv.id]);
    const after = await totals('receivables');
    const owed = (r: typeof after) => Number(r.json.data.tiles[0].value.replace(/[$,]/g, ''));
    expect(owed(after) - owed(before)).toBe(4000);
  });

  it('stock taken to zero shows as out of stock', async () => {
    const made = (await insert('warehouse-inventory', { title: 'Sample strap', quantity: 5, reorder_point: 1 })) as ToolRow;
    signIn('owner', 'owner', company.one);
    const a = getModuleTools('warehouse-inventory')!.actions.find((x) => x.id === 'issue')!;
    const res = await act('warehouse-inventory', made.id, 'issue', { ...answersFor(a, made), count: '5' });
    expect([res.status, res.json.data.status]).toEqual([200, 'Out of Stock']);
  });

  it('bad requests are refused plainly', async () => {
    signIn('owner', 'owner', company.one);
    expect((await act('rfis', 'nope', 'answer')).status).toBe(404);
    expect((await act('invoices', uid(50), 'x')).status).toBe(404);
    expect((await act('rfis', uid(50), 'answer')).status).toBe(404);
    expect((await totals('invoices')).status).toBe(404);
    expect((await totals('rfis', '?project=nope')).status).toBe(400);
    const made = (await insert('rfis', { title: 'Sample question', status: 'Closed' })) as ToolRow;
    expect((await act('rfis', made.id, 'made-up')).status).toBe(409);
  });
});

describe('screens', () => {
  it.each(SLUGS)('%s page renders with its totals and calculator', (slug) => {
    const html = renderToStaticMarkup(createElement(ModulePage, { slug, canWrite: true, canDelete: true }));
    expect(html).toContain('aria-label="Totals"');
    const calc = getModuleTools(slug)!.calculator;
    if (calc) expect(html).toContain('Calculator');
  });
  it('a module with its own editor page shows none of it', () => {
    expect(renderToStaticMarkup(createElement(ModulePage, { slug: 'estimates', canWrite: true, canDelete: true }))).not.toContain('aria-label="Totals"');
  });
  it('tiles that filter are buttons, and findings are listed', () => {
    const html = renderToStaticMarkup(createElement(ModuleSummary, { data: { tiles: [{ label: 'Open', value: '3', statuses: ['Open'] }, { label: 'Late', value: '1' }], findings: [{ tone: 'warn', text: 'RFI-002 is on 2 records.' }] }, failed: false, active: ['Open'], onFilter: () => {} }));
    expect(html).toMatch(/<button[^>]*aria-pressed="true"/);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('RFI-002 is on 2 records.');
  });
  it('every step form labels every question', () => {
    for (const slug of SLUGS) for (const action of getModuleTools(slug)!.actions.filter((a) => a.ask)) {
      const r = full(getModule(slug)!, action.from[0]);
      const html = renderToStaticMarkup(createElement(ActionForm, { action, row: r, today: TODAY, busy: false, error: '', errors: {}, onCancel: () => {}, onSubmit: () => {} }));
      for (const f of action.ask!) expect(html, `${slug} ${action.id}`).toContain(`for="a-${f.key}"`);
    }
  });
  it('a calculator offers to start a record only to someone who can', () => {
    const calculator = { title: 'T', help: 'H', inputs: [], run: () => ({ lines: [['A', '1']] as [string, string][], fill: { notes: 'x' } }) };
    expect(renderToStaticMarkup(createElement(ModuleCalculator, { calculator, today: TODAY, onUse: () => {} }))).toContain('Start a record');
    expect(renderToStaticMarkup(createElement(ModuleCalculator, { calculator, today: TODAY }))).not.toContain('Start a record');
  });
});

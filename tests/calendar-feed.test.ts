// The calendar's real queries, run as real signed-in users on a database built from the migrations,
// so tenancy, role limits and column grants are the database's answer and not a mock's.
import { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootDb, type TestDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';
import { CALENDAR_SOURCES, visibleSources } from '@/lib/calendar';
import { PER_MODULE, loadCalendar, loadProjectTitles, withProjectTitles } from '@/lib/calendar-feed';
import type { Role } from '@/lib/roles';

const mocks = vi.hoisted(() => ({ result: null as unknown }));
vi.mock('@/lib/context', async (original) => ({ ...(await original<typeof import('@/lib/context')>()), getPageContext: async () => mocks.result }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import CalendarPage from '@/app/(app)/calendar/page';
import { isPublicPath, middleware } from '@/middleware';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const users = {
  owner: { id: id(1), email: 'owner@alpha.ca' },
  pm: { id: id(2), email: 'pm@alpha.ca' },
  elec: { id: id(3), email: 'elec@alpha.ca' },
  other: { id: id(4), email: 'owner@bravo.ca' },
};
type U = keyof typeof users;
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
let t: TestDb<U>;

/** Splits a PostgREST list on its top-level commas. */
function split(expr: string): string[] {
  const out = [''];
  let depth = 0;
  for (const c of expr) {
    if (c === ',' && depth === 0) out.push('');
    else {
      depth += c === '(' ? 1 : c === ')' ? -1 : 0;
      out[out.length - 1] += c;
    }
  }
  return out;
}
const OPS: Record<string, string> = { gte: '>=', lte: '<=' };
/** One PostgREST condition as SQL: col.gte.2026-01-01 or and(a,b). Anything else is a mistake in the query. */
function toSql(expr: string): string {
  const and = expr.match(/^and\((.*)\)$/);
  if (and) return `(${split(and[1]).map(toSql).join(' and ')})`;
  const m = expr.match(/^([a-z_]+)\.(gte|lte)\.(\d{4}-\d{2}-\d{2})$/);
  if (!m) throw new Error(`Unexpected filter: ${expr}`);
  return `${m[1]} ${OPS[m[2]]} '${m[3]}'`;
}

/** Just enough of supabase-js to run the calendar's reads on PGlite as one signed-in user. */
function clientFor(who: U | null): SupabaseClient {
  const from = (table: string) => {
    const where: string[] = [];
    let columns = '';
    let order = '';
    let limit = '';
    const q = {
      select: (c: string) => ((columns = c), q),
      gte: (c: string, v: string) => (where.push(toSql(`${c}.gte.${v}`)), q),
      lte: (c: string, v: string) => (where.push(toSql(`${c}.lte.${v}`)), q),
      or: (expr: string) => (where.push(`(${split(expr).map(toSql).join(' or ')})`), q),
      order: (c: string) => ((order = `order by ${c}`), q),
      limit: (n: number) => ((limit = `limit ${n}`), q),
      then: (resolve: (r: unknown) => unknown) =>
        t
          .as(who, `select ${columns.split(', ').map((c) => `${c}::text as ${c}`).join(', ')} from public.${table} where ${where.join(' and ')} ${order} ${limit}`)
          .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } }))
          .then(resolve),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

/** PGlite is one connection with one role at a time, so each module is read on its own. */
async function feed(who: U | null, role: Role, from = '2026-12-01', to = '2026-12-31') {
  const all = { items: [] as Awaited<ReturnType<typeof loadCalendar>>['items'], failed: [] as string[] };
  const sources = visibleSources(role);
  for (const slug of new Set(sources.map((s) => s.module))) {
    const part = await loadCalendar(clientFor(who), sources.filter((s) => s.module === slug), from, to);
    all.items.push(...part.items);
    all.failed.push(...part.failed);
  }
  return all;
}
const titles = (items: { title: string }[]) => items.map((i) => i.title).sort();

async function ins(who: U, table: string, values: Record<string, unknown>): Promise<string> {
  const keys = Object.keys(values);
  const [row] = await t.as<{ id: string }>(who, `insert into public.${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(values));
  return row.id;
}

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  t = await bootDb(users);
  await t.createCompany('owner', 'Alpha');
  await t.createCompany('other', 'Bravo');
  await t.join('owner', 'pm', 'project_manager');
  await t.join('owner', 'elec', 'electrician');
  const project = await ins('owner', 'projects', { title: 'Alpha mill', status: 'Active', start_date: '2026-12-02', end_date: '2026-12-10' });
  const change = await ins('owner', 'change_orders', { title: 'Extra feeder', status: 'Draft', project_id: project, days_impact: 5, material_cost: 100 });
  await t.as('owner', `update public.change_orders set status = 'Sent' where id = $1`, [change]);
  await t.as('owner', `update public.change_orders set status = 'Approved', approved_by = 'Client Person', signature = $2 where id = $1`, [change, SIGNATURE]);
  await ins('owner', 'crew_schedule', { title: 'Spans the month start', status: 'Scheduled', start_date: '2026-11-28', end_date: '2026-12-03' });
  await ins('owner', 'crew_schedule', { title: 'No end', status: 'Scheduled', start_date: '2026-12-08' });
  await ins('owner', 'crew_schedule', { title: 'Ended before', status: 'Complete', start_date: '2026-11-02', end_date: '2026-11-30' });
  await ins('owner', 'crew_schedule', { title: 'Called off', status: 'Cancelled', start_date: '2026-12-08' });
  await ins('owner', 'tasks', { title: 'Last day', status: 'To Do', due_date: '2026-12-31' });
  await ins('owner', 'tasks', { title: 'Next year', status: 'To Do', due_date: '2027-01-01' });
  await ins('owner', 'tasks', { title: 'No date', status: 'To Do' });
  await ins('owner', 'invoices', { title: 'Alpha invoice', status: 'Draft', due_date: '2026-12-15' });
  await ins('owner', 'estimates', { title: 'Alpha bid', status: 'Draft', bid_due: '2026-12-16' });
  await ins('other', 'tasks', { title: 'Bravo task', status: 'To Do', due_date: '2026-12-09' });
  await ins('other', 'invoices', { title: 'Bravo invoice', status: 'Draft', due_date: '2026-12-09' });
}, 120_000);

describe('calendar feed', () => {
  it('every source reads cleanly for every role that can see it', async () => {
    for (const [who, role] of [['owner', 'owner'], ['pm', 'project_manager'], ['elec', 'electrician']] as const) {
      expect((await feed(who, role)).failed, role).toEqual([]);
    }
  });

  it('gathers dates from every module that touches the range, and nothing outside it', async () => {
    const { items } = await feed('owner', 'owner');
    expect(titles(items)).toEqual(['Alpha bid', 'Alpha invoice', 'Alpha mill', 'Alpha mill', 'Last day', 'No end', 'Spans the month start'].sort());
    expect(items.find((i) => i.title === 'Spans the month start')).toMatchObject({ start: '2026-11-28', end: '2026-12-03' });
  });

  it('puts a job end on its revised date once a change order adds days', async () => {
    const { items } = await feed('owner', 'owner');
    expect(items.find((i) => i.source === 'project-end')!.start).toBe('2026-12-15');
  });

  it('shows a company only its own records', async () => {
    expect(titles((await feed('other', 'owner')).items)).toEqual(['Bravo invoice', 'Bravo task']);
    expect(titles((await feed('owner', 'owner')).items).join()).not.toContain('Bravo');
  });

  it('holds back office records from the crew, even when the app asks for them', async () => {
    expect(titles((await feed('elec', 'electrician')).items)).not.toContain('Alpha invoice');
    // Asking as if they were the owner: row security still answers as the electrician
    const asked = await feed('elec', 'owner');
    expect(titles(asked.items)).not.toContain('Alpha invoice');
    expect(titles(asked.items)).not.toContain('Alpha bid');
    expect(titles(asked.items)).toContain('Last day');
    expect(titles((await feed('pm', 'project_manager')).items)).toContain('Alpha bid');
  });

  it('gives a visitor who is not signed in nothing at all', async () => {
    expect((await feed(null, 'owner')).items).toEqual([]);
  });

  it('is empty, not broken, when nothing is dated in the range', async () => {
    expect(await feed('owner', 'owner', '2030-01-01', '2030-01-31')).toEqual({ items: [], failed: [] });
  });
});

describe('calendar feed edges', () => {
  const load = (tables: Record<string, Record<string, unknown>[]>, options = {}) => loadCalendar(fakeSupabase(tables, options) as unknown as SupabaseClient, CALENDAR_SOURCES, '2026-12-01', '2026-12-31');

  it('names a module that failed and still shows the rest', async () => {
    const result = await load({ tasks: [{ id: 'a', title: 'Task', status: 'To Do', due_date: '2026-12-09' }] }, { failOn: (c: { table: string }) => (c.table === 'rfis' ? { message: 'down' } : null) });
    expect(result.failed).toEqual(['RFIs']);
    expect(titles(result.items)).toEqual(['Task']);
  });

  it('says when a module has more than one view shows', async () => {
    const rows = Array.from({ length: PER_MODULE + 1 }, (_, n) => ({ id: `t${n}`, title: `Task ${n}`, status: 'To Do', due_date: '2026-12-09' }));
    const result = await load({ tasks: rows });
    expect(result.cut).toEqual(['Tasks']);
    expect(result.items).toHaveLength(PER_MODULE);
  });

  it('reads a signed record status from its signatures, not the cached column', async () => {
    const result = await load({
      tailgate_logs: [
        {
          id: 'g1',
          title: 'Morning FLHA',
          status: 'Needs Sign-off',
          meeting_date: '2026-12-09',
          signatures: [
            { slot: 'attendee', name: 'Mike', signature: 'data:image/png;base64,x', signed_at: '2026-12-09T14:00:00Z' },
            { slot: 'supervisor', name: 'Raj', signature: 'data:image/png;base64,y', signed_at: '2026-12-09T14:05:00Z' },
          ],
        },
        { id: 'g2', title: 'Unsigned FLHA', status: 'Needs Sign-off', meeting_date: '2026-12-10', signatures: [] },
      ],
      loto_permits: [
        {
          id: 'l1',
          title: 'LOTO-1',
          status: 'Draft',
          record_date: '2026-12-09',
          signatures: JSON.stringify([{ slot: 'lock_off', name: 'Mike', signature: 'data:image/png;base64,z', signed_at: '2026-12-09T15:00:00Z' }]),
        },
      ],
    });
    const byKey = new Map(result.items.map((i) => [i.key, i]));
    expect(byKey.get('tailgate:g1')).toMatchObject({ status: 'Completed', done: true });
    expect(byKey.get('tailgate:g2')).toMatchObject({ status: 'Needs Sign-off', done: false });
    expect(byKey.get('loto:l1')).toMatchObject({ status: 'Released', done: true });
    // Signature images never ride along to the page
    expect(JSON.stringify(result.items)).not.toContain('base64');
  });

  it('names the projects items belong to, and leaves the rest unnamed on failure', async () => {
    const projectId = '11111111-1111-4111-8111-111111111111';
    const { items } = await load({ tasks: [{ id: 'a', title: 'Task', status: 'To Do', due_date: '2026-12-09', project_id: projectId, assigned_to: 'Mike' }] });
    expect(items[0]).toMatchObject({ projectId, projectTitle: null, person: 'Mike' });
    const supabase = fakeSupabase({ projects: [{ id: projectId, title: 'Mill job' }] }) as unknown as SupabaseClient;
    const titles = await loadProjectTitles(supabase, items);
    expect(withProjectTitles(items, titles)[0].projectTitle).toBe('Mill job');
    const failing = fakeSupabase({}, { failOn: () => ({ message: 'down' }) }) as unknown as SupabaseClient;
    expect((await loadProjectTitles(failing, items)).size).toBe(0);
  });

  it('shows a holdback once when a draw and its invoice share it', async () => {
    const result = await load({
      progress_billing: [{ id: 'd', title: 'Draw 1', status: 'Invoiced', invoice_id: 'i1', holdback_release_date: '2026-12-20' }],
      invoices: [
        { id: 'i1', title: 'INV-1', status: 'Sent', due_date: '2026-12-10', holdback_release_date: '2026-12-20' },
        { id: 'i2', title: 'INV-2', status: 'Paid', due_date: '2026-12-10', holdback_release_date: '2026-12-21' },
      ],
    });
    expect(result.items.map((i) => i.key).sort()).toEqual(['draw-holdback:d', 'invoice-holdback:i2', 'invoice:i1', 'invoice:i2']);
  });
});

describe('who can open the calendar', () => {
  const open = () => CalendarPage({ searchParams: Promise.resolve({}) });

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test');
  });

  it('sends a signed-out visitor to sign in before the page runs', async () => {
    expect(isPublicPath('/calendar')).toBe(false);
    const res = await middleware(new NextRequest('https://scopeiron.ca/calendar'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/login?next=%2Fcalendar');
  });

  it('turns people away in the page too, and loads nothing for them', async () => {
    mocks.result = { status: 'signed-out' };
    await expect(open()).rejects.toThrow('REDIRECT /login');
    mocks.result = { status: 'no-company' };
    await expect(open()).rejects.toThrow('REDIRECT /onboarding');
  });

  it('reads with the signed-in user, and only the modules their role allows', async () => {
    const supabase = fakeSupabase({});
    mocks.result = { status: 'ok', ctx: { supabase, role: 'electrician', canWrite: true, user: { id: id(3) }, company: { province: 'SK' } } };
    await open();
    const read = supabase.log.map((l) => l.table);
    expect(read).toContain('crew_schedule');
    for (const table of ['invoices', 'payables', 'employees', 'estimates', 'proposals', 'progress_billing']) expect(read).not.toContain(table);
  });
});

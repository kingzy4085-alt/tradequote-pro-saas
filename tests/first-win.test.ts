// The path from a first quote to a paid job: what counts as done, and what a new company is shown.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import FirstWin from '@/components/first-win';
import { FIRST_MODULES, firstWinSteps, isSettled, loadProgress, menuIsSettled, type Milestone } from '@/lib/first-win';
import { getModule } from '@/lib/modules';
import { fakeSupabase } from './helpers/fake-supabase';

const ME = 'c1';
type Tables = Parameters<typeof fakeSupabase>[0];
const base = (): Tables => ({ estimates: [], proposals: [], change_orders: [], invoices: [], timecards: [], company_users: [{ user_id: 'u1', company_id: ME }] });
const load = (tables: Tables, options?: Parameters<typeof fakeSupabase>[1]) => loadProgress(fakeSupabase(tables, options) as never, ME);

describe('how far a company has got', () => {
  it('a sample estimate is not a first quote, but it is the one to open', async () => {
    const p = await load({ ...base(), estimates: [{ id: 'e1', company_id: ME, title: 'Sample: Panel change' }] });
    expect([...p!.done]).toEqual([]);
    expect(p!.estimateId).toBe('e1');
  });

  it('counts only real progress, and only this company', async () => {
    const p = await load({
      ...base(),
      estimates: [{ id: 7, company_id: ME, title: 'EV charger install' }],
      proposals: [{ id: 'p1', company_id: ME, status: 'Accepted' }, { id: 'p2', company_id: 'other', status: 'Sent' }],
      change_orders: [{ id: 'x', company_id: ME, status: 'Draft' }],
      invoices: [{ id: 'i', company_id: 'other' }],
      timecards: [{ id: 't', company_id: ME, status: 'Submitted' }],
    });
    expect([...p!.done].sort()).toEqual(['quote', 'sent']);
    expect(p).toMatchObject({ signed: true, crew: false, estimateId: '7' });
  });

  it('says so when it cannot tell, rather than starting them over', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const options = { failOn: ({ table }: { table: string }) => (table === 'invoices' ? { message: 'down' } : null) };
    expect(await load(base(), options)).toBeNull();
    expect(await menuIsSettled(fakeSupabase(base(), options) as never, ME)).toBe(true);
    expect(await menuIsSettled(fakeSupabase(base()) as never, ME)).toBe(false);
  });
});

describe('the checklist', () => {
  const show = (done: Milestone[], extra: object = {}) => renderToStaticMarkup(createElement(FirstWin, { progress: { done: new Set(done), signed: false, crew: false, estimateId: 'e1', ...extra }, canInvite: true }));

  it('points at one next step, and goes away once a job is billed and costed', () => {
    expect(show([]).match(/aria-current="step"/g)).toHaveLength(1);
    expect(show(['quote'])).toContain('href="/estimates/e1"');
    expect(show(['quote', 'sent', 'billed', 'costed'])).toBe('');
  });

  it('asks for the crew only after a client has signed', () => {
    expect(show(['quote', 'sent'])).not.toContain('/settings/team');
    expect(show(['quote', 'sent'], { signed: true })).toContain('/settings/team');
    expect(show(['quote', 'sent'], { signed: true, crew: true })).not.toContain('/settings/team');
  });

  it('every step and first module opens a real page', () => {
    for (const s of firstWinSteps(null)) expect(getModule(s.href.split(/[/?]/)[1]), s.href).toBeTruthy();
    for (const slug of FIRST_MODULES) expect(getModule(slug), slug).toBeTruthy();
    expect(isSettled(new Set(['sent']))).toBe(false);
    expect(isSettled(new Set(['sent', 'billed']))).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { getModule } from '@/lib/modules';
import { getModuleTools, runAction, summarize, type ToolRow } from '@/lib/module-tools';
import { hubTabs } from '@/lib/job-cost';
import { parseRecord } from '@/lib/validation';

const TODAY = '2026-12-20';
const row = (extra: Record<string, unknown>): ToolRow =>
  ({ id: '00000000-0000-4000-8000-000000000001', title: 'Sample', status: '', notes: null, created_at: '2026-12-01', ...extra }) as ToolRow;

describe('clients tools', () => {
  const tools = getModuleTools('crm')!;
  it('tiles count active, leads, inactive and unreachable', () => {
    const rows = [
      row({ status: 'Active Client', email: 'a@example.com', contact_person: 'Ann', project_site: 'Plant' }),
      row({ id: '2', status: 'Lead', created_at: '2026-10-01' }),
      row({ id: '3', status: 'Inactive' }),
    ];
    const tiles = summarize(tools, rows, TODAY).tiles;
    expect(tiles.map((t) => [t.label, t.value])).toEqual([
      ['Active clients', '1'],
      ['Leads', '1'],
      ['Inactive', '1'],
      ['No way to reach them', '1'],
    ]);
    expect(summarize(tools, rows, TODAY).findings.map((f) => f.text).join(' ')).toMatch(/no phone and no email/);
    expect(summarize(tools, rows, TODAY).findings.map((f) => f.text).join(' ')).toMatch(/quiet/);
  });
  it('facts flag unreachable, unnamed contact, missing site and stale lead', () => {
    const facts = tools.facts!(row({ status: 'Lead', created_at: '2026-10-01' }), TODAY).map((f) => f.text);
    expect(facts).toContain('No phone or email');
    expect(facts).toContain('No contact person');
    expect(facts).toContain('No site / facility');
    expect(facts.join(' ')).toMatch(/Lead quiet/);
    expect(tools.facts!(row({ status: 'Inactive' }), TODAY)).toEqual([]);
    expect(tools.check!({}, TODAY)).toHaveLength(3);
  });
  it('follow-up logs without changing status; activate/deactivate move status', () => {
    const lead = row({ status: 'Lead' });
    const follow = runAction(tools, 'follow-up', lead, { what: 'Called, sending quote Friday' }, TODAY);
    expect('patch' in follow && follow.patch).toMatchObject({ notes: expect.stringContaining('Follow-up: Called') });
    expect('patch' in follow && follow.patch.status).toBeUndefined();
    const active = runAction(tools, 'activate', lead, { what: '' }, TODAY);
    expect('patch' in active && active.patch.status).toBe('Active Client');
    const inactive = runAction(tools, 'deactivate', row({ status: 'Active Client' }), { what: 'Plant closed' }, TODAY);
    expect('patch' in inactive && inactive.patch.status).toBe('Inactive');
  });
  it('calculator values a client over time', () => {
    const result = tools.calculator!.run({ job: '5000', jobs: '4', years: '5', margin: '20' }, TODAY);
    expect(typeof result).not.toBe('string');
    if (typeof result !== 'string') expect(result.lines).toContainEqual(['Revenue a year', '$20,000.00']);
  });
});

describe('projects tools', () => {
  const tools = getModuleTools('projects')!;
  it('tiles and findings flag overdue, undated, unlinked and late-start jobs', () => {
    const rows = [
      row({ status: 'Active', end_date: '2026-12-10', client_id: 'c1', site: 'Plant' }),
      row({ id: '2', status: 'Active', site: 'Plant' }),
      row({ id: '3', status: 'Planning', start_date: '2026-12-01', site: 'Plant' }),
      row({ id: '4', status: 'On Hold', client_id: 'c1', site: 'Plant' }),
    ];
    const out = summarize(tools, rows, TODAY);
    expect(out.tiles.map((t) => t.value)).toEqual(['2', '1', '1', '0']);
    const text = out.findings.map((f) => f.text).join(' ');
    expect(text).toMatch(/past the end date/);
    expect(text).toMatch(/no end date/);
    expect(text).toMatch(/not linked to a client/);
    expect(text).toMatch(/still show Planning/);
  });
  it('facts use revised end date and flag unlinked client', () => {
    const facts = tools.facts!(row({ status: 'Active', end_date: '2026-12-01', revised_end_date: '2026-12-25', client_name: 'Acme', site: 'Plant' }), TODAY).map((f) => f.text);
    expect(facts).toContain('Ends in 5 days');
    expect(facts).toContain('Client typed, not linked');
    expect(tools.facts!(row({ status: 'Complete' }), TODAY)).toEqual([]);
  });
  it('workflow: start sets start date, complete sets end date, move-end refuses before start', () => {
    const started = runAction(tools, 'start', row({ status: 'Planning' }), { when: TODAY }, TODAY);
    expect('patch' in started && started.patch).toMatchObject({ status: 'Active', start_date: TODAY });
    const done = runAction(tools, 'complete', row({ status: 'Active', start_date: '2026-12-01' }), { when: TODAY, what: 'Holdback Jan' }, TODAY);
    expect('patch' in done && done.patch).toMatchObject({ status: 'Complete', end_date: TODAY });
    const bad = runAction(tools, 'move-end', row({ status: 'Active', start_date: '2026-12-10' }), { when: '2026-12-01', what: '' }, TODAY);
    expect('error' in bad && bad.error).toMatch(/before the start/);
  });
  it('server refuses end before start on create', () => {
    const mod = getModule('projects')!;
    expect(parseRecord(mod, { title: 'Job', status: 'Planning', start_date: '2026-12-20', end_date: '2026-12-19' }, 'create').ok).toBe(false);
    expect(parseRecord(mod, { title: 'Job', status: 'Planning', start_date: '2026-12-19', end_date: '2026-12-20' }, 'create').ok).toBe(true);
  });
  it('calculator counts working days and crew-hours left', () => {
    const result = tools.calculator!.run({ end: '2026-12-25', crew: '2', shift: '7.5' }, TODAY);
    expect(typeof result).not.toBe('string');
    if (typeof result !== 'string') {
      expect(result.fill?.end_date).toBe('2026-12-25');
      expect(result.lines[0][0]).toMatch(/Working days/);
    }
    expect(tools.calculator!.run({ end: '2026-12-01', crew: '2', shift: '7.5' }, TODAY)).toMatch(/already passed/);
  });
  it('project hub links tasks and crew schedule', () => {
    const slugs = hubTabs('owner').map((t) => t.slug as string);
    expect(slugs).toContain('tasks');
    expect(slugs).toContain('crew-schedule');
  });
});

describe('employees / crew / tasks depth', () => {
  it('employee check flags $0 cost, past ticket, missing trade; contact/cost actions guard input', () => {
    const tools = getModuleTools('employees')!;
    const warnings = tools.check!({ status: 'Active', hourly_cost: '0', ticket_expiry: '2026-01-01', phone: '306-555-0100' }, TODAY);
    expect(warnings.join(' ')).toMatch(/\$0/);
    expect(warnings.join(' ')).toMatch(/already past/);
    expect(warnings.join(' ')).toMatch(/No trade/);
    const emp = row({ status: 'Active' });
    expect('error' in runAction(tools, 'contact', emp, { phone: '', email: '' }, TODAY)).toBe(true);
    expect('error' in runAction(tools, 'contact', emp, { phone: '', email: 'nope' }, TODAY)).toBe(true);
    const ok = runAction(tools, 'contact', emp, { phone: '306-555-0100', email: '' }, TODAY);
    expect('patch' in ok && ok.patch.phone).toBe('306-555-0100');
    expect('error' in runAction(tools, 'cost', emp, { cost: '0' }, TODAY)).toBe(true);
    const cost = runAction(tools, 'cost', emp, { cost: '52' }, TODAY);
    expect('patch' in cost && cost.patch.hourly_cost).toBe(52);
  });
  it('crew flags on-site past end and extends bookings', () => {
    const tools = getModuleTools('crew-schedule')!;
    const booking = row({ status: 'On Site', start_date: '2026-12-01', end_date: '2026-12-18', location: 'Plant', shift: 'Days', project_id: 'p1' });
    expect(tools.facts!(booking, TODAY).map((f) => f.text)).toContain('Past end date 2026-12-18');
    expect(summarize(tools, [booking], TODAY).findings.map((f) => f.text).join(' ')).toMatch(/still marked on site/);
    const extended = runAction(tools, 'extend', booking, { when: '2026-12-31' }, TODAY);
    expect('patch' in extended && extended.patch.end_date).toBe('2026-12-31');
    expect('error' in runAction(tools, 'extend', booking, { when: '2026-11-01' }, TODAY)).toBe(true);
  });
  it('tasks flag overload, snooze from due date, log blockers', () => {
    const tools = getModuleTools('tasks')!;
    const rows = Array.from({ length: 5 }, (_, i) => row({ id: String(i), status: 'To Do', assigned_to: 'Mike', due_date: '2026-12-25', project_id: 'p1' }));
    expect(summarize(tools, rows, TODAY).findings.map((f) => f.text).join(' ')).toMatch(/Mike has 5 open tasks/);
    const task = row({ status: 'To Do', assigned_to: 'Mike', due_date: '2026-12-25', project_id: 'p1' });
    const snoozed = runAction(tools, 'snooze', task, { days: '1 week', what: 'Waiting on gear' }, TODAY);
    expect('patch' in snoozed && snoozed.patch.due_date).toBe('2027-01-01');
    const blocked = runAction(tools, 'blocked', task, { what: 'No permit yet' }, TODAY);
    expect('patch' in blocked && String(blocked.patch.notes)).toMatch(/Blocked: No permit yet/);
    expect(tools.facts!(row({ status: 'To Do', assigned_to: 'Mike', due_date: '2026-12-21' }), TODAY).map((f) => f.text)).toContain('Due tomorrow');
  });
});
